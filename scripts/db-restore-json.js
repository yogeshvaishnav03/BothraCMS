#!/usr/bin/env node
/**
 * PostgreSQL & SQLite JSON Backup Restore Utility for Bothra CMS
 *
 * Restores full database snapshots exported from GET /api/admin/backup (.json).
 * Compatible with both PostgreSQL (production/staging) and SQLite (local drills).
 *
 * Features:
 *   - Validates backup schema & verifies SHA-256 checksum before touching the DB
 *   - Automatically derives FK-safe topological table order from Prisma DMMF
 *   - Supports --dry-run (safe verification without writes)
 *   - Requires --confirm-restore before wiping & restoring live target rows
 *   - Wraps delete + restore inside a single atomic transaction (automatic rollback on error)
 *   - Safely handles self-referential FKs (e.g. DocumentFolder.parentId, Task.parentTaskId)
 *
 * Usage:
 *   node scripts/db-restore-json.js --file=backup.json --dry-run
 *   DATABASE_URL="postgresql://..." node scripts/db-restore-json.js --file=backup.json --confirm-restore
 *   node scripts/db-restore-json.js --file=backup.json --url="file:./tmp-drill.db" --confirm-restore
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { PrismaClient, Prisma } = require("@prisma/client");

function parseArgs(argv) {
  const args = {
    file: null,
    url: null,
    dryRun: false,
    confirmRestore: false,
    skipChecksum: false,
  };
  for (const arg of argv) {
    if (arg.startsWith("--file=")) args.file = arg.slice("--file=".length);
    else if (arg.startsWith("--url=")) args.url = arg.slice("--url=".length);
    else if (arg === "--dry-run") args.dryRun = true;
    else if (arg === "--confirm-restore") args.confirmRestore = true;
    else if (arg === "--skip-checksum") args.skipChecksum = true;
    else if (!arg.startsWith("--") && !args.file) args.file = arg;
  }
  return args;
}

function toModelKey(modelName) {
  return modelName.charAt(0).toLowerCase() + modelName.slice(1);
}

/**
 * Topologically sort Prisma models so parent tables precede child tables.
 * Handles self-relations cleanly and breaks rare mutual cycles deterministically.
 */
function getTopologicalModelOrder() {
  const models = Prisma.dmmf?.datamodel?.models || [];
  const modelByName = new Map(models.map((m) => [m.name, m]));
  const deps = new Map();

  for (const m of models) {
    const parentSet = new Set();
    for (const f of m.fields) {
      if (f.kind === "object" && Array.isArray(f.relationFromFields) && f.relationFromFields.length > 0) {
        if (f.type !== m.name && modelByName.has(f.type)) {
          parentSet.add(f.type);
        }
      }
    }
    deps.set(m.name, parentSet);
  }

  const sorted = [];
  const remaining = new Set(models.map((m) => m.name));

  while (remaining.size > 0) {
    const ready = [];
    for (const name of remaining) {
      const unresolved = [...deps.get(name)].filter((p) => remaining.has(p));
      if (unresolved.length === 0) ready.push(name);
    }
    if (ready.length === 0) {
      // Break any cyclic reference deterministically by picking lowest unresolved dependency count
      const [fallback] = [...remaining].sort(
        (a, b) =>
          [...deps.get(a)].filter((p) => remaining.has(p)).length -
          [...deps.get(b)].filter((p) => remaining.has(p)).length
      );
      ready.push(fallback);
    }
    for (const name of ready) {
      sorted.push(modelByName.get(name));
      remaining.delete(name);
    }
  }
  return sorted;
}

function normalizeRowForModel(modelMeta, rawRow) {
  const dateFields = new Set(
    modelMeta.fields.filter((f) => f.type === "DateTime").map((f) => f.name)
  );
  const scalarFieldNames = new Set(
    modelMeta.fields.filter((f) => f.kind === "scalar" || f.kind === "enum").map((f) => f.name)
  );

  const row = {};
  for (const [key, val] of Object.entries(rawRow)) {
    if (!scalarFieldNames.has(key)) continue;
    if (dateFields.has(key) && typeof val === "string") {
      const parsed = new Date(val);
      row[key] = Number.isNaN(parsed.getTime()) ? val : parsed;
    } else {
      row[key] = val;
    }
  }

  // Backup endpoints omit passwordHash/password; supply locked sentinel if absent on User
  if (modelMeta.name === "User" && !row.passwordHash) {
    row.passwordHash = "!RESTORED_PASSWORD_RESET_REQUIRED";
  }

  return row;
}

function getSelfFkFields(modelMeta) {
  const selfFks = [];
  for (const f of modelMeta.fields) {
    if (f.kind === "object" && f.type === modelMeta.name && Array.isArray(f.relationFromFields)) {
      for (const fkCol of f.relationFromFields) {
        selfFks.push(fkCol);
      }
    }
  }
  return selfFks;
}

function verifyBackupPayload(parsed, skipChecksum) {
  if (!parsed || typeof parsed !== "object" || !parsed.data || typeof parsed.data !== "object") {
    throw new Error("Invalid backup JSON: missing top-level 'data' object.");
  }

  if (parsed.checksum && !skipChecksum) {
    const { checksum, ...payloadWithoutChecksum } = parsed;
    const canonical = JSON.stringify(payloadWithoutChecksum, null, 2);
    const computed = crypto.createHash("sha256").update(canonical).digest("hex");
    if (computed !== checksum) {
      throw new Error(
        `SHA-256 checksum mismatch! Expected ${checksum}, got ${computed}. Pass --skip-checksum only if you edited the file manually.`
      );
    }
    return { checksumVerified: true, checksum };
  }

  return { checksumVerified: false, checksum: parsed.checksum || null };
}

async function restoreFromJson(options) {
  if (!options.file) {
    console.error("Usage: node scripts/db-restore-json.js --file=<backup.json> [--dry-run | --confirm-restore] [--url=<db-url>]");
    process.exit(1);
  }

  const filePath = path.resolve(options.file);
  if (!fs.existsSync(filePath)) {
    console.error(`[RESTORE ERROR] Backup file not found: ${filePath}`);
    process.exit(1);
  }

  const rawJson = fs.readFileSync(filePath, "utf8");
  const parsed = JSON.parse(rawJson);
  const { checksumVerified } = verifyBackupPayload(parsed, options.skipChecksum);

  const dataMap = new Map(
    Object.entries(parsed.data).map(([k, v]) => [k.toLowerCase(), Array.isArray(v) ? v : []])
  );

  const orderedModels = getTopologicalModelOrder();
  let totalBackupRows = 0;
  const plan = [];

  for (const modelMeta of orderedModels) {
    const key = toModelKey(modelMeta.name);
    const rows = dataMap.get(key.toLowerCase()) || dataMap.get(modelMeta.name.toLowerCase()) || [];
    totalBackupRows += rows.length;
    if (rows.length > 0) {
      plan.push({ modelMeta, key, rows });
    }
  }

  console.log(`[BACKUP VERIFIED] File: ${path.basename(filePath)}`);
  console.log(`[BACKUP META] System=${parsed.system || "Bothra CMS"} Version=${parsed.version || "unknown"} ExportedAt=${parsed.exportedAt || "unknown"}`);
  console.log(`[CHECKSUM] ${checksumVerified ? "SHA-256 VERIFIED" : options.skipChecksum ? "SKIPPED (--skip-checksum)" : "Not present in file"}`);
  console.log(`[RESTORE PLAN] ${plan.length} non-empty tables, ${totalBackupRows} total rows across ${orderedModels.length} schema models.`);

  if (options.dryRun) {
    for (const step of plan) {
      console.log(`  - ${step.modelMeta.name} (${step.key}): ${step.rows.length} rows`);
    }
    console.log("[DRY RUN COMPLETE] No database changes were made.");
    return { dryRun: true, tables: plan.length, rows: totalBackupRows };
  }

  if (!options.confirmRestore) {
    console.error("[SAFETY GUARD] Refusing live overwrite without --confirm-restore (or pass --dry-run to inspect first).");
    process.exit(2);
  }

  const prisma = options.url
    ? new PrismaClient({ datasources: { db: { url: options.url } } })
    : new PrismaClient();

  try {
    let restoredCount = 0;
    const reverseModels = [...orderedModels].reverse();

    await prisma.$transaction(
      async (tx) => {
        // 1. Delete existing rows in child-before-parent order
        for (const modelMeta of reverseModels) {
          const delegate = tx[toModelKey(modelMeta.name)];
          if (delegate?.deleteMany) {
            await delegate.deleteMany({});
          }
        }

        // 2. Re-insert rows in parent-before-child order
        for (const step of plan) {
          const delegate = tx[step.key];
          if (!delegate?.create) {
            console.warn(`[RESTORE WARN] Missing Prisma delegate for ${step.key}, skipping.`);
            continue;
          }

          const selfFks = getSelfFkFields(step.modelMeta);
          const deferredUpdates = [];

          for (const rawRow of step.rows) {
            const normalized = normalizeRowForModel(step.modelMeta, rawRow);
            if (selfFks.length > 0 && normalized.id) {
              const deferred = {};
              let hasSelfFk = false;
              for (const fk of selfFks) {
                if (normalized[fk] !== undefined && normalized[fk] !== null) {
                  deferred[fk] = normalized[fk];
                  normalized[fk] = null;
                  hasSelfFk = true;
                }
              }
              if (hasSelfFk) deferredUpdates.push({ id: normalized.id, data: deferred });
            }
            await delegate.create({ data: normalized });
            restoredCount++;
          }

          // Re-link deferred self-referential foreign keys
          for (const patch of deferredUpdates) {
            await delegate.update({ where: { id: patch.id }, data: patch.data });
          }
        }
      },
      { maxWait: 20_000, timeout: 120_000 }
    );

    console.log(`[RESTORE COMPLETE] Successfully restored ${restoredCount} rows across ${plan.length} tables inside an atomic transaction.`);
    return { dryRun: false, tables: plan.length, rows: restoredCount };
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  restoreFromJson(args).catch((err) => {
    console.error("[RESTORE FAILED]", err?.message || err);
    process.exit(1);
  });
}

module.exports = { restoreFromJson, verifyBackupPayload, getTopologicalModelOrder };
