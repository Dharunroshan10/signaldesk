import { NextRequest } from "next/server";
import { z } from "zod";
import { corsJson, corsOptions } from "@/lib/cors";
import { getWorkspaceByPublicKey, prisma } from "@/lib/db";

const schema = z.object({
  publicKey: z.string().min(1),
  userId: z.string().min(1),
  preferences: z.object({
    inApp: z.boolean(),
    email: z.boolean(),
    webPush: z.boolean().default(true),
    categories: z.object({
      product: z.boolean(),
      billing: z.boolean(),
      system: z.boolean(),
      marketing: z.boolean(),
    }),
  }),
});

export async function OPTIONS() {
  return corsOptions();
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return corsJson({ error: "Invalid preferences payload" }, 400);
    }

    const workspace = await getWorkspaceByPublicKey(parsed.data.publicKey);
    if (!workspace) {
      return corsJson({ error: "Invalid publicKey" }, 401);
    }

    const user = await prisma.endUser.findUnique({
      where: {
        workspaceId_externalId: {
          workspaceId: workspace.id,
          externalId: parsed.data.userId,
        },
      },
    });
    if (!user) {
      return corsJson({ error: "User not found" }, 404);
    }

    await prisma.endUser.update({
      where: { id: user.id },
      data: { preferencesJson: JSON.stringify(parsed.data.preferences) },
    });

    return corsJson({ ok: true, preferences: parsed.data.preferences });
  } catch (err) {
    console.error("PATCH /api/v1/widget/preferences error:", err);
    return corsJson({ error: "Failed to save preferences" }, 500);
  }
}
