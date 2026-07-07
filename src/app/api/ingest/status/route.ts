import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import {
  countContextItemsBySource,
  daytonaVerificationStats,
  latestBrainEvents,
  latestIngestionRun,
  listConnectedAccounts,
} from "@/lib/store";
import { getCogneeHealth } from "@/lib/providers/cognee";
import { getDaytonaHealth } from "@/lib/providers/daytona";

export const runtime = "nodejs";

export async function GET() {
  try {
    const user = await requireUser();
    const [connectedAccounts, latestRun, counts, brainEvents, cognee, daytonaVerification] = await Promise.all([
      listConnectedAccounts(user.id),
      latestIngestionRun(user.id),
      countContextItemsBySource(user.id),
      latestBrainEvents(user.id, 8),
      getCogneeHealth(),
      daytonaVerificationStats(user.id),
    ]);

    return NextResponse.json({
      connectedAccounts,
      latestRun,
      counts,
      brainEvents,
      cognee,
      daytona: getDaytonaHealth(),
      daytonaVerification,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Status failed" },
      { status: 500 },
    );
  }
}
