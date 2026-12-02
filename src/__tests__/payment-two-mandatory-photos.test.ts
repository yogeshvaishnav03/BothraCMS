import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { POST as createPayment } from "@/app/api/finance/payments/route";
import { extractPaidTo, stripPaidToTag } from "@/lib/formatters";
import { prisma } from "@/lib/db";
import { createSessionToken } from "@/lib/auth";

describe("Record Payment: Dual Mandatory Photo Uploads (Payment + Material)", () => {
  const testOrgId = `org-pay-2img-${Date.now()}`;
  let adminUser: any;
  let adminToken: string;
  let testVendor: any;
  let paymentFileId: string;
  let materialFileId: string;

  const makeReq = (body: any) =>
    new NextRequest("http://localhost:3000/api/finance/payments", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `buildtrack_session=${adminToken}`,
      },
      body: JSON.stringify(body),
    });

  beforeAll(async () => {
    await prisma.organization.create({
      data: {
        id: testOrgId,
        name: "Dual Photo Payment Test Org",
      },
    });

    adminUser = await prisma.user.create({
      data: {
        organizationId: testOrgId,
        name: "Org Admin",
        email: `admin-2img-${Date.now()}@bothra.test`,
        passwordHash: "hash",
        role: "ORG_ADMIN",
        status: "ACTIVE",
      },
    });

    adminToken = await createSessionToken({
      userId: adminUser.id,
      email: adminUser.email,
      name: adminUser.name,
      role: "ORG_ADMIN",
      organizationId: testOrgId,
    });

    testVendor = await prisma.party.create({
      data: {
        organizationId: testOrgId,
        name: "Shree Cement Vendors",
        partyType: "VENDOR",
      },
    });

    paymentFileId = `pay-proof-${Date.now()}`;
    materialFileId = `mat-photo-${Date.now()}`;

    await prisma.attachment.createMany({
      data: [
        {
          organizationId: testOrgId,
          fileId: paymentFileId,
          fileName: "payment-receipt.jpg",
          fileSize: 1234,
          mimeType: "image/jpeg",
          diskFileName: `${paymentFileId}.jpg`,
          category: "RECEIPT",
          entityType: "PAYMENT",
          entityId: "pending",
          uploadedById: adminUser.id,
        },
        {
          organizationId: testOrgId,
          fileId: materialFileId,
          fileName: "material-cement-bags.jpg",
          fileSize: 2345,
          mimeType: "image/jpeg",
          diskFileName: `${materialFileId}.jpg`,
          category: "PHOTO",
          entityType: "PAYMENT",
          entityId: "pending",
          uploadedById: adminUser.id,
        },
      ],
    });
  });

  afterAll(async () => {
    await prisma.attachment.deleteMany({ where: { organizationId: testOrgId } }).catch(() => {});
    await prisma.payment.deleteMany({ where: { organizationId: testOrgId } }).catch(() => {});
    await prisma.party.deleteMany({ where: { organizationId: testOrgId } }).catch(() => {});
    await prisma.auditEvent.deleteMany({ where: { organizationId: testOrgId } }).catch(() => {});
    await prisma.user.deleteMany({ where: { organizationId: testOrgId } }).catch(() => {});
    await prisma.organization.deleteMany({ where: { id: testOrgId } }).catch(() => {});
  });

  it("rejects payment when only 1 of 2 required photos is uploaded (missing material photo)", async () => {
    const res = await createPayment(
      makeReq({
        partyId: testVendor.id,
        recipientType: "VENDOR",
        recipientName: testVendor.name,
        payingAccount: "HDFC Bank Operating A/C (A/C: ...4421)",
        approvalQuery: "50 bags cement",
        paymentDate: new Date().toISOString(),
        amount: 500000,
        method: "UPI",
        referenceNumber: `PAY-MISSING-${Date.now()}`,
        idempotencyKey: `idemp-miss-${Date.now()}`,
        attachmentFileId: paymentFileId,
        requireAttachments: true,
      })
    );

    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.error?.code).toBe("MISSING_REQUIRED_ATTACHMENTS");
  });

  it("rejects payment when only material photo is uploaded (missing payment photo)", async () => {
    const res = await createPayment(
      makeReq({
        partyId: testVendor.id,
        recipientType: "VENDOR",
        recipientName: testVendor.name,
        payingAccount: "HDFC Bank Operating A/C (A/C: ...4421)",
        approvalQuery: "50 bags cement",
        paymentDate: new Date().toISOString(),
        amount: 500000,
        method: "UPI",
        referenceNumber: `PAY-MISSING2-${Date.now()}`,
        idempotencyKey: `idemp-miss2-${Date.now()}`,
        materialAttachmentFileId: materialFileId,
        requireAttachments: true,
      })
    );

    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.error?.code).toBe("MISSING_REQUIRED_ATTACHMENTS");
  });

  it("saves payment and links both payment & material attachments when both photos are uploaded", async () => {
    const res = await createPayment(
      makeReq({
        partyId: testVendor.id,
        recipientType: "VENDOR",
        recipientName: testVendor.name,
        payingAccount: "HDFC Bank Operating A/C (A/C: ...4421)",
        approvalQuery: "50 bags cement",
        paymentDate: new Date().toISOString(),
        amount: 500000,
        method: "UPI",
        referenceNumber: `PAY-BOTH-${Date.now()}`,
        idempotencyKey: `idemp-both-${Date.now()}`,
        attachmentFileId: paymentFileId,
        materialAttachmentFileId: materialFileId,
        attachmentFileIds: [paymentFileId, materialFileId],
        requireAttachments: true,
      })
    );

    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.success).toBe(true);
    const paymentId = json.data?.payment?.id;
    expect(paymentId).toBeDefined();

    const linked = await prisma.attachment.findMany({
      where: { organizationId: testOrgId, paymentId },
      orderBy: { category: "asc" },
    });

    expect(linked).toHaveLength(2);
    expect(linked.map((a) => a.fileId)).toEqual(expect.arrayContaining([paymentFileId, materialFileId]));
    expect(linked.map((a) => a.category)).toEqual(expect.arrayContaining(["RECEIPT", "PHOTO"]));
  });

  it("allows advance payment with only payment photo and links no material photo", async () => {
    const res = await createPayment(
      makeReq({
        partyId: testVendor.id,
        recipientType: "VENDOR",
        recipientName: testVendor.name,
        payingAccount: "HDFC Bank Operating A/C (A/C: ...4421)",
        approvalQuery: "Advance payment for 680 bags cement",
        paymentDate: new Date().toISOString(),
        amount: 18700000,
        method: "BANK_TRANSFER",
        referenceNumber: `PAY-ADV-${Date.now()}`,
        idempotencyKey: `idemp-adv-${Date.now()}`,
        attachmentFileId: paymentFileId,
        materialAttachmentFileId: materialFileId,
        attachmentFileIds: [paymentFileId],
        requireAttachments: true,
        isAdvancePayment: true,
      })
    );

    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.success).toBe(true);
    const paymentId = json.data?.payment?.id;
    expect(paymentId).toBeDefined();

    const linked = await prisma.attachment.findMany({
      where: { organizationId: testOrgId, paymentId },
    });

    expect(linked).toHaveLength(1);
    expect(linked[0].fileId).toBe(paymentFileId);
    expect(linked[0].category).toBe("RECEIPT");

    const allocCount = await prisma.paymentAllocation.count({ where: { paymentId } });
    expect(allocCount).toBe(0);
  });

  it("extracts and strips [Paid to: ...] receiver name metadata cleanly", () => {
    const raw = "[Paid to: Ramesh Driver] Delivered at site gate";
    expect(extractPaidTo(raw)).toBe("Ramesh Driver");
    expect(stripPaidToTag(raw)).toBe("Delivered at site gate");
    expect(extractPaidTo("Regular note without paid-to tag")).toBeNull();
    expect(stripPaidToTag("[Paid to: Amit UPI]")).toBe("");
  });
});
