import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { createSessionToken, SESSION_COOKIE_NAME } from "@/lib/auth";

vi.mock("@/services/staff-alerts", () => ({
  alertStaffNow: vi.fn().mockResolvedValue(undefined),
  isQuietHour: vi.fn().mockReturnValue(false),
}));

vi.mock("@/lib/push", () => ({
  pushToPeople: vi.fn().mockResolvedValue(undefined),
}));

import { GET as getApprovals } from "@/app/api/approvals/route";
import { GET as getComments, POST as postComment } from "@/app/api/approvals/comments/route";
import { GET as getFinancePayments } from "@/app/api/finance/payments/route";

describe("Approval Requests - Questions & Comments Thread", () => {
  const testOrgId = `org-appr-comments-${Date.now()}`;
  let superAdminUser: any;
  let supervisorUser: any;
  let unrelatedUser: any;
  let superAdminToken: string;
  let supervisorToken: string;
  let unrelatedToken: string;
  let site: any;
  let project: any;
  let party: any;
  let material: any;
  let materialRequest: any;
  let payment: any;

  beforeAll(async () => {
    await prisma.organization.create({
      data: {
        id: testOrgId,
        name: "Approval Comments Test Org",
      },
    });

    const ts = Date.now();
    superAdminUser = await prisma.user.create({
      data: {
        organizationId: testOrgId,
        name: "Master Super Admin",
        email: `super-${ts}@bothracms.com`,
        passwordHash: "dummy-hash",
        role: "SUPER_ADMIN",
        status: "ACTIVE",
      },
    });

    supervisorUser = await prisma.user.create({
      data: {
        organizationId: testOrgId,
        name: "Ranjan Sharma",
        email: `ranjan-${ts}@bothracms.com`,
        passwordHash: "dummy-hash",
        role: "SITE_SUPERVISOR",
        status: "ACTIVE",
      },
    });

    unrelatedUser = await prisma.user.create({
      data: {
        organizationId: testOrgId,
        name: "Viewer User",
        email: `viewer-${ts}@bothracms.com`,
        passwordHash: "dummy-hash",
        role: "VIEWER",
        status: "ACTIVE",
      },
    });

    superAdminToken = await createSessionToken({
      userId: superAdminUser.id,
      email: superAdminUser.email,
      role: superAdminUser.role,
      organizationId: testOrgId,
    });

    supervisorToken = await createSessionToken({
      userId: supervisorUser.id,
      email: supervisorUser.email,
      role: supervisorUser.role,
      organizationId: testOrgId,
    });

    unrelatedToken = await createSessionToken({
      userId: unrelatedUser.id,
      email: unrelatedUser.email,
      role: unrelatedUser.role,
      organizationId: testOrgId,
    });

    site = await prisma.site.create({
      data: {
        organizationId: testOrgId,
        code: `SITE-${String(ts).slice(-4)}`,
        name: "Peva Nagar",
        address: "Peva Nagar, Jodhpur",
      },
    });

    project = await prisma.project.create({
      data: {
        organizationId: testOrgId,
        siteId: site.id,
        name: "Peva Nagar Project",
        code: `PN-${String(ts).slice(-4)}`,
        status: "ACTIVE",
      },
    });

    party = await prisma.party.create({
      data: {
        organizationId: testOrgId,
        name: "Sohaib Ji",
        partyType: "CONTRACTOR",
      },
    });

    material = await prisma.material.create({
      data: {
        organizationId: testOrgId,
        sku: `CHUNAI-${String(ts).slice(-4)}`,
        name: "CHUNAI KHANDE",
        unitCode: "TON",
      },
    });

    materialRequest = await prisma.materialRequest.create({
      data: {
        organizationId: testOrgId,
        projectId: project.id,
        requestNumber: `MR-CMT-${String(ts).slice(-4)}`,
        requestedById: supervisorUser.id,
        status: "PENDING",
        notes: `[ASSIGNED:${superAdminUser.id}] CHUNAI KHADNE KI GADI CHAHIYE`,
        items: {
          create: [
            {
              materialId: material.id,
              description: "CHUNAI KHANDE",
              quantity: 18,
              unitCode: "TON",
            },
          ],
        },
      },
    });

    payment = await prisma.payment.create({
      data: {
        organizationId: testOrgId,
        projectId: project.id,
        partyId: party.id,
        recipientType: "CONTRACTOR",
        recipientName: "Sohaib Ji",
        amount: 2000000,
        method: "BANK_TRANSFER",
        referenceNumber: `PAY-CMT-${ts}`,
        idempotencyKey: `idem-cmt-${ts}`,
        paymentDate: new Date(),
        status: "PENDING_APPROVAL",
        approvalQuery: "Contractor tiles payment",
        createdBy: supervisorUser.id,
      },
    });
  });

  afterAll(async () => {
    try {
      await prisma.notification.deleteMany({ where: { organizationId: testOrgId } });
      await prisma.auditEvent.deleteMany({ where: { organizationId: testOrgId } });
      await prisma.materialRequestItem.deleteMany({ where: { request: { organizationId: testOrgId } } });
      await prisma.materialRequest.deleteMany({ where: { organizationId: testOrgId } });
      await prisma.payment.deleteMany({ where: { organizationId: testOrgId } });
      await prisma.material.deleteMany({ where: { organizationId: testOrgId } });
      await prisma.party.deleteMany({ where: { organizationId: testOrgId } });
      await prisma.project.deleteMany({ where: { organizationId: testOrgId } });
      await prisma.site.deleteMany({ where: { organizationId: testOrgId } });
      await prisma.user.deleteMany({ where: { organizationId: testOrgId } });
      await prisma.organization.deleteMany({ where: { id: testOrgId } });
    } catch (e) {
      console.warn("Cleanup warning:", e);
    }
  });

  const makeAuthRequest = (url: string, token: string, init?: RequestInit) =>
    new NextRequest(new URL(url, "http://localhost:3000"), {
      ...init,
      headers: {
        "Content-Type": "application/json",
        Cookie: `${SESSION_COOKIE_NAME}=${token}`,
        ...(init?.headers || {}),
      },
    });

  it("allows Super Admin to ask a question on a Material Request and notifies the requester", async () => {
    const req = makeAuthRequest("http://localhost:3000/api/approvals/comments", superAdminToken, {
      method: "POST",
      body: JSON.stringify({
        entityType: "MATERIAL_REQUEST",
        entityId: materialRequest.id,
        message: "Why do we need 18 TON urgently today? Which floor is it for?",
      }),
    });

    const res = await postComment(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data.comment.authorName).toBe("Master Super Admin");
    expect(json.data.comment.authorRole).toBe("SUPER_ADMIN");
    expect(json.data.comment.message).toBe(
      "Why do we need 18 TON urgently today? Which floor is it for?"
    );

    const notif = await prisma.notification.findFirst({
      where: {
        organizationId: testOrgId,
        userId: supervisorUser.id,
        entityType: "MATERIAL_REQUEST",
        entityId: materialRequest.id,
      },
    });
    expect(notif).toBeTruthy();
    expect(notif?.message).toContain("Why do we need 18 TON urgently today?");
    expect(notif?.href).toContain(`openApprovalId=${encodeURIComponent(materialRequest.id)}`);
    expect(notif?.href).toContain("openApprovalType=MATERIAL_REQUEST");
    expect(notif?.href).toContain("focusComments=1");
  });

  it("allows requester (Site Supervisor) to reply and notifies Super Admin", async () => {
    const req = makeAuthRequest("http://localhost:3000/api/approvals/comments", supervisorToken, {
      method: "POST",
      body: JSON.stringify({
        entityType: "MATERIAL_REQUEST",
        entityId: materialRequest.id,
        message: "Basement retaining wall masonry starts tomorrow morning.",
      }),
    });

    const res = await postComment(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data.comment.authorName).toBe("Ranjan Sharma");

    const notifForAdmin = await prisma.notification.findFirst({
      where: {
        organizationId: testOrgId,
        userId: superAdminUser.id,
        entityType: "MATERIAL_REQUEST",
        entityId: materialRequest.id,
      },
    });
    expect(notifForAdmin).toBeTruthy();
    expect(notifForAdmin?.message).toContain("Basement retaining wall masonry");
    expect(notifForAdmin?.href).toContain(`openApprovalId=${encodeURIComponent(materialRequest.id)}`);
    expect(notifForAdmin?.href).toContain("focusComments=1");
  });

  it("returns comments chronologically inside GET /api/approvals and GET /api/approvals/comments", async () => {
    const listRes = await getApprovals(
      makeAuthRequest("http://localhost:3000/api/approvals", superAdminToken)
    );
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    const mrItem = listJson.data.items.find((it: any) => it.id === materialRequest.id);
    expect(mrItem).toBeDefined();
    expect(mrItem.comments).toHaveLength(2);
    expect(mrItem.comments[0].authorRole).toBe("SUPER_ADMIN");
    expect(mrItem.comments[1].authorRole).toBe("SITE_SUPERVISOR");

    const singleRes = await getComments(
      makeAuthRequest(
        `http://localhost:3000/api/approvals/comments?entityType=MATERIAL_REQUEST&entityId=${materialRequest.id}`,
        supervisorToken
      )
    );
    expect(singleRes.status).toBe(200);
    const singleJson = await singleRes.json();
    expect(singleJson.data.comments).toHaveLength(2);
  });

  it("supports comments on Payment / Expense requests seamlessly", async () => {
    const res = await postComment(
      makeAuthRequest("http://localhost:3000/api/approvals/comments", superAdminToken, {
        method: "POST",
        body: JSON.stringify({
          entityType: "PAYMENT",
          entityId: payment.id,
          message: "Please confirm sq.ft tiles measurement before releasing 20k.",
        }),
      })
    );
    expect(res.status).toBe(200);

    const listRes = await getApprovals(
      makeAuthRequest("http://localhost:3000/api/approvals", supervisorToken)
    );
    const listJson = await listRes.json();
    const payItem = listJson.data.items.find((it: any) => it.id === payment.id);
    expect(payItem?.comments).toHaveLength(1);
    expect(payItem?.comments[0].message).toContain("sq.ft tiles measurement");
  });

  it("rejects empty comments with 400 and unauthorized users with 403", async () => {
    const emptyRes = await postComment(
      makeAuthRequest("http://localhost:3000/api/approvals/comments", superAdminToken, {
        method: "POST",
        body: JSON.stringify({
          entityType: "PAYMENT",
          entityId: payment.id,
          message: "   ",
        }),
      })
    );
    expect(emptyRes.status).toBe(400);

    const forbiddenPost = await postComment(
      makeAuthRequest("http://localhost:3000/api/approvals/comments", unrelatedToken, {
        method: "POST",
        body: JSON.stringify({
          entityType: "PAYMENT",
          entityId: payment.id,
          message: "Unauthorized comment",
        }),
      })
    );
    expect(forbiddenPost.status).toBe(403);

    const forbiddenGet = await getComments(
      makeAuthRequest(
        `http://localhost:3000/api/approvals/comments?entityType=PAYMENT&entityId=${payment.id}`,
        unrelatedToken
      )
    );
    expect(forbiddenGet.status).toBe(403);
  });

  it("supports comments on POSTED (Paid) payments in Finance and deep-links to /finance", async () => {
    const paidPayment = await prisma.payment.create({
      data: {
        organizationId: testOrgId,
        projectId: project.id,
        partyId: party.id,
        recipientType: "CONTRACTOR",
        recipientName: "Vijendar JI GHASAI",
        amount: 1880000,
        method: "UPI",
        referenceNumber: `PAY-PAID-${Date.now()}`,
        idempotencyKey: `idem-paid-${Date.now()}`,
        paymentDate: new Date(),
        status: "POSTED",
        approvalQuery: "Labour payment",
        createdBy: supervisorUser.id,
      },
    });

    const postRes = await postComment(
      makeAuthRequest("http://localhost:3000/api/approvals/comments", superAdminToken, {
        method: "POST",
        body: JSON.stringify({
          entityType: "PAYMENT",
          entityId: paidPayment.id,
          message: "Why was 18,800 paid in cash/UPI without bill?",
        }),
      })
    );
    expect(postRes.status).toBe(200);

    const notif = await prisma.notification.findFirst({
      where: {
        organizationId: testOrgId,
        userId: supervisorUser.id,
        entityType: "PAYMENT",
        entityId: paidPayment.id,
      },
    });
    expect(notif).toBeTruthy();
    expect(notif?.href).toBe(
      `/finance?tab=payments&openPaymentComments=${encodeURIComponent(paidPayment.id)}`
    );

    const financeRes = await getFinancePayments(
      makeAuthRequest("http://localhost:3000/api/finance/payments", superAdminToken)
    );
    expect(financeRes.status).toBe(200);
    const financeJson = await financeRes.json();
    const matched = financeJson.data.find((p: any) => p.id === paidPayment.id);
    expect(matched?.comments).toHaveLength(1);
    expect(matched?.comments[0].message).toBe("Why was 18,800 paid in cash/UPI without bill?");
  });
});
