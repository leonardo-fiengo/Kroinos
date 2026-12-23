import { hasAdminSession } from "@/lib/admin-auth";
import { acceptAnalyticsEvent, allowAnalyticsRequest, analyticsEnabled, classifyEvent } from "@/lib/analytics";
import { AnalyticsBodyTooLarge, hasTrackingOptOut, readBoundedAnalyticsJson, sameOriginAnalyticsRequest } from "@/lib/analytics-core.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function status(code) {
  return new Response(null, { status: code, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request) {
  if (!sameOriginAnalyticsRequest(request)) return status(403);
  if (!analyticsEnabled() || hasTrackingOptOut(request.headers) || (await hasAdminSession())) return status(204);
  if (!/^application\/json(?:\s*;\s*charset\s*=\s*utf-8)?$/i.test(request.headers.get("content-type") || "")) return status(415);
  if (!allowAnalyticsRequest()) return status(429);

  let payload;
  try {
    payload = await readBoundedAnalyticsJson(request);
  } catch (error) {
    return status(error instanceof AnalyticsBodyTooLarge ? 413 : 400);
  }
  const event = classifyEvent(payload);
  if (!event) return status(400);

  try {
    const outcome = await acceptAnalyticsEvent(event);
    return status({ accepted: 202, disabled: 204, unknown: 400, limit: 429 }[outcome]);
  } catch {
    return status(503);
  }
}
