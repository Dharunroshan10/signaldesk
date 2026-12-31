import { NextResponse } from "next/server";
import { seedDatabase } from "../../../../../prisma/seed";

export async function POST() {
  try {
    const workspace = await seedDatabase({ reset: true });
    return NextResponse.json({ ok: true, workspaceId: workspace.id, name: workspace.name });
  } catch (err) {
    console.error("POST /api/settings/reset-demo error:", err);
    return NextResponse.json({ error: "Failed to reset demo data" }, { status: 500 });
  }
}
