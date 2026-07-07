import { stableId } from "@/lib/ids";
import type { VoiceBeat } from "@/lib/voice/types";

const SENTENCES_PER_BEAT = 3;
const SPEAKER_TURN_LOOKAHEAD = /\s+(?=(?:[A-Z][A-Za-z0-9_-]{1,30})(?:\s+[A-Z][A-Za-z0-9_-]{1,30}){0,2}:\s+)/g;
const SPEAKER_LINE = /^((?:[A-Z][A-Za-z0-9_-]{1,30})(?:\s+[A-Z][A-Za-z0-9_-]{1,30}){0,2}):\s+(.+)$/;

export function transcriptHash(transcript: string): string {
  return stableId(normalizeWhitespace(transcript));
}

export function chunkTranscript(input: {
  meetingId: string;
  transcript: string;
  source: string;
  transcriptHash: string;
}): VoiceBeat[] {
  const lines = input.transcript
    .replace(SPEAKER_TURN_LOOKAHEAD, "\n")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const labeled = lines
    .map(parseSpeakerLine)
    .filter((beat) => beat.text.length > 0);

  const rawBeats = labeled.length >= 2 ? labeled : chunkBySentence(input.transcript);

  return rawBeats.map((beat, idx) => {
    const text = normalizeWhitespace(beat.text);
    const id = `voice_beat_${stableId(input.meetingId, String(idx), beat.speaker ?? "", text)}`;
    return {
      id,
      idx,
      speaker: beat.speaker,
      text,
      properties: {
        meeting_id: input.meetingId,
        source: input.source,
        transcript_hash: input.transcriptHash,
        idx,
        speaker: beat.speaker,
      },
    };
  });
}

function parseSpeakerLine(line: string): { speaker: string | null; text: string } {
  const match = line.match(SPEAKER_LINE);
  if (!match) return { speaker: null, text: line };
  return { speaker: normalizeWhitespace(match[1]), text: normalizeWhitespace(match[2]) };
}

function chunkBySentence(transcript: string): Array<{ speaker: string | null; text: string }> {
  const sentences = normalizeWhitespace(transcript)
    .split(/(?<=[.?!])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 12);

  if (sentences.length === 0 && transcript.trim()) {
    return [{ speaker: null, text: normalizeWhitespace(transcript) }];
  }

  const beats: Array<{ speaker: string | null; text: string }> = [];
  for (let index = 0; index < sentences.length; index += SENTENCES_PER_BEAT) {
    beats.push({ speaker: null, text: sentences.slice(index, index + SENTENCES_PER_BEAT).join(" ") });
  }
  return beats;
}

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}
