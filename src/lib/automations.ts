import type { EndUser, Workspace } from "@prisma/client";
import { prisma } from "./db";
import {
  dispatchNotifications,
  type NotificationCategory,
  type NotificationChannel,
} from "./dispatcher";
import { evaluateSegment, parseJsonSafe, type SegmentRule } from "./segments";

export interface ProcessEventInput {
  workspace: Workspace;
  endUser?: EndUser | null;
  externalUserId?: string | null;
  source: string;
  eventName: string;
  payload?: Record<string, unknown>;
}

export interface TriggeredRuleResult {
  ruleId: string;
  ruleName: string;
  campaignId: string;
  deliveredCount: number;
  failedCount: number;
  skippedCount: number;
}

export async function processEventAndTriggerAutomations(
  input: ProcessEventInput
): Promise<{
  eventLogId: string;
  triggered: TriggeredRuleResult[];
}> {
  let user = input.endUser ?? null;
  const externalUserId = input.externalUserId ?? user?.externalId ?? null;

  if (!user && externalUserId) {
    user = await prisma.endUser.findUnique({
      where: {
        workspaceId_externalId: {
          workspaceId: input.workspace.id,
          externalId: externalUserId,
        },
      },
    });
  }

  const eventLog = await prisma.eventLog.create({
    data: {
      workspaceId: input.workspace.id,
      endUserId: user?.id ?? null,
      externalUserId,
      source: input.source,
      eventName: input.eventName,
      payloadJson: JSON.stringify(input.payload ?? {}),
      processed: true,
      automationsTriggered: 0,
    },
  });

  if (!user) {
    return { eventLogId: eventLog.id, triggered: [] };
  }

  const rules = await prisma.automationRule.findMany({
    where: {
      workspaceId: input.workspace.id,
      enabled: true,
      OR: [{ triggerEvent: input.eventName }, { triggerEvent: "*" }],
    },
    include: { segment: true },
  });

  const triggered: TriggeredRuleResult[] = [];

  for (const rule of rules) {
    if (rule.segment) {
      const parsedRules = parseJsonSafe<SegmentRule[]>(rule.segment.rulesJson, []);
      if (!evaluateSegment(user, rule.segment.matchType, parsedRules)) {
        continue;
      }
    }

    const channels = parseJsonSafe<NotificationChannel[]>(rule.channelsJson, ["in_app"]);
    const campaign = await prisma.campaign.create({
      data: {
        workspaceId: input.workspace.id,
        name: `${rule.name} (${input.eventName})`,
        type: "automation",
        segmentId: rule.segmentId,
        automationRuleId: rule.id,
        channelsJson: JSON.stringify(channels),
        category: rule.category,
        title: rule.titleTemplate,
        body: rule.bodyTemplate,
        actionUrl: rule.actionUrlTemplate,
        status: "sent",
      },
    });

    const summary = await dispatchNotifications({
      workspace: input.workspace,
      recipients: [user],
      channels,
      category: rule.category as NotificationCategory,
      title: rule.titleTemplate,
      body: rule.bodyTemplate,
      actionUrl: rule.actionUrlTemplate,
      campaignId: campaign.id,
      eventContext: input.payload ?? {},
      metadata: {
        automationRuleId: rule.id,
        automationRuleName: rule.name,
        eventName: input.eventName,
        eventLogId: eventLog.id,
      },
    });

    await prisma.automationRule.update({
      where: { id: rule.id },
      data: {
        runsCount: { increment: 1 },
        lastRunAt: new Date(),
      },
    });

    triggered.push({
      ruleId: rule.id,
      ruleName: rule.name,
      campaignId: campaign.id,
      deliveredCount: summary.deliveredCount,
      failedCount: summary.failedCount,
      skippedCount: summary.skippedCount,
    });
  }

  if (triggered.length > 0) {
    await prisma.eventLog.update({
      where: { id: eventLog.id },
      data: { automationsTriggered: triggered.length },
    });
  }

  return { eventLogId: eventLog.id, triggered };
}
