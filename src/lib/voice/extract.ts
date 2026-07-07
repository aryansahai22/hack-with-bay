import { env } from "@/lib/env";
import type { VoiceExtraction, VoiceGraphRequest } from "@/lib/voice/types";
import { chunkTranscript, transcriptHash } from "@/lib/voice/transcript";

const MODEL = "gpt-4o-mini";

const INSTRUCTIONS = [
  "Extract a knowledge graph from the meeting transcript in the user's message.",
  "Use ONLY the real people, features, tasks, and blockers named in that text.",
  "Never invent placeholder names like Alice or Bob.",
  "Return ONLY JSON with keys people, features, tasks, blockers, relationships.",
  "relationships is a list of {from, type, to, confidence}.",
  "Use concise relationship types like WORKS_ON, BLOCKED_BY, OWNS, DEPENDS_ON, DISCUSSED, RELATED_TO.",
];

export async function extractVoiceGraph(request: VoiceGraphRequest): Promise<VoiceExtraction> {
  const rocketRide = await extractWithRocketRideEndpoint(request).catch(() => null);
  if (rocketRide) return rocketRide;

  const openai = await extractWithOpenAI(request).catch(() => null);
  if (openai) return openai;

  return extractLocally(request);
}

async function extractWithRocketRideEndpoint(request: VoiceGraphRequest): Promise<VoiceExtraction | null> {
  const endpoint = env("VOICE_ROCKETRIDE_EXTRACT_URL");
  if (!endpoint) return null;

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(env("ROCKETRIDE_API_KEY") ? { authorization: `Bearer ${env("ROCKETRIDE_API_KEY")}` } : {}),
    },
    body: JSON.stringify({
      title: request.title,
      source: request.source ?? "granola_export",
      transcript: request.transcript,
      instructions: INSTRUCTIONS,
    }),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`Voice RocketRide extractor failed: ${response.status} ${await response.text()}`);
  }

  return normalizeExtraction(await response.json(), "rocketride");
}

async function extractWithOpenAI(request: VoiceGraphRequest): Promise<VoiceExtraction | null> {
  const apiKey = env("OPENAI_TOKEN") ?? env("LLM_API_KEY") ?? env("OPENAI_API_KEY");
  if (!apiKey) return null;

  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: env("VOICE_GRAPH_MODEL") ?? env("OPENAI_MODEL") ?? MODEL,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: INSTRUCTIONS.join("\n") },
        {
          role: "user",
          content: `Transcript title: ${request.title ?? "Untitled meeting"}\n\nTranscript:\n${request.transcript}`,
        },
      ],
    }),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`OpenAI voice extraction failed: ${response.status} ${await response.text()}`);
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string | null } }>;
  };
  const content = payload.choices?.[0]?.message?.content;
  if (!content) return null;

  return normalizeExtraction(parseJsonObject(content), "openai");
}

function extractLocally(request: VoiceGraphRequest): VoiceExtraction {
  const hash = transcriptHash(request.transcript);
  const beats = chunkTranscript({
    meetingId: `meeting_${hash}`,
    transcript: request.transcript,
    source: request.source ?? "granola_export",
    transcriptHash: hash,
  });
  const people = unique(beats.flatMap((beat) => (beat.speaker ? [beat.speaker] : [])));
  const text = request.transcript;
  const features = extractNamedConcepts(text, [
    "Slack ingestion",
    "Gmail auth",
    "Google Drive",
    "Drive connector",
    "Cognee memory",
    "Neo4j graph",
    "graph UI",
    "Butterbase backend",
    "RocketRide pipeline",
    "Composio connector",
    "voice graph",
  ]);
  const blockers = extractBlockers(text);
  const tasks = extractTasks(text);
  const relationships = [
    ...people.flatMap((person) =>
      features.slice(0, 4).map((feature) => ({
        from: person,
        type: "DISCUSSED",
        to: feature,
        confidence: 0.45,
      })),
    ),
    ...blockers.map((blocker) => ({
      from: features[0] ?? people[0] ?? "meeting",
      type: "BLOCKED_BY",
      to: blocker,
      confidence: 0.5,
    })),
  ];

  return { people, features, tasks, blockers, relationships, provider: "local" };
}

function normalizeExtraction(value: unknown, provider: VoiceExtraction["provider"]): VoiceExtraction | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Record<string, unknown>;
  const raw = "graph" in candidate && candidate.graph && typeof candidate.graph === "object"
    ? candidate.graph as Record<string, unknown>
    : candidate;

  return {
    people: cleanList(raw.people),
    features: cleanList(raw.features),
    tasks: cleanList(raw.tasks),
    blockers: cleanList(raw.blockers),
    relationships: cleanRelationships(raw.relationships),
    provider,
  };
}

function cleanRelationships(value: unknown): VoiceExtraction["relationships"] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const rel = item as Record<string, unknown>;
      const from = stringValue(rel.from);
      const to = stringValue(rel.to);
      if (!from || !to) return [];
      const relationship: VoiceExtraction["relationships"][number] = {
        from,
        type: stringValue(rel.type) ?? "RELATED_TO",
        to,
      };
      if (typeof rel.confidence === "number") relationship.confidence = rel.confidence;
      return [relationship];
    });
}

function cleanList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return unique(value.map(stringValue).filter((item): item is string => Boolean(item)));
}

function parseJsonObject(content: string): unknown {
  const trimmed = content.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  return JSON.parse(trimmed);
}

function extractNamedConcepts(text: string, candidates: string[]): string[] {
  const lower = text.toLowerCase();
  return candidates.filter((candidate) => lower.includes(candidate.toLowerCase()));
}

function extractBlockers(text: string): string[] {
  return unique(
    [...text.matchAll(/\b(?:blocked|blocking|stuck|issue|problem)\b[^.!?\n]{0,90}/gi)]
      .map((match) => match[0].replace(/\s+/g, " ").trim())
      .filter((item) => item.length > 10),
  ).slice(0, 8);
}

function extractTasks(text: string): string[] {
  return unique(
    [...text.matchAll(/\b(?:need to|todo|ship|build|wire|fix|finish|deploy)\b[^.!?\n]{0,90}/gi)]
      .map((match) => match[0].replace(/\s+/g, " ").trim())
      .filter((item) => item.length > 10),
  ).slice(0, 10);
}

function stringValue(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function unique(values: string[]): string[] {
  const seen = new Set<string>();
  return values.filter((value) => {
    const key = value.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
