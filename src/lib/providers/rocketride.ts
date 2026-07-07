import type { ContextItem } from "@/lib/types";
import { env } from "@/lib/env";
import { localExtract } from "@/lib/brain/local-extract";

export interface PipelineResult {
  contextItemId: string;
  summary: string;
  entities: string[];
  relationships: Array<{
    from: string;
    type: string;
    to: string;
    confidence: number;
  }>;
}

export async function runRocketRidePipeline(input: {
  userId: string;
  ingestionRunId: string;
  contextItems: ContextItem[];
}): Promise<PipelineResult[]> {
  const endpoint = env("ROCKETRIDE_PIPELINE_URL");
  if (endpoint) {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(env("ROCKETRIDE_API_KEY") ? { authorization: `Bearer ${env("ROCKETRIDE_API_KEY")}` } : {}),
      },
      body: JSON.stringify(input),
      cache: "no-store",
    });

    if (!response.ok) {
      throw new Error(`RocketRide pipeline failed: ${response.status} ${await response.text()}`);
    }

    return (await response.json()) as PipelineResult[];
  }

  return input.contextItems.map((contextItem) => ({
    contextItemId: contextItem.id,
    ...localExtract(contextItem.raw_text),
  }));
}
