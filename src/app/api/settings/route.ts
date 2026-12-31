import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDefaultWorkspace, prisma } from "@/lib/db";
import { parseJsonSafe } from "@/lib/segments";
import { ensureVapidKeys } from "@/lib/web-push";

const patchSettingsSchema = z.object({
  name: z.string().min(1).optional(),
  emailProvider: z.enum(["sandbox", "resend", "smtp"]).optional(),
  emailFrom: z.string().min(3).optional(),
  emailConfig: z
    .object({
      resendApiKey: z.string().optional(),
      smtpHost: z.string().optional(),
      smtpPort: z.union([z.number(), z.string()]).optional(),
      smtpUser: z.string().optional(),
      smtpPass: z.string().optional(),
      smtpSecure: z.boolean().optional(),
    })
    .optional(),
});

export async function GET() {
  try {
    const workspace = await getDefaultWorkspace();
    const vapid = await ensureVapidKeys(workspace);
    const pushDeviceCount = await prisma.pushSubscription.count({
      where: { workspaceId: workspace.id },
    });
    const emailConfig = parseJsonSafe<Record<string, unknown>>(
      workspace.emailConfigJson,
      {}
    );
    return NextResponse.json({
      workspace: {
        id: workspace.id,
        name: workspace.name,
        slug: workspace.slug,
        publicKey: workspace.publicKey,
        secretKey: workspace.secretKey,
        webhookSecret: workspace.webhookSecret,
        emailProvider: workspace.emailProvider,
        emailFrom: workspace.emailFrom,
        vapidPublicKey: vapid.publicKey,
        pushDeviceCount,
        emailConfig: {
          resendApiKey: emailConfig.resendApiKey ?? "",
          smtpHost: emailConfig.smtpHost ?? "",
          smtpPort: emailConfig.smtpPort ?? 587,
          smtpUser: emailConfig.smtpUser ?? "",
          smtpPass: emailConfig.smtpPass ?? "",
          smtpSecure: Boolean(emailConfig.smtpSecure ?? false),
        },
      },
    });
  } catch (err) {
    console.error("GET /api/settings error:", err);
    return NextResponse.json({ error: "Failed to load settings" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const workspace = await getDefaultWorkspace();
    const body = await req.json();
    const parsed = patchSettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid settings update", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const existingCfg = parseJsonSafe<Record<string, unknown>>(
      workspace.emailConfigJson,
      {}
    );

    const updated = await prisma.workspace.update({
      where: { id: workspace.id },
      data: {
        ...(d.name !== undefined ? { name: d.name.trim() } : {}),
        ...(d.emailProvider !== undefined ? { emailProvider: d.emailProvider } : {}),
        ...(d.emailFrom !== undefined ? { emailFrom: d.emailFrom.trim() } : {}),
        ...(d.emailConfig !== undefined
          ? {
              emailConfigJson: JSON.stringify({
                ...existingCfg,
                ...d.emailConfig,
                ...(d.emailConfig.smtpPort !== undefined
                  ? { smtpPort: Number(d.emailConfig.smtpPort) || 587 }
                  : {}),
              }),
            }
          : {}),
      },
    });

    return NextResponse.json({
      workspace: {
        id: updated.id,
        name: updated.name,
        slug: updated.slug,
        publicKey: updated.publicKey,
        secretKey: updated.secretKey,
        webhookSecret: updated.webhookSecret,
        emailProvider: updated.emailProvider,
        emailFrom: updated.emailFrom,
        emailConfig: parseJsonSafe<Record<string, unknown>>(updated.emailConfigJson, {}),
      },
    });
  } catch (err) {
    console.error("PATCH /api/settings error:", err);
    return NextResponse.json({ error: "Failed to update settings" }, { status: 500 });
  }
}
