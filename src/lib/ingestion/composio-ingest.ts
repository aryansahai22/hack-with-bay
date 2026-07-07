import type { NormalizedContextItem } from "@/lib/types";
import { demoModeEnabled, hasRealComposioKey } from "@/lib/env";
import { executeTool } from "@/lib/providers/composio";

export async function fetchGmailContext(userId: string, limit = 10): Promise<NormalizedContextItem[]> {
  if (!hasRealComposioKey()) {
    return demoModeEnabled() ? demoItems(userId, "gmail") : [];
  }

  try {
    const result = await executeTool<Record<string, unknown>>({
      userId,
      toolkit: "gmail",
      toolSlug: "GMAIL_FETCH_EMAILS",
      arguments: {
        query: "newer_than:30d",
        max_results: limit,
      },
    });
    return normalizeComposioItems(userId, "gmail", result);
  } catch {
    return demoModeEnabled() ? demoItems(userId, "gmail") : [];
  }
}

export async function fetchDriveContext(userId: string, limit = 10): Promise<NormalizedContextItem[]> {
  if (!hasRealComposioKey()) {
    return demoModeEnabled() ? demoItems(userId, "googledrive") : [];
  }

  try {
    const result = await executeTool<Record<string, unknown>>({
      userId,
      toolkit: "googledrive",
      toolSlug: "GOOGLEDRIVE_LIST_FILES",
      arguments: {
        page_size: limit,
      },
    });
    return normalizeComposioItems(userId, "googledrive", result);
  } catch {
    return demoModeEnabled() ? demoItems(userId, "googledrive") : [];
  }
}

function normalizeComposioItems(
  userId: string,
  source: "gmail" | "googledrive",
  result: Record<string, unknown>,
): NormalizedContextItem[] {
  const candidate = result.data ?? result;
  const items = Array.isArray(candidate)
    ? candidate
    : Array.isArray((candidate as { items?: unknown[] }).items)
      ? (candidate as { items: unknown[] }).items
      : Array.isArray((candidate as { messages?: unknown[] }).messages)
        ? (candidate as { messages: unknown[] }).messages
        : Array.isArray((candidate as { files?: unknown[] }).files)
          ? (candidate as { files: unknown[] }).files
          : [];

  return items.map((raw, index) => {
    const item = raw as Record<string, unknown>;
    const sourceId = String(item.id ?? item.message_id ?? item.threadId ?? item.name ?? `${source}-${index}`);
    const title = String(item.subject ?? item.name ?? item.title ?? `${source} item ${index + 1}`);
    const text = String(item.text ?? item.body ?? item.snippet ?? item.description ?? title);
    return {
      userId,
      source,
      sourceId,
      sourceUrl: typeof item.webViewLink === "string" ? item.webViewLink : null,
      title,
      author: String(item.from ?? item.ownerNames ?? item.emailAddress ?? "unknown"),
      timestamp: String(item.date ?? item.modifiedTime ?? item.createdTime ?? new Date().toISOString()),
      rawText: text,
      metadata: item,
    };
  });
}

function demoItems(userId: string, source: "gmail" | "googledrive"): NormalizedContextItem[] {
  if (source === "gmail") {
    return [
      {
        userId,
        source,
        sourceId: "demo-gmail-onboarding",
        title: "Aven onboarding discussion",
        author: "founder@aven.demo",
        timestamp: new Date().toISOString(),
        rawText:
          "Aven needs to connect Slack, Gmail, and Drive, then build a personal context brain with Cognee and a relationship graph in Neo4j.",
        metadata: { demo: true },
      },
    ];
  }

  return [
    {
      userId,
      source,
      sourceId: "demo-drive-product-brief",
      title: "Aven product brief",
      author: "Product Team",
      timestamp: new Date().toISOString(),
      rawText:
        "The product brief defines Aven as a context-layer tool for company knowledge apps. It stores raw context in Butterbase, memory in Cognee, and graph relationships in Neo4j.",
      metadata: { demo: true },
    },
  ];
}
