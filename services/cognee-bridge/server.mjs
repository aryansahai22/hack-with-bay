import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { config as loadEnv } from "dotenv";

loadEnv();

process.env.COGNEE_BINDING_SUPPRESS_LOGS ??= "1";
process.env.OPENAI_TOKEN ??= process.env.LLM_API_KEY ?? process.env.OPENAI_API_KEY ?? "";
process.env.EMBEDDING_API_KEY ??= process.env.OPENAI_TOKEN;

const require = createRequire(import.meta.url);
const { Cognee, init } = require("@cognee/cognee-ts");

const port = Number(process.env.COGNEE_BRIDGE_PORT ?? "8011");
const maxBodyBytes = Number(process.env.COGNEE_BRIDGE_MAX_BODY_BYTES ?? "8000000");
const selfImprovement = process.env.COGNEE_SELF_IMPROVEMENT === "true";
const maxMemoryChars = Number(process.env.COGNEE_MAX_MEMORY_CHARS ?? "60000");

let runtimeInitialized = false;
let clientPromise = null;

const server = createServer(async (request, response) => {
  try {
    response.setHeader("access-control-allow-origin", process.env.APP_URL ?? "http://localhost:3000");
    response.setHeader("access-control-allow-methods", "GET,POST,OPTIONS");
    response.setHeader("access-control-allow-headers", "content-type,authorization");

    if (request.method === "OPTIONS") {
      return sendJson(response, 204, {});
    }

    const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "127.0.0.1"}`);

    if (request.method === "GET" && url.pathname === "/health") {
      return handleHealth(response);
    }

    if (!isAuthorized(request)) {
      return sendJson(response, 401, { ok: false, error: "Unauthorized" });
    }

    if (request.method === "POST" && url.pathname === "/remember") {
      return handleRemember(request, response);
    }

    if (request.method === "POST" && url.pathname === "/recall") {
      return handleRecall(request, response);
    }

    if (request.method === "POST" && url.pathname === "/remember-entry") {
      return handleRememberEntry(request, response);
    }

    if (request.method === "POST" && url.pathname === "/forget-user") {
      return handleForgetUser(request, response);
    }

    return sendJson(response, 404, { ok: false, error: "Not found" });
  } catch (error) {
    return sendJson(response, 500, {
      ok: false,
      error: error instanceof Error ? error.message : "Cognee bridge failed",
    });
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Cognee bridge listening on http://127.0.0.1:${port}`);
});

async function handleHealth(response) {
  try {
    const client = await getClient();
    const ownerId = await client.ownerId().catch(() => null);
    return sendJson(response, 200, {
      ok: true,
      message: "Cognee bridge is ready.",
      ownerId,
      embeddingProvider: process.env.EMBEDDING_PROVIDER ?? "default",
      llmModel: process.env.OPENAI_MODEL ?? "gpt-4o-mini",
    });
  } catch (error) {
    return sendJson(response, 503, {
      ok: false,
      message: error instanceof Error ? error.message : "Cognee bridge is not ready.",
    });
  }
}

async function handleRemember(request, response) {
  const body = await readBody(request);
  const userId = getUserId(body);
  if (!userId) return sendJson(response, 400, { ok: false, error: "userId is required" });

  const dataset = getDataset(body, userId);
  const sessionId = getSessionId(body, userId);
  const text = buildMemoryText(body, userId, dataset);
  if (!text) return sendJson(response, 400, { ok: false, error: "text or contextItem.raw_text is required" });

  const client = await getClient();
  const result = await client.remember({ type: "text", text }, dataset, { selfImprovement });

  return sendJson(response, 200, {
    ok: true,
    dataset,
    sessionId,
    result,
  });
}

async function handleRecall(request, response) {
  const body = await readBody(request);
  const userId = getUserId(body);
  const query = getString(body.query) ?? getString(body.question);
  if (!userId) return sendJson(response, 400, { ok: false, error: "userId is required" });
  if (!query) return sendJson(response, 400, { ok: false, error: "query is required" });

  const dataset = getDataset(body, userId);
  const sessionId = getSessionId(body, userId);
  const topK = Number(body.topK ?? 5);
  const client = await getClient();

  const [searchResult, recallResult] = await Promise.allSettled([
    client.search(query, {
      datasets: [dataset],
      searchType: "GRAPH_COMPLETION",
      topK,
      sessionId,
      useCombinedContext: true,
    }),
    client.recall(query, {
      datasets: [dataset],
      sessionId,
      scope: "auto",
      autoRoute: true,
      topK,
    }),
  ]);

  const search = searchResult.status === "fulfilled" ? searchResult.value : null;
  const recall = recallResult.status === "fulfilled" ? recallResult.value : null;
  const answer = firstNonEmpty([
    textFromSearchOutput(search?.result),
    textFromSearchOutput(recall?.searchResponse?.result),
    textFromRecallItems(recall?.items),
  ]);

  if (!answer) {
    const errors = [
      searchResult.status === "rejected" ? errorMessage(searchResult.reason) : null,
      recallResult.status === "rejected" ? errorMessage(recallResult.reason) : null,
    ].filter(Boolean);
    return sendJson(response, 502, {
      ok: false,
      error: errors.join(" | ") || "Cognee returned no answer.",
      dataset,
      sessionId,
    });
  }

  return sendJson(response, 200, {
    ok: true,
    answer,
    dataset,
    sessionId,
    sources: sourcesFromSearch(search ?? recall?.searchResponse),
    graphContext: graphPathsFromSearch(search ?? recall?.searchResponse),
    raw: { search, recall },
  });
}

async function handleRememberEntry(request, response) {
  const body = await readBody(request);
  const userId = getUserId(body);
  if (!userId) return sendJson(response, 400, { ok: false, error: "userId is required" });

  const dataset = getDataset(body, userId);
  const sessionId = getSessionId(body, userId);
  const entry = body.entry && typeof body.entry === "object" ? body.entry : null;
  if (!entry?.type) return sendJson(response, 400, { ok: false, error: "entry.type is required" });

  const client = await getClient();
  const result = await client.rememberEntry(entry, dataset, sessionId);
  return sendJson(response, 200, { ok: true, dataset, sessionId, result });
}

async function handleForgetUser(request, response) {
  const body = await readBody(request);
  const userId = getUserId(body);
  if (!userId) return sendJson(response, 400, { ok: false, error: "userId is required" });

  const dataset = getDataset(body, userId);
  const client = await getClient();
  const result = await client.forget({ kind: "dataset", dataset: { name: dataset } });
  return sendJson(response, 200, { ok: true, dataset, result });
}

async function getClient() {
  if (!clientPromise) {
    clientPromise = (async () => {
      if (!runtimeInitialized) {
        init();
        runtimeInitialized = true;
      }

      const client = new Cognee(cogneeSettings());
      await client.warm();
      return client;
    })().catch((error) => {
      clientPromise = null;
      throw error;
    });
  }

  return clientPromise;
}

function cogneeSettings() {
  const settings = {};
  setIfPresent(settings, "llmModel", process.env.OPENAI_MODEL);
  setIfPresent(settings, "llmApiKey", process.env.OPENAI_TOKEN);
  setIfPresent(settings, "llmEndpoint", process.env.OPENAI_URL);
  setIfPresent(settings, "embeddingProvider", process.env.EMBEDDING_PROVIDER);
  setIfPresent(settings, "embeddingModel", process.env.EMBEDDING_MODEL);
  setIfPresent(settings, "embeddingEndpoint", process.env.EMBEDDING_ENDPOINT);
  setIfPresent(settings, "embeddingApiKey", process.env.EMBEDDING_API_KEY);
  setIfPresent(settings, "vectorDbProvider", process.env.VECTOR_DB_PROVIDER);
  setIfPresent(settings, "graphDatabaseProvider", process.env.GRAPH_DATABASE_PROVIDER);
  setIfPresent(settings, "dataRootDirectory", process.env.COGNEE_DATA_ROOT_DIRECTORY);
  setIfPresent(settings, "systemRootDirectory", process.env.COGNEE_SYSTEM_ROOT_DIRECTORY);

  if (process.env.EMBEDDING_DIMENSIONS) {
    settings.embeddingDimensions = Number(process.env.EMBEDDING_DIMENSIONS);
  }

  return settings;
}

function buildMemoryText(body, userId, dataset) {
  const item = body.contextItem && typeof body.contextItem === "object" ? body.contextItem : {};
  const metadata = body.metadata && typeof body.metadata === "object" ? body.metadata : {};
  const extraction = body.extraction && typeof body.extraction === "object" ? body.extraction : {};

  const title = getString(item.title) ?? getString(metadata.title) ?? "Untitled context item";
  const source = getString(item.source) ?? getString(metadata.source) ?? "unknown";
  const sourceId = getString(item.source_id) ?? getString(item.sourceId) ?? getString(metadata.source_id);
  const sourceUrl = getString(item.source_url) ?? getString(item.sourceUrl) ?? getString(metadata.source_url);
  const author = getString(item.author) ?? getString(metadata.author);
  const timestamp = getString(item.created_at_source) ?? getString(item.timestamp) ?? getString(metadata.timestamp);
  const summary = getString(extraction.summary) ?? getString(item.summary) ?? getString(metadata.summary);
  const rawText = getString(body.text) ?? getString(item.raw_text) ?? getString(item.rawText);
  const entities = Array.isArray(extraction.entities) ? extraction.entities.map(String).filter(Boolean) : [];
  const relationships = Array.isArray(extraction.relationships) ? extraction.relationships : [];

  const relationshipText = relationships
    .map((relationship) => {
      if (!relationship || typeof relationship !== "object") return null;
      const from = getString(relationship.from);
      const type = getString(relationship.type);
      const to = getString(relationship.to);
      const confidence = typeof relationship.confidence === "number" ? ` (${relationship.confidence.toFixed(2)})` : "";
      return from && type && to ? `${from} -[${type}]-> ${to}${confidence}` : null;
    })
    .filter(Boolean)
    .join("\n");

  const sections = [
    "Aven context memory item",
    `User ID: ${userId}`,
    `Dataset: ${dataset}`,
    `Source: ${source}`,
    sourceId ? `Source ID: ${sourceId}` : null,
    sourceUrl ? `Source URL: ${sourceUrl}` : null,
    `Title: ${title}`,
    author ? `Author: ${author}` : null,
    timestamp ? `Timestamp: ${timestamp}` : null,
    summary ? `Summary:\n${summary}` : null,
    entities.length ? `Entities:\n${entities.join(", ")}` : null,
    relationshipText ? `Relationships:\n${relationshipText}` : null,
    rawText ? `Raw text:\n${rawText}` : null,
  ].filter(Boolean);

  return truncate(sections.join("\n\n"), maxMemoryChars);
}

async function readBody(request) {
  const chunks = [];
  let size = 0;

  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBodyBytes) {
      throw new Error(`Request body exceeds ${maxBodyBytes} bytes`);
    }
    chunks.push(chunk);
  }

  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

function sendJson(response, statusCode, payload) {
  response.statusCode = statusCode;
  response.setHeader("content-type", "application/json");
  response.end(JSON.stringify(payload));
}

function isAuthorized(request) {
  const apiKey = process.env.COGNEE_API_KEY;
  if (!apiKey) return true;
  return request.headers.authorization === `Bearer ${apiKey}`;
}

function getUserId(body) {
  return (
    getString(body.userId) ??
    getString(body.user_id) ??
    getString(body.contextItem?.user_id) ??
    getString(body.metadata?.user_id) ??
    userIdFromNamespace(getString(body.namespace))
  );
}

function getDataset(body, userId) {
  const explicit = getString(body.dataset);
  if (explicit) return safeName(explicit, "brain");

  const namespace = getString(body.namespace);
  if (namespace?.startsWith("brain:")) return datasetForUser(namespace.slice("brain:".length));
  if (namespace?.startsWith("brain_")) return safeName(namespace, "brain");

  return datasetForUser(userId);
}

function getSessionId(body, userId) {
  const explicit = getString(body.sessionId) ?? getString(body.session_id);
  return explicit ? safeName(explicit, "session") : sessionForUser(userId);
}

function datasetForUser(userId) {
  return `brain_${safeId(userId)}`;
}

function sessionForUser(userId) {
  return `session_${safeId(userId)}`;
}

function safeId(value) {
  const safe = String(value)
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80);
  return safe || createHash("sha256").update(String(value)).digest("hex").slice(0, 24);
}

function safeName(value, fallbackPrefix) {
  const safe = safeId(value);
  return safe.startsWith(`${fallbackPrefix}_`) ? safe : `${fallbackPrefix}_${safe}`;
}

function userIdFromNamespace(namespace) {
  if (!namespace?.startsWith("brain:")) return null;
  return namespace.slice("brain:".length);
}

function textFromSearchOutput(output) {
  if (!output) return "";
  if (typeof output === "string") return output;
  if (output.kind === "Text") return getString(output.data) ?? "";
  if (output.kind === "Texts" && Array.isArray(output.data)) return output.data.map(String).join("\n");
  if (output.kind === "Ack") return getString(output.data?.message) ?? "";
  if (output.kind === "Items" && Array.isArray(output.data)) {
    return output.data.map((item) => textFromSearchItem(item)).filter(Boolean).join("\n");
  }
  if (output.kind === "Structured") return stringify(output.data);
  if (output.kind === "GraphQueryRows" || output.kind === "Rules") return stringify(output.data);
  return "";
}

function textFromRecallItems(items) {
  if (!Array.isArray(items)) return "";
  return items
    .map((item) => {
      if (!item || typeof item !== "object") return "";
      return textFromPayload(item.content);
    })
    .filter(Boolean)
    .join("\n");
}

function textFromSearchItem(item) {
  if (!item || typeof item !== "object") return "";
  return textFromPayload(item.payload);
}

function textFromPayload(payload) {
  if (!payload || typeof payload !== "object") return "";
  return (
    getString(payload.text) ??
    getString(payload.content) ??
    getString(payload.summary) ??
    getString(payload.answer) ??
    getString(payload.completion) ??
    stringify(payload)
  );
}

function sourcesFromSearch(search) {
  const items = searchItems(search).slice(0, 8);
  return items
    .map((item) => {
      const payload = item.payload && typeof item.payload === "object" ? item.payload : {};
      const snippet = truncate(textFromPayload(payload), 260);
      if (!snippet) return null;
      return {
        title: getString(payload.title) ?? getString(payload.name) ?? "Cognee memory",
        source: getString(payload.source),
        sourceUrl: getString(payload.source_url) ?? getString(payload.sourceUrl),
        snippet,
        score: typeof item.score === "number" ? item.score : null,
      };
    })
    .filter(Boolean);
}

function graphPathsFromSearch(search) {
  if (!search?.graphs || typeof search.graphs !== "object") return [];
  const paths = [];
  for (const graph of Object.values(search.graphs)) {
    if (!graph || typeof graph !== "object" || !Array.isArray(graph.edges)) continue;
    const nodeLabels = new Map(
      Array.isArray(graph.nodes) ? graph.nodes.map((node) => [node.id, node.label ?? node.id]) : [],
    );
    for (const edge of graph.edges) {
      const from = nodeLabels.get(edge.source) ?? edge.source;
      const to = nodeLabels.get(edge.target) ?? edge.target;
      const relationship = edge.relationship ?? "RELATED_TO";
      paths.push({
        label: `${from} ${relationship} ${to}`,
        nodes: [from, to],
        confidence: typeof edge.weight === "number" ? edge.weight : undefined,
      });
    }
  }
  return paths.slice(0, 8);
}

function searchItems(search) {
  if (!search || typeof search !== "object") return [];
  const items = [];
  if (search.result?.kind === "Items" && Array.isArray(search.result.data)) {
    items.push(...search.result.data);
  }
  if (search.context && typeof search.context === "object") {
    for (const value of Object.values(search.context)) {
      if (Array.isArray(value)) items.push(...value);
    }
  }
  return items;
}

function getString(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function firstNonEmpty(values) {
  return values.find((value) => typeof value === "string" && value.trim())?.trim() ?? "";
}

function stringify(value) {
  if (value == null) return "";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function truncate(value, limit) {
  if (!value || value.length <= limit) return value ?? "";
  return `${value.slice(0, limit - 3)}...`;
}

function setIfPresent(target, key, value) {
  if (value != null && String(value).trim()) target[key] = value;
}

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}
