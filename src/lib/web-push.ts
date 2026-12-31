import type { Workspace } from "@prisma/client";
import * as webpush from "web-push";
import { prisma } from "./db";

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export async function ensureVapidKeys(workspace: Workspace): Promise<VapidConfig> {
  if (workspace.vapidPublicKey && workspace.vapidPrivateKey) {
    return {
      publicKey: workspace.vapidPublicKey,
      privateKey: workspace.vapidPrivateKey,
      subject: workspace.vapidSubject || "mailto:notifications@example.com",
    };
  }

  const keys = webpush.generateVAPIDKeys();
  const subject = workspace.emailFrom?.includes("@")
    ? `mailto:${workspace.emailFrom}`
    : "mailto:notifications@example.com";

  await prisma.workspace.update({
    where: { id: workspace.id },
    data: {
      vapidPublicKey: keys.publicKey,
      vapidPrivateKey: keys.privateKey,
      vapidSubject: subject,
    },
  });

  return {
    publicKey: keys.publicKey,
    privateKey: keys.privateKey,
    subject,
  };
}

export interface WebPushSendResult {
  status: "delivered" | "failed";
  sentDevices: number;
  removedDevices: number;
  providerMessageId?: string;
  errorMessage?: string;
}

export async function sendWebPushToUser(params: {
  workspace: Workspace;
  endUserId: string;
  title: string;
  body: string;
  category: string;
  actionUrl?: string | null;
}): Promise<WebPushSendResult> {
  const subs = await prisma.pushSubscription.findMany({
    where: {
      workspaceId: params.workspace.id,
      endUserId: params.endUserId,
    },
  });

  if (subs.length === 0) {
    return {
      status: "failed",
      sentDevices: 0,
      removedDevices: 0,
      errorMessage: "No browser/phone push subscription registered for this user",
    };
  }

  const vapid = await ensureVapidKeys(params.workspace);
  const payload = JSON.stringify({
    title: params.title,
    body: params.body,
    category: params.category,
    url: params.actionUrl || "/",
    icon: "/icon.svg",
  });

  let sentDevices = 0;
  let removedDevices = 0;
  let lastError: string | undefined;

  for (const sub of subs) {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: {
            p256dh: sub.p256dh,
            auth: sub.auth,
          },
        },
        payload,
        {
          vapidDetails: {
            subject: vapid.subject,
            publicKey: vapid.publicKey,
            privateKey: vapid.privateKey,
          },
          TTL: 60 * 60 * 24,
        }
      );
      sentDevices += 1;
    } catch (err: unknown) {
      const statusCode =
        err && typeof err === "object" && "statusCode" in err
          ? Number((err as { statusCode?: number }).statusCode)
          : undefined;
      if (statusCode === 404 || statusCode === 410) {
        await prisma.pushSubscription
          .delete({ where: { id: sub.id } })
          .catch(() => {});
        removedDevices += 1;
      } else {
        lastError =
          err instanceof Error ? err.message : "Web Push delivery failed";
      }
    }
  }

  if (sentDevices > 0) {
    return {
      status: "delivered",
      sentDevices,
      removedDevices,
      providerMessageId: `push_${sentDevices}dev_${Date.now()}`,
      errorMessage: lastError,
    };
  }

  return {
    status: "failed",
    sentDevices: 0,
    removedDevices,
    errorMessage:
      lastError || "All registered push subscriptions expired or rejected delivery",
  };
}
