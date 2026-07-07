"use client";

import { useState } from "react";
import { CreditCard, ShieldCheck } from "lucide-react";
import type { Subscription } from "@/lib/types";

export function BillingPanel({ subscription }: { subscription: Subscription | null }) {
  const [current, setCurrent] = useState(subscription);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function activate() {
    setLoading(true);
    setError(null);
    const response = await fetch("/api/billing/activate", { method: "POST" });
    setLoading(false);
    const payload = (await response.json().catch(() => ({}))) as {
      subscription?: Subscription;
      error?: string;
    };
    if (!response.ok || !payload.subscription) {
      setError(payload.error ?? "Could not activate billing");
      return;
    }
    setCurrent(payload.subscription);
  }

  return (
    <div className="grid grid-2">
      <section className="card stack">
        <div className="connector-top">
          <div>
            <p className="eyebrow">Butterbase Payment</p>
            <h2>Team plan</h2>
          </div>
          <CreditCard color="var(--amber)" />
        </div>
        <p className="subtle">
          This activates a demo subscription record through the Butterbase-compatible adapter. The live
          Butterbase payment provider can replace this route without changing the UI.
        </p>
        <div className={`status ${current?.status === "active" ? "active" : ""}`}>
          {current?.status ?? "inactive"}
        </div>
        {error ? <div className="notice">{error}</div> : null}
        <button className="button warning" disabled={loading || current?.status === "active"} onClick={activate}>
          <ShieldCheck size={18} />
          {current?.status === "active" ? "Activated" : loading ? "Activating" : "Activate demo payment"}
        </button>
      </section>
    </div>
  );
}
