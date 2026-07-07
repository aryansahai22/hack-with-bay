import { env } from "@/lib/env";
import type { PersistenceTargetResult, VoiceGraphResponse } from "@/lib/voice/types";

export async function persistVoiceGraphToButterbase(graph: VoiceGraphResponse): Promise<PersistenceTargetResult> {
  const base = butterbaseBaseUrl();
  const key = env("BUTTERBASE_API_KEY") ?? env("BUTTERBASE_KEY");
  if (!base || !key) {
    return { attempted: false, ok: false, error: "Butterbase runtime API is not configured." };
  }

  try {
    await insertRows(base, key, "voice_meetings", {
      id: graph.meetingId,
      title: graph.title,
      source: graph.source,
      transcript_hash: graph.transcriptHash,
      graph_json: graph,
    });
    if (graph.beats.length > 0) {
      await insertRows(base, key, "voice_beats", graph.beats.map((beat) => ({
        id: beat.id,
        meeting_id: graph.meetingId,
        idx: beat.idx,
        speaker: beat.speaker,
        text: beat.text,
        properties_json: beat.properties,
      })));
    }
    if (graph.nodes.length > 0) {
      await insertRows(base, key, "voice_nodes", graph.nodes.map((node) => ({
        id: node.id,
        meeting_id: graph.meetingId,
        labels_json: node.labels,
        properties_json: node.properties,
      })));
    }
    if (graph.relationships.length > 0) {
      await insertRows(base, key, "voice_relationships", graph.relationships.map((relationship) => ({
        id: relationship.id,
        meeting_id: graph.meetingId,
        type: relationship.type,
        start_node_id: relationship.startNodeId,
        end_node_id: relationship.endNodeId,
        properties_json: relationship.properties,
      })));
    }
    return { attempted: true, ok: true };
  } catch (error) {
    return {
      attempted: true,
      ok: false,
      error: error instanceof Error ? error.message : "Butterbase voice persistence failed.",
    };
  }
}

async function insertRows(base: string, key: string, table: string, rows: unknown): Promise<void> {
  const response = await fetch(`${base.replace(/\/$/, "")}/${table}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
      prefer: "return=minimal",
    },
    body: JSON.stringify(rows),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`${table} insert failed: ${response.status} ${await response.text()}`);
  }
}

function butterbaseBaseUrl(): string | undefined {
  const raw = env("BUTTERBASE_API_URL");
  if (!raw) return undefined;
  const appId = env("BUTTERBASE_APP_ID");
  const base = raw.replace(/\/$/, "");
  if (appId && /\/v1$/.test(base)) return `${base}/${appId}`;
  return base;
}
