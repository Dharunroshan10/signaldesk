import { NextResponse } from "next/server";
import { ensureDefaultConnectors, getDefaultWorkspace, prisma } from "@/lib/db";
import { parseJsonSafe } from "@/lib/segments";

export async function GET() {
  try {
    const workspace = await getDefaultWorkspace();
    await ensureDefaultConnectors(workspace.id);

    const connectors = await prisma.connector.findMany({
      where: { workspaceId: workspace.id },
      orderBy: { createdAt: "asc" },
    });

    return NextResponse.json({
      workspace: {
        id: workspace.id,
        name: workspace.name,
        publicKey: workspace.publicKey,
        webhookSecretPreview: `${workspace.webhookSecret.slice(0, 12)}…`,
      },
      connectors: connectors.map((c) => ({
        ...c,
        config: parseJsonSafe<Record<string, unknown>>(c.configJson, {}),
      })),
    });
  } catch (err) {
    console.error("GET /api/connectors error:", err);
    return NextResponse.json(
      { error: "Failed to load connectors" },
      { status: 500 }
    );
  }
}
