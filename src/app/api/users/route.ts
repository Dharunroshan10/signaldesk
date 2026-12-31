import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDefaultWorkspace, prisma } from "@/lib/db";
import { filterUsersBySegment } from "@/lib/segments";

const singleUserSchema = z.object({
  externalId: z.string().min(1),
  email: z.string().email().optional().nullable().or(z.literal("")),
  name: z.string().optional().nullable(),
  source: z.enum(["supabase", "firebase", "stripe", "api", "manual"]).default("manual"),
  plan: z.string().default("free"),
  billingStatus: z.enum(["none", "trialing", "active", "past_due", "canceled"]).default("none"),
  mrrCents: z.number().int().min(0).default(0),
  credits: z.number().int().optional().nullable(),
  tags: z.array(z.string()).optional(),
  attributes: z.record(z.unknown()).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const workspace = await getDefaultWorkspace();
    const { searchParams } = new URL(req.url);
    const q = (searchParams.get("q") ?? "").trim().toLowerCase();
    const plan = (searchParams.get("plan") ?? "").trim();
    const source = (searchParams.get("source") ?? "").trim();
    const billingStatus = (searchParams.get("billingStatus") ?? "").trim();
    const segmentId = (searchParams.get("segmentId") ?? "").trim();

    let users = await prisma.endUser.findMany({
      where: {
        workspaceId: workspace.id,
        ...(plan ? { plan } : {}),
        ...(source ? { source } : {}),
        ...(billingStatus ? { billingStatus } : {}),
      },
      include: {
        _count: { select: { notifications: true, eventLogs: true } },
      },
      orderBy: { updatedAt: "desc" },
    });

    if (segmentId) {
      const seg = await prisma.segment.findFirst({
        where: { id: segmentId, workspaceId: workspace.id },
      });
      if (seg) {
        users = filterUsersBySegment(users, seg);
      } else {
        users = [];
      }
    }

    if (q) {
      users = users.filter((u) => {
        const hay = [u.externalId, u.email ?? "", u.name ?? "", u.plan, u.source, u.tagsJson]
          .join(" ")
          .toLowerCase();
        return hay.includes(q);
      });
    }

    return NextResponse.json({ users, total: users.length });
  } catch (err) {
    console.error("GET /api/users error:", err);
    return NextResponse.json({ error: "Failed to load users" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const workspace = await getDefaultWorkspace();
    const body = await req.json();

    if (Array.isArray(body)) {
      const parsed = z.array(singleUserSchema).safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: "Invalid user batch payload", issues: parsed.error.issues },
          { status: 400 }
        );
      }
      const saved = [];
      for (const u of parsed.data) {
        const emailVal = u.email ? u.email : null;
        const row = await prisma.endUser.upsert({
          where: {
            workspaceId_externalId: {
              workspaceId: workspace.id,
              externalId: u.externalId,
            },
          },
          create: {
            workspaceId: workspace.id,
            externalId: u.externalId,
            email: emailVal,
            name: u.name ?? null,
            source: u.source,
            plan: u.plan,
            billingStatus: u.billingStatus,
            mrrCents: u.mrrCents,
            credits: u.credits ?? null,
            tagsJson: JSON.stringify(u.tags ?? []),
            attributesJson: JSON.stringify(u.attributes ?? {}),
            lastActiveAt: new Date(),
          },
          update: {
            email: emailVal,
            name: u.name ?? null,
            source: u.source,
            plan: u.plan,
            billingStatus: u.billingStatus,
            mrrCents: u.mrrCents,
            credits: u.credits ?? null,
            ...(u.tags ? { tagsJson: JSON.stringify(u.tags) } : {}),
            ...(u.attributes ? { attributesJson: JSON.stringify(u.attributes) } : {}),
            lastActiveAt: new Date(),
          },
        });
        saved.push(row);
      }
      return NextResponse.json({ users: saved, count: saved.length }, { status: 201 });
    }

    const parsed = singleUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid user payload", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const u = parsed.data;
    const emailVal = u.email ? u.email : null;
    const user = await prisma.endUser.upsert({
      where: {
        workspaceId_externalId: {
          workspaceId: workspace.id,
          externalId: u.externalId,
        },
      },
      create: {
        workspaceId: workspace.id,
        externalId: u.externalId,
        email: emailVal,
        name: u.name ?? null,
        source: u.source,
        plan: u.plan,
        billingStatus: u.billingStatus,
        mrrCents: u.mrrCents,
        credits: u.credits ?? null,
        tagsJson: JSON.stringify(u.tags ?? []),
        attributesJson: JSON.stringify(u.attributes ?? {}),
        lastActiveAt: new Date(),
      },
      update: {
        email: emailVal,
        name: u.name ?? null,
        plan: u.plan,
        billingStatus: u.billingStatus,
        mrrCents: u.mrrCents,
        credits: u.credits ?? null,
        ...(u.tags ? { tagsJson: JSON.stringify(u.tags) } : {}),
        ...(u.attributes ? { attributesJson: JSON.stringify(u.attributes) } : {}),
        lastActiveAt: new Date(),
      },
    });

    return NextResponse.json({ user }, { status: 201 });
  } catch (err) {
    console.error("POST /api/users error:", err);
    return NextResponse.json({ error: "Failed to save user" }, { status: 500 });
  }
}
