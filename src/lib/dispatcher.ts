import type { EndUser, Workspace } from "@prisma/client";
import { prisma } from "./db";
import { sendEmail } from "./email";
import { emitBellEvent } from "./events-bus";
import { isChannelAllowed, parsePreferences } from "./preferences";
import { renderTemplate } from "./templates";
import { sendWebPushToUser } from "./web-push";

export type NotificationChannel = "in_app" | "email" | "web_push";
export type NotificationCategory = "product" | "billing" | "system" | "marketing";

export interface DispatchInput {
  workspace: Workspace;
  recipients: EndUser[];
  channels: NotificationChannel[];
  category: NotificationCategory;
  title: string;
  body: string;
  actionUrl?: string | null;
  campaignId?: string | null;
  eventContext?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

export interface DispatchSummary {
  recipientCount: number;
  attemptedCount: number;
  deliveredCount: number;
  failedCount: number;
  skippedCount: number;
  notificationIds: string[];
}

export async function dispatchNotifications(
  input: DispatchInput
): Promise<DispatchSummary> {
  const uniqueChannels = Array.from(new Set(input.channels)).filter(
    (c): c is NotificationChannel =>
      c === "in_app" || c === "email" || c === "web_push"
  );

  let attemptedCount = 0;
  let deliveredCount = 0;
  let failedCount = 0;
  let skippedCount = 0;
  const notificationIds: string[] = [];

  for (const user of input.recipients) {
    const prefs = parsePreferences(user.preferencesJson);
    const renderedTitle = renderTemplate(input.title, {
      user,
      event: input.eventContext,
    });
    const renderedBody = renderTemplate(input.body, {
      user,
      event: input.eventContext,
    });
    const renderedActionUrl = input.actionUrl
      ? renderTemplate(input.actionUrl, { user, event: input.eventContext })
      : null;

    for (const channel of uniqueChannels) {
      attemptedCount += 1;
      const perm = isChannelAllowed(prefs, channel, input.category);

      if (!perm.allowed) {
        skippedCount += 1;
        const skipped = await prisma.notification.create({
          data: {
            workspaceId: input.workspace.id,
            campaignId: input.campaignId ?? null,
            endUserId: user.id,
            channel,
            category: input.category,
            title: renderedTitle,
            body: renderedBody,
            actionUrl: renderedActionUrl || null,
            status: "skipped_preference",
            errorMessage: perm.reason ?? "Muted by user preference",
            metadataJson: JSON.stringify(input.metadata ?? {}),
          },
        });
        notificationIds.push(skipped.id);
        continue;
      }

      if (channel === "in_app") {
        const created = await prisma.notification.create({
          data: {
            workspaceId: input.workspace.id,
            campaignId: input.campaignId ?? null,
            endUserId: user.id,
            channel: "in_app",
            category: input.category,
            title: renderedTitle,
            body: renderedBody,
            actionUrl: renderedActionUrl || null,
            status: "delivered",
            metadataJson: JSON.stringify(input.metadata ?? {}),
          },
        });
        deliveredCount += 1;
        notificationIds.push(created.id);

        const unreadCount = await prisma.notification.count({
          where: {
            workspaceId: input.workspace.id,
            endUserId: user.id,
            channel: "in_app",
            status: "delivered",
          },
        });

        emitBellEvent(input.workspace.id, user.externalId, {
          type: "notification.created",
          notification: {
            id: created.id,
            channel: created.channel,
            category: created.category,
            title: created.title,
            body: created.body,
            actionUrl: created.actionUrl,
            status: created.status,
            readAt: null,
            archivedAt: null,
            createdAt: created.createdAt.toISOString(),
          },
          unreadCount,
        });
      } else if (channel === "email") {
        if (!user.email) {
          failedCount += 1;
          const failed = await prisma.notification.create({
            data: {
              workspaceId: input.workspace.id,
              campaignId: input.campaignId ?? null,
              endUserId: user.id,
              channel: "email",
              category: input.category,
              title: renderedTitle,
              body: renderedBody,
              actionUrl: renderedActionUrl || null,
              status: "failed",
              errorMessage: "User does not have an email address",
              metadataJson: JSON.stringify(input.metadata ?? {}),
            },
          });
          notificationIds.push(failed.id);
          continue;
        }

        const result = await sendEmail({
          provider: input.workspace.emailProvider,
          from: input.workspace.emailFrom,
          configJson: input.workspace.emailConfigJson,
          to: user.email,
          subject: renderedTitle,
          body: renderedBody,
          category: input.category,
          actionUrl: renderedActionUrl || null,
          workspaceName: input.workspace.name,
        });

        const created = await prisma.notification.create({
          data: {
            workspaceId: input.workspace.id,
            campaignId: input.campaignId ?? null,
            endUserId: user.id,
            channel: "email",
            category: input.category,
            title: renderedTitle,
            body: renderedBody,
            actionUrl: renderedActionUrl || null,
            status: result.status,
            providerMessageId: result.providerMessageId ?? null,
            errorMessage: result.errorMessage ?? null,
            metadataJson: JSON.stringify({
              ...(input.metadata ?? {}),
              emailTo: user.email,
              emailFrom: input.workspace.emailFrom,
              emailProvider: input.workspace.emailProvider,
              emailHtml: result.html,
              emailText: result.text,
            }),
          },
        });
        notificationIds.push(created.id);

        if (result.status === "failed") {
          failedCount += 1;
        } else {
          deliveredCount += 1;
        }
      } else if (channel === "web_push") {
        const pushRes = await sendWebPushToUser({
          workspace: input.workspace,
          endUserId: user.id,
          title: renderedTitle,
          body: renderedBody,
          category: input.category,
          actionUrl: renderedActionUrl || null,
        });

        const created = await prisma.notification.create({
          data: {
            workspaceId: input.workspace.id,
            campaignId: input.campaignId ?? null,
            endUserId: user.id,
            channel: "web_push",
            category: input.category,
            title: renderedTitle,
            body: renderedBody,
            actionUrl: renderedActionUrl || null,
            status: pushRes.status,
            providerMessageId: pushRes.providerMessageId ?? null,
            errorMessage: pushRes.errorMessage ?? null,
            metadataJson: JSON.stringify({
              ...(input.metadata ?? {}),
              sentDevices: pushRes.sentDevices,
              removedDevices: pushRes.removedDevices,
            }),
          },
        });
        notificationIds.push(created.id);

        if (pushRes.status === "failed") {
          failedCount += 1;
        } else {
          deliveredCount += 1;
        }
      }
    }
  }

  if (input.campaignId) {
    await prisma.campaign.update({
      where: { id: input.campaignId },
      data: {
        recipientCount: input.recipients.length,
        deliveredCount,
        failedCount,
      },
    });
  }

  return {
    recipientCount: input.recipients.length,
    attemptedCount,
    deliveredCount,
    failedCount,
    skippedCount,
    notificationIds,
  };
}
