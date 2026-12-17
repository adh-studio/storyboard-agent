#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { runAgent } from "../agent/agent";
import { FORMATS } from "../core/formats";
import { MOTION_STYLES } from "../core/schema";
import { createStoryboard, importStoryboard, qaRun, renderRun, templates } from "../service";

/**
 * MCP server over stdio. stdout carries the protocol, so every log line is
 * sent to stderr instead (Remotion and other libraries may call console.log).
 */
console.log = (...args: unknown[]) => console.error(...args);
console.info = console.log;

const server = new McpServer({ name: "storyboard-agent", version: "0.1.0" });

const json = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] });
const fail = (err: unknown) => ({
  isError: true,
  content: [{ type: "text" as const, text: err instanceof Error ? err.message : String(err) }],
});

const briefShape = {
  brief: z.string().min(3).max(600).describe('Short creative brief, e.g. "30s product teaser for a coffee app, playful, 9:16"'),
  format: z.enum(FORMATS).optional().describe("Overrides the format read from the brief"),
  durationSec: z.number().min(6).max(60).optional(),
  style: z.enum(MOTION_STYLES).optional(),
  audio: z.boolean().optional().describe("Synthesized music track with cuts on the beat (default true)"),
};

server.registerTool(
  "list_templates",
  {
    title: "List templates",
    description: "Formats (with safe areas), motion styles, scene kinds, visuals and transitions the planner and renderer support.",
    inputSchema: {},
    annotations: { readOnlyHint: true },
  },
  async () => json(templates()),
);

server.registerTool(
  "create_storyboard",
  {
    title: "Create storyboard",
    description:
      "Turns a brief into a validated shot list (scenes, durations, on-screen text, palette, transitions). Runs the guardrails (duration, readability, contrast, safe area, beat sync) and revises until they pass. Returns a runId for render_video.",
    inputSchema: briefShape,
  },
  async (input) => {
    try {
      return json(await createStoryboard(input));
    } catch (err) {
      return fail(err);
    }
  },
);

server.registerTool(
  "render_video",
  {
    title: "Render video",
    description:
      "Renders a storyboard to H.264 MP4 with Remotion (and muxes the synthesized music). Pass the runId from create_storyboard, or a full storyboard JSON. Takes from a few seconds to about a minute.",
    inputSchema: {
      runId: z.string().optional(),
      storyboard: z.record(z.string(), z.unknown()).optional().describe("A storyboard object (same schema as create_storyboard returns)"),
      scale: z.number().min(0.25).max(1).optional().describe("Render scale, default 0.5 (1 = 1080 px wide for 9:16)"),
    },
  },
  async ({ runId, storyboard, scale }) => {
    try {
      const id = runId ?? (storyboard ? importStoryboard(storyboard).runId : undefined);
      if (!id) throw new Error("runId or storyboard is required");
      return json(await renderRun(id, { scale }));
    } catch (err) {
      return fail(err);
    }
  },
);

server.registerTool(
  "qa_video",
  {
    title: "QA video",
    description:
      "Checks a rendered MP4 against its storyboard: duration and resolution, blank frames (sampled and decoded), text overflow measured in the render browser, and cuts landing on audio onsets.",
    inputSchema: {
      runId: z.string().optional(),
      videoPath: z.string().optional(),
      storyboard: z.record(z.string(), z.unknown()).optional(),
      scale: z.number().min(0.1).max(1).optional(),
    },
    annotations: { readOnlyHint: true },
  },
  async (input) => {
    try {
      return json(await qaRun(input));
    } catch (err) {
      return fail(err);
    }
  },
);

server.registerTool(
  "run_agent",
  {
    title: "Run the full agent",
    description:
      "Brief to finished video in one call: plan, guardrails, render, QA, and revise + re-render when QA fails (up to maxRenders). Returns the report and the trace path.",
    inputSchema: { ...briefShape, scale: z.number().min(0.25).max(1).optional(), maxRenders: z.number().int().min(1).max(4).optional() },
  },
  async ({ scale, maxRenders, ...input }) => {
    try {
      const r = await runAgent(input.brief, { ...input, scale: scale ?? 0.5, maxRenders });
      return json({ runId: r.runId, report: r.report, videoPath: r.videoPath, trace: `${r.dir}/trace.html` });
    } catch (err) {
      return fail(err);
    }
  },
);

await server.connect(new StdioServerTransport());
console.error("storyboard-agent MCP server ready on stdio");
