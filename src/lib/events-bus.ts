import { EventEmitter } from "events";

export interface BellStreamEvent {
  type: "notification.created" | "notification.updated" | "notifications.cleared";
  notification?: {
    id: string;
    channel: string;
    category: string;
    title: string;
    body: string;
    actionUrl: string | null;
    status: string;
    readAt: string | null;
    archivedAt: string | null;
    createdAt: string;
  };
  notificationId?: string;
  status?: string;
  unreadCount?: number;
}

const globalForBus = globalThis as unknown as {
  __signaldeskBus?: EventEmitter;
};

export const notificationBus: EventEmitter =
  globalForBus.__signaldeskBus ?? new EventEmitter();

notificationBus.setMaxListeners(200);
if (!globalForBus.__signaldeskBus) {
  globalForBus.__signaldeskBus = notificationBus;
}

export function channelKey(workspaceId: string, externalUserId: string): string {
  return `bell:${workspaceId}:${externalUserId}`;
}

export function emitBellEvent(
  workspaceId: string,
  externalUserId: string,
  event: BellStreamEvent
): void {
  notificationBus.emit(channelKey(workspaceId, externalUserId), event);
}
