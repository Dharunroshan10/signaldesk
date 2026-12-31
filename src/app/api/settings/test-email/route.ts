import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDefaultWorkspace } from "@/lib/db";
import { sendEmail } from "@/lib/email";

const testEmailSchema = z.object({
  to: z.string().email(),
});

export async function POST(req: NextRequest) {
  try {
    const workspace = await getDefaultWorkspace();
    const body = await req.json();
    const parsed = testEmailSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Enter a valid recipient email" }, { status: 400 });
    }

    const result = await sendEmail({
      provider: workspace.emailProvider,
      from: workspace.emailFrom,
      configJson: workspace.emailConfigJson,
      to: parsed.data.to,
      subject: `SignalDesk test email (${workspace.emailProvider})`,
      body: `This confirms your ${workspace.emailProvider} delivery rail is configured for ${workspace.name}.`,
      category: "system",
      actionUrl: "/logs",
      workspaceName: workspace.name,
    });

    return NextResponse.json({
      ok: result.status !== "failed",
      status: result.status,
      provider: workspace.emailProvider,
      providerMessageId: result.providerMessageId ?? null,
      errorMessage: result.errorMessage ?? null,
    });
  } catch (err) {
    console.error("POST /api/settings/test-email error:", err);
    return NextResponse.json({ error: "Failed to send test email" }, { status: 500 });
  }
}
