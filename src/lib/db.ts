import { PrismaClient, type Workspace } from "@prisma/client";
import { generateKey } from "./crypto";

const globalForPrisma = globalThis as unknown as {
  __prisma?: PrismaClient;
};

export const prisma =
  globalForPrisma.__prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.__prisma = prisma;
}

export const DEFAULT_CONNECTORS = [
  {
    type: "supabase",
    name: "Supabase",
    configJson: JSON.stringify({
      table: "profiles",
      externalIdField: "id",
      emailField: "email",
      nameField: "full_name",
      planField: "plan",
      creditsField: "credits",
    }),
  },
  {
    type: "firebase",
    name: "Firebase",
    configJson: JSON.stringify({
      collection: "users",
      externalIdField: "uid",
      emailField: "email",
      nameField: "displayName",
      planField: "plan",
      creditsField: "credits",
    }),
  },
  {
    type: "stripe",
    name: "Stripe",
    configJson: JSON.stringify({
      planLookup: {
        pro: "pro",
        team: "enterprise",
        starter: "starter",
      },
      autoTagBilling: true,
    }),
  },
  {
    type: "custom_api",
    name: "REST API & Bell SDK",
    configJson: JSON.stringify({
      sdkVersion: "1.0.0",
    }),
  },
] as const;

export async function ensureDefaultConnectors(workspaceId: string): Promise<void> {
  for (const conn of DEFAULT_CONNECTORS) {
    await prisma.connector.upsert({
      where: {
        workspaceId_type: { workspaceId, type: conn.type },
      },
      update: {},
      create: {
        workspaceId,
        type: conn.type,
        name: conn.name,
        status: "not_configured",
        configJson: conn.configJson,
      },
    });
  }
}

export async function getDefaultWorkspace(): Promise<Workspace> {
  const existing = await prisma.workspace.findFirst({
    orderBy: { createdAt: "asc" },
  });
  if (existing) {
    return existing;
  }

  const created = await prisma.workspace.create({
    data: {
      name: "My Workspace",
      slug: "default",
      publicKey: generateKey("pk_live_"),
      secretKey: generateKey("sk_live_"),
      webhookSecret: generateKey("whsec_"),
      emailProvider: "sandbox",
      emailFrom: "notifications@example.com",
      emailConfigJson: "{}",
    },
  });
  await ensureDefaultConnectors(created.id);
  return created;
}

export async function getWorkspaceById(id: string): Promise<Workspace | null> {
  return prisma.workspace.findUnique({ where: { id } });
}

export async function getWorkspaceBySecretKey(
  secretKey: string
): Promise<Workspace | null> {
  if (!secretKey) return null;
  return prisma.workspace.findUnique({ where: { secretKey } });
}

export async function getWorkspaceByPublicKey(
  publicKey: string
): Promise<Workspace | null> {
  if (!publicKey) return null;
  return prisma.workspace.findUnique({ where: { publicKey } });
}
