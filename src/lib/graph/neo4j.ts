import neo4j, { Driver } from "neo4j-driver";
import type { ContextItem, GraphPath } from "@/lib/types";
import type { PipelineResult } from "@/lib/providers/rocketride";
import { env } from "@/lib/env";

let driver: Driver | null = null;

function getDriver(): Driver | null {
  const uri = env("NEO4J_URI");
  const user = env("NEO4J_USERNAME");
  const password = env("NEO4J_PASSWORD");
  if (!uri || !user || !password) return null;

  if (!driver) {
    driver = neo4j.driver(uri, neo4j.auth.basic(user, password));
  }
  return driver;
}

export async function upsertGraph(input: {
  userId: string;
  contextItem: ContextItem;
  extraction: PipelineResult;
}): Promise<void> {
  const neo = getDriver();
  if (!neo) return;

  const session = neo.session({ database: env("NEO4J_DATABASE") ?? "neo4j" });
  try {
    await session.executeWrite((tx) =>
      tx.run(
        `
        MERGE (u:User {id: $userId})
        MERGE (item:ContextItem {id: $contextItemId})
        SET item.user_id = $userId,
            item.source = $source,
            item.title = $title,
            item.summary = $summary
        MERGE (u)-[:SOURCE_OF]->(item)
        WITH item
        UNWIND $relationships AS rel
        MERGE (from:Entity {user_id: $userId, name: rel.from})
        MERGE (to:Entity {user_id: $userId, name: rel.to})
        MERGE (from)-[r:RELATED_TO {context_item_id: $contextItemId, type: rel.type}]->(to)
        SET r.confidence = rel.confidence
        MERGE (item)-[:MENTIONS]->(from)
        MERGE (item)-[:MENTIONS]->(to)
        `,
        {
          userId: input.userId,
          contextItemId: input.contextItem.id,
          source: input.contextItem.source,
          title: input.contextItem.title,
          summary: input.extraction.summary,
          relationships: input.extraction.relationships,
        },
      ),
    );
  } finally {
    await session.close();
  }
}

export async function queryGraph(userId: string, question: string): Promise<GraphPath[]> {
  const neo = getDriver();
  if (!neo) return [];

  const terms = question
    .toLowerCase()
    .match(/[a-z0-9_-]{4,}/g)
    ?.slice(0, 8) ?? [];
  if (terms.length === 0) return [];

  const session = neo.session({ database: env("NEO4J_DATABASE") ?? "neo4j" });
  try {
    const result = await session.executeRead((tx) =>
      tx.run(
        `
        MATCH (a:Entity {user_id: $userId})-[r:RELATED_TO]->(b:Entity {user_id: $userId})
        WHERE any(term IN $terms WHERE toLower(a.name) CONTAINS term OR toLower(b.name) CONTAINS term)
        RETURN a.name AS from, r.type AS type, b.name AS to, r.context_item_id AS sourceId, r.confidence AS confidence
        ORDER BY r.confidence DESC
        LIMIT 8
        `,
        { userId, terms },
      ),
    );

    return result.records.map((record) => ({
      label: `${record.get("from")} ${record.get("type")} ${record.get("to")}`,
      nodes: [record.get("from"), record.get("to")],
      sourceId: record.get("sourceId"),
      confidence: record.get("confidence"),
    }));
  } finally {
    await session.close();
  }
}
