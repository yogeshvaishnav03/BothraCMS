import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { createSessionToken } from "@/lib/auth";
import { GET as listBills, POST as createBill } from "@/app/api/finance/bills/route";
import { POST as createPayment } from "@/app/api/finance/payments/route";

describe("Day Book Allocate-to-Bill & /api/finance/bills Status Query Tests", () => {
  const stamp = Date.now();
  const orgId = `test-org-bill-alloc-${stamp}`;
  const userId = `usr-bill-alloc-${stamp}`;
  const partyId = `pty-bill-alloc-${stamp}`;
  const projectId = `prj-bill-alloc-${stamp}`;
  const siteId = `sit-bill-alloc-${stamp}`;
  let token = "";

  const authedReq = (url: string, method = "GET", body?: any) =>
    new NextRequest(new URL(url, "http://localhost:3000"), {
      method,
      headers: {
        cookie: `buildtrack_session=${token}`,
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });

  beforeAll(async () => {
    await prisma.organization.create({
      data: { id: orgId, name: "Bill Allocation Test Org", currency: "INR" },
    });
    await prisma.user.create({
      data: {
        id: userId,
        organizationId: orgId,
        name: "Test Admin",
        email: `admin-alloc-${stamp}@test.local`,
        passwordHash: "hash",
        role: "ORG_ADMIN",
      },
    });
    await prisma.site.create({
      data: {
        id: siteId,
        organizationId: orgId,
        name: "Test Site",
        code: `TS-${String(stamp).slice(-4)}`,
        address: "Test Address",
      },
    });
    await prisma.project.create({
      data: {
        id: projectId,
        organizationId: orgId,
        siteId,
        name: "BOTHRA INTERNATIONAL",
        code: `BO-${String(stamp).slice(-4)}`,
        status: "ACTIVE",
        managerUserId: userId,
      },
    });
    await prisma.party.create({
      data: {
        id: partyId,
        organizationId: orgId,
        name: "Raju electrician",
        partyType: "CONTRACTOR",
      },
    });

    token = await createSessionToken({
      userId,
      email: `admin-alloc-${stamp}@test.local`,
      name: "Test Admin",
      role: "ORG_ADMIN",
      organizationId: orgId,
    });
  });

  afterAll(async () => {
    await prisma.organization.delete({ where: { id: orgId } }).catch(() => {});
  });

  it("returns unpaid POSTED bills and supports comma-separated status=POSTED,CHALLAN while reflecting partial/full payments", async () => {
    // 1. Register an unpaid POSTED bill (₹50,000 = 5,000,000 paise)
    const billRes1 = await createBill(
      authedReq("/api/finance/bills", "POST", {
        partyId,
        projectId,
        billNumber: "BI-002/26-27",
        billDate: new Date().toISOString(),
        status: "POSTED",
        lines: [{ description: "Electrical work", lineTotal: 5_000_000 }],
      })
    );
    expect(billRes1.status).toBe(201);
    const createdBill1 = (await billRes1.json()).data;

    // 2. Register a second bill that we will pay in full
    const billRes2 = await createBill(
      authedReq("/api/finance/bills", "POST", {
        partyId,
        projectId,
        billNumber: "BI-003/26-27",
        billDate: new Date().toISOString(),
        status: "POSTED",
        lines: [{ description: "Wiring materials", lineTotal: 1_000_000 }],
      })
    );
    expect(billRes2.status).toBe(201);
    const createdBill2 = (await billRes2.json()).data;

    // Pay Bill 2 in full
    const payRes = await createPayment(
      authedReq("/api/finance/payments", "POST", {
        partyId,
        projectId,
        amount: 1_000_000,
        paymentDate: new Date().toISOString(),
        method: "BANK_TRANSFER",
        referenceNumber: `REF-${stamp}`,
        idempotencyKey: `idem-${stamp}`,
        autoApprove: true,
        allocations: [{ billId: createdBill2.id, amount: 1_000_000 }],
      })
    );
    expect(payRes.status).toBe(201);

    // 3. Query /api/finance/bills?partyId=...&status=POSTED,CHALLAN (same call Day Book uses)
    const listRes = await listBills(
      authedReq(`/api/finance/bills?partyId=${partyId}&status=POSTED,CHALLAN`)
    );
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    expect(listJson.success).toBe(true);
    expect(Array.isArray(listJson.data)).toBe(true);
    expect(listJson.data.length).toBe(2);

    const unpaidBills = listJson.data.filter(
      (b: any) =>
        (b.status !== "CHALLAN" || (b.totalAmount && b.totalAmount > 0)) &&
        (b.outstandingAmount ?? b.totalAmount) > 0
    );
    expect(unpaidBills.length).toBe(1);
    expect(unpaidBills[0].id).toBe(createdBill1.id);
    expect(unpaidBills[0].billNumber).toBe("BI-002/26-27");
    expect(unpaidBills[0].outstandingAmount).toBe(5_000_000);
  });
});
