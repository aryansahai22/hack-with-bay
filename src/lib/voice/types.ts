export interface VoiceGraphRequest {
  title?: string;
  source?: string;
  transcript: string;
  userId?: string;
}

export interface VoiceExtraction {
  people: string[];
  features: string[];
  tasks: string[];
  blockers: string[];
  relationships: Array<{
    from: string;
    type: string;
    to: string;
    confidence?: number;
  }>;
  provider: "rocketride" | "openai" | "local";
}

export interface VoiceBeat {
  id: string;
  idx: number;
  speaker: string | null;
  text: string;
  properties: Record<string, unknown>;
}

export interface VoiceGraphNode {
  id: string;
  labels: string[];
  properties: Record<string, unknown>;
}

export interface VoiceGraphRelationship {
  id: string;
  type: string;
  startNodeId: string;
  endNodeId: string;
  properties: Record<string, unknown>;
}

export interface PersistenceTargetResult {
  attempted: boolean;
  ok: boolean;
  error?: string;
}

export interface VoiceGraphResponse {
  meetingId: string;
  title: string;
  source: string;
  transcriptHash: string;
  beats: VoiceBeat[];
  nodes: VoiceGraphNode[];
  relationships: VoiceGraphRelationship[];
  extraction: {
    provider: VoiceExtraction["provider"];
    raw: Omit<VoiceExtraction, "provider">;
  };
  persistence: {
    butterbase: boolean;
    neo4j: boolean;
    details: {
      butterbase: PersistenceTargetResult;
      neo4j: PersistenceTargetResult;
    };
  };
}
