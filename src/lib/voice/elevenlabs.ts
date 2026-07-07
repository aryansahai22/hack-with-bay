import { env } from "@/lib/env";

/**
 * ElevenLabs Scribe (speech-to-text) integration.
 *
 * Scope: voice chunking input only. This turns an audio recording into transcript
 * text. The existing chunkTranscript() then splits that text into beats, and the
 * existing voice graph pipeline handles everything after. Nothing else here.
 */

const STT_URL = "https://api.elevenlabs.io/v1/speech-to-text";
const DEFAULT_MODEL = "scribe_v1";

export function elevenLabsConfigured(): boolean {
  return Boolean(env("ELEVENLABS_API_KEY"));
}

export interface TranscriptionResult {
  text: string;
  languageCode?: string;
  provider: "elevenlabs";
}

export async function transcribeAudio(
  audio: Blob | ArrayBuffer | Uint8Array,
  options: { filename?: string; mimeType?: string; model?: string } = {},
): Promise<TranscriptionResult> {
  const apiKey = env("ELEVENLABS_API_KEY");
  if (!apiKey) throw new Error("ELEVENLABS_API_KEY is not set.");

  const mimeType = options.mimeType ?? "audio/webm";
  const blob =
    audio instanceof Blob
      ? audio
      : new Blob([audio instanceof Uint8Array ? audio : new Uint8Array(audio)], { type: mimeType });

  const form = new FormData();
  form.append("model_id", options.model ?? env("ELEVENLABS_STT_MODEL") ?? DEFAULT_MODEL);
  form.append("file", blob, options.filename ?? "audio.webm");

  const response = await fetch(STT_URL, {
    method: "POST",
    headers: { "xi-api-key": apiKey },
    body: form,
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`ElevenLabs speech-to-text failed: ${response.status} ${await response.text()}`);
  }

  const payload = (await response.json()) as { text?: string; language_code?: string };
  return {
    text: (payload.text ?? "").trim(),
    languageCode: payload.language_code,
    provider: "elevenlabs",
  };
}
