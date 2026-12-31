import { CORS_HEADERS } from "@/lib/cors";
import { getBellSdkScript } from "@/lib/sdk-script";

export async function GET() {
  return new Response(getBellSdkScript(), {
    status: 200,
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-store",
      ...CORS_HEADERS,
    },
  });
}
