import crypto from "crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import { getUserContext } from "@/lib/auth";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { checkRateLimitAsync, getClientIp } from "@/lib/rate-limiter";

export const dynamic = "force-dynamic";

const telemetrySchema = z.object({
  message: z.string().min(1).max(500),
  name: z.string().max(120).optional(),
  stack: z.string().max(2000).optional(),
  digest: z.string().max(120).optional(),
  pathname: z.string().max(300).optional(),
  source: z.enum(["error-boundary", "global-error", "window-onerror", "unhandled-rejection"]),
  userAgent: z.string().max(300).optional(),
  timestamp: z.string().max(64).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const host = req.headers.get("host") || "";
    const origin = req.headers.get("origin");
    if (origin && host) {
      try {
        if (new URL(origin).host !== host) {
          return jsonError("Forbidden origin", "FORBIDDEN", 403);
        }
      } catch {
        return jsonError("Malformed origin", "BAD_REQUEST", 400);
      }
    }

    const ip = getClientIp(req);
    const rate = await checkRateLimitAsync(`telemetry_error:${ip}`, 30, 60_000);
    if (!rate.allowed) {
      return jsonError("Too many error reports", "RATE_LIMITED", 429);
    }

    const rawBody = await req.json().catch(() => null);
    const parsed = telemetrySchema.safeParse(rawBody);
    if (!parsed.success) {
      return jsonError("Invalid telemetry payload", "VALIDATION_ERROR", 400);
    }

    const user = await getUserContext(req).catch(() => null);
    const eventId = crypto.randomUUID().slice(0, 12);

    const logEntry = {
      eventId,
      level: "error",
      channel: "CLIENT_TELEMETRY",
      source: parsed.data.source,
      pathname: parsed.data.pathname || "/",
      name: parsed.data.name || "Error",
      message: parsed.data.message,
      digest: parsed.data.digest,
      userId: user?.userId || null,
      organizationId: user?.organizationId || null,
      role: user?.role || null,
      ip,
      timestamp: new Date().toISOString(),
    };

    console.error("[CLIENT_ERROR]", JSON.stringify(logEntry));

    // Optional external webhook forwarding (e.g. Slack / Discord / BetterStack /PagerDuty)
    const webhookUrl = process.env.ERROR_ALERT_WEBHOOK_URL?.trim();
    if (webhookUrl) {
      await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: `[Bothra CMS] ${logEntry.source} on ${logEntry.pathname}: ${logEntry.message} (event ${eventId})`,
          ...logEntry,
        }),
        signal: AbortSignal.timeout(3000),
      }).catch((err) => {
        console.warn("[CLIENT_ERROR_WEBHOOK_WARN]", err instanceof Error ? err.message : String(err));
      });
    }

    return jsonSuccess({ received: true, eventId }, 202);
  } catch (err) {
    console.warn("[TELEMETRY_ROUTE_WARN]", err instanceof Error ? err.message : String(err));
    return jsonError("Unable to record telemetry", "INTERNAL_ERROR", 500);
  }
}
