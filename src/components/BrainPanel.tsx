"use client";

import { useEffect, useState } from "react";
import { BrainCircuit, CircleAlert, CircleCheck, Play, Send, Sparkles } from "lucide-react";
import type {
  AskResponse,
  BrainEvent,
  CogneeHealth,
  ConnectedAccount,
  DaytonaHealth,
  DaytonaVerificationStats,
  IngestionRun,
  Source,
} from "@/lib/types";

interface StatusPayload {
  connectedAccounts: ConnectedAccount[];
  latestRun: IngestionRun | null;
  counts: Record<Source, number>;
  brainEvents: BrainEvent[];
  cognee: CogneeHealth;
  daytona: DaytonaHealth;
  daytonaVerification: DaytonaVerificationStats;
}

export function BrainPanel({ initialStatus }: { initialStatus: StatusPayload }) {
  const [status, setStatus] = useState(initialStatus);
  const [ingesting, setIngesting] = useState(false);
  const [question, setQuestion] = useState("What does my company know about Aven?");
  const [answer, setAnswer] = useState<AskResponse | null>(null);
  const [loadingAnswer, setLoadingAnswer] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function refreshStatus() {
    const response = await fetch("/api/ingest/status", { cache: "no-store" });
    if (response.ok) {
      setStatus((await response.json()) as StatusPayload);
    }
  }

  useEffect(() => {
    const timer = window.setInterval(refreshStatus, 8000);
    return () => window.clearInterval(timer);
  }, []);

  async function runIngestion() {
    setIngesting(true);
    setError(null);
    const response = await fetch("/api/ingest/run", { method: "POST" });
    setIngesting(false);
    if (!response.ok) {
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      setError(payload.error ?? "Ingestion failed");
      return;
    }
    await refreshStatus();
  }

  async function ask(event: React.FormEvent) {
    event.preventDefault();
    setLoadingAnswer(true);
    setError(null);
    const response = await fetch("/api/brain/ask", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ question }),
    });
    setLoadingAnswer(false);
    if (!response.ok) {
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      setError(payload.error ?? "Brain query failed");
      return;
    }
    setAnswer((await response.json()) as AskResponse);
  }

  return (
    <div className="stack">
      <section className="metrics">
        <div className="metric">
          <strong>{status.connectedAccounts.filter((account) => account.status === "active").length}</strong>
          <span>active connectors</span>
        </div>
        <div className="metric">
          <strong>{status.counts.slack}</strong>
          <span>Slack items</span>
        </div>
        <div className="metric">
          <strong>{status.counts.gmail}</strong>
          <span>Gmail items</span>
        </div>
        <div className="metric">
          <strong>{status.counts.googledrive}</strong>
          <span>Drive items</span>
        </div>
        <div className="metric">
          <strong className={status.cognee.available ? "metric-state active" : "metric-state failed"}>
            {status.cognee.available ? "online" : status.cognee.configured ? "offline" : "off"}
          </strong>
          <span>Cognee memory</span>
        </div>
        <div className="metric">
          <strong className={status.daytona.available ? "metric-state active" : "metric-state failed"}>
            {status.daytona.available ? "ready" : status.daytona.enabled ? "off" : "skip"}
          </strong>
          <span>Daytona sandbox</span>
        </div>
      </section>

      {error ? <div className="notice">{error}</div> : null}

      <section className="grid grid-2">
        <div className="card stack">
          <div>
            <p className="eyebrow">Pipeline</p>
            <h2>Build the personal brain</h2>
            <p className="subtle">
              Pull context into Butterbase, send normalized context through RocketRide, remember it in
              Cognee, and upsert relationship paths in Neo4j.
            </p>
          </div>
          <button className="button" disabled={ingesting} onClick={runIngestion}>
            <Play size={18} />
            {ingesting ? "Building brain" : "Build Brain"}
          </button>
          <div className="subtle">
            Latest run: {status.latestRun?.status ?? "none"}
            {status.latestRun?.finished_at ? ` at ${new Date(status.latestRun.finished_at).toLocaleTimeString()}` : ""}
          </div>
          <div className={`status ${status.cognee.available ? "active" : status.cognee.configured ? "failed" : ""}`}>
            {status.cognee.available ? <CircleCheck size={14} /> : <CircleAlert size={14} />}
            Cognee: {status.cognee.message}
          </div>
          <div
            className={`status ${
              status.daytona.available ? "active" : status.daytona.status === "not_configured" ? "failed" : ""
            }`}
          >
            {status.daytona.available ? <CircleCheck size={14} /> : <CircleAlert size={14} />}
            Daytona: {status.daytona.message}
          </div>
          <div className="subtle">{daytonaVerificationLabel(status.daytonaVerification)}</div>
        </div>

        <form className="card stack" onSubmit={ask}>
          <div>
            <p className="eyebrow">Cognee + Neo4j recall</p>
            <h2>Ask the brain</h2>
          </div>
          <textarea className="textarea" value={question} onChange={(event) => setQuestion(event.target.value)} />
          <button className="button secondary" disabled={loadingAnswer}>
            <Send size={18} />
            {loadingAnswer ? "Thinking" : "Ask"}
          </button>
        </form>
      </section>

      {answer ? (
        <section className="grid grid-2">
          <div className="card stack">
            <div className="connector-top">
              <h2>Answer</h2>
              <Sparkles size={20} color="var(--green)" />
            </div>
            <p className="result">{answer.answer}</p>
            <div className={`status ${answer.memory.provider === "cognee" ? "active" : ""}`}>
              {answer.memory.provider === "cognee" ? <CircleCheck size={14} /> : <CircleAlert size={14} />}
              Memory: {answer.memory.provider === "cognee" ? `Cognee ${answer.memory.dataset}` : "local fallback"}
            </div>
          </div>
          <div className="card stack">
            <div className="connector-top">
              <h2>Graph paths</h2>
              <BrainCircuit size={20} color="var(--blue)" />
            </div>
            <div className="graph-list">
              {answer.graphPaths.length > 0 ? (
                answer.graphPaths.map((path, index) => (
                  <span className="graph-chip" key={`${path.label}-${index}`}>
                    {path.label}
                  </span>
                ))
              ) : (
                <p className="subtle">No graph paths found yet.</p>
              )}
            </div>
          </div>
          <div className="card stack">
            <h2>Sources</h2>
            <div className="source-list">
              {answer.sources.map((source, index) => (
                <div className="source-item" key={`${source.title}-${index}`}>
                  <strong>{source.title}</strong>
                  <span>
                    {source.source} · {source.snippet}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}

function daytonaVerificationLabel(stats: DaytonaVerificationStats): string {
  const latest = stats.latest;
  const total = stats.counts.completed + stats.counts.failed + stats.counts.skipped;
  if (!latest || total === 0) return "Latest Daytona verification: none";

  return [
    `Latest Daytona verification: ${latest.status}`,
    `${stats.counts.completed} completed`,
    `${stats.counts.failed} failed`,
    `${stats.counts.skipped} skipped`,
  ].join(" · ");
}
