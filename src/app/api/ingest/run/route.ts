import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { createIngestionRun } from "@/lib/store";
import { runIngestion } from "@/lib/ingestion/run";

export const runtime = "nodejs";

export async function POST() {
  try {
    const user = await requireUser();
    const run = await createIngestionRun(user.id);
    const result = await runIngestion(user.id, run.id);
    return NextResponse.json({
      runId: run.id,
      status: "completed",
      counts: result.counts,
      contextItems: result.contextItems.length,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Ingestion failed" },
      { status: 500 },
    );
  }
}
