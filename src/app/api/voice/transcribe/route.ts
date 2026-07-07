import { NextResponse } from "next/server";
import { elevenLabsConfigured, transcribeAudio } from "@/lib/voice/elevenlabs";
import { chunkTranscript, transcriptHash } from "@/lib/voice/transcript";

export const runtime = "nodejs";

/**
 * POST an audio recording (multipart/form-data, field "file" or "audio") and get
 * back the ElevenLabs transcript plus the chunked beats. Voice chunking only:
 * feed the returned transcript into /api/voice/graph to build the graph.
 */
export async function POST(request: Request) {
  try {
    if (!elevenLabsConfigured()) {
      return NextResponse.json({ error: "ELEVENLABS_API_KEY is not set." }, { status: 400 });
    }

    const form = await request.formData().catch(() => null);
    const file = (form?.get("file") ?? form?.get("audio")) as File | null;
    if (!file || typeof file.arrayBuffer !== "function") {
      return NextResponse.json(
        { error: "An audio file field 'file' is required." },
        { status: 400 },
      );
    }

    const buffer = await file.arrayBuffer();
    const { text, languageCode, provider } = await transcribeAudio(buffer, {
      filename: file.name || "audio.webm",
      mimeType: file.type || "audio/webm",
    });

    if (!text || text.trim().length < 2) {
      return NextResponse.json({ error: "No speech detected in the audio." }, { status: 422 });
    }

    const source = (form?.get("source") as string) || "elevenlabs_voice";
    const hash = transcriptHash(text);
    const beats = chunkTranscript({
      meetingId: `meeting_${hash}`,
      transcript: text,
      source,
      transcriptHash: hash,
    });

    return NextResponse.json({ provider, languageCode, source, transcript: text, beats });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Voice transcription failed." },
      { status: 500 },
    );
  }
}
