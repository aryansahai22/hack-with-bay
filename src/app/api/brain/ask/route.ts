import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { askBrain } from "@/lib/brain/ask";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const body = (await request.json().catch(() => ({}))) as { question?: string };
    if (!body.question || body.question.trim().length < 3) {
      return NextResponse.json({ error: "Question is required" }, { status: 400 });
    }

    return NextResponse.json(await askBrain(user.id, body.question.trim()));
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Brain query failed" },
      { status: 500 },
    );
  }
}
