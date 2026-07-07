import { NextResponse } from "next/server";
import { buildVoiceGraph } from "@/lib/voice/service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      title?: string;
      source?: string;
      transcript?: string;
      userId?: string;
    };

    if (!body.transcript || body.transcript.trim().length < 10) {
      return NextResponse.json({ error: "Transcript is required." }, { status: 400 });
    }

    const graph = await buildVoiceGraph({
      title: body.title,
      source: body.source ?? "granola_export",
      transcript: body.transcript,
      userId: body.userId,
    });

    return NextResponse.json(graph);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Voice graph extraction failed." },
      { status: 500 },
    );
  }
}
