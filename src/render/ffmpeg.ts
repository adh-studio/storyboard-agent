import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

const execFileP = promisify(execFile);

/**
 * Finds ffmpeg / ffprobe: $FFMPEG_PATH / $FFPROBE_PATH, then the system PATH,
 * then the copies Remotion ships with its compositor package.
 */
function compositorDir(): string | undefined {
  try {
    const req = createRequire(import.meta.url);
    const pkg = req.resolve(`@remotion/compositor-${process.platform}-${process.arch}/package.json`);
    return dirname(pkg);
  } catch {
    return undefined;
  }
}

async function onPath(bin: string): Promise<boolean> {
  try {
    await execFileP(bin, ["-version"]);
    return true;
  } catch {
    return false;
  }
}

const cache = new Map<string, { cmd: string; env: NodeJS.ProcessEnv }>();

export async function resolveBinary(name: "ffmpeg" | "ffprobe"): Promise<{ cmd: string; env: NodeJS.ProcessEnv }> {
  const hit = cache.get(name);
  if (hit) return hit;
  const envVar = process.env[name === "ffmpeg" ? "FFMPEG_PATH" : "FFPROBE_PATH"];
  let found: { cmd: string; env: NodeJS.ProcessEnv } | undefined;
  if (envVar && existsSync(envVar)) found = { cmd: envVar, env: process.env };
  else if (await onPath(name)) found = { cmd: name, env: process.env };
  else {
    const dir = compositorDir();
    if (dir && existsSync(join(dir, name))) {
      found = { cmd: join(dir, name), env: { ...process.env, DYLD_LIBRARY_PATH: dir, LD_LIBRARY_PATH: dir } };
    }
  }
  if (!found) throw new Error(`${name} not found (install it or set ${name.toUpperCase()}_PATH)`);
  cache.set(name, found);
  return found;
}

export async function run(name: "ffmpeg" | "ffprobe", args: string[], maxBuffer = 256 * 1024 * 1024) {
  const { cmd, env } = await resolveBinary(name);
  return execFileP(cmd, args, { env, maxBuffer, encoding: "buffer" as BufferEncoding }) as unknown as Promise<{
    stdout: Buffer;
    stderr: Buffer;
  }>;
}
