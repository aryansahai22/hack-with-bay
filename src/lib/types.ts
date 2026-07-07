export type Toolkit = "slack" | "gmail" | "googledrive";

export type IngestionStatus = "idle" | "running" | "completed" | "failed";

export type Source = Toolkit;

export interface Profile {
  id: string;
  email: string;
  display_name: string;
  created_at: string;
}

export interface Subscription {
  user_id: string;
  status: "inactive" | "active";
  provider_customer_id: string | null;
  plan: "demo" | "team";
  created_at: string;
}

export interface ConnectedAccount {
  id: string;
  user_id: string;
  toolkit: Toolkit;
  composio_account_id: string | null;
  alias: string | null;
  status: "not_connected" | "initiated" | "active" | "failed";
  metadata_json: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface IngestionRun {
  id: string;
  user_id: string;
  status: IngestionStatus;
  started_at: string;
  finished_at: string | null;
  error: string | null;
  counts: Record<Source, number>;
}

export interface ContextItem {
  id: string;
  user_id: string;
  source: Source;
  source_id: string;
  source_url: string | null;
  title: string;
  author: string | null;
  created_at_source: string | null;
  raw_text: string;
  summary: string | null;
  metadata_json: Record<string, unknown>;
  ingestion_run_id: string;
  created_at: string;
  updated_at: string;
}

export interface NormalizedContextItem {
  userId: string;
  source: Source;
  sourceId: string;
  sourceUrl?: string | null;
  title: string;
  author?: string | null;
  timestamp?: string | null;
  rawText: string;
  summary?: string | null;
  metadata?: Record<string, unknown>;
}

export interface BrainEvent {
  id: string;
  user_id: string;
  context_item_id: string;
  cognee_status: "pending" | "completed" | "failed";
  neo4j_status: "pending" | "completed" | "failed";
  error: string | null;
  created_at: string;
}

export interface CogneeHealth {
  configured: boolean;
  available: boolean;
  status: "available" | "unavailable" | "not_configured";
  message: string;
  endpoint?: string;
  ownerId?: string | null;
  checked_at: string;
}

export type DaytonaVerificationStatus = "completed" | "failed" | "skipped";

export interface DaytonaVerificationEvidence {
  status: DaytonaVerificationStatus;
  checked_at: string;
  summary: string;
  stdout: string | null;
  error: string | null;
  sandbox_id?: string | null;
  duration_ms?: number;
  checks?: Array<{
    name: string;
    passed: boolean;
    detail: string;
  }>;
}

export interface DaytonaHealth {
  configured: boolean;
  enabled: boolean;
  available: boolean;
  status: "available" | "unavailable" | "disabled" | "not_configured";
  message: string;
  apiUrl?: string;
  target?: string;
  checked_at: string;
}

export interface DaytonaVerificationStats {
  counts: Record<DaytonaVerificationStatus, number>;
  latest: DaytonaVerificationEvidence | null;
}

export interface GraphPath {
  label: string;
  nodes: string[];
  sourceId?: string;
  confidence?: number;
}

export interface AskResponse {
  answer: string;
  memory: {
    provider: "cognee" | "local";
    status: "available" | "fallback";
    dataset?: string;
  };
  sources: Array<{
    title: string;
    source: Source;
    sourceUrl: string | null;
    snippet: string;
  }>;
  graphPaths: GraphPath[];
}

export interface AppState {
  profiles: Profile[];
  subscriptions: Subscription[];
  connected_accounts: ConnectedAccount[];
  ingestion_runs: IngestionRun[];
  context_items: ContextItem[];
  brain_events: BrainEvent[];
}
