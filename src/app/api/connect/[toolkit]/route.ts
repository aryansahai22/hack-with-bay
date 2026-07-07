import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import type { Toolkit } from "@/lib/types";
import { createConnectLink } from "@/lib/providers/composio";
import { upsertConnectedAccount } from "@/lib/store";

export const runtime = "nodejs";

const SUPPORTED = new Set(["slack", "gmail", "googledrive"]);

export async function POST(
  request: Request,
  context: { params: Promise<{ toolkit: string }> },
) {
  try {
    const user = await requireUser();
    const { toolkit: rawToolkit } = await context.params;
    if (!SUPPORTED.has(rawToolkit)) {
      return NextResponse.json({ error: "Unsupported toolkit" }, { status: 400 });
    }

    const toolkit = rawToolkit as Toolkit;
    const body = (await request.json().catch(() => ({}))) as { alias?: string };
    const link = await createConnectLink({
      userId: user.id,
      toolkit,
      requestUrl: request.url,
      alias: body.alias,
    });

    await upsertConnectedAccount({
      userId: user.id,
      toolkit,
      alias: body.alias ?? toolkit,
      status: "initiated",
      metadata: {
        session_id: link.sessionId,
        managed_by: link.managedBy,
      },
    });

    return NextResponse.json({ redirectUrl: link.redirectUrl, managedBy: link.managedBy });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Connection failed" },
      { status: 500 },
    );
  }
}
