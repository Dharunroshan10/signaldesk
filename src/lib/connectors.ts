import type { EndUser, Workspace } from "@prisma/client";
import { processEventAndTriggerAutomations, type TriggeredRuleResult } from "./automations";
import { ensureDefaultConnectors, prisma } from "./db";
import { parseAttributes, parseJsonSafe, parseTags } from "./segments";

export interface ConnectorResult {
  connector: string;
  eventName: string;
  user: EndUser | null;
  eventLogId: string;
  triggered: TriggeredRuleResult[];
  action: "created" | "updated" | "ignored" | "deleted";
}

function mergeTags(existingJson: string, add: string[] = [], remove: string[] = []): string {
  const set = new Set(parseTags(existingJson));
  for (const tag of add) {
    if (tag.trim()) set.add(tag.trim());
  }
  for (const tag of remove) {
    set.delete(tag.trim());
  }
  return JSON.stringify(Array.from(set));
}

function mergeAttrs(
  existingJson: string,
  incoming: Record<string, unknown>
): string {
  const current = parseAttributes(existingJson);
  return JSON.stringify({ ...current, ...incoming });
}

async function markConnectorSynced(
  workspaceId: string,
  type: "supabase" | "firebase" | "stripe" | "custom_api",
  name: string
): Promise<void> {
  await ensureDefaultConnectors(workspaceId);
  await prisma.connector.upsert({
    where: { workspaceId_type: { workspaceId, type } },
    update: {
      status: "connected",
      eventsReceived: { increment: 1 },
      lastSyncedAt: new Date(),
    },
    create: {
      workspaceId,
      type,
      name,
      status: "connected",
      eventsReceived: 1,
      lastSyncedAt: new Date(),
    },
  });
}

function readStringField(
  obj: Record<string, unknown>,
  field: string
): string | undefined {
  const v = obj[field];
  if (v === null || v === undefined || v === "") return undefined;
  return String(v);
}

function readNumberField(
  obj: Record<string, unknown>,
  field: string
): number | undefined {
  const v = obj[field];
  if (v === null || v === undefined || v === "") return undefined;
  const n = Number(v);
  return Number.isNaN(n) ? undefined : Math.round(n);
}

export async function handleSupabaseWebhook(
  workspace: Workspace,
  payload: Record<string, unknown>
): Promise<ConnectorResult> {
  const connector = await prisma.connector.findUnique({
    where: { workspaceId_type: { workspaceId: workspace.id, type: "supabase" } },
  });
  const cfg = parseJsonSafe<Record<string, string>>(connector?.configJson, {});
  const externalIdField = cfg.externalIdField || "id";
  const emailField = cfg.emailField || "email";
  const nameField = cfg.nameField || "full_name";
  const planField = cfg.planField || "plan";
  const creditsField = cfg.creditsField || "credits";

  const webhookType = String(payload.type ?? "INSERT").toUpperCase();
  const record = (
    payload.record && typeof payload.record === "object"
      ? payload.record
      : payload.old_record && typeof payload.old_record === "object"
      ? payload.old_record
      : payload
  ) as Record<string, unknown>;

  const externalId =
    readStringField(record, externalIdField) ??
    readStringField(record, "user_id") ??
    readStringField(record, "id");

  await markConnectorSynced(workspace.id, "supabase", "Supabase");

  if (!externalId) {
    const res = await processEventAndTriggerAutomations({
      workspace,
      source: "supabase",
      eventName: "supabase.webhook_received",
      payload,
    });
    return {
      connector: "supabase",
      eventName: "supabase.webhook_received",
      user: null,
      eventLogId: res.eventLogId,
      triggered: res.triggered,
      action: "ignored",
    };
  }

  const existing = await prisma.endUser.findUnique({
    where: { workspaceId_externalId: { workspaceId: workspace.id, externalId } },
  });

  if (webhookType === "DELETE") {
    const res = await processEventAndTriggerAutomations({
      workspace,
      endUser: existing,
      externalUserId: externalId,
      source: "supabase",
      eventName: "supabase.user_deleted",
      payload,
    });
    if (existing) {
      await prisma.endUser.update({
        where: { id: existing.id },
        data: { tagsJson: mergeTags(existing.tagsJson, ["deleted"]) },
      });
    }
    return {
      connector: "supabase",
      eventName: "supabase.user_deleted",
      user: existing,
      eventLogId: res.eventLogId,
      triggered: res.triggered,
      action: "deleted",
    };
  }

  const email = readStringField(record, emailField) ?? readStringField(record, "email");
  const name =
    readStringField(record, nameField) ??
    readStringField(record, "name") ??
    readStringField(record, "full_name");
  const plan = readStringField(record, planField) ?? readStringField(record, "plan");
  const credits =
    readNumberField(record, creditsField) ?? readNumberField(record, "credits");

  const extraAttrs: Record<string, unknown> = {
    supabaseTable: payload.table ?? cfg.table ?? "profiles",
  };
  for (const [k, v] of Object.entries(record)) {
    if (
      ![externalIdField, emailField, nameField, planField, creditsField].includes(k) &&
      (typeof v === "string" || typeof v === "number" || typeof v === "boolean")
    ) {
      extraAttrs[k] = v;
    }
  }

  const user = await prisma.endUser.upsert({
    where: { workspaceId_externalId: { workspaceId: workspace.id, externalId } },
    create: {
      workspaceId: workspace.id,
      externalId,
      email: email ?? null,
      name: name ?? null,
      source: "supabase",
      plan: plan ?? "free",
      billingStatus: plan && plan !== "free" ? "active" : "none",
      credits: credits ?? null,
      tagsJson: JSON.stringify(plan && plan !== "free" ? ["supabase", "paid"] : ["supabase"]),
      attributesJson: JSON.stringify(extraAttrs),
      lastActiveAt: new Date(),
    },
    update: {
      email: email ?? existing?.email ?? null,
      name: name ?? existing?.name ?? null,
      plan: plan ?? existing?.plan ?? "free",
      credits: credits !== undefined ? credits : existing?.credits ?? null,
      attributesJson: mergeAttrs(existing?.attributesJson ?? "{}", extraAttrs),
      tagsJson: mergeTags(
        existing?.tagsJson ?? "[]",
        ["supabase", ...(plan && plan !== "free" ? ["paid"] : [])]
      ),
      lastActiveAt: new Date(),
    },
  });

  const eventName = existing ? "supabase.user_updated" : "supabase.user_created";
  const res = await processEventAndTriggerAutomations({
    workspace,
    endUser: user,
    externalUserId: user.externalId,
    source: "supabase",
    eventName,
    payload: { ...payload, table: payload.table ?? cfg.table ?? "profiles" },
  });

  return {
    connector: "supabase",
    eventName,
    user,
    eventLogId: res.eventLogId,
    triggered: res.triggered,
    action: existing ? "updated" : "created",
  };
}

export async function handleFirebaseWebhook(
  workspace: Workspace,
  payload: Record<string, unknown>
): Promise<ConnectorResult> {
  const connector = await prisma.connector.findUnique({
    where: { workspaceId_type: { workspaceId: workspace.id, type: "firebase" } },
  });
  const cfg = parseJsonSafe<Record<string, string>>(connector?.configJson, {});
  const externalIdField = cfg.externalIdField || "uid";
  const emailField = cfg.emailField || "email";
  const nameField = cfg.nameField || "displayName";
  const planField = cfg.planField || "plan";
  const creditsField = cfg.creditsField || "credits";

  const dataObj = (
    payload.data && typeof payload.data === "object" ? payload.data : {}
  ) as Record<string, unknown>;
  const claims = (
    payload.customClaims && typeof payload.customClaims === "object"
      ? payload.customClaims
      : {}
  ) as Record<string, unknown>;
  const merged = { ...dataObj, ...claims, ...payload };

  const externalId =
    readStringField(merged, externalIdField) ??
    readStringField(merged, "uid") ??
    readStringField(merged, "id");

  await markConnectorSynced(workspace.id, "firebase", "Firebase");

  if (!externalId) {
    const res = await processEventAndTriggerAutomations({
      workspace,
      source: "firebase",
      eventName: "firebase.webhook_received",
      payload,
    });
    return {
      connector: "firebase",
      eventName: "firebase.webhook_received",
      user: null,
      eventLogId: res.eventLogId,
      triggered: res.triggered,
      action: "ignored",
    };
  }

  const existing = await prisma.endUser.findUnique({
    where: { workspaceId_externalId: { workspaceId: workspace.id, externalId } },
  });

  const email = readStringField(merged, emailField) ?? readStringField(merged, "email");
  const name =
    readStringField(merged, nameField) ??
    readStringField(merged, "displayName") ??
    readStringField(merged, "name");
  const plan = readStringField(merged, planField) ?? readStringField(merged, "plan");
  const credits =
    readNumberField(merged, creditsField) ?? readNumberField(merged, "credits");

  const extraAttrs: Record<string, unknown> = {
    firebaseEventType: payload.eventType ?? "auth.user.created",
  };
  for (const [k, v] of Object.entries(dataObj)) {
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
      extraAttrs[k] = v;
    }
  }
  for (const [k, v] of Object.entries(claims)) {
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
      extraAttrs[k] = v;
    }
  }

  const user = await prisma.endUser.upsert({
    where: { workspaceId_externalId: { workspaceId: workspace.id, externalId } },
    create: {
      workspaceId: workspace.id,
      externalId,
      email: email ?? null,
      name: name ?? null,
      source: "firebase",
      plan: plan ?? "free",
      billingStatus: plan && plan !== "free" ? "active" : "none",
      credits: credits ?? null,
      tagsJson: JSON.stringify(plan && plan !== "free" ? ["firebase", "paid"] : ["firebase"]),
      attributesJson: JSON.stringify(extraAttrs),
      lastActiveAt: new Date(),
    },
    update: {
      email: email ?? existing?.email ?? null,
      name: name ?? existing?.name ?? null,
      plan: plan ?? existing?.plan ?? "free",
      credits: credits !== undefined ? credits : existing?.credits ?? null,
      attributesJson: mergeAttrs(existing?.attributesJson ?? "{}", extraAttrs),
      tagsJson: mergeTags(
        existing?.tagsJson ?? "[]",
        ["firebase", ...(plan && plan !== "free" ? ["paid"] : [])]
      ),
      lastActiveAt: new Date(),
    },
  });

  const eventName = existing ? "firebase.user_updated" : "firebase.user_created";
  const res = await processEventAndTriggerAutomations({
    workspace,
    endUser: user,
    externalUserId: user.externalId,
    source: "firebase",
    eventName,
    payload,
  });

  return {
    connector: "firebase",
    eventName,
    user,
    eventLogId: res.eventLogId,
    triggered: res.triggered,
    action: existing ? "updated" : "created",
  };
}

export async function handleStripeWebhook(
  workspace: Workspace,
  payload: Record<string, unknown>
): Promise<ConnectorResult> {
  await markConnectorSynced(workspace.id, "stripe", "Stripe");

  const stripeType = String(payload.type ?? "unknown");
  const dataContainer = (
    payload.data && typeof payload.data === "object"
      ? (payload.data as Record<string, unknown>).object
      : payload
  ) as Record<string, unknown>;

  const obj = dataContainer ?? {};
  const metadata = (
    obj.metadata && typeof obj.metadata === "object" ? obj.metadata : {}
  ) as Record<string, unknown>;

  const email =
    readStringField(obj, "customer_email") ??
    readStringField(obj, "email") ??
    readStringField(metadata, "email") ??
    (obj.customer_details && typeof obj.customer_details === "object"
      ? readStringField(obj.customer_details as Record<string, unknown>, "email")
      : undefined);

  const externalUserId =
    readStringField(metadata, "userId") ??
    readStringField(metadata, "externalId") ??
    readStringField(obj, "client_reference_id") ??
    readStringField(obj, "customer");

  const stripeCustomerId =
    typeof obj.customer === "string" ? obj.customer : readStringField(obj, "id");

  let existing: EndUser | null = null;
  if (externalUserId) {
    existing = await prisma.endUser.findUnique({
      where: {
        workspaceId_externalId: { workspaceId: workspace.id, externalId: externalUserId },
      },
    });
  }
  if (!existing && email) {
    existing = await prisma.endUser.findFirst({
      where: { workspaceId: workspace.id, email },
    });
  }

  let nextPlan = existing?.plan ?? readStringField(metadata, "plan") ?? "pro";
  let nextStatus = existing?.billingStatus ?? "active";
  let nextMrr = existing?.mrrCents ?? 0;
  let addTags: string[] = ["stripe"];
  let removeTags: string[] = [];
  let normalizedEvent = `stripe.${stripeType}`;

  const amount =
    readNumberField(obj, "amount_total") ??
    readNumberField(obj, "amount_paid") ??
    readNumberField(obj, "amount_due");

  if (stripeType === "checkout.session.completed") {
    nextStatus = "active";
    nextPlan = readStringField(metadata, "plan") ?? "pro";
    if (amount !== undefined) nextMrr = amount;
    addTags = ["stripe", "paid"];
    removeTags = ["past_due", "churned"];
    normalizedEvent = "stripe.subscription_activated";
  } else if (
    stripeType === "customer.subscription.created" ||
    stripeType === "customer.subscription.updated"
  ) {
    const subStatus = readStringField(obj, "status") ?? "active";
    nextStatus = subStatus === "trialing" ? "trialing" : subStatus === "past_due" ? "past_due" : subStatus === "canceled" ? "canceled" : "active";
    nextPlan = readStringField(metadata, "plan") ?? (nextStatus === "canceled" ? "free" : existing?.plan || "pro");
    if (amount !== undefined) nextMrr = amount;
    const items = obj.items as { data?: Array<{ price?: { unit_amount?: number; nickname?: string } }> } | undefined;
    const firstPrice = items?.data?.[0]?.price;
    if (firstPrice?.unit_amount !== undefined) nextMrr = firstPrice.unit_amount;
    if (firstPrice?.nickname && !metadata.plan) nextPlan = firstPrice.nickname.toLowerCase();

    if (nextStatus === "active") {
      addTags = ["stripe", "paid"];
      removeTags = ["past_due", "churned"];
      normalizedEvent = "stripe.subscription_activated";
    } else if (nextStatus === "past_due") {
      addTags = ["stripe", "past_due"];
      normalizedEvent = "stripe.payment_failed";
    } else if (nextStatus === "canceled") {
      addTags = ["stripe", "churned"];
      removeTags = ["paid"];
      nextMrr = 0;
      normalizedEvent = "stripe.subscription_canceled";
    }
  } else if (stripeType === "customer.subscription.deleted") {
    nextStatus = "canceled";
    nextPlan = "free";
    nextMrr = 0;
    addTags = ["stripe", "churned"];
    removeTags = ["paid", "past_due"];
    normalizedEvent = "stripe.subscription_canceled";
  } else if (stripeType === "invoice.payment_failed") {
    nextStatus = "past_due";
    addTags = ["stripe", "past_due"];
    normalizedEvent = "stripe.payment_failed";
  } else if (stripeType === "invoice.paid") {
    nextStatus = "active";
    if (amount !== undefined && amount > 0) nextMrr = amount;
    addTags = ["stripe", "paid"];
    removeTags = ["past_due"];
    normalizedEvent = "stripe.invoice_paid";
  }

  const finalExternalId = existing?.externalId ?? externalUserId ?? (email ? `stripe_${email}` : "");

  if (!finalExternalId) {
    const res = await processEventAndTriggerAutomations({
      workspace,
      source: "stripe",
      eventName: normalizedEvent,
      payload,
    });
    return {
      connector: "stripe",
      eventName: normalizedEvent,
      user: null,
      eventLogId: res.eventLogId,
      triggered: res.triggered,
      action: "ignored",
    };
  }

  const attrsPatch: Record<string, unknown> = {
    stripeEventType: stripeType,
    ...(stripeCustomerId ? { stripeCustomerId } : {}),
  };

  const user = existing
    ? await prisma.endUser.update({
        where: { id: existing.id },
        data: {
          email: email ?? existing.email,
          plan: nextPlan,
          billingStatus: nextStatus,
          mrrCents: nextMrr,
          tagsJson: mergeTags(existing.tagsJson, addTags, removeTags),
          attributesJson: mergeAttrs(existing.attributesJson, attrsPatch),
          lastActiveAt: new Date(),
        },
      })
    : await prisma.endUser.create({
        data: {
          workspaceId: workspace.id,
          externalId: finalExternalId,
          email: email ?? null,
          name: readStringField(metadata, "name") ?? (email ? email.split("@")[0] : null),
          source: "stripe",
          plan: nextPlan,
          billingStatus: nextStatus,
          mrrCents: nextMrr,
          tagsJson: JSON.stringify(addTags),
          attributesJson: JSON.stringify(attrsPatch),
          lastActiveAt: new Date(),
        },
      });

  const eventContext: Record<string, unknown> = {
    ...payload,
    stripeEventType: stripeType,
    amount: amount !== undefined ? `$${(amount / 100).toFixed(2)}` : undefined,
    plan: nextPlan,
  };

  const res = await processEventAndTriggerAutomations({
    workspace,
    endUser: user,
    externalUserId: user.externalId,
    source: "stripe",
    eventName: normalizedEvent,
    payload: eventContext,
  });

  return {
    connector: "stripe",
    eventName: normalizedEvent,
    user,
    eventLogId: res.eventLogId,
    triggered: res.triggered,
    action: existing ? "updated" : "created",
  };
}
