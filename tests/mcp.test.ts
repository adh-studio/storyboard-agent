import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { renderTestsEnabled, tempDir } from "./helpers";

/** Spawns the real MCP server over stdio and drives it like any MCP client would. */
describe("MCP server (stdio)", () => {
  const root = resolve(__dirname, "..");
  const runsDir = tempDir("sba-mcp-");
  let client: Client;

  beforeAll(async () => {
    const transport = new StdioClientTransport({
      command: join(root, "node_modules/.bin/tsx"),
      args: [join(root, "src/mcp/server.ts")],
      env: { ...process.env, STORYBOARD_RUNS_DIR: runsDir, STORYBOARD_PLANNER: "deterministic" } as Record<string, string>,
      stderr: "ignore",
    });
    client = new Client({ name: "storyboard-agent-test", version: "0.0.0" });
    await client.connect(transport);
  });

  afterAll(async () => {
    await client?.close();
  });

  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const res = await client.callTool({ name, arguments: args });
    const text = (res.content as { type: string; text: string }[])[0]!.text;
    return { isError: Boolean(res.isError), text, json: res.isError ? undefined : JSON.parse(text) };
  };

  it("lists the tools", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["create_storyboard", "list_templates", "qa_video", "render_video", "run_agent"]);
  });

  it("list_templates returns formats and styles", async () => {
    const r = await call("list_templates");
    expect(r.json.formats.map((f: { id: string }) => f.id)).toEqual(["9:16", "16:9", "1:1"]);
    expect(r.json.styles).toHaveLength(4);
  });

  it("create_storyboard returns a guardrail-clean shot list", async () => {
    const r = await call("create_storyboard", { brief: "8s teaser for a fitness app, bold", format: "1:1" });
    expect(r.json.guardrails.passed).toBe(true);
    expect(r.json.storyboard.format).toBe("1:1");
    expect(existsSync(join(runsDir, r.json.runId, "storyboard.json"))).toBe(true);
  });

  it("rejects invalid input with a tool error, not a crash", async () => {
    const r = await call("qa_video", { videoPath: "/nope.mp4", storyboard: { version: 2 } });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/valid storyboard/);
  });

  it.runIf(renderTestsEnabled)(
    "render_video then qa_video on the same run",
    async () => {
      const created = await call("create_storyboard", { brief: "6s teaser for a coffee app, playful", format: "1:1" });
      const rendered = await call("render_video", { runId: created.json.runId, scale: 0.25 });
      expect(rendered.isError, rendered.text).toBe(false);
      expect(rendered.json).toMatchObject({ width: 270, height: 270 });
      const qa = await call("qa_video", { runId: created.json.runId });
      expect(qa.json.passed, JSON.stringify(qa.json.issues)).toBe(true);
      expect(qa.json.metrics.layoutScenes).toBe(created.json.storyboard.scenes.length);
    },
    180_000,
  );
});
