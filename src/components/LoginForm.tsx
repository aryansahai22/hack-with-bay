"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogIn } from "lucide-react";

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("demo@aven.local");
  const [displayName, setDisplayName] = useState("Demo User");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);

    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, displayName }),
    });

    setLoading(false);
    if (!response.ok) {
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      setError(payload.error ?? "Could not sign in");
      return;
    }

    router.push("/connect");
    router.refresh();
  }

  return (
    <form className="card login-panel stack" onSubmit={submit}>
      <div>
        <p className="eyebrow">Butterbase Auth</p>
        <h1>Sign in to Aven</h1>
        <p className="subtle">
          This demo creates a Butterbase-compatible profile locally. Swap the adapter to the live
          Butterbase auth/database API when credentials are available in the runtime.
        </p>
      </div>
      <label className="stack">
        <span>Email</span>
        <input className="input" value={email} onChange={(event) => setEmail(event.target.value)} />
      </label>
      <label className="stack">
        <span>Display name</span>
        <input
          className="input"
          value={displayName}
          onChange={(event) => setDisplayName(event.target.value)}
        />
      </label>
      {error ? <div className="notice">{error}</div> : null}
      <button className="button" disabled={loading}>
        <LogIn size={18} />
        {loading ? "Signing in" : "Sign in"}
      </button>
    </form>
  );
}
