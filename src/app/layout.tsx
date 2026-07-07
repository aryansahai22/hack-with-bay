import type { Metadata } from "next";
import Link from "next/link";
import { BrainCircuit, Cable, CreditCard, Database, LogOut, Mic } from "lucide-react";
import "./globals.css";
import { currentUser } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Aven Context Brain",
  description: "Connect knowledge apps and build a personal context brain.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await currentUser();

  return (
    <html lang="en">
      <body>
        <div className="app-shell">
          <aside className="sidebar">
            <Link className="brand" href="/brain">
              <span className="brand-mark">
                <BrainCircuit size={22} />
              </span>
              <span>
                <strong>Aven</strong>
                <small>Context Brain</small>
              </span>
            </Link>
            <nav className="nav">
              <Link href="/connect">
                <Cable size={18} />
                Connect
              </Link>
              <Link href="/brain">
                <Database size={18} />
                Brain
              </Link>
              <Link href="/voice">
                <Mic size={18} />
                Voice
              </Link>
              <Link href="/billing">
                <CreditCard size={18} />
                Billing
              </Link>
            </nav>
            <div className="sidebar-footer">
              {user ? (
                <form action="/api/auth/logout" method="post">
                  <div className="user-pill">
                    <span>{user.display_name}</span>
                    <button title="Sign out" aria-label="Sign out">
                      <LogOut size={16} />
                    </button>
                  </div>
                </form>
              ) : (
                <Link className="signin-link" href="/login">
                  Sign in
                </Link>
              )}
            </div>
          </aside>
          <main className="main">{children}</main>
        </div>
      </body>
    </html>
  );
}
