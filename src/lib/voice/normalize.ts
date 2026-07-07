import { stableId } from "@/lib/ids";
import type {
  VoiceExtraction,
  VoiceGraphNode,
  VoiceGraphRelationship,
  VoiceGraphRequest,
  VoiceGraphResponse,
} from "@/lib/voice/types";
import { chunkTranscript, transcriptHash } from "@/lib/voice/transcript";

const KIND_LABELS: Record<string, string> = {
  people: "Person",
  features: "Feature",
  tasks: "Task",
  blockers: "Blocker",
  topics: "Topic",
};

export function normalizeVoiceGraph(request: VoiceGraphRequest, extraction: VoiceExtraction): VoiceGraphResponse {
  const source = request.source ?? "granola_export";
  const hash = transcriptHash(request.transcript);
  const title = request.title?.trim() || "Voice graph meeting";
  const meetingId = `voice_meeting_${stableId(title, hash)}`;
  const beats = chunkTranscript({ meetingId, transcript: request.transcript, source, transcriptHash: hash });

  const nodesByName = new Map<string, VoiceGraphNode>();

  for (const person of extraction.people) addNode(nodesByName, person, KIND_LABELS.people, meetingId, source, hash);
  for (const feature of extraction.features) addNode(nodesByName, feature, KIND_LABELS.features, meetingId, source, hash);
  for (const task of extraction.tasks) addNode(nodesByName, task, KIND_LABELS.tasks, meetingId, source, hash);
  for (const blocker of extraction.blockers) addNode(nodesByName, blocker, KIND_LABELS.blockers, meetingId, source, hash);

  const relationships = extraction.relationships.map((relationship) => {
    const from = addNode(nodesByName, relationship.from, KIND_LABELS.topics, meetingId, source, hash);
    const to = addNode(nodesByName, relationship.to, KIND_LABELS.topics, meetingId, source, hash);
    const type = relationshipType(relationship.type);
    return {
      id: `voice_rel_${stableId(meetingId, from.id, type, to.id)}`,
      type,
      startNodeId: from.id,
      endNodeId: to.id,
      properties: {
        meeting_id: meetingId,
        source,
        transcript_hash: hash,
        from: relationship.from,
        to: relationship.to,
        type,
        confidence: relationship.confidence ?? 0.7,
      },
    };
  });

  return {
    meetingId,
    title,
    source,
    transcriptHash: hash,
    beats,
    nodes: [...nodesByName.values()],
    relationships: dedupeRelationships(relationships),
    extraction: {
      provider: extraction.provider,
      raw: {
        people: extraction.people,
        features: extraction.features,
        tasks: extraction.tasks,
        blockers: extraction.blockers,
        relationships: extraction.relationships,
      },
    },
    persistence: {
      butterbase: false,
      neo4j: false,
      details: {
        butterbase: { attempted: false, ok: false },
        neo4j: { attempted: false, ok: false },
      },
    },
  };
}

function addNode(
  nodesByName: Map<string, VoiceGraphNode>,
  name: string,
  label: string,
  meetingId: string,
  source: string,
  hash: string,
): VoiceGraphNode {
  const normalizedName = name.replace(/\s+/g, " ").trim();
  const key = normalizedName.toLowerCase();
  const existing = nodesByName.get(key);
  if (existing) {
    if (!existing.labels.includes(label)) existing.labels.push(label);
    return existing;
  }

  const node: VoiceGraphNode = {
    id: `voice_node_${stableId(meetingId, key)}`,
    labels: ["VoiceEntity", label],
    properties: {
      meeting_id: meetingId,
      source,
      transcript_hash: hash,
      name: normalizedName,
      kind: label.toLowerCase(),
    },
  };
  nodesByName.set(key, node);
  return node;
}

function relationshipType(value: string): string {
  const type = value
    .replace(/([a-z])([A-Z])/g, "$1_$2")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toUpperCase();
  return type || "RELATED_TO";
}

function dedupeRelationships(relationships: VoiceGraphRelationship[]): VoiceGraphRelationship[] {
  const seen = new Set<string>();
  return relationships.filter((relationship) => {
    if (seen.has(relationship.id)) return false;
    seen.add(relationship.id);
    return true;
  });
}
