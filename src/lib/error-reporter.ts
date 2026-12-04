"use client";

export interface ClientErrorPayload {
  message: string;
  name?: string;
  stack?: string;
  digest?: string;
  pathname?: string;
  source: "error-boundary" | "global-error" | "window-onerror" | "unhandled-rejection";
}

const recentFingerprints = new Map<string, number>();
const DEDUPE_WINDOW_MS = 30_000;

function trim(value: string | undefined, max: number): string | undefined {
  if (!value) return undefined;
  return value.length > max ? value.slice(0, max) : value;
}

/**
 * Best-effort, rate-limited client error reporter.
 * Never throws so an error inside reporting cannot trigger a cascading crash.
 */
export function reportClientError(payload: ClientErrorPayload): void {
  if (typeof window === "undefined") return;

  try {
    const pathname = payload.pathname || window.location.pathname;
    const message = trim(payload.message || "Unknown client error", 500) || "Unknown client error";
    const fingerprint = `${payload.source}:${pathname}:${message}`;
    const now = Date.now();
    const lastSent = recentFingerprints.get(fingerprint);
    if (lastSent && now - lastSent < DEDUPE_WINDOW_MS) {
      return;
    }
    recentFingerprints.set(fingerprint, now);

    // Prevent unbounded growth in long-lived tabs
    if (recentFingerprints.size > 50) {
      for (const [k, ts] of recentFingerprints.entries()) {
        if (now - ts > DEDUPE_WINDOW_MS) recentFingerprints.delete(k);
      }
    }

    const body = JSON.stringify({
      message,
      name: trim(payload.name, 120),
      stack: trim(payload.stack, 2000),
      digest: trim(payload.digest, 120),
      pathname: trim(pathname, 300),
      source: payload.source,
      userAgent: trim(navigator.userAgent, 300),
      timestamp: new Date(now).toISOString(),
    });

    if (typeof navigator.sendBeacon === "function") {
      const blob = new Blob([body], { type: "application/json" });
      if (navigator.sendBeacon("/api/telemetry/error", blob)) {
        return;
      }
    }

    void fetch("/api/telemetry/error", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Telemetry failures must remain silent
  }
}
