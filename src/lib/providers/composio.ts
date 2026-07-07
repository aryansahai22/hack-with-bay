import { Composio } from "@composio/core";
import type { Toolkit } from "@/lib/types";
import { appUrl, demoModeEnabled, env, hasRealComposioKey } from "@/lib/env";

let client: Composio | null = null;

function getComposio(): Composio {
  const apiKey = env("COMPOSIO_API_KEY");
  if (!apiKey) {
    throw new Error("COMPOSIO_API_KEY is missing");
  }

  if (!client) {
    client = new Composio({ apiKey });
  }

  return client;
}

export function toolkitToComposioSlug(toolkit: Toolkit): string {
  return toolkit;
}

export async function createConnectLink(input: {
  userId: string;
  toolkit: Toolkit;
  requestUrl: string;
  alias?: string;
}): Promise<{ redirectUrl: string; sessionId: string; managedBy: "composio" | "demo" }> {
  if (!hasRealComposioKey()) {
    return demoConnectLink(input);
  }

  try {
    const composio = getComposio();
    const session = await composio.sessions.create(input.userId, {
      toolkits: [toolkitToComposioSlug(input.toolkit)],
      manageConnections: false,
    });

    const callback = new URL("/api/connect/callback", appUrl(input.requestUrl));
    callback.searchParams.set("toolkit", input.toolkit);

    const connectionRequest = await session.authorize(toolkitToComposioSlug(input.toolkit), {
      alias: input.alias,
      callbackUrl: callback.toString(),
    });
    if (!connectionRequest.redirectUrl) {
      throw new Error("Composio did not return a connect URL");
    }

    return {
      redirectUrl: connectionRequest.redirectUrl,
      sessionId: session.sessionId,
      managedBy: "composio",
    };
  } catch (error) {
    if (demoModeEnabled()) {
      return demoConnectLink(input);
    }
    throw error;
  }
}

function demoConnectLink(input: {
  userId: string;
  toolkit: Toolkit;
  requestUrl: string;
}): { redirectUrl: string; sessionId: string; managedBy: "demo" } {
  const callback = new URL("/api/connect/callback", appUrl(input.requestUrl));
  callback.searchParams.set("status", "success");
  callback.searchParams.set("toolkit", input.toolkit);
  callback.searchParams.set("connected_account_id", `demo_${input.toolkit}_${input.userId}`);
  return {
    redirectUrl: callback.toString(),
    sessionId: "demo-session",
    managedBy: "demo",
  };
}

export async function executeTool<T = unknown>(input: {
  userId: string;
  toolkit: Toolkit;
  toolSlug: string;
  arguments?: Record<string, unknown>;
}): Promise<T> {
  const composio = getComposio();
  const session = await composio.sessions.create(input.userId, {
    toolkits: [toolkitToComposioSlug(input.toolkit)],
    manageConnections: false,
  });
  return session.execute(input.toolSlug, input.arguments ?? {}) as Promise<T>;
}

export async function getToolkitStatuses(userId: string, toolkits: Toolkit[]) {
  if (!hasRealComposioKey()) return [];

  const composio = getComposio();
  const session = await composio.sessions.create(userId, {
    toolkits: toolkits.map(toolkitToComposioSlug),
    manageConnections: false,
  });
  return session.toolkits({ toolkits: toolkits.map(toolkitToComposioSlug) });
}
