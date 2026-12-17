import type { GuardrailReport, QAReport, TraceStep } from "../api";

interface Props {
  guardrails?: GuardrailReport;
  qa?: QAReport;
  steps: TraceStep[];
}

export function Checks({ guardrails, qa, steps }: Props) {
  const firstGuard = steps.find((s) => s.kind === "guardrails");
  const revisions = steps.filter((s) => s.kind === "revise");
  return (
    <div className="checks">
      <section className="card">
        <h2>Guardrails (before render)</h2>
        {guardrails ? (
          <ul className="check-list">
            {guardrails.checks.map((c) => (
              <li key={c.name} className={c.passed ? "ok" : "bad"}>
                <Mark ok={c.passed} /> {c.name}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">Waiting for the planner.</p>
        )}
        {firstGuard && firstGuard.status !== "ok" && (
          <p className="hint">
            First draft: {firstGuard.summary}. Fixed in {revisions.length} revision(s).
          </p>
        )}
      </section>

      <section className="card">
        <h2>QA (on the rendered MP4)</h2>
        {qa ? (
          <>
            <ul className="check-list">
              {qa.checks.map((c) => (
                <li key={c.name} className={c.passed ? "ok" : "bad"}>
                  <Mark ok={c.passed} /> {c.name}
                  <span className="detail">{c.detail}</span>
                </li>
              ))}
            </ul>
            {qa.issues.length > 0 && (
              <ul className="issues">
                {qa.issues.map((i, k) => (
                  <li key={k}>
                    <span className={`pill ${i.severity === "error" ? "bad" : "muted"}`}>{i.code}</span> {i.message}
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <p className="muted">Not rendered yet. Use "Generate video" to render and inspect the MP4.</p>
        )}
      </section>

      {revisions.length > 0 && (
        <section className="card wide">
          <h2>Revisions by the critic</h2>
          <ul className="issues">
            {revisions.flatMap((r) => ((r.data as { changes?: string[] })?.changes ?? []).map((c, k) => <li key={`${r.index}-${k}`}>{c}</li>))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Mark({ ok }: { ok: boolean }) {
  return (
    <span className={`mark ${ok ? "ok" : "bad"}`} aria-label={ok ? "passed" : "failed"}>
      {ok ? "\u2713" : "\u00d7"}
    </span>
  );
}
