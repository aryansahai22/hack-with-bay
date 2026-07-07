import type { ContextItem, Source } from "@/lib/types";
import {
  createBrainEvent,
  finishIngestionRun,
  upsertContextItem,
  updateContextMetadata,
  updateContextSummary,
} from "@/lib/store";
import { fetchSlackContext } from "@/lib/providers/slack";
import { fetchGmailContext, fetchDriveContext } from "@/lib/ingestion/composio-ingest";
import { runRocketRidePipeline } from "@/lib/providers/rocketride";
import { rememberInCognee } from "@/lib/providers/cognee";
import { upsertGraph } from "@/lib/graph/neo4j";
import { verifyExtractionInDaytona } from "@/lib/providers/daytona";

export async function runIngestion(userId: string, ingestionRunId: string): Promise<{
  counts: Record<Source, number>;
  contextItems: ContextItem[];
}> {
  const normalized = [
    ...(await fetchSlackContext(userId)),
    ...(await fetchGmailContext(userId)),
    ...(await fetchDriveContext(userId)),
  ];

  const stored: ContextItem[] = [];
  const counts: Record<Source, number> = { slack: 0, gmail: 0, googledrive: 0 };

  for (const item of normalized) {
    const contextItem = await upsertContextItem(item, ingestionRunId);
    stored.push(contextItem);
    counts[item.source] += 1;
  }

  try {
    const extractions = await runRocketRidePipeline({
      userId,
      ingestionRunId,
      contextItems: stored,
    });

    for (const contextItem of stored) {
      const extraction = extractions.find((item) => item.contextItemId === contextItem.id);
      if (!extraction) continue;
      let cogneeStatus: "completed" | "failed" = "completed";
      let neo4jStatus: "completed" | "failed" = "completed";
      let error: string | null = null;

      await updateContextSummary(contextItem.id, extraction.summary);
      const daytonaVerification = await verifyExtractionInDaytona({ userId, contextItem, extraction });
      await updateContextMetadata(contextItem.id, { daytona_verification: daytonaVerification });

      try {
        await rememberInCognee({ userId, contextItem, extraction });
      } catch (cause) {
        cogneeStatus = "failed";
        error = cause instanceof Error ? cause.message : "Cognee failed";
      }

      try {
        await upsertGraph({ userId, contextItem, extraction });
      } catch (cause) {
        neo4jStatus = "failed";
        error = [error, cause instanceof Error ? cause.message : "Neo4j failed"].filter(Boolean).join(" | ");
      }

      await createBrainEvent({
        user_id: userId,
        context_item_id: contextItem.id,
        cognee_status: cogneeStatus,
        neo4j_status: neo4jStatus,
        error,
      });
    }

    await finishIngestionRun(ingestionRunId, "completed", counts);
    return { counts, contextItems: stored };
  } catch (error) {
    await finishIngestionRun(
      ingestionRunId,
      "failed",
      counts,
      error instanceof Error ? error.message : "Unknown ingestion failure",
    );
    throw error;
  }
}
