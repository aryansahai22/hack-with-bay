import type { NormalizedContextItem } from "@/lib/types";
import { env } from "@/lib/env";

interface SlackHistoryResponse {
  ok: boolean;
  error?: string;
  messages?: Array<{
    type: string;
    user?: string;
    username?: string;
    bot_id?: string;
    ts: string;
    text?: string;
    permalink?: string;
    thread_ts?: string;
  }>;
}

export async function fetchSlackContext(userId: string, limit = 25): Promise<NormalizedContextItem[]> {
  const token = env("SLACK_BOT_TOKEN");
  const channel = env("SLACK_CHANNEL_ID");
  if (!token || !channel) return [];

  const url = new URL("https://slack.com/api/conversations.history");
  url.searchParams.set("channel", channel);
  url.searchParams.set("limit", String(limit));

  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
    cache: "no-store",
  });
  const payload = (await response.json()) as SlackHistoryResponse;
  if (!payload.ok) {
    throw new Error(`Slack ingestion failed: ${payload.error ?? "unknown_error"}`);
  }

  return (payload.messages ?? [])
    .filter((message) => message.type === "message" && message.text)
    .map((message) => ({
      userId,
      source: "slack",
      sourceId: `${channel}:${message.ts}`,
      sourceUrl: message.permalink ?? null,
      title: `Slack message ${message.ts}`,
      author: message.user ?? message.username ?? message.bot_id ?? "unknown",
      timestamp: slackTsToIso(message.ts),
      rawText: message.text ?? "",
      metadata: {
        channel,
        thread_ts: message.thread_ts ?? null,
        bot_id: message.bot_id ?? null,
      },
    }));
}

function slackTsToIso(ts: string): string {
  const seconds = Number(ts.split(".")[0]);
  if (!Number.isFinite(seconds)) return new Date().toISOString();
  return new Date(seconds * 1000).toISOString();
}
