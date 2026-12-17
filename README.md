# Storyboard Agent

A creative agent that turns a one-line brief into a rendered, checked video, fully in code.

```
"30s product teaser for a coffee app, playful, 9:16"
   -> JSON shot list -> guardrails -> Remotion render -> automatic QA -> report
```

There is no generative video model and no stock footage. The agent writes a typed storyboard and then checks it: total duration, reading time, WCAG contrast, safe areas per format, and cuts on the beat. Remotion renders it to H.264 with a music track synthesized in code. A QA pass then inspects the MP4 the way a reviewer would. It samples frames for blank shots, measures every text block inside the real render to catch overflow, compares the duration, and checks that every cut lands on an audio onset. When something fails, a critic revises the storyboard and the loop goes again, up to N iterations. Every step is traced.

You can use it from the CLI, from a web UI, or as an MCP server that other agents call.

<p>
  <img src="docs/media/coffee-teaser.gif" height="380" alt="Coffee app teaser, 9:16">
  <img src="docs/media/ledger-launch.gif" height="190" alt="Budgeting app launch film, 16:9">
</p>

## Contents

- [Why](#why)
- [Quick start](#quick-start)
- [Examples](#examples)
- [Screenshots](#screenshots)
- [Features](#features)
- [Architecture](#architecture)
- [The agent loop](#the-agent-loop)
- [Guardrails and QA](#guardrails-and-qa)
- [MCP server](#mcp-server)
- [LLM providers](#llm-providers)
- [Evals](#evals)
- [Testing](#testing)
- [Limits](#limits)
- [What I would change for production](#what-i-would-change-for-production)
- [Project structure](#project-structure)

## Why

Generated creative usually fails in boring, checkable ways. The headline runs off a phone screen, white text sits on a yellow button, a 4-word line flashes past in 0.8 seconds, or a cut lands half a beat off the music. A person catches these in review. This project asks how much of that review an agent can do for itself, by working in a medium where every frame is code and can be measured, before a human ever sees it.

The answer here: all of the checks above run automatically. On the eval set, 8 of 11 first drafts break at least one guardrail, and the critic repairs every one of them before render.

## Quick start

Requirements: Node 22+, and ffmpeg on the PATH (`brew install ffmpeg`). If ffmpeg is missing, the renderer falls back to the binaries bundled with Remotion's compositor. The first render downloads a headless Chrome shell (about 100 MB) into `node_modules`.

```bash
npm install

# CLI: plan, check, render, QA, report
npm run agent -- "15s square ad for a running club app, bold and energetic"
npm run agent -- "20s launch film for a budgeting app called Ledger, calm, 16:9" --scale 1
npm run agent -- "6s hook for a food delivery app" --no-render     # plan and guardrails only

# Web UI on http://127.0.0.1:3200
npm run dev

# Evals
npm run eval                  # 11 briefs, renders at 0.5 scale (about 2 to 3 minutes)
npm run eval -- --no-render   # planner and guardrails only (what CI runs)

# Tests
npm test
```

Each run writes a folder under `runs/<runId>/` with these files:

- `storyboard.vN.json` for every revision, plus `storyboard.json`
- `guardrails.json`, `layout.json` (text boxes measured in the render), `qa.json`
- `trace.json` and `trace.html`, a self-contained viewer with the video embedded
- `report.md`, `report.json` and `sheet.png` (a contact sheet)
- `video.mp4` and `music.wav`

CLI flags: `--format 9:16|16:9|1:1`, `--duration <sec>`, `--style playful|minimal|bold|tech`, `--no-audio`, `--no-render`, `--scale 0.25..1`, `--planner deterministic|anthropic`, `--max-renders <n>`. Re-check an existing video with `npm run agent -- qa <video.mp4> <storyboard.json>`.

## Examples

Four briefs, rendered at full resolution with the default deterministic planner. All are H.264 (yuv420p) with AAC audio. The MP4, the storyboard, the trace, the QA report and a contact sheet for each are in [`examples/`](examples).

| Brief | Format | Duration | Size | Agent loop |
|---|---|---|---|---|
| [coffee-teaser-9x16.mp4](examples/coffee-teaser-9x16.mp4): *30s product teaser for a coffee app, playful, 9:16* | 1080x1920 | 30.0 s | 3.3 MB | CTA text failed contrast on orange, fixed before render, QA passed on render 1 |
| [ledger-launch-16x9.mp4](examples/ledger-launch-16x9.mp4): *20s launch film for a budgeting app called Ledger, calm and premium, 16:9* | 1920x1080 | 20.0 s | 2.4 MB | Passed guardrails on the first draft, QA passed on render 1 |
| [running-club-1x1.mp4](examples/running-club-1x1.mp4): *15s square ad for a running club app, bold and energetic* | 1080x1080 | 15.0 s | 1.3 MB | One revision before render, QA passed on render 1 |
| [stackline-tech-9x16.mp4](examples/stackline-tech-9x16.mp4): *25s explainer for an AI developer platform called Stackline, tech, vertical* | 1080x1920 | 25.0 s | 3.3 MB | Contrast fixed before render. **QA failed on render 1**: the stat line measured 102% of its box in the real render, which the estimate had missed. The critic scaled it to 0.94 and render 2 passed |

The Stackline trace is the interesting one. The pre-render guardrails only *estimate* text width from average glyph widths, and the estimate said the line fits. The layout probe inside the render measured the real box. QA flagged `TEXT_OVERFLOW`, and the loop fixed it without a human. See [`examples/stackline-tech-9x16/trace.json`](examples/stackline-tech-9x16/trace.json).

Contact sheets (one frame per scene, taken after the text settles):

![Coffee teaser](docs/media/coffee-teaser-9x16-sheet.png)
![Stackline explainer](docs/media/stackline-tech-9x16-sheet.png)
![Ledger launch](docs/media/ledger-launch-16x9-sheet.png)
![Running club](docs/media/running-club-1x1-sheet.png)

## Screenshots

| Empty state | Rendering (live composition plays while the MP4 renders) |
|---|---|
| ![Empty](docs/screenshots/empty.png) | ![Rendering](docs/screenshots/rendering.png) |
| **Preview of the rendered MP4 and the verdict** | **Shot list with timing, contrast and reading time** |
| ![Preview](docs/screenshots/preview.png) | ![Shot list](docs/screenshots/shot-list.png) |
| **Guardrails, QA and the critic's revisions** | **Trace of every step** |
| ![Checks](docs/screenshots/checks.png) | ![Trace](docs/screenshots/trace.png) |

Mobile:

<p>
  <img src="docs/screenshots/mobile-form.png" width="240" alt="Mobile form">
  <img src="docs/screenshots/mobile-preview.png" width="240" alt="Mobile preview">
  <img src="docs/screenshots/mobile-shot-list.png" width="240" alt="Mobile shot list">
</p>

Screenshots are reproducible with `npm run dev` followed by `npm run screenshots` (Playwright).

## Features

- **Brief parsing.** The parser reads the format ("vertical", "story", "YouTube", "square", or a ratio), the duration ("30s", "10 second", "a minute"), the style ("calm", "energetic", "tech"), music on or off, the brand name (quoted, or "called X", "for X"), the category, and a color hue. It is deterministic and unit tested.
- **Typed storyboard.** A zod schema defines format, fps, palette, brand, audio (bpm), and 3 to 8 scenes. Each scene has a kind (hook, feature, stat, list, cta), a duration, a headline, an optional subline, items or a stat, a visual, a background and a transition. The schema is the contract between the planner, the renderer, the UI and MCP clients.
- **Two planners behind one interface.** The default is a deterministic template planner with a copy bank for 11 categories, which is offline, free and reproducible. There is also an optional Anthropic planner (`claude-sonnet-5-5`) that writes the shot list with structured outputs.
- **Guardrails before render.** Seven checks run, and each issue carries a code, a scene id and data the critic can act on.
- **Critic.** Deterministic, targeted fixes in priority order: shorten copy (never dropping the brand name), fix the text color or move the background lightness for contrast, scale text down, borrow beats from scenes with slack, shorten transitions, and re-snap to the beat grid.
- **Remotion renderer.** 4 motion styles with their own type pairing (Bricolage Grotesque, Fraunces, Archivo, Space Grotesk, all from Google Fonts). There are 7 visuals, including an app mockup, bars, rings, an orbit, chips and a grid. Transitions are fade, slide and wipe. The text animates word by word, with beat pulses and a slow push-in. Safe areas are respected per format.
- **Music in code.** A kick on every beat, hats, bass, an I-V-vi-IV pad, and an accent on every cut. It is written as a WAV and muxed with ffmpeg. Scene durations are whole beats, so every cut lands on the grid.
- **QA after render.** It checks the container and duration, blank frames, text overflow measured in the real browser layout, audio onsets at every cut, and file size.
- **Tracing.** Every step records its kind, iteration, status, duration, a summary and data, in `trace.json` plus a standalone `trace.html` viewer.
- **MCP server.** Stdio transport on the official SDK, with 5 tools. It is tested by spawning it and calling the tools.
- **Web UI.** Vite and React with the Remotion Player. Enter a brief, watch the live composition while the MP4 renders (SSE progress), then review the shot list, guardrails, QA and the trace. It is responsive.

## Architecture

```mermaid
flowchart LR
  subgraph Entry points
    CLI[CLI<br/>src/cli.ts]
    UI[Web UI<br/>Vite + React + Player]
    MCP[MCP server<br/>stdio]
  end
  UI -- REST + SSE --> HTTP[HTTP server<br/>src/server]
  CLI --> AGENT
  HTTP --> SVC[Service layer<br/>src/service.ts]
  MCP --> SVC
  SVC --> AGENT[Agent loop<br/>src/agent]

  AGENT --> PARSE[Brief parser]
  AGENT --> PLAN{Planner}
  PLAN --> DET[Deterministic<br/>templates]
  PLAN --> LLM[Anthropic<br/>claude-sonnet-5-5]
  AGENT --> GR[Guardrails]
  AGENT --> CRIT[Critic]
  AGENT --> REND[Renderer<br/>Remotion + ffmpeg]
  REND --> AUD[Audio synth]
  REND --> PROBE[Layout probe<br/>in browser]
  AGENT --> QA[QA<br/>ffprobe, frames, onsets]
  AGENT --> TRACE[(runs/id<br/>trace, storyboard.vN,<br/>qa, report, mp4)]
```

The video code (`src/video`) and the checks (`src/core`) share one layout model in `src/core/layout.ts`. The guardrails estimate text size with the same font sizes, boxes and safe areas the renderer uses, so a pre-render pass means something. The render then measures the truth.

**How the timeline works.** A scene's `durationSec` is the time between its cuts, and a cut sits in the middle of its transition. Remotion's `TransitionSeries` overlaps sequences, so each sequence is extended by half of each neighbouring transition. The total length then equals the sum of the scene durations, and the cuts land exactly on the beat grid. The planner picks a bpm near the style's target so the total is a whole number of beats, then gives out beats per scene with the largest-remainder method.

## The agent loop

```mermaid
flowchart TD
  B[brief] --> P[parse]
  P --> PL[plan]
  PL --> S{schema valid?}
  S -- no --> FB[fall back to the<br/>deterministic planner]
  FB --> G
  S -- yes --> G{guardrails}
  G -- issues --> R[critic revises] --> G
  G -- pass --> RE[render]
  G -- still failing after<br/>maxPlanRevisions --> REP
  RE --> Q{QA}
  Q -- pass --> REP[report]
  Q -- issues, renders < maxRenders --> R2[critic revises] --> G
  Q -- issues, budget spent --> REP
```

- `maxPlanRevisions` (default 4) caps guardrail rounds. `maxRenders` (default 3) caps render and QA rounds.
- If the storyboard still fails the guardrails, the agent stops **before** rendering and reports why. It does not spend a render on a plan it knows is broken. This is tested with a planner that refuses to fix anything.
- With the Anthropic planner, `revise()` sends the issues back to the model. If the call fails or refuses, or the result is not valid, the agent falls back to the deterministic critic, so a model outage degrades quality instead of failing the run.
- Every step goes through a `Tracer`. The UI subscribes to the same events over SSE, which is where the live trace and the progress bar come from.

## Guardrails and QA

Before render (`src/core/guardrails.ts`):

| Check | Rule |
|---|---|
| Total duration | Sum of scenes equals the target (within one frame); 6 to 60 s |
| Scene structure | Unique scene ids; list scenes have at least 2 items and stat scenes have a stat (hook first and a branded CTA are checked by the evals) |
| Readability | Each scene stays on screen for at least `0.6 s + words / 3.4` (about 200 wpm). Headline length limit per format (44 / 60 / 48 chars), subline at most 90 |
| Contrast | WCAG: headline at least 3:1 (large text), subline and body at least 4.5:1, on whichever background the scene uses |
| Safe area | Estimated text block must fit the text box inside the platform safe area (9:16 keeps 18% clear at the bottom for UI) |
| Transitions | At most 40% of either neighbouring scene |
| Beat sync | With music on, every cut lands on the beat grid |

After render (`src/qa/qa.ts`):

| Check | How |
|---|---|
| Container | ffprobe: H.264, resolution, duration within 70 ms of the plan, audio stream when music is on |
| Blank frames | ffmpeg samples 2 fps, 96 px wide, grayscale. A frame with luma standard deviation under 2.5 is flagged |
| Text layout | A probe inside the Remotion composition measures each text block's layout box (offsetLeft/Top chains, so it ignores animation transforms) at the frame the text settles, and logs it. Node collects the logs through `onBrowserLog`. A ratio above 1 is `TEXT_OVERFLOW`. Fonts are confirmed loaded at measurement time |
| Audio sync | The audio is decoded, onsets are found from energy jumps in 10 ms windows, and every cut needs an onset within 50 ms |
| Size | Under 8 MB by default |

## MCP server

`src/mcp/server.ts` uses `@modelcontextprotocol/sdk` over stdio. Logs go to stderr so stdout stays clean for JSON-RPC.

| Tool | What it does |
|---|---|
| `list_templates` | Formats with pixel sizes and safe areas, motion styles, scene kinds, visuals, transitions |
| `create_storyboard` | Brief (plus optional format, duration, style, audio) to a validated shot list. Runs guardrails and the critic. Returns `runId`, the storyboard and the guardrail report |
| `render_video` | Renders a `runId` or a full storyboard JSON (`scale` 0.25 to 1). Returns the MP4 path, size and measured layout |
| `qa_video` | Runs QA on a rendered `runId`, or on any `videoPath` with a storyboard |
| `run_agent` | The whole loop in one call, with the report and the trace |

Claude Desktop or Claude Code config (use an absolute path):

```json
{
  "mcpServers": {
    "storyboard-agent": {
      "command": "npx",
      "args": ["tsx", "/absolute/path/to/storyboard-agent/src/mcp/server.ts"],
      "env": { "STORYBOARD_PLANNER": "deterministic" }
    }
  }
}
```

Or `claude mcp add storyboard-agent -- npx tsx /absolute/path/to/storyboard-agent/src/mcp/server.ts`. Set `STORYBOARD_RUNS_DIR` to choose where artifacts go.

## LLM providers

`src/providers` defines one interface: `plan(brief)` and `revise(storyboard, issues)`.

- **Deterministic (default).** Template structures per duration, a copy bank per category, and a seeded choice of visuals and palettes. No network, no cost, the same output every time. This is what CI, the tests and the examples use.
- **Anthropic (optional).** Used when `ANTHROPIC_API_KEY` is set (or `STORYBOARD_PLANNER=anthropic`). It calls `claude-sonnet-5-5` with `client.beta.messages.parse` and a zod output format, which constrains the draft to a looser schema: scene weights instead of exact seconds. The code then snaps the weights to beats, fixes ids and clamps values. Server-side refusal fallbacks are enabled (`fallbacks: "default"`). The model writes the copy and the structure, and the same guardrails, critic and QA apply to it.

The model never sets frame-exact numbers. It chooses words, order, emphasis and visuals. Arithmetic like beats, frames and contrast stays in code, where it can be tested.

## Evals

`evals/briefs.ts` holds 11 briefs with expectations: format, duration, style, music, brand name, a scene count range, a hook first and a CTA last that names the brand. Several are chosen to stress one guardrail: a yellow palette, an 18-letter brand in a huge uppercase CTA, an 8 s spot with 3 scenes, a 6 s minimum, and a mid-tone blue on which no text color reaches 4.5:1 until the background moves.

`npm run eval` scores, per brief:

- **Schema valid**: the planner output parses against the zod schema.
- **Expectations met**: the brief was understood (format, duration, style, audio, brand, structure).
- **Guardrails, first draft vs after revise**: how often the critic is needed, and whether it gets there.
- **Render success** and **QA pass within 2 renders**.

Latest local run (deterministic planner, render scale 0.5, Apple M4):

```
Scores
  schema valid              11/11 (100%)
  expectations met          11/11 (100%)
  guardrails, first draft   3/11 (27%)
  guardrails, after revise  11/11 (100%)
  render success            11/11 (100%)
  QA pass, first render     9/11 (82%)
  QA pass within 2 renders  11/11 (100%)
```

The 27% first-draft pass rate is on purpose. The copy bank and palettes are not tuned to pass, so the loop has real work to do. The two second renders are both `TEXT_OVERFLOW` caught by the layout probe after the estimate passed (the Stackline stat line and the long brand CTA). Results are written to `evals/results/latest-render.json` and `latest-plan.json`, and the command exits non-zero if any score is below 100%.

## Testing

`npm test` runs 56 Vitest tests in 12 files (about 16 s locally, with real renders):

- **Unit:** timeline math (beats, frames, cuts), color and contrast, the brief parser, each guardrail, the critic (every issue code), the planner across every category x format x style x duration combination, audio synthesis and onset detection.
- **Anthropic provider** with a fake client: the request shape (model, structured output, fallbacks), normalization of the draft, and fallback to deterministic on a refusal or a revise error.
- **Agent:** artifacts are written; a planner that never fixes anything stops before render.
- **QA** on synthetic ffmpeg videos: a blank color clip is flagged, a busy test pattern passes, a short clip fails the duration check.
- **MCP:** spawns the real server over stdio, lists the 5 tools, calls `list_templates`, `create_storyboard`, an invalid input (returns `isError`), then `render_video` and `qa_video` at 0.25 scale.
- **Render:** every scene's layout is measured. A storyboard with a deliberately too-wide headline (`MWMWMWMWMW`, the widest glyphs) fails QA with `TEXT_OVERFLOW`, and after one critic revision a second render passes.

CI (`.github/workflows/ci.yml`) runs typecheck, the UI build, the tests with `SKIP_RENDER_TESTS=1` (53 pass, 3 render tests skipped), and `npm run eval -- --no-render`. **Rendering is skipped in CI** because it needs a headless Chrome download and minutes of CPU. Renders are verified locally with `npm test` and `npm run eval`.

### Tested vs not tested

Tested and verified locally:

- All of the above, plus the four example renders checked by eye: frames extracted and inspected for every format and style, then iterated on type sizes, the phone mockup, colors and wrapping until they looked right.
- The web UI end to end in Chromium via Playwright (generate, live progress, every tab), on desktop at 1440 px and mobile at 390 px.

Not tested:

- **The Anthropic planner against the real API.** It is only tested with a mocked client, and no paid calls were made while building this. The request shape follows the SDK documentation, but prompt quality with a live model is unmeasured. Run `npm run eval -- --planner anthropic` with a key to measure it.
- Rendering in CI, on Linux, or on Windows (developed on macOS arm64).
- Browsers other than Chromium for the UI.
- Load: the HTTP server renders one job at a time in a single process.

## Limits

- **The copy comes from a bank.** The deterministic planner picks from about 11 hand-written category sets. It reads the brief well but does not invent new lines; an LLM planner is the way to get original copy.
- **Visuals are typographic and illustrative.** That means app mockups, charts, shapes and gradients. There are no photos, logos or footage, and brand assets cannot be uploaded yet.
- **Overflow is measured at one frame per scene** (when the text settles), not on every frame. Text that only overflows mid-animation would be missed.
- **The audio check proves sync, not taste.** The music is a simple synthesized loop; it is in time, but it is not a composed track.
- **Fonts come from Google Fonts at render time** through `@remotion/google-fonts`, so rendering needs network access the first time.
- **Remotion license.** Remotion is free for individuals and small teams, but companies above a size threshold need a company license. Check remotion.dev/license before using it commercially.

## What I would change for production

- **Rendering on a queue with workers** (Remotion Lambda or containers), with idempotent job ids, retries and a cancel API. The local server uses a single in-process queue.
- **A vision check on top of the deterministic QA.** For example, send the contact sheet to a model and ask "is anything cropped, ugly or off-brand?", traced as another step. Its verdict would be advisory, and the measured checks would stay the gate.
- **Overflow on every frame**, or at least at entry, settle and exit, by streaming probe logs from more frames.
- **Brand kits**: uploaded logos, fonts and palettes, with contrast repair that respects brand colors instead of moving them.
- **Human review in the loop.** The UI already shows every revision, so the next step is approve or request changes per scene, with the feedback fed to `revise()`.
- **Auth, quotas and storage**: runs on object storage with signed URLs instead of a local folder, and per-user rate limits on renders.
- **Prompt and planner evals with a live model**, tracked over time, with a judge for copy quality next to the deterministic scores.

## Project structure

```
src/
  core/        schema, formats, timeline, layout model, color, guardrails, critic, trace
  providers/   planner interface, deterministic planner + copy bank, Anthropic planner
  agent/       agent loop, report and trace viewer
  video/       Remotion composition: scenes, visuals, motion, fonts
  render/      bundling, renderMedia, stills, ffmpeg helpers
  audio/       music synthesis, WAV encoding, onset detection
  qa/          post-render checks and contact sheets
  mcp/         MCP server (stdio)
  server/      HTTP API + SSE + Vite middleware for the UI
  service.ts   shared operations used by MCP and HTTP
  cli.ts
web/           Vite + React UI
evals/         eval briefs, runner, results
tests/         Vitest suites
examples/      rendered MP4s with storyboard, trace, QA and contact sheet
docs/          screenshots and media for this README
scripts/       Playwright screenshot script
```

## License

MIT
