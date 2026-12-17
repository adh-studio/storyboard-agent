#!/usr/bin/env node
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { RUNS_DIR, newRunId, runAgent } from "../agent/agent";
import { FORMATS, type Format } from "../core/formats";
import { MOTION_STYLES, type MotionStyle } from "../core/schema";
import { defaultPlanner } from "../providers";
import { createStoryboard, listRuns, runDir, templates } from "../service";

/**
 * HTTP API + web UI. In development the UI is served through Vite's
 * middleware (one process, one port); with NODE_ENV=production it serves
 * the built files from web/dist.
 */

const ROOT = resolve(fileURLToPath(import.meta.url), "../../..");
const PORT = Number(process.env.PORT ?? 3200);
const HOST = process.env.HOST ?? "127.0.0.1";
const PROD = process.env.NODE_ENV === "production";

type Event = { type: string; [k: string]: unknown };
interface Job {
  events: Event[];
  listeners: Set<(e: Event) => void>;
  done: boolean;
}
const jobs = new Map<string, Job>();
// One render at a time: renders are CPU bound and share the Remotion bundle.
let queue: Promise<unknown> = Promise.resolve();

function emit(job: Job, e: Event) {
  job.events.push(e);
  for (const l of job.listeners) l(e);
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".mp4": "video/mp4",
  ".wav": "audio/wav",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".md": "text/markdown; charset=utf-8",
};

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 100_000) throw new Error("body too large");
  }
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

interface Options {
  brief: string;
  format?: Format;
  durationSec?: number;
  style?: MotionStyle;
  audio?: boolean;
  scale?: number;
}

function parseOptions(body: Record<string, unknown>): Options {
  const brief = typeof body.brief === "string" ? body.brief.trim() : "";
  if (brief.length < 3 || brief.length > 600) throw new Error("brief must be 3 to 600 characters");
  const format = FORMATS.includes(body.format as Format) ? (body.format as Format) : undefined;
  const style = MOTION_STYLES.includes(body.style as MotionStyle) ? (body.style as MotionStyle) : undefined;
  const durationSec = typeof body.durationSec === "number" && body.durationSec >= 6 && body.durationSec <= 60 ? body.durationSec : undefined;
  const audio = typeof body.audio === "boolean" ? body.audio : undefined;
  const scale = typeof body.scale === "number" && body.scale >= 0.25 && body.scale <= 1 ? body.scale : 0.5;
  return { brief, format, style, durationSec, audio, scale };
}

/** Static files from runs/<id>/, with Range support so videos can seek. */
function serveFile(req: IncomingMessage, res: ServerResponse, file: string) {
  if (!existsSync(file) || !statSync(file).isFile()) return send(res, 404, { error: "not found" });
  const size = statSync(file).size;
  const type = MIME[extname(file)] ?? "application/octet-stream";
  const range = req.headers.range?.match(/bytes=(\d*)-(\d*)/);
  if (range) {
    const start = range[1] ? Number(range[1]) : 0;
    const end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    res.writeHead(206, { "content-type": type, "content-range": `bytes ${start}-${end}/${size}`, "accept-ranges": "bytes", "content-length": end - start + 1, "cache-control": "no-cache" });
    createReadStream(file, { start, end }).pipe(res);
    return;
  }
  res.writeHead(200, { "content-type": type, "content-length": size, "accept-ranges": "bytes", "cache-control": "no-cache" });
  createReadStream(file).pipe(res);
}

function readRun(runId: string) {
  const dir = runDir(runId);
  const read = (f: string) => (existsSync(join(dir, f)) ? JSON.parse(readFileSync(join(dir, f), "utf8")) : undefined);
  return {
    runId,
    storyboard: read("storyboard.json"),
    trace: read("trace.json"),
    report: read("report.json"),
    guardrails: read("guardrails.json"),
    qa: read("qa.json"),
    video: existsSync(join(dir, "video.mp4")) ? `/runs/${runId}/video.mp4` : undefined,
    running: jobs.get(runId)?.done === false,
  };
}

async function api(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
  const path = url.pathname;
  if (path === "/api/health") {
    const p = defaultPlanner();
    send(res, 200, { ok: true, planner: p.name, model: p.model ?? null });
    return true;
  }
  if (path === "/api/templates") return send(res, 200, templates()), true;
  if (path === "/api/plan" && req.method === "POST") {
    const o = parseOptions(await readJson(req));
    const r = await createStoryboard(o);
    send(res, 200, readRun(r.runId));
    return true;
  }
  if (path === "/api/runs" && req.method === "GET") return send(res, 200, listRuns()), true;
  if (path === "/api/runs" && req.method === "POST") {
    const o = parseOptions(await readJson(req));
    const runId = newRunId();
    const job: Job = { events: [], listeners: new Set(), done: false };
    jobs.set(runId, job);
    emit(job, { type: "queued" });
    let lastProgress = 0;
    queue = queue.then(() =>
      runAgent(o.brief, {
        ...o,
        runId,
        onStep: (step) => emit(job, { type: "step", step }),
        onStoryboard: (storyboard, version) => emit(job, { type: "storyboard", storyboard, version }),
        onProgress: (stage, progress) => {
          const now = Date.now();
          if (progress < 1 && now - lastProgress < 250) return;
          lastProgress = now;
          emit(job, { type: "progress", stage, progress });
        },
      })
        .then((r) => emit(job, { type: "done", report: r.report, video: r.videoPath ? `/runs/${runId}/video.mp4` : null }))
        .catch((err) => emit(job, { type: "error", message: err instanceof Error ? err.message : String(err) }))
        .finally(() => {
          job.done = true;
          for (const l of job.listeners) l({ type: "end" });
          setTimeout(() => jobs.delete(runId), 10 * 60_000);
        }),
    );
    send(res, 202, { runId });
    return true;
  }
  const m = path.match(/^\/api\/runs\/([\w-]+)(\/events)?$/);
  if (m && req.method === "GET") {
    const runId = m[1]!;
    if (!m[2]) {
      if (!existsSync(runDir(runId)) && !jobs.has(runId)) return send(res, 404, { error: "unknown run" }), true;
      return send(res, 200, readRun(runId)), true;
    }
    const job = jobs.get(runId);
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
    const write = (e: Event) => res.write(`data: ${JSON.stringify(e)}\n\n`);
    if (!job) {
      write({ type: "end" });
      res.end();
      return true;
    }
    job.events.forEach(write);
    if (job.done) {
      write({ type: "end" });
      res.end();
      return true;
    }
    const listener = (e: Event) => {
      write(e);
      if (e.type === "end") res.end();
    };
    job.listeners.add(listener);
    req.on("close", () => job.listeners.delete(listener));
    return true;
  }
  const f = path.match(/^\/runs\/([\w-]+)\/([\w.-]+)$/);
  if (f && req.method === "GET") {
    serveFile(req, res, join(RUNS_DIR, f[1]!, f[2]!));
    return true;
  }
  return false;
}

async function main() {
  let vite: import("vite").ViteDevServer | undefined;
  if (!PROD) {
    const { createServer: createVite } = await import("vite");
    vite = await createVite({ configFile: join(ROOT, "vite.config.ts"), server: { middlewareMode: true }, appType: "spa" });
  }
  const dist = join(ROOT, "web/dist");
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    try {
      if (await api(req, res, url)) return;
    } catch (err) {
      return send(res, 400, { error: err instanceof Error ? err.message : String(err) });
    }
    if (vite) return vite.middlewares(req, res);
    const file = join(dist, url.pathname === "/" ? "index.html" : url.pathname);
    if (file.startsWith(dist) && existsSync(file) && statSync(file).isFile()) return serveFile(req, res, file);
    serveFile(req, res, join(dist, "index.html"));
  });
  server.listen(PORT, HOST, () => {
    console.log(`Storyboard Agent UI on http://${HOST}:${PORT} (${PROD ? "production" : "dev"}, planner: ${defaultPlanner().name})`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
