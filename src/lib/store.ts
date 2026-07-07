import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import type {
  AppState,
  BrainEvent,
  ConnectedAccount,
  ContextItem,
  DaytonaVerificationEvidence,
  DaytonaVerificationStats,
  DaytonaVerificationStatus,
  IngestionRun,
  NormalizedContextItem,
  Profile,
  Source,
  Subscription,
  Toolkit,
} from "@/lib/types";
import { id, stableId } from "@/lib/ids";

const STORE_PATH = path.join(process.cwd(), "data", "local-butterbase.json");

const emptyState = (): AppState => ({
  profiles: [],
  subscriptions: [],
  connected_accounts: [],
  ingestion_runs: [],
  context_items: [],
  brain_events: [],
});

async function readState(): Promise<AppState> {
  try {
    const raw = await readFile(STORE_PATH, "utf8");
    return { ...emptyState(), ...JSON.parse(raw) } as AppState;
  } catch {
    return emptyState();
  }
}

async function writeState(state: AppState): Promise<void> {
  await mkdir(path.dirname(STORE_PATH), { recursive: true });
  await writeFile(STORE_PATH, `${JSON.stringify(state, null, 2)}\n`);
}

async function mutate<T>(fn: (state: AppState) => T | Promise<T>): Promise<T> {
  const state = await readState();
  const result = await fn(state);
  await writeState(state);
  return result;
}

export async function ensureProfile(email: string, displayName?: string): Promise<Profile> {
  return mutate((state) => {
    const normalizedEmail = email.toLowerCase().trim();
    const existing = state.profiles.find((profile) => profile.email === normalizedEmail);
    if (existing) return existing;

    const profile: Profile = {
      id: `user_${stableId(normalizedEmail)}`,
      email: normalizedEmail,
      display_name: displayName || normalizedEmail.split("@")[0] || "Demo User",
      created_at: new Date().toISOString(),
    };
    state.profiles.push(profile);
    state.subscriptions.push({
      user_id: profile.id,
      status: "inactive",
      provider_customer_id: null,
      plan: "demo",
      created_at: new Date().toISOString(),
    });
    return profile;
  });
}

export async function getProfile(userId: string): Promise<Profile | null> {
  const state = await readState();
  return state.profiles.find((profile) => profile.id === userId) ?? null;
}

export async function activateSubscription(userId: string): Promise<Subscription> {
  return mutate((state) => {
    const existing = state.subscriptions.find((subscription) => subscription.user_id === userId);
    if (existing) {
      existing.status = "active";
      existing.plan = "team";
      existing.provider_customer_id = existing.provider_customer_id || `butterbase_demo_${userId}`;
      return existing;
    }

    const subscription: Subscription = {
      user_id: userId,
      status: "active",
      provider_customer_id: `butterbase_demo_${userId}`,
      plan: "team",
      created_at: new Date().toISOString(),
    };
    state.subscriptions.push(subscription);
    return subscription;
  });
}

export async function getSubscription(userId: string): Promise<Subscription | null> {
  const state = await readState();
  return state.subscriptions.find((subscription) => subscription.user_id === userId) ?? null;
}

export async function upsertConnectedAccount(input: {
  userId: string;
  toolkit: Toolkit;
  composioAccountId?: string | null;
  alias?: string | null;
  status: ConnectedAccount["status"];
  metadata?: Record<string, unknown>;
}): Promise<ConnectedAccount> {
  return mutate((state) => {
    const now = new Date().toISOString();
    const existing = state.connected_accounts.find(
      (account) => account.user_id === input.userId && account.toolkit === input.toolkit,
    );

    if (existing) {
      existing.composio_account_id = input.composioAccountId ?? existing.composio_account_id;
      existing.alias = input.alias ?? existing.alias;
      existing.status = input.status;
      existing.metadata_json = { ...existing.metadata_json, ...(input.metadata ?? {}) };
      existing.updated_at = now;
      return existing;
    }

    const account: ConnectedAccount = {
      id: id("ca"),
      user_id: input.userId,
      toolkit: input.toolkit,
      composio_account_id: input.composioAccountId ?? null,
      alias: input.alias ?? null,
      status: input.status,
      metadata_json: input.metadata ?? {},
      created_at: now,
      updated_at: now,
    };
    state.connected_accounts.push(account);
    return account;
  });
}

export async function listConnectedAccounts(userId: string): Promise<ConnectedAccount[]> {
  const state = await readState();
  return state.connected_accounts.filter((account) => account.user_id === userId);
}

export async function createIngestionRun(userId: string): Promise<IngestionRun> {
  return mutate((state) => {
    const run: IngestionRun = {
      id: id("run"),
      user_id: userId,
      status: "running",
      started_at: new Date().toISOString(),
      finished_at: null,
      error: null,
      counts: { slack: 0, gmail: 0, googledrive: 0 },
    };
    state.ingestion_runs.push(run);
    return run;
  });
}

export async function finishIngestionRun(
  runId: string,
  status: "completed" | "failed",
  counts: Record<Source, number>,
  error?: string,
): Promise<void> {
  await mutate((state) => {
    const run = state.ingestion_runs.find((item) => item.id === runId);
    if (!run) return;
    run.status = status;
    run.counts = counts;
    run.error = error ?? null;
    run.finished_at = new Date().toISOString();
  });
}

export async function latestIngestionRun(userId: string): Promise<IngestionRun | null> {
  const state = await readState();
  return state.ingestion_runs
    .filter((run) => run.user_id === userId)
    .sort((a, b) => b.started_at.localeCompare(a.started_at))[0] ?? null;
}

export async function upsertContextItem(
  item: NormalizedContextItem,
  ingestionRunId: string,
): Promise<ContextItem> {
  return mutate((state) => {
    const now = new Date().toISOString();
    const existing = state.context_items.find(
      (stored) =>
        stored.user_id === item.userId &&
        stored.source === item.source &&
        stored.source_id === item.sourceId,
    );

    if (existing) {
      existing.source_url = item.sourceUrl ?? existing.source_url;
      existing.title = item.title;
      existing.author = item.author ?? existing.author;
      existing.created_at_source = item.timestamp ?? existing.created_at_source;
      existing.raw_text = item.rawText;
      existing.summary = item.summary ?? existing.summary;
      existing.metadata_json = { ...existing.metadata_json, ...(item.metadata ?? {}) };
      existing.ingestion_run_id = ingestionRunId;
      existing.updated_at = now;
      return existing;
    }

    const stored: ContextItem = {
      id: `ctx_${stableId(item.userId, item.source, item.sourceId)}`,
      user_id: item.userId,
      source: item.source,
      source_id: item.sourceId,
      source_url: item.sourceUrl ?? null,
      title: item.title,
      author: item.author ?? null,
      created_at_source: item.timestamp ?? null,
      raw_text: item.rawText,
      summary: item.summary ?? null,
      metadata_json: item.metadata ?? {},
      ingestion_run_id: ingestionRunId,
      created_at: now,
      updated_at: now,
    };
    state.context_items.push(stored);
    return stored;
  });
}

export async function updateContextSummary(contextItemId: string, summary: string): Promise<void> {
  await mutate((state) => {
    const item = state.context_items.find((contextItem) => contextItem.id === contextItemId);
    if (item) {
      item.summary = summary;
      item.updated_at = new Date().toISOString();
    }
  });
}

export async function updateContextMetadata(
  contextItemId: string,
  metadata: Record<string, unknown>,
): Promise<ContextItem | null> {
  return mutate((state) => {
    const item = state.context_items.find((contextItem) => contextItem.id === contextItemId);
    if (!item) return null;
    item.metadata_json = { ...item.metadata_json, ...metadata };
    item.updated_at = new Date().toISOString();
    return item;
  });
}

export async function listContextItems(userId: string): Promise<ContextItem[]> {
  const state = await readState();
  return state.context_items
    .filter((item) => item.user_id === userId)
    .sort((a, b) => (b.created_at_source ?? b.created_at).localeCompare(a.created_at_source ?? a.created_at));
}

export async function countContextItemsBySource(userId: string): Promise<Record<Source, number>> {
  const items = await listContextItems(userId);
  return items.reduce<Record<Source, number>>(
    (counts, item) => {
      counts[item.source] += 1;
      return counts;
    },
    { slack: 0, gmail: 0, googledrive: 0 },
  );
}

export async function daytonaVerificationStats(userId: string): Promise<DaytonaVerificationStats> {
  const items = await listContextItems(userId);
  const evidence = items
    .map((item) => daytonaEvidenceFromMetadata(item.metadata_json.daytona_verification))
    .filter((item): item is DaytonaVerificationEvidence => Boolean(item));

  const counts: Record<DaytonaVerificationStatus, number> = {
    completed: 0,
    failed: 0,
    skipped: 0,
  };

  for (const item of evidence) {
    counts[item.status] += 1;
  }

  return {
    counts,
    latest: evidence.sort((a, b) => b.checked_at.localeCompare(a.checked_at))[0] ?? null,
  };
}

export async function createBrainEvent(input: Omit<BrainEvent, "id" | "created_at">): Promise<BrainEvent> {
  return mutate((state) => {
    const event: BrainEvent = {
      ...input,
      id: id("brain"),
      created_at: new Date().toISOString(),
    };
    state.brain_events.push(event);
    return event;
  });
}

export async function latestBrainEvents(userId: string, limit = 20): Promise<BrainEvent[]> {
  const state = await readState();
  return state.brain_events
    .filter((event) => event.user_id === userId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, limit);
}

function daytonaEvidenceFromMetadata(value: unknown): DaytonaVerificationEvidence | null {
  if (!value || typeof value !== "object") return null;
  const evidence = value as Partial<DaytonaVerificationEvidence>;
  if (!evidence.status || !["completed", "failed", "skipped"].includes(evidence.status)) return null;
  if (typeof evidence.checked_at !== "string") return null;

  return {
    status: evidence.status,
    checked_at: evidence.checked_at,
    summary: typeof evidence.summary === "string" ? evidence.summary : "",
    stdout: typeof evidence.stdout === "string" ? evidence.stdout : null,
    error: typeof evidence.error === "string" ? evidence.error : null,
    sandbox_id: typeof evidence.sandbox_id === "string" ? evidence.sandbox_id : null,
    duration_ms: typeof evidence.duration_ms === "number" ? evidence.duration_ms : undefined,
    checks: Array.isArray(evidence.checks) ? evidence.checks : undefined,
  };
}
