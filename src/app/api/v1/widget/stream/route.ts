import { NextRequest } from "next/server";
import { CORS_HEADERS, corsJson } from "@/lib/cors";
import { getWorkspaceByPublicKey } from "@/lib/db";
import { channelKey, notificationBus, type BellStreamEvent } from "@/lib/events-bus";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const publicKey = searchParams.get("publicKey") ?? "";
  const userId = searchParams.get("userId") ?? "";

  if (!publicKey || !userId) {
    return corsJson({ error: "publicKey and userId are required" }, 400);
  }

  const workspace = await getWorkspaceByPublicKey(publicKey);
  if (!workspace) {
    return corsJson({ error: "Invalid publicKey" }, 401);
  }

  const key = channelKey(workspace.id, userId);
  const encoder = new TextEncoder();

  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream({
    start(controller) {
      const send = (data: string) => {
        try {
          controller.enqueue(encoder.encode(data));
        } catch {
          // stream closed
        }
      };

      send(`event: ready\ndata: ${JSON.stringify({ connected: true, userId })}\n\n`);

      const onEvent = (event: BellStreamEvent) => {
        send(`data: ${JSON.stringify(event)}\n\n`);
      };

      notificationBus.on(key, onEvent);
      const heartbeat = setInterval(() => {
        send(`: ping\n\n`);
      }, 20000);

      cleanup = () => {
        clearInterval(heartbeat);
        notificationBus.off(key, onEvent);
      };
    },
    cancel() {
      if (cleanup) cleanup();
    },
  });

  req.signal.addEventListener("abort", () => {
    if (cleanup) cleanup();
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      ...CORS_HEADERS,
    },
  });
}
