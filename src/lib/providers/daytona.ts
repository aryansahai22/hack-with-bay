import { Daytona } from "@daytona/sdk";
import { env } from "@/lib/env";
import type { ContextItem, DaytonaHealth, DaytonaVerificationEvidence } from "@/lib/types";
import type { PipelineResult } from "@/lib/providers/rocketride";

const DEFAULT_AUTO_STOP_MINUTES = 5;
const DEFAULT_CREATE_TIMEOUT_SECS = 60;
const DEFAULT_EXEC_TIMEOUT_SECS = 120;
const MAX_OUTPUT_CHARS = 8000;
const MAX_RAW_TEXT_CHARS = 24000;
const RESULT_MARKER = "__AVEN_DAYTONA_VERIFICATION__";

let client: Daytona | null = null;

interface DaytonaConfig {
  enabled: boolean;
  apiKey?: string;
  apiUrl?: string;
  target?: string;
  autoStopMinutes: number;
  createTimeoutSecs: number;
  execTimeoutSecs: number;
}

interface VerificationReport {
  ok: boolean;
  summary: string;
  checks: DaytonaVerificationEvidence["checks"];
}

export function getDaytonaHealth(): DaytonaHealth {
  const config = daytonaConfig();
  const checked_at = new Date().toISOString();

  if (!config.enabled) {
    return {
      configured: Boolean(config.apiKey),
      enabled: false,
      available: false,
      status: "disabled",
      message: "Daytona verification is disabled.",
      apiUrl: config.apiUrl,
      target: config.target,
      checked_at,
    };
  }

  if (!config.apiKey) {
    return {
      configured: false,
      enabled: true,
      available: false,
      status: "not_configured",
      message: "Set DAYTONA_API_KEY to enable sandbox verification.",
      apiUrl: config.apiUrl,
      target: config.target,
      checked_at,
    };
  }

  return {
    configured: true,
    enabled: true,
    available: true,
    status: "available",
    message: "Daytona verification is configured.",
    apiUrl: config.apiUrl,
    target: config.target,
    checked_at,
  };
}

export async function verifyExtractionInDaytona(input: {
  userId: string;
  contextItem: ContextItem;
  extraction: PipelineResult;
}): Promise<DaytonaVerificationEvidence> {
  const config = daytonaConfig();
  const started = Date.now();

  if (!config.enabled) {
    return skippedEvidence("Daytona verification is disabled.", started);
  }

  if (!config.apiKey) {
    return skippedEvidence("DAYTONA_API_KEY is not configured.", started);
  }

  let sandbox: Awaited<ReturnType<Daytona["create"]>> | null = null;

  try {
    sandbox = await getDaytona(config).create(
      {
        language: "typescript",
        ephemeral: true,
        autoStopInterval: config.autoStopMinutes,
        labels: {
          app: "aven-context-brain",
          user_id: safeLabel(input.userId),
          context_item_id: safeLabel(input.contextItem.id),
        },
      },
      { timeout: config.createTimeoutSecs },
    );

    const response = await sandbox.process.codeRun(
      verificationScript({
        contextItem: {
          id: input.contextItem.id,
          source: input.contextItem.source,
          title: input.contextItem.title,
          rawText: input.contextItem.raw_text.slice(0, MAX_RAW_TEXT_CHARS),
        },
        extraction: input.extraction,
      }),
      undefined,
      config.execTimeoutSecs,
    );
    const stdout = truncate(response.result || response.artifacts?.stdout || "", MAX_OUTPUT_CHARS);
    const parsed = parseVerificationReport(stdout);

    if (response.exitCode !== 0) {
      return failedEvidence({
        started,
        stdout,
        sandboxId: sandbox.id,
        error: `Daytona verifier exited with code ${response.exitCode}.`,
      });
    }

    if (!parsed) {
      return failedEvidence({
        started,
        stdout,
        sandboxId: sandbox.id,
        error: "Daytona verifier did not return a parseable report.",
      });
    }

    return {
      status: parsed.ok ? "completed" : "failed",
      checked_at: new Date().toISOString(),
      summary: parsed.summary,
      stdout,
      error: parsed.ok ? null : parsed.summary,
      sandbox_id: sandbox.id,
      duration_ms: Date.now() - started,
      checks: parsed.checks,
    };
  } catch (error) {
    return failedEvidence({
      started,
      sandboxId: sandbox?.id ?? null,
      stdout: null,
      error: error instanceof Error ? error.message : "Daytona verification failed.",
    });
  } finally {
    if (sandbox) {
      await sandbox.stop(20).catch(() => undefined);
    }
  }
}

function getDaytona(config: DaytonaConfig): Daytona {
  if (!client) {
    client = new Daytona({
      apiKey: config.apiKey,
      apiUrl: config.apiUrl,
      target: config.target,
    });
  }
  return client;
}

function daytonaConfig(): DaytonaConfig {
  return {
    enabled: env("DAYTONA_ENABLED") !== "false",
    apiKey: env("DAYTONA_API_KEY"),
    apiUrl: env("DAYTONA_API_URL"),
    target: env("DAYTONA_TARGET"),
    autoStopMinutes: positiveInteger("DAYTONA_AUTO_STOP_MINUTES", DEFAULT_AUTO_STOP_MINUTES),
    createTimeoutSecs: positiveInteger("DAYTONA_CREATE_TIMEOUT_SECS", DEFAULT_CREATE_TIMEOUT_SECS),
    execTimeoutSecs: positiveInteger("DAYTONA_EXEC_TIMEOUT_SECS", DEFAULT_EXEC_TIMEOUT_SECS),
  };
}

function positiveInteger(name: string, fallback: number): number {
  const value = Number(env(name));
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

function skippedEvidence(summary: string, started: number): DaytonaVerificationEvidence {
  return {
    status: "skipped",
    checked_at: new Date().toISOString(),
    summary,
    stdout: null,
    error: null,
    sandbox_id: null,
    duration_ms: Date.now() - started,
  };
}

function failedEvidence(input: {
  started: number;
  stdout: string | null;
  error: string;
  sandboxId?: string | null;
}): DaytonaVerificationEvidence {
  return {
    status: "failed",
    checked_at: new Date().toISOString(),
    summary: input.error,
    stdout: input.stdout,
    error: input.error,
    sandbox_id: input.sandboxId ?? null,
    duration_ms: Date.now() - input.started,
  };
}

function verificationScript(payload: unknown): string {
  return `
const payload = ${JSON.stringify(payload)};

function check(name, passed, detail) {
  return { name, passed: Boolean(passed), detail };
}

const extraction = payload.extraction ?? {};
const contextItem = payload.contextItem ?? {};
const rawText = String(contextItem.rawText ?? "");
const searchableText = [contextItem.title, rawText].filter(Boolean).join(" ").toLowerCase();
const summary = String(extraction.summary ?? "").trim();
const entities = Array.isArray(extraction.entities) ? extraction.entities : [];
const relationships = Array.isArray(extraction.relationships) ? extraction.relationships : [];

const validEntities = entities.filter((entity) => typeof entity === "string" && entity.trim().length > 0);
const validRelationshipShapes = relationships.filter((relationship) => {
  return relationship &&
    typeof relationship === "object" &&
    typeof relationship.from === "string" &&
    relationship.from.trim().length > 0 &&
    typeof relationship.type === "string" &&
    relationship.type.trim().length > 0 &&
    typeof relationship.to === "string" &&
    relationship.to.trim().length > 0;
});
const confidenceInRange = relationships.every((relationship) => {
  return typeof relationship.confidence === "number" &&
    relationship.confidence >= 0 &&
    relationship.confidence <= 1;
});
const representedEndpoints = validRelationshipShapes.every((relationship) => {
  const from = relationship.from.toLowerCase();
  const to = relationship.to.toLowerCase();
  return validEntities.some((entity) => entity.toLowerCase() === from) ||
    validEntities.some((entity) => entity.toLowerCase() === to) ||
    searchableText.includes(from) ||
    searchableText.includes(to);
});

const checks = [
  check("summary_present", summary.length >= 12, summary ? "summary has content" : "summary is empty"),
  check("entities_present", validEntities.length > 0, String(validEntities.length) + " valid entities"),
  check("relationships_present", relationships.length > 0, String(relationships.length) + " relationships"),
  check(
    "relationship_shape",
    relationships.length > 0 && validRelationshipShapes.length === relationships.length,
    String(validRelationshipShapes.length) + "/" + String(relationships.length) + " relationships are well formed"
  ),
  check("confidence_range", relationships.length > 0 && confidenceInRange, "confidence values should be 0..1"),
  check("endpoint_evidence", relationships.length > 0 && representedEndpoints, "relationship endpoints are backed by entities or source text"),
];

const passed = checks.filter((item) => item.passed).length;
const report = {
  ok: checks.every((item) => item.passed),
  summary: String(passed) + "/" + String(checks.length) + " Daytona verification checks passed.",
  checks,
};

console.log("${RESULT_MARKER}" + JSON.stringify(report));
`;
}

function parseVerificationReport(stdout: string): VerificationReport | null {
  const index = stdout.lastIndexOf(RESULT_MARKER);
  if (index < 0) return null;

  try {
    const jsonLine = stdout.slice(index + RESULT_MARKER.length).trim().split(/\r?\n/)[0] ?? "";
    const parsed = JSON.parse(jsonLine) as Partial<VerificationReport>;
    if (typeof parsed.ok !== "boolean" || typeof parsed.summary !== "string") return null;
    return {
      ok: parsed.ok,
      summary: parsed.summary,
      checks: Array.isArray(parsed.checks) ? parsed.checks : [],
    };
  } catch {
    return null;
  }
}

function truncate(value: string, limit: number): string {
  if (value.length <= limit) return value;
  return `${value.slice(0, limit - 3)}...`;
}

function safeLabel(value: string): string {
  return value.replace(/[^a-zA-Z0-9_.-]/g, "_").slice(0, 63) || "unknown";
}
