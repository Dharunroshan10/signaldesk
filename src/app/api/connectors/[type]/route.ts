import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ensureDefaultConnectors, getDefaultWorkspace, prisma } from "@/lib/db";
import { parseJsonSafe } from "@/lib/segments";

const patchConnectorSchema = z.object({
  status: z.enum(["connected", "not_configured", "error"]).optional(),
  config: z.record(z.unknown()).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ type: string }> }
) {
  try {
    const { type } = await context.params;
    const workspace = await getDefaultWorkspace();
    await ensureDefaultConnectors(workspace.id);

    const existing = await prisma.connector.findUnique({
      where: { workspaceId_type: { workspaceId: workspace.id, type } },
    });
    if (!existing) {
      return NextResponse.json({ error: "Connector not found" }, { status: 404 });
    }

    const body = await req.json();
    const parsed = patchConnectorSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid connector update", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const currentConfig = parseJsonSafe<Record<string, unknown>>(existing.configJson, {});
    const updated = await prisma.connector.update({
      where: { id: existing.id },
      data: {
        ...(parsed.data.status ? { status: parsed.data.status } : {}),
        ...(parsed.data.config
          ? { configJson: JSON.stringify({ ...currentConfig, ...parsed.data.config }) }
          : {}),
      },
    });

    return NextResponse.json({
      connector: {
        ...updated,
        config: parseJsonSafe<Record<string, unknown>>(updated.configJson, {}),
      },
    });
  } catch (err) {
    console.error("PATCH /api/connectors/[type] error:", err);
    return NextResponse.json(
      { error: "Failed to update connector" },
      { status: 500 }
    );
  }
}
