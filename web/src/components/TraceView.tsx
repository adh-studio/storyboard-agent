import type { TraceStep } from "../api";

export function TraceView({ steps, runId }: { steps: TraceStep[]; runId?: string }) {
  const total = steps.reduce((a, s) => a + s.durationMs, 0);
  return (
    <div className="trace">
      <div className="trace-head">
        <span>
          {steps.length} steps, {(total / 1000).toFixed(1)}s
        </span>
        {runId && (
          <span className="links">
            <a className="link" href={`/runs/${runId}/trace.json`} target="_blank" rel="noreferrer">
              trace.json
            </a>
            <a className="link" href={`/runs/${runId}/trace.html`} target="_blank" rel="noreferrer">
              standalone viewer
            </a>
          </span>
        )}
      </div>
      <ol className="trace-list">
        {steps.map((s) => (
          <li key={s.index} className={`trace-step ${s.status}`}>
            <span className="trace-dot" />
            <div className="card trace-card">
              <div className="trace-row">
                <span className="trace-kind">{s.kind}</span>
                <span className="muted">iteration {s.iteration}</span>
                <span className={`pill ${s.status === "ok" ? "ok" : s.status === "fail" ? "warn" : "bad"}`}>{s.status}</span>
                <span className="mono muted right">{s.durationMs < 1000 ? `${s.durationMs} ms` : `${(s.durationMs / 1000).toFixed(1)} s`}</span>
              </div>
              <div className="trace-summary">{s.summary}</div>
              {s.data !== undefined && (
                <details>
                  <summary>data</summary>
                  <pre>{JSON.stringify(s.data, null, 2).slice(0, 20000)}</pre>
                </details>
              )}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
