import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import {
  countContextItemsBySource,
  latestBrainEvents,
  latestIngestionRun,
  listConnectedAccounts,
} from "@/lib/store";
import { getCogneeHealth } from "@/lib/providers/cognee";

export const runtime = "nodejs";

export async function GET() {
  try {
    const user = await requireUser();
    const [connectedAccounts, latestRun, counts, brainEvents, cognee] = await Promise.all([
      listConnectedAccounts(user.id),
      latestIngestionRun(user.id),
      countContextItemsBySource(user.id),
      latestBrainEvents(user.id, 8),
      getCogneeHealth(),
    ]);

    return NextResponse.json({
      connectedAccounts,
      latestRun,
      counts,
      brainEvents,
      cognee,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Status failed" },
      { status: 500 },
    );
  }
}
