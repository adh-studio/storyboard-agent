import { useCallback, useEffect, useRef, useState } from "react";
import { api, type RunData, type RunEvent, type RunRequest, type TraceStep } from "./api";
import { BriefForm, type FormState } from "./components/BriefForm";
import { Checks } from "./components/Checks";
import { Preview } from "./components/Preview";
import { ShotList } from "./components/ShotList";
import { TraceView } from "./components/TraceView";

type Tab = "preview" | "shots" | "checks" | "trace";
type Status = "idle" | "planning" | "running" | "done" | "error";

export interface Progress {
  stage: string;
  progress: number;
}

const TABS: { id: Tab; label: string }[] = [
  { id: "preview", label: "Preview" },
  { id: "shots", label: "Shot list" },
  { id: "checks", label: "Guardrails & QA" },
  { id: "trace", label: "Trace" },
];

function toRequest(f: FormState): RunRequest {
  return {
    brief: f.brief,
    format: f.format === "auto" ? undefined : f.format,
    style: f.style === "auto" ? undefined : f.style,
    durationSec: f.durationSec ?? undefined,
    audio: f.audio,
    scale: f.scale,
  };
}

export function App() {
  const [planner, setPlanner] = useState<string>("");
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string>();
  const [run, setRun] = useState<RunData>();
  const [steps, setSteps] = useState<TraceStep[]>([]);
  const [progress, setProgress] = useState<Progress>();
  const [tab, setTab] = useState<Tab>("preview");
  const [history, setHistory] = useState<{ runId: string; hasVideo: boolean; headline?: string }[]>([]);
  const stopRef = useRef<() => void>(undefined);

  const refreshHistory = useCallback(() => {
    api.runs().then(setHistory).catch(() => undefined);
  }, []);

  useEffect(() => {
    api.health().then((h) => setPlanner(h.model ? `Claude (${h.model})` : "Deterministic templates")).catch(() => setPlanner("offline"));
    refreshHistory();
    const fromUrl = new URLSearchParams(location.search).get("run");
    if (fromUrl) void openRun(fromUrl);
    return () => stopRef.current?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function openRun(runId: string) {
    stopRef.current?.();
    setError(undefined);
    try {
      const data = await api.run(runId);
      setRun(data);
      setSteps(data.trace?.steps ?? []);
      setProgress(undefined);
      setStatus(data.running ? "running" : "done");
      window.history.replaceState(null, "", `?run=${runId}`);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function plan(f: FormState) {
    stopRef.current?.();
    setStatus("planning");
    setError(undefined);
    setProgress(undefined);
    try {
      const data = await api.plan(toRequest(f));
      setRun(data);
      setSteps(data.trace?.steps ?? []);
      setStatus("done");
      setTab("shots");
      window.history.replaceState(null, "", `?run=${data.runId}`);
      refreshHistory();
    } catch (e) {
      setStatus("error");
      setError((e as Error).message);
    }
  }

  async function generate(f: FormState) {
    stopRef.current?.();
    setStatus("running");
    setError(undefined);
    setSteps([]);
    setProgress({ stage: "queued", progress: 0 });
    setTab("preview");
    try {
      const { runId } = await api.start(toRequest(f));
      setRun({ runId });
      window.history.replaceState(null, "", `?run=${runId}`);
      stopRef.current = api.events(runId, (e: RunEvent) => {
        if (e.type === "step") setSteps((s) => [...s, e.step]);
        else if (e.type === "storyboard") setRun((r) => ({ ...(r ?? { runId }), storyboard: e.storyboard }));
        else if (e.type === "progress") setProgress({ stage: e.stage, progress: e.progress });
        else if (e.type === "error") {
          setStatus("error");
          setError(e.message);
        } else if (e.type === "end") {
          api.run(runId).then((data) => {
            setRun(data);
            setSteps(data.trace?.steps ?? []);
            setProgress(undefined);
            setStatus((s) => (s === "error" ? s : "done"));
            refreshHistory();
          });
        }
      });
    } catch (e) {
      setStatus("error");
      setError((e as Error).message);
    }
  }

  const busy = status === "planning" || status === "running";
  const sb = run?.storyboard;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <Logo />
          <div>
            <div className="brand-name">Storyboard Agent</div>
            <div className="brand-sub">Brief to rendered, checked video. Fully in code.</div>
          </div>
        </div>
        <div className="planner-badge" title="Set ANTHROPIC_API_KEY to plan with Claude">
          <span className="dot" />
          <span className="label-long">Planner: </span>
          {planner || "..."}
        </div>
      </header>

      <main className="layout">
        <aside className="side">
          <BriefForm busy={busy} onPlan={plan} onGenerate={generate} />
          {history.length > 0 && (
            <section className="card history">
              <h2>Recent runs</h2>
              <ul>
                {history.slice(0, 8).map((h) => (
                  <li key={h.runId}>
                    <button className={`history-item ${run?.runId === h.runId ? "active" : ""}`} onClick={() => openRun(h.runId)}>
                      <span className={`pill ${h.hasVideo ? "ok" : "muted"}`}>{h.hasVideo ? "video" : "plan"}</span>
                      <span className="history-id">{h.runId.slice(5, 16).replace("T", " ").replace(/-(\d\d)$/, ":$1")}</span>
                      <span className="history-headline">{h.headline ?? ""}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>

        <section className="main">
          <nav className="tabs" role="tablist">
            {TABS.map((t) => (
              <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "tab active" : "tab"} onClick={() => setTab(t.id)}>
                {t.label}
                {t.id === "trace" && steps.length > 0 ? <span className="count">{steps.length}</span> : null}
              </button>
            ))}
          </nav>

          {error && <div className="alert">{error}</div>}

          {!sb && status === "idle" && <EmptyState />}
          {!sb && busy && <div className="card loading">Planning the shot list...</div>}

          {sb && tab === "preview" && <Preview storyboard={sb} video={run?.video} progress={progress} running={status === "running"} report={run?.report} />}
          {sb && tab === "shots" && <ShotList storyboard={sb} />}
          {sb && tab === "checks" && <Checks guardrails={run?.guardrails} qa={run?.qa} steps={steps} />}
          {tab === "trace" && steps.length > 0 && <TraceView steps={steps} runId={run?.runId} />}
        </section>
      </main>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="card empty">
      <h2>Describe a video in one sentence.</h2>
      <p>
        The agent plans a shot list, checks it against guardrails (duration, readability, contrast, safe areas, beat sync), renders it with
        Remotion, inspects the MP4 and revises until it passes.
      </p>
      <ol className="pipeline">
        {["Brief", "Shot list", "Guardrails", "Render", "QA", "Revise"].map((s, i) => (
          <li key={s}>
            <span>{String(i + 1).padStart(2, "0")}</span>
            {s}
          </li>
        ))}
      </ol>
    </div>
  );
}

function Logo() {
  return (
    <svg width="34" height="34" viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="8" fill="#1d1c1a" />
      <rect x="7" y="9" width="8" height="14" rx="2" fill="#f6f5f1" />
      <rect x="17" y="9" width="8" height="6" rx="2" fill="#e0a458" />
      <rect x="17" y="17" width="8" height="6" rx="2" fill="#f6f5f1" />
    </svg>
  );
}
