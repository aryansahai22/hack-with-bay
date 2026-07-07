import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import type { Toolkit } from "@/lib/types";
import { upsertConnectedAccount } from "@/lib/store";
import { appUrl } from "@/lib/env";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const user = await currentUser();
  if (!user) {
    return NextResponse.redirect(new URL("/login?error=session-required", appUrl(request.url)));
  }

  const toolkit = url.searchParams.get("toolkit") as Toolkit | null;
  const status = url.searchParams.get("status") ?? "success";
  const connectedAccountId =
    url.searchParams.get("connected_account_id") ??
    url.searchParams.get("connectedAccountId") ??
    url.searchParams.get("account_id");

  if (toolkit && ["slack", "gmail", "googledrive"].includes(toolkit)) {
    await upsertConnectedAccount({
      userId: user.id,
      toolkit,
      composioAccountId: connectedAccountId,
      status: status === "success" || connectedAccountId ? "active" : "failed",
      metadata: Object.fromEntries(url.searchParams.entries()),
    });
  }

  return NextResponse.redirect(new URL("/connect", appUrl(request.url)));
}
