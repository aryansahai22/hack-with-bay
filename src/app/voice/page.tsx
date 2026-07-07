import { VoiceGraphPanel } from "@/components/VoiceGraphPanel";

export default function VoicePage() {
  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Voice to graph</p>
          <h1>Turn meeting speech into Neo4j JSON</h1>
          <p className="subtle">
            Paste a Granola-style transcript, extract people, tasks, blockers, and relationships,
            then return graph JSON for the live visual layer.
          </p>
        </div>
      </header>
      <VoiceGraphPanel />
    </div>
  );
}
