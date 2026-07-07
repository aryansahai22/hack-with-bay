"use client";

import { useState } from "react";
import { FileJson, Send } from "lucide-react";
import type { VoiceGraphResponse } from "@/lib/voice/types";

const SAMPLE_TRANSCRIPT = `Aryan: I finished the Slack ingestion path but Gmail auth is blocked on the Composio project key.
Kiro: I am wiring Cognee memory and Neo4j graph persistence for the personal brain.
Jax: I can take Neo4j-shaped JSON and animate the live graph UI.
Aryan: The main blocker is getting clean RocketRide JSON back from transcript chunks.
Kiro: The voice graph should stay separate from the Slack Gmail Drive context layer.`;

export function VoiceGraphPanel() {
  const [title, setTitle] = useState("Demo voice graph meeting");
  const [transcript, setTranscript] = useState(SAMPLE_TRANSCRIPT);
  const [graph, setGraph] = useState<VoiceGraphResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function extract(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);

    const response = await fetch("/api/voice/graph", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title, source: "granola_export", transcript }),
    });

    setLoading(false);
    if (!response.ok) {
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      setError(payload.error ?? "Voice graph extraction failed.");
      return;
    }

    setGraph((await response.json()) as VoiceGraphResponse);
  }

  return (
    <div className="stack">
      {error ? <div className="notice">{error}</div> : null}
      <form className="card stack" onSubmit={extract}>
        <div>
          <p className="eyebrow">Granola export adapter</p>
          <h2>Transcript input</h2>
        </div>
        <input className="input" value={title} onChange={(event) => setTitle(event.target.value)} />
        <textarea
          className="textarea transcript-area"
          value={transcript}
          onChange={(event) => setTranscript(event.target.value)}
        />
        <button className="button" disabled={loading}>
          <Send size={18} />
          {loading ? "Extracting" : "Extract Graph JSON"}
        </button>
      </form>

      {graph ? (
        <section className="card stack">
          <div className="connector-top">
            <div>
              <p className="eyebrow">Neo4j JSON</p>
              <h2>{graph.nodes.length} nodes, {graph.relationships.length} relationships</h2>
            </div>
            <FileJson size={22} color="var(--green)" />
          </div>
          <div className="graph-list">
            <span className={`graph-chip ${graph.persistence.butterbase ? "chip-active" : ""}`}>
              Butterbase {graph.persistence.butterbase ? "stored" : "not stored"}
            </span>
            <span className={`graph-chip ${graph.persistence.neo4j ? "chip-active" : ""}`}>
              Neo4j {graph.persistence.neo4j ? "stored" : "not stored"}
            </span>
            <span className="graph-chip">Extractor: {graph.extraction.provider}</span>
          </div>
          <pre className="code-block">{JSON.stringify(graph, null, 2)}</pre>
        </section>
      ) : null}
    </div>
  );
}
