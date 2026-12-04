#!/usr/bin/env node
/**
 * Health & Uptime Polling Probe for Bothra CMS (/api/health)
 *
 * Usage:
 *   APP_URL=https://bothra-cms.vercel.app node scripts/health-check.js
 *   node scripts/health-check.js http://127.0.0.1:3005
 *
 * Exit codes:
 *   0 - Service healthy (HTTP 200 and JSON status === "ok")
 *   1 - Unhealthy, timed out, or malformed response
 */

const baseUrl = (process.argv[2] || process.env.APP_URL || "http://127.0.0.1:3000").replace(/\/+$/, "");
const targetUrl = `${baseUrl}/api/health`;
const timeoutMs = Number(process.env.HEALTH_TIMEOUT_MS || 10000);

async function run() {
  const started = Date.now();
  try {
    const res = await fetch(targetUrl, {
      method: "GET",
      headers: { "Accept": "application/json", "Cache-Control": "no-cache" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const elapsedMs = Date.now() - started;
    const body = await res.json().catch(() => null);

    if (!res.ok || !body || body.status !== "ok") {
      console.error(
        `[HEALTH_FAIL] ${targetUrl} HTTP ${res.status} (${elapsedMs}ms):`,
        JSON.stringify(body)
      );
      process.exit(1);
    }

    console.log(
      `[HEALTH_OK] ${targetUrl} HTTP ${res.status} db=${body.database} latencyMs=${body.latencyMs} probeMs=${elapsedMs}`
    );
  } catch (err) {
    const elapsedMs = Date.now() - started;
    console.error(
      `[HEALTH_ERROR] ${targetUrl} failed after ${elapsedMs}ms:`,
      err instanceof Error ? err.message : String(err)
    );
    process.exit(1);
  }
}

run();
