"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, Mail, MessageSquare, PlugZap } from "lucide-react";
import type { ConnectedAccount, Toolkit } from "@/lib/types";

const CONNECTORS: Array<{
  toolkit: Toolkit;
  name: string;
  description: string;
  icon: React.ComponentType<{ size?: number }>;
}> = [
  {
    toolkit: "slack",
    name: "Slack",
    description: "Channel messages, threads, decisions, owners, and team conversation history.",
    icon: MessageSquare,
  },
  {
    toolkit: "gmail",
    name: "Gmail",
    description: "Recent emails, customer conversations, internal decisions, and contact signals.",
    icon: Mail,
  },
  {
    toolkit: "googledrive",
    name: "Google Drive",
    description: "Docs, briefs, specs, notes, and shared company knowledge artifacts.",
    icon: FileText,
  },
];

export function ConnectPanel({ accounts }: { accounts: ConnectedAccount[] }) {
  const router = useRouter();
  const [loading, setLoading] = useState<Toolkit | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function connect(toolkit: Toolkit) {
    setLoading(toolkit);
    setError(null);

    const response = await fetch(`/api/connect/${toolkit}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ alias: toolkit }),
    });
    const payload = (await response.json().catch(() => ({}))) as {
      redirectUrl?: string;
      error?: string;
    };

    setLoading(null);
    if (!response.ok || !payload.redirectUrl) {
      setError(payload.error ?? `Could not connect ${toolkit}`);
      return;
    }

    window.location.href = payload.redirectUrl;
  }

  return (
    <div className="stack">
      {error ? <div className="notice">{error}</div> : null}
      <div className="grid grid-3">
        {CONNECTORS.map((connector) => {
          const Icon = connector.icon;
          const account = accounts.find((item) => item.toolkit === connector.toolkit);
          const status = account?.status ?? "not_connected";
          return (
            <article className="card connector-card" key={connector.toolkit}>
              <div className="connector-top">
                <div className="connector-icon">
                  <Icon size={21} />
                </div>
                <span className={`status ${status === "active" ? "active" : status === "failed" ? "failed" : ""}`}>
                  {status.replace("_", " ")}
                </span>
              </div>
              <div>
                <h2>{connector.name}</h2>
                <p className="subtle">{connector.description}</p>
              </div>
              <button
                className="button secondary"
                disabled={loading === connector.toolkit}
                onClick={() => connect(connector.toolkit)}
              >
                <PlugZap size={18} />
                {loading === connector.toolkit
                  ? "Opening"
                  : status === "active"
                    ? "Reconnect"
                    : "Connect"}
              </button>
            </article>
          );
        })}
      </div>
      <button className="button secondary" onClick={() => router.refresh()}>
        Refresh connection state
      </button>
    </div>
  );
}
