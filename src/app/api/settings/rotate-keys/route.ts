import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { generateKey } from "@/lib/crypto";
import { getDefaultWorkspace, prisma } from "@/lib/db";

const rotateSchema = z.object({
  target: z.enum(["publicKey", "secretKey", "webhookSecret", "all"]).default("secretKey"),
});

export async function POST(req: NextRequest) {
  try {
    const workspace = await getDefaultWorkspace();
    const body = await req.json().catch(() => ({}));
    const parsed = rotateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid rotation target" }, { status: 400 });
    }

    const t = parsed.data.target;
    const data: Record<string, string> = {};
    if (t === "publicKey" || t === "all") data.publicKey = generateKey("pk_live_");
    if (t === "secretKey" || t === "all") data.secretKey = generateKey("sk_live_");
    if (t === "webhookSecret" || t === "all") data.webhookSecret = generateKey("whsec_");

    const updated = await prisma.workspace.update({
      where: { id: workspace.id },
      data,
    });

    return NextResponse.json({
      publicKey: updated.publicKey,
      secretKey: updated.secretKey,
      webhookSecret: updated.webhookSecret,
    });
  } catch (err) {
    console.error("POST /api/settings/rotate-keys error:", err);
    return NextResponse.json({ error: "Failed to rotate keys" }, { status: 500 });
  }
}
