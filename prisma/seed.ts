import { PrismaClient } from "@prisma/client";
import { generateKey } from "../src/lib/crypto";

const prisma = new PrismaClient();

export async function seedDatabase(options?: { reset?: boolean }) {
  if (options?.reset) {
    await prisma.notification.deleteMany();
    await prisma.campaign.deleteMany();
    await prisma.automationRule.deleteMany();
    await prisma.eventLog.deleteMany();
    await prisma.segment.deleteMany();
    await prisma.endUser.deleteMany();
    await prisma.connector.deleteMany();
    await prisma.workspace.deleteMany();
  }

  let workspace = await prisma.workspace.findUnique({
    where: { slug: "kaveri-labs" },
  });

  if (!workspace) {
    workspace = await prisma.workspace.create({
      data: {
        name: "Kaveri Labs",
        slug: "kaveri-labs",
        publicKey: generateKey("pk_live_"),
        secretKey: generateKey("sk_live_"),
        webhookSecret: generateKey("whsec_"),
        emailProvider: "sandbox",
        emailFrom: "notifications@example.com",
        emailConfigJson: "{}",
      },
    });
  }

  const now = Date.now();
  const daysAgo = (d: number) => new Date(now - d * 24 * 60 * 60 * 1000);
  const hoursAgo = (h: number) => new Date(now - h * 60 * 60 * 1000);

  const connectors = [
    {
      type: "supabase",
      name: "Supabase",
      status: "connected",
      eventsReceived: 4,
      lastSyncedAt: hoursAgo(2),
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
      status: "connected",
      eventsReceived: 2,
      lastSyncedAt: hoursAgo(5),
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
      status: "connected",
      eventsReceived: 5,
      lastSyncedAt: hoursAgo(1),
      configJson: JSON.stringify({
        autoTagBilling: true,
        planLookup: { pro: "pro", team: "enterprise", starter: "starter" },
      }),
    },
    {
      type: "custom_api",
      name: "REST API & Bell SDK",
      status: "connected",
      eventsReceived: 2,
      lastSyncedAt: hoursAgo(3),
      configJson: JSON.stringify({ sdkVersion: "1.0.0" }),
    },
  ];

  for (const c of connectors) {
    await prisma.connector.upsert({
      where: { workspaceId_type: { workspaceId: workspace.id, type: c.type } },
      update: options?.reset
        ? {
            status: c.status,
            eventsReceived: c.eventsReceived,
            lastSyncedAt: c.lastSyncedAt,
            configJson: c.configJson,
          }
        : {},
      create: { workspaceId: workspace.id, ...c },
    });
  }

  const sampleUsers = [
    {
      externalId: "usr_karthik_01",
      email: "karthik@example.com",
      name: "Karthik Subramanian",
      source: "supabase",
      plan: "pro",
      billingStatus: "active",
      mrrCents: 4900,
      credits: 420,
      tagsJson: JSON.stringify(["supabase", "stripe", "paid", "early-adopter"]),
      attributesJson: JSON.stringify({ company: "Kaveri Labs", role: "Founder", country: "IN" }),
      lastActiveAt: hoursAgo(1),
    },
    {
      externalId: "usr_maya_02",
      email: "maya.patel@example.com",
      name: "Maya Patel",
      source: "supabase",
      plan: "enterprise",
      billingStatus: "active",
      mrrCents: 19900,
      credits: 2400,
      tagsJson: JSON.stringify(["supabase", "stripe", "paid", "beta"]),
      attributesJson: JSON.stringify({ company: "Northstar AI", role: "CTO", country: "US" }),
      lastActiveAt: hoursAgo(3),
    },
    {
      externalId: "usr_arjun_03",
      email: "arjun.nair@example.com",
      name: "Arjun Nair",
      source: "firebase",
      plan: "free",
      billingStatus: "none",
      mrrCents: 0,
      credits: 0,
      tagsJson: JSON.stringify(["firebase", "credits-exhausted"]),
      attributesJson: JSON.stringify({ company: "PixelCraft", role: "Designer", country: "IN" }),
      lastActiveAt: hoursAgo(4),
    },
    {
      externalId: "usr_elena_04",
      email: "elena.rossi@example.com",
      name: "Elena Rossi",
      source: "stripe",
      plan: "pro",
      billingStatus: "past_due",
      mrrCents: 4900,
      credits: 85,
      tagsJson: JSON.stringify(["stripe", "past_due", "paid"]),
      attributesJson: JSON.stringify({ company: "Studio Lume", role: "Lead", country: "IT" }),
      lastActiveAt: daysAgo(1),
    },
    {
      externalId: "usr_liam_05",
      email: "liam.chen@example.com",
      name: "Liam Chen",
      source: "api",
      plan: "pro",
      billingStatus: "trialing",
      mrrCents: 0,
      credits: 150,
      tagsJson: JSON.stringify(["api", "trial"]),
      attributesJson: JSON.stringify({ company: "VectorFlow", role: "Engineer", country: "SG" }),
      lastActiveAt: hoursAgo(8),
    },
    {
      externalId: "usr_divya_06",
      email: "divya.r@example.com",
      name: "Divya Ramesh",
      source: "supabase",
      plan: "free",
      billingStatus: "none",
      mrrCents: 0,
      credits: 50,
      tagsJson: JSON.stringify(["supabase"]),
      attributesJson: JSON.stringify({ company: "Solo Builder", role: "Founder", country: "IN" }),
      lastActiveAt: daysAgo(12),
    },
    {
      externalId: "usr_noah_07",
      email: "noah.kim@example.com",
      name: "Noah Kim",
      source: "firebase",
      plan: "enterprise",
      billingStatus: "active",
      mrrCents: 19900,
      credits: 1850,
      tagsJson: JSON.stringify(["firebase", "stripe", "paid"]),
      attributesJson: JSON.stringify({ company: "Helios Data", role: "VP Eng", country: "KR" }),
      lastActiveAt: hoursAgo(6),
    },
    {
      externalId: "usr_sofia_08",
      email: "sofia.m@example.com",
      name: "Sofia Mendes",
      source: "api",
      plan: "free",
      billingStatus: "canceled",
      mrrCents: 0,
      credits: 0,
      tagsJson: JSON.stringify(["api", "churned"]),
      attributesJson: JSON.stringify({ company: "Forma Media", role: "Producer", country: "PT" }),
      lastActiveAt: daysAgo(19),
    },
  ];

  const usersByExtId: Record<string, { id: string; externalId: string; name: string | null; email: string | null }> = {};
  for (const u of sampleUsers) {
    const saved = await prisma.endUser.upsert({
      where: { workspaceId_externalId: { workspaceId: workspace.id, externalId: u.externalId } },
      update: {},
      create: { workspaceId: workspace.id, ...u },
    });
    usersByExtId[u.externalId] = saved;
  }

  const existingSegments = await prisma.segment.count({
    where: { workspaceId: workspace.id },
  });

  let paidSegmentId: string | null = null;
  let zeroCreditsSegmentId: string | null = null;
  let pastDueSegmentId: string | null = null;

  if (existingSegments === 0) {
    const sPaid = await prisma.segment.create({
      data: {
        workspaceId: workspace.id,
        name: "Paid customers",
        description: "Active Pro and Enterprise subscribers synced from Stripe or database.",
        matchType: "all",
        rulesJson: JSON.stringify([
          { field: "billingStatus", operator: "equals", value: "active" },
          { field: "mrrCents", operator: "gt", value: "0" },
        ]),
      },
    });
    paidSegmentId = sPaid.id;

    const sZero = await prisma.segment.create({
      data: {
        workspaceId: workspace.id,
        name: "Free users with zero credits",
        description: "Free tier accounts that exhausted AI generation credits.",
        matchType: "all",
        rulesJson: JSON.stringify([
          { field: "plan", operator: "equals", value: "free" },
          { field: "credits", operator: "lte", value: "0" },
        ]),
      },
    });
    zeroCreditsSegmentId = sZero.id;

    const sPastDue = await prisma.segment.create({
      data: {
        workspaceId: workspace.id,
        name: "Past-due billing risk",
        description: "Subscribers whose latest Stripe invoice failed.",
        matchType: "all",
        rulesJson: JSON.stringify([
          { field: "billingStatus", operator: "equals", value: "past_due" },
        ]),
      },
    });
    pastDueSegmentId = sPastDue.id;

    await prisma.segment.create({
      data: {
        workspaceId: workspace.id,
        name: "Inactive over 7 days",
        description: "Users who have not opened the app in more than one week.",
        matchType: "all",
        rulesJson: JSON.stringify([
          { field: "lastActiveDaysAgo", operator: "gt", value: "7" },
        ]),
      },
    });
  } else {
    const segs = await prisma.segment.findMany({ where: { workspaceId: workspace.id } });
    paidSegmentId = segs.find((s) => s.name === "Paid customers")?.id ?? null;
    zeroCreditsSegmentId = segs.find((s) => s.name === "Free users with zero credits")?.id ?? null;
    pastDueSegmentId = segs.find((s) => s.name === "Past-due billing risk")?.id ?? null;
  }

  const existingRules = await prisma.automationRule.count({
    where: { workspaceId: workspace.id },
  });

  if (existingRules === 0) {
    await prisma.automationRule.createMany({
      data: [
        {
          workspaceId: workspace.id,
          name: "Welcome new Supabase signups",
          description: "Sends an in-app welcome note and sandbox email when a Supabase profile is inserted.",
          enabled: true,
          triggerEvent: "supabase.user_created",
          channelsJson: JSON.stringify(["in_app", "email"]),
          category: "system",
          titleTemplate: "Welcome to Kaveri Labs, {{name}}",
          bodyTemplate: "Your account is live on the {{plan}} plan with {{credits}} starter credits.",
          actionUrlTemplate: "/dashboard",
          runsCount: 3,
          lastRunAt: hoursAgo(2),
        },
        {
          workspaceId: workspace.id,
          name: "Stripe payment failed alert",
          description: "Alerts past-due subscribers immediately over both in-app bell and email.",
          enabled: true,
          triggerEvent: "stripe.payment_failed",
          segmentId: pastDueSegmentId,
          channelsJson: JSON.stringify(["in_app", "email"]),
          category: "billing",
          titleTemplate: "Action needed: invoice payment failed",
          bodyTemplate: "Hi {{name}}, your latest {{plan}} renewal could not be processed. Update your card to keep access.",
          actionUrlTemplate: "/billing",
          runsCount: 1,
          lastRunAt: daysAgo(1),
        },
        {
          workspaceId: workspace.id,
          name: "Zero credits upgrade nudge",
          description: "Notifies free-tier users when their AI credits hit zero.",
          enabled: true,
          triggerEvent: "credits.depleted",
          segmentId: zeroCreditsSegmentId,
          channelsJson: JSON.stringify(["in_app"]),
          category: "product",
          titleTemplate: "You are out of AI credits",
          bodyTemplate: "Upgrade from {{plan}} to Pro to unlock 500 monthly credits and priority queues.",
          actionUrlTemplate: "/pricing",
          runsCount: 1,
          lastRunAt: hoursAgo(4),
        },
      ],
    });
  }

  const existingCampaigns = await prisma.campaign.count({
    where: { workspaceId: workspace.id },
  });

  if (existingCampaigns === 0) {
    const campPaid = await prisma.campaign.create({
      data: {
        workspaceId: workspace.id,
        name: "Faster batch rendering for paid plans",
        type: "broadcast",
        segmentId: paidSegmentId,
        channelsJson: JSON.stringify(["in_app", "email"]),
        category: "product",
        title: "Priority rendering is live for {{plan}} plans",
        body: "Hi {{name}}, your workspace now runs batch jobs on dedicated workers with faster turnaround.",
        actionUrl: "/changelog",
        status: "sent",
        recipientCount: 3,
        deliveredCount: 6,
        readCount: 2,
        failedCount: 0,
        createdAt: hoursAgo(6),
      },
    });

    const campBilling = await prisma.campaign.create({
      data: {
        workspaceId: workspace.id,
        name: "Stripe payment failed alert (stripe.payment_failed)",
        type: "automation",
        segmentId: pastDueSegmentId,
        channelsJson: JSON.stringify(["in_app", "email"]),
        category: "billing",
        title: "Action needed: invoice payment failed",
        body: "Hi Elena Rossi, your latest pro renewal could not be processed. Update your card to keep access.",
        actionUrl: "/billing",
        status: "sent",
        recipientCount: 1,
        deliveredCount: 2,
        readCount: 0,
        failedCount: 0,
        createdAt: daysAgo(1),
      },
    });

    const campCredits = await prisma.campaign.create({
      data: {
        workspaceId: workspace.id,
        name: "Zero credits upgrade nudge (credits.depleted)",
        type: "automation",
        segmentId: zeroCreditsSegmentId,
        channelsJson: JSON.stringify(["in_app"]),
        category: "product",
        title: "You are out of AI credits",
        body: "Upgrade from free to Pro to unlock 500 monthly credits and priority queues.",
        actionUrl: "/pricing",
        status: "sent",
        recipientCount: 1,
        deliveredCount: 1,
        readCount: 0,
        failedCount: 0,
        createdAt: hoursAgo(4),
      },
    });

    const paidRecipients = [
      usersByExtId["usr_karthik_01"],
      usersByExtId["usr_maya_02"],
      usersByExtId["usr_noah_07"],
    ];

    for (let i = 0; i < paidRecipients.length; i++) {
      const u = paidRecipients[i];
      const isRead = i < 2;
      const planName = i === 0 ? "pro" : "enterprise";
      await prisma.notification.create({
        data: {
          workspaceId: workspace.id,
          campaignId: campPaid.id,
          endUserId: u.id,
          channel: "in_app",
          category: "product",
          title: `Priority rendering is live for ${planName} plans`,
          body: `Hi ${u.name}, your workspace now runs batch jobs on dedicated workers with faster turnaround.`,
          actionUrl: "/changelog",
          status: isRead ? "read" : "delivered",
          readAt: isRead ? hoursAgo(3) : null,
          createdAt: hoursAgo(6),
        },
      });
      await prisma.notification.create({
        data: {
          workspaceId: workspace.id,
          campaignId: campPaid.id,
          endUserId: u.id,
          channel: "email",
          category: "product",
          title: `Priority rendering is live for ${planName} plans`,
          body: `Hi ${u.name}, your workspace now runs batch jobs on dedicated workers with faster turnaround.`,
          actionUrl: "/changelog",
          status: "sandbox_captured",
          providerMessageId: `sbx_seed_${i}`,
          metadataJson: JSON.stringify({
            emailTo: u.email,
            emailFrom: workspace.emailFrom,
            emailProvider: "sandbox",
            emailHtml: `<div style="font-family:sans-serif;padding:24px;background:#191b1f;color:#eff0f2;border-radius:8px;"><h2>Priority rendering is live for ${planName} plans</h2><p>Hi ${u.name}, your workspace now runs batch jobs on dedicated workers with faster turnaround.</p></div>`,
          }),
          createdAt: hoursAgo(6),
        },
      });
    }

    await prisma.notification.create({
      data: {
        workspaceId: workspace.id,
        campaignId: campBilling.id,
        endUserId: usersByExtId["usr_elena_04"].id,
        channel: "in_app",
        category: "billing",
        title: "Action needed: invoice payment failed",
        body: "Hi Elena Rossi, your latest pro renewal could not be processed. Update your card to keep access.",
        actionUrl: "/billing",
        status: "delivered",
        createdAt: daysAgo(1),
      },
    });
    await prisma.notification.create({
      data: {
        workspaceId: workspace.id,
        campaignId: campBilling.id,
        endUserId: usersByExtId["usr_elena_04"].id,
        channel: "email",
        category: "billing",
        title: "Action needed: invoice payment failed",
        body: "Hi Elena Rossi, your latest pro renewal could not be processed. Update your card to keep access.",
        actionUrl: "/billing",
        status: "sandbox_captured",
        providerMessageId: "sbx_seed_billing",
        metadataJson: JSON.stringify({
          emailTo: "elena.rossi@example.com",
          emailFrom: workspace.emailFrom,
          emailProvider: "sandbox",
          emailHtml: `<div style="font-family:sans-serif;padding:24px;background:#191b1f;color:#eff0f2;border-radius:8px;"><h2>Action needed: invoice payment failed</h2><p>Hi Elena Rossi, your latest pro renewal could not be processed. Update your card to keep access.</p></div>`,
        }),
        createdAt: daysAgo(1),
      },
    });

    await prisma.notification.create({
      data: {
        workspaceId: workspace.id,
        campaignId: campCredits.id,
        endUserId: usersByExtId["usr_arjun_03"].id,
        channel: "in_app",
        category: "product",
        title: "You are out of AI credits",
        body: "Upgrade from free to Pro to unlock 500 monthly credits and priority queues.",
        actionUrl: "/pricing",
        status: "delivered",
        createdAt: hoursAgo(4),
      },
    });

    await prisma.eventLog.createMany({
      data: [
        {
          workspaceId: workspace.id,
          endUserId: usersByExtId["usr_karthik_01"].id,
          externalUserId: "usr_karthik_01",
          source: "supabase",
          eventName: "supabase.user_created",
          payloadJson: JSON.stringify({ table: "profiles", type: "INSERT", record: { id: "usr_karthik_01", email: "karthik@example.com", plan: "pro" } }),
          automationsTriggered: 1,
          createdAt: hoursAgo(2),
        },
        {
          workspaceId: workspace.id,
          endUserId: usersByExtId["usr_elena_04"].id,
          externalUserId: "usr_elena_04",
          source: "stripe",
          eventName: "stripe.payment_failed",
          payloadJson: JSON.stringify({ type: "invoice.payment_failed", amount_due: 4900, customer_email: "elena.rossi@example.com" }),
          automationsTriggered: 1,
          createdAt: daysAgo(1),
        },
        {
          workspaceId: workspace.id,
          endUserId: usersByExtId["usr_arjun_03"].id,
          externalUserId: "usr_arjun_03",
          source: "firebase",
          eventName: "credits.depleted",
          payloadJson: JSON.stringify({ uid: "usr_arjun_03", remaining: 0, model: "image-gen-v3" }),
          automationsTriggered: 1,
          createdAt: hoursAgo(4),
        },
        {
          workspaceId: workspace.id,
          endUserId: usersByExtId["usr_maya_02"].id,
          externalUserId: "usr_maya_02",
          source: "stripe",
          eventName: "stripe.subscription_activated",
          payloadJson: JSON.stringify({ type: "checkout.session.completed", plan: "enterprise", amount_total: 19900 }),
          automationsTriggered: 0,
          createdAt: daysAgo(2),
        },
      ],
    });
  }

  return workspace;
}

if (require.main === module) {
  seedDatabase()
    .then((ws) => {
      console.log(`Seeded SignalDesk workspace: ${ws.name} (${ws.id})`);
      return prisma.$disconnect();
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
