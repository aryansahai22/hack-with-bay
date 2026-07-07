import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { activateSubscription } from "@/lib/store";

export const runtime = "nodejs";

export async function POST() {
  try {
    const user = await requireUser();
    const subscription = await activateSubscription(user.id);
    return NextResponse.json({ subscription });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Billing activation failed" },
      { status: 500 },
    );
  }
}
