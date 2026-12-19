# Bothra CMS audit

## Release recommendation

Hold production release until the recovery and authorization risks below are resolved and the failing tests have been triaged. The production build passed, but it does not establish that all workflows are safe.

## 1. Feature audit

The application includes the following areas. Automated tests cover parts of these workflows. Full business acceptance remains outstanding.

| Area | Evidence and status |
|---|---|
| Login, sessions, roles and tenant administration | Login and protected-route smoke checks passed. Several role and session tests failed. |
| Projects, tasks, reports and budgets | Project listing smoke passed. Project controls and task history tests have failures. |
| Materials, stock, purchasing and vendor orders | Automated workflow failures include order approval expectations. Review approval permissions. |
| Bills, payments, TDS and finance | Bill listing smoke passed. Partial-payment and role tests failed. Duplicate allocation approval still needs validation. |
| Workforce, attendance, payroll and leave | Attendance state and workforce tests failed. Some test fixtures use fields absent from the current schema. |
| Drawings, quality, safety and measurement books | Workflow tests have failures. Measurement tests wrote a repository data file; that test-generated change was reverted. |
| Sales, buyer portal and payments | Some suites could not load missing portal route modules. These workflows remain unverified. |
| Chat, notifications, WhatsApp and uploads | Automated coverage exists, with failures in notification and WhatsApp tests. External delivery was not exercised. |
| Audit, exports, backup and recovery | SQLite copy-and-restore drill passed. The JSON restore drill exposed a critical destructive behavior. |
| Expenses, material pricing and day book | Relevant routes and test files exist. Their end-to-end business flows were not independently exercised. |
| Team and settings | User management tests include a failed non-admin listing expectation. Settings changes require staging verification. |
| Offline and mobile experience | Static mobile checks failed on viewport units, file inputs and native dialogs. Offline synchronization needs device testing. |

### Feature acceptance still required

For each area, test create, read, update, archive or reverse as applicable. Include denied actions for each role and a second tenant. Check database state and audit events after each write. The automated suite contains many source-text assertions, so passing those checks alone does not demonstrate a working user journey.

## 2. Code quality

- TypeScript passed.
- ESLint passed with 18 warnings, including React hook dependencies and image usage.
- Direct production build passed using the isolated database. The normal build wrapper was deliberately bypassed because it runs database preparation.
- Vitest ran 97 files. 66 passed and 31 failed, with 588 tests passing and 48 failing. Some files failed during import, so the test count excludes their tests.
- Failures include missing modules, outdated JWT expectations, schema fixture mismatches and potential behavioral regressions. Triage each before treating it as a product defect.
- Some tests write directly to repository data files. Move these writes into isolated temporary directories.

## 3. Security audit

### Critical recovery risk

The JSON restore script deletes rows from every model before restoring the tables present in the input. It accepts a partial backup without a checksum. In an isolated clone, restoring a one-organization fixture reduced 31 organizations to 1 and left zero users. The transaction succeeded. See [restore logic](scripts/db-restore-json.js#L218).

Require a complete, authenticated backup manifest and verify scope before deletion. Reject organization-only exports for full-database restore. Test password recovery and preserve credentials through an appropriately protected backup process.

### High-priority findings

- The order approval endpoint permits site supervisors, project managers and any user whose name contains a particular string. The test expecting a supervisor to be denied failed. Confirm the intended policy, remove name-based authorization and enforce it consistently across order endpoints. [Approval route](src/app/api/orders/%5Bid%5D/approve/route.ts#L21)
- Startup still creates missing accounts with a hardcoded password and purges named users. The normal build and start invoke preparation. Disable demo provisioning and user purges in production. [Bootstrap](scripts/bootstrap-all-users.js#L44) · [Preparation](scripts/prepare-db.js#L225)
- Organization admins can invoke database synchronization, which calls a seeder that looks up, updates and deletes users globally by email. Remove the seeder from this endpoint and isolate migration privileges. [Sync](src/app/api/admin/db-sync/route.ts#L22) · [Seeder](src/lib/runtime-seeder.ts#L51)
- Login can still invoke the seeder on certain database errors. Remove automatic seeding from request handling. [Login](src/app/api/auth/login/route.ts#L104)
- Malformed site-assignment JSON is treated as an empty list, which grants project managers all-site access. Reject malformed values and distinguish explicit all-site access from missing data. [Auth](src/lib/auth.ts#L138) · [Access checks](src/lib/server-auth.ts#L90)
- Production JWT signing can use another deployment secret or an ephemeral per-process key when the session secret is missing. Require a dedicated strong secret and fail closed. [JWT configuration](src/lib/jwt-secret.ts#L89)
- Payment creation aggregates duplicates, but approval still checks each allocation individually. Fractional paise can also bypass aggregation through intermediate rounding. Require positive integer paise and aggregate again at approval. [Creation](src/services/finance-service.ts#L963) · [Approval](src/services/finance-service.ts#L1155)

`npm audit --omit=dev` reported 2 critical and 5 high dependency findings. Validate deployment-specific exposure and upgrade affected packages with regression testing. The installed Next.js version is 14.2.35. A [Next.js advisory](https://github.com/advisories/GHSA-p293-qw3h-jr36) identifies a critical Windows-hosted server issue in the affected range. The actual production hosting OS was not verified. Audit counts include transitive packages and do not prove exploitability of every finding.

Local smoke checks returned 401 for an unauthenticated project request and 403 for a cookie-authenticated mutation without an origin.

## 4. Performance testing

Production build, isolated SQLite data, 20 requests per endpoint, five concurrent workers. All responses were 200.

| Endpoint | p50 | p95 |
|---|---:|---:|
| Health | 8 ms | 13 ms |
| Projects | 11 ms | 26 ms |
| Tasks | 12 ms | 20 ms |
| Finance bills | 10 ms | 16 ms |

These are local smoke measurements on a small dataset. Production PostgreSQL, large datasets, sustained traffic, slow networks and concurrent writes require staging load tests.

## 5. Device and browser testing

Headless Chrome desktop, Chrome Pixel 5 emulation and Edge desktop passed login and project-page navigation with HTTP 200 and no captured page errors. Safari, Firefox, physical phones and tablets remain untested. The full Playwright suite lists 165 tests and was not run because its default server configuration can reuse an existing server and its fixtures assume pre-seeded accounts.

## 6. Database testing

The SQLite schema was created in an isolated database and used for the test suite. A restored SQLite snapshot passed `PRAGMA integrity_check`.

A separate PostgreSQL 16.16 instance was created on loopback. A PostgreSQL Prisma client was generated from a temporary copy of the schema. Schema push succeeded. The PostgreSQL-backed Vitest run covered 94 files, with 561 tests passing and 48 failing. Three measurement-related files were excluded to limit repository data writes. Some suites also failed during import. Failures include stale JWT expectations, missing modules and business-rule assertions.

All six versioned migrations applied to a fresh PostgreSQL instance. A subsequent Prisma schema comparison found drift. The deployed migrations lack three tables (`MaterialQuotation`, `LiquidatedDamage`, `WorkforceHeadcountComment`), several columns and indexes, and differ in foreign keys and nullability. Create and review a corrective migration before deployment. The temporary server was stopped. Live PostgreSQL, production-scale locking and concurrency remain unverified.

The checked-in schema uses SQLite while the migration lock names PostgreSQL. The preparation script rewrites the schema provider. Use a controlled migration process and validate both deployment targets before release.

## 7. Backup and recovery

The SQLite file backup and restore drill passed on a separate database. The file backup script defaults to `prisma/dev.db` and does not back up PostgreSQL. Its header check does not establish a consistent live snapshot. The JSON restore drill demonstrated the critical issue above.

Before release, rehearse full PostgreSQL recovery using provider-native backups, restore uploads and external storage as well as database records, verify row counts and credentials, and document retention, encryption, off-site storage and recovery objectives. No production backup or restore was attempted.

## 8. Real user testing

No real users participated. Arrange a staging session with an organization admin, project manager, site supervisor, accountant and storekeeper. Use separate organizations and synthetic data.

1. Log in and verify role-specific navigation and site isolation.
2. Create a project and task, submit a site report and record attendance.
3. Request materials, review the request, receive stock and reconcile balances.
4. Record and approve a bill and partial payment, then verify outstanding balances.
5. Check uploads, notifications, mobile usability and offline recovery.
6. Record expected and actual results, evidence and a named owner for each defect. Obtain role-owner sign-off.

## 9. Monitoring and logging

The health endpoint checks database connectivity and reports latency. Client errors are logged and can be forwarded to a configured webhook. Audit events exist for business actions. The command-center handler returns a successful response with zeroed metrics on an internal error, which can hide outages. [Handler](src/app/api/dashboard/command-center/route.ts#L35)

Configure centralized error and latency alerts, database and queue monitoring, log retention, backup failure alerts and synthetic login checks. Verify alert delivery and access controls in staging. No monitoring service or alert delivery was verified.

## 10. Rollback plan

1. Before release, record the deployed commit, image and migration version. Capture and verify a restorable database and object-storage snapshot.
2. Deploy to staging, run smoke and permission tests, and obtain business sign-off.
3. Apply reviewed migrations separately. Keep schema changes backward-compatible with the previous release.
4. If errors or data inconsistencies appear, halt writes and deployment. Roll application traffic back to the previous known-good artifact when schema compatibility allows.
5. If data recovery is needed, restore to a separate database first. Verify counts, balances, tenant boundaries and uploaded files before switching traffic. Reconcile writes since the snapshot.
6. Re-run health, login and finance checks, monitor alerts and document the incident. Agree recovery time and acceptable data loss with the business owner before release.

## Verification boundaries

All database drills and smoke tests used an isolated SQLite database. The audit did not modify application source code or a live database. A test-generated repository data change was restored. Production hosting, real users, external integrations and a full device matrix remain unverified.
