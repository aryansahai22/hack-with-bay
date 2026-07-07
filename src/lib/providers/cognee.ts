import type { ContextItem, CogneeHealth, GraphPath, Source } from "@/lib/types";
import type { PipelineResult } from "@/lib/providers/rocketride";
import { env } from "@/lib/env";
import { stableId } from "@/lib/ids";

const DEFAULT_HEALTH_TIMEOUT_MS = 2500;
const DEFAULT_RECALL_TIMEOUT_MS = 45000;
const DEFAULT_REMEMBER_TIMEOUT_MS = 120000;

interface BridgeSource {
  title?: string;
  source?: Source;
  sourceUrl?: string | null;
  snippet?: string;
  score?: number | null;
}

interface BridgeRecallResponse {
  ok?: boolean;
  answer?: string;
  text?: string;
  dataset?: string;
  sessionId?: string;
  sources?: BridgeSource[];
  graphContext?: GraphPath[];
  raw?: unknown;
}

interface BridgeRememberResponse {
  ok?: boolean;
  dataset?: string;
  sessionId?: string;
  result?: unknown;
}

export interface CogneeRecallResult {
  answer: string;
  dataset: string;
  sessionId: string;
  sources: BridgeSource[];
  graphPaths: GraphPath[];
  raw?: unknown;
}

export function cogneeDatasetForUser(userId: string): string {
  return `brain_${safeCogneeId(userId)}`;
}

export function cogneeSessionForUser(userId: string): string {
  return `session_${safeCogneeId(userId)}`;
}

export async function getCogneeHealth(): Promise<CogneeHealth> {
  const endpoint = cogneeEndpoint();
  const checked_at = new Date().toISOString();

  if (!endpoint) {
    return {
      configured: false,
      available: false,
      status: "not_configured",
      message: "Set COGNEE_API_URL to enable Cognee memory.",
      checked_at,
    };
  }

  try {
    const response = await fetchWithTimeout(`${endpoint}/health`, {
      method: "GET",
      headers: authHeaders(),
      cache: "no-store",
    }, DEFAULT_HEALTH_TIMEOUT_MS);
    const payload = await readJson<Record<string, unknown>>(response);
    const available = response.ok && payload.ok !== false;

    return {
      configured: true,
      available,
      status: available ? "available" : "unavailable",
      message: stringValue(payload.message) ?? (available ? "Cognee bridge is ready." : "Cognee bridge is unavailable."),
      endpoint,
      ownerId: stringValue(payload.ownerId) ?? null,
      checked_at,
    };
  } catch (error) {
    return {
      configured: true,
      available: false,
      status: "unavailable",
      message: error instanceof Error ? error.message : "Cognee bridge is unavailable.",
      endpoint,
      checked_at,
    };
  }
}

export async function rememberInCognee(input: {
  userId: string;
  contextItem: ContextItem;
  extraction: PipelineResult;
}): Promise<BridgeRememberResponse | null> {
  if (!cogneeEndpoint()) return null;

  return cogneePost<BridgeRememberResponse>(
    "/remember",
    {
      userId: input.userId,
      dataset: cogneeDatasetForUser(input.userId),
      sessionId: cogneeSessionForUser(input.userId),
      contextItem: input.contextItem,
      extraction: input.extraction,
      text: input.contextItem.raw_text,
      metadata: {
        user_id: input.userId,
        source: input.contextItem.source,
        source_id: input.contextItem.source_id,
        source_url: input.contextItem.source_url,
        title: input.contextItem.title,
        author: input.contextItem.author,
        timestamp: input.contextItem.created_at_source,
        ingestion_run_id: input.contextItem.ingestion_run_id,
        summary: input.extraction.summary,
      },
    },
    DEFAULT_REMEMBER_TIMEOUT_MS,
  );
}

export async function recallFromCognee(userId: string, question: string): Promise<CogneeRecallResult | null> {
  if (!cogneeEndpoint()) return null;

  try {
    const payload = await cogneePost<BridgeRecallResponse>(
      "/recall",
      {
        userId,
        dataset: cogneeDatasetForUser(userId),
        sessionId: cogneeSessionForUser(userId),
        query: question,
        topK: 5,
      },
      DEFAULT_RECALL_TIMEOUT_MS,
    );
    const answer = payload.answer ?? payload.text;
    if (!answer) return null;

    return {
      answer,
      dataset: payload.dataset ?? cogneeDatasetForUser(userId),
      sessionId: payload.sessionId ?? cogneeSessionForUser(userId),
      sources: payload.sources ?? [],
      graphPaths: payload.graphContext ?? [],
      raw: payload.raw,
    };
  } catch {
    return null;
  }
}

export async function rememberBrainAnswerInCognee(input: {
  userId: string;
  question: string;
  answer: string;
  context?: string;
}): Promise<void> {
  if (!cogneeEndpoint()) return;

  await cogneePost(
    "/remember-entry",
    {
      userId: input.userId,
      dataset: cogneeDatasetForUser(input.userId),
      sessionId: cogneeSessionForUser(input.userId),
      entry: {
        type: "qa",
        question: input.question,
        answer: input.answer,
        context: input.context,
      },
    },
    DEFAULT_REMEMBER_TIMEOUT_MS,
  );
}

function cogneeEndpoint(): string | undefined {
  const endpoint = env("COGNEE_API_URL");
  return endpoint?.replace(/\/$/, "");
}

async function cogneePost<T>(path: string, body: unknown, timeoutMs: number): Promise<T> {
  const endpoint = cogneeEndpoint();
  if (!endpoint) throw new Error("COGNEE_API_URL is not configured.");

  const response = await fetchWithTimeout(`${endpoint}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...authHeaders(),
    },
    body: JSON.stringify(body),
    cache: "no-store",
  }, timeoutMs);

  const payload = await readJson<T>(response);
  if (!response.ok) {
    const message =
      typeof payload === "object" && payload && "error" in payload && typeof payload.error === "string"
        ? payload.error
        : `Cognee bridge failed: ${response.status}`;
    throw new Error(message);
  }

  return payload;
}

function authHeaders(): Record<string, string> {
  const apiKey = env("COGNEE_API_KEY");
  return apiKey ? { authorization: `Bearer ${apiKey}` } : {};
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function readJson<T>(response: Response): Promise<T> {
  const text = await response.text();
  if (!text) return {} as T;
  return JSON.parse(text) as T;
}

function safeCogneeId(value: string): string {
  const safe = value
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80);
  return safe || stableId(value);
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}
