import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@/lib/db";
import { FinanceService } from "@/services/finance-service";

describe("Finance Edit with Mandatory Audit Reason", () => {
  const testOrgId = `org-fe-${Date.now()}`;
  let financeUserId: string;
  let testPartyId: string;

  beforeAll(async () => {
    await prisma.organization.create({
      data: {
        id: testOrgId,
        name: "Finance Edit Test Org",
        settingsJson: JSON.stringify({}),
      },
    });

    const user = await prisma.user.create({
      data: {
        organizationId: testOrgId,
        name: "Accountant User",
        email: `acc-${Date.now()}@test.com`,
        passwordHash: "dummyhash",
        role: "ACCOUNTANT",
      },
    });
    financeUserId = user.id;

    const party = await prisma.party.create({
      data: {
        organizationId: testOrgId,
        name: "Test Vendor Ltd",
        partyType: "VENDOR",
      },
    });
    testPartyId = party.id;
  });

  afterAll(async () => {
    try {
      await prisma.auditEvent.deleteMany({ where: { organizationId: testOrgId } });
      await prisma.paymentAllocation.deleteMany({
        where: { payment: { organizationId: testOrgId } },
      });
      await prisma.billLine.deleteMany({
        where: { bill: { organizationId: testOrgId } },
      });
      await prisma.bill.deleteMany({ where: { organizationId: testOrgId } });
      await prisma.payment.deleteMany({ where: { organizationId: testOrgId } });
      await prisma.party.deleteMany({ where: { organizationId: testOrgId } });
      await prisma.user.deleteMany({ where: { organizationId: testOrgId } });
      await prisma.organization.delete({ where: { id: testOrgId } });
    } catch (e) {
      console.warn("Cleanup warning:", e);
    }
  });

  describe("Bill Editing", () => {
    it("rejects editing a bill without a reason or with short reason (< 5 chars)", async () => {
      const bill = await FinanceService.createBill({
        organizationId: testOrgId,
        partyId: testPartyId,
        billNumber: `BILL-${Date.now()}-1`,
        billDate: new Date(),
        userId: financeUserId,
        role: "ACCOUNTANT",
        lines: [
          {
            description: "Test Material Line",
            quantity: 1,
            unitRate: 100000,
            lineTotal: 100000,
          },
        ],
      });

      await expect(
        FinanceService.updateBill({
          organizationId: testOrgId,
          userId: financeUserId,
          role: "ACCOUNTANT",
          billId: bill.id,
          reason: "abc",
          totalAmount: 120000,
        })
      ).rejects.toThrow(/reason.*mandatory/i);
    });

    it("successfully edits bill total amount with valid reason and creates an immutable AuditEvent", async () => {
      const bill = await FinanceService.createBill({
        organizationId: testOrgId,
        partyId: testPartyId,
        billNumber: `BILL-${Date.now()}-2`,
        billDate: new Date(),
        userId: financeUserId,
        role: "ACCOUNTANT",
        lines: [
          {
            description: "Steel Bars 12mm",
            quantity: 2,
            unitRate: 75000,
            lineTotal: 150000,
          },
        ],
      });

      const updated = await FinanceService.updateBill({
        organizationId: testOrgId,
        userId: financeUserId,
        role: "ACCOUNTANT",
        billId: bill.id,
        reason: "Vendor revised unit rate as per amended PO contract agreement",
        totalAmount: 180000,
        notes: "Revised agreement applied",
      });

      expect(updated.totalAmount).toBe(180000);
      expect(updated.notes).toBe("Revised agreement applied");

      // Verify AuditEvent
      const audit = await prisma.auditEvent.findFirst({
        where: {
          organizationId: testOrgId,
          entityId: bill.id,
          action: "BILL_UPDATED",
        },
      });

      expect(audit).not.toBeNull();
      expect(audit?.actorUserId).toBe(financeUserId);
      const afterObj = JSON.parse(audit?.afterJson || "{}");
      expect(afterObj.reason).toBe(
        "Vendor revised unit rate as per amended PO contract agreement"
      );
      expect(afterObj.totalAmount).toBe(180000);
    });
  });

  describe("Payment Editing", () => {
    it("rejects editing a payment without a justification reason (< 5 chars)", async () => {
      const result = await FinanceService.recordPayment({
        organizationId: testOrgId,
        idempotencyKey: `pay-idemp-${Date.now()}-1`,
        userId: financeUserId,
        role: "ACCOUNTANT",
        amount: 50000,
        paymentDate: new Date(),
        method: "BANK_TRANSFER",
        partyId: testPartyId,
        recipientType: "VENDOR",
      });

      await expect(
        FinanceService.updatePayment({
          organizationId: testOrgId,
          userId: financeUserId,
          role: "ACCOUNTANT",
          paymentId: result.payment.id,
          reason: "fix",
          amount: 60000,
        })
      ).rejects.toThrow(/reason.*mandatory/i);
    });

    it("rejects editing a REVERSED payment", async () => {
      const result = await FinanceService.recordPayment({
        organizationId: testOrgId,
        idempotencyKey: `pay-idemp-${Date.now()}-REV`,
        userId: financeUserId,
        role: "ACCOUNTANT",
        amount: 50000,
        paymentDate: new Date(),
        method: "BANK_TRANSFER",
        partyId: testPartyId,
        recipientType: "VENDOR",
      });

      // Mark payment as REVERSED
      await prisma.payment.update({
        where: { id: result.payment.id },
        data: { status: "REVERSED" },
      });

      await expect(
        FinanceService.updatePayment({
          organizationId: testOrgId,
          userId: financeUserId,
          role: "ACCOUNTANT",
          paymentId: result.payment.id,
          reason: "Trying to modify reversed entry",
          amount: 40000,
        })
      ).rejects.toThrow(/cannot edit a reversed payment/i);
    });

    it("successfully edits payment details with valid reason and records an immutable AuditEvent", async () => {
      const result = await FinanceService.recordPayment({
        organizationId: testOrgId,
        idempotencyKey: `pay-idemp-${Date.now()}-3`,
        userId: financeUserId,
        role: "ACCOUNTANT",
        amount: 75000,
        paymentDate: new Date(),
        method: "BANK_TRANSFER",
        partyId: testPartyId,
        recipientType: "VENDOR",
        referenceNumber: `UTR-${Date.now()}-ORIG`,
        payingAccount: "HDFC Bank Operating A/C",
      });

      const updated = await FinanceService.updatePayment({
        organizationId: testOrgId,
        userId: financeUserId,
        role: "ACCOUNTANT",
        paymentId: result.payment.id,
        reason: "Corrected UTR transaction reference number from bank debit advice",
        referenceNumber: `UTR-${Date.now()}-CORRECTED`,
        payingAccount: "ICICI Bank Project Escrow A/C",
        notes: "Verified with bank statement",
      });

      expect(updated.referenceNumber).toContain("CORRECTED");
      expect(updated.payingAccount).toBe("ICICI Bank Project Escrow A/C");
      expect(updated.notes).toBe("Verified with bank statement");

      // Verify AuditEvent
      const audit = await prisma.auditEvent.findFirst({
        where: {
          organizationId: testOrgId,
          entityId: result.payment.id,
          action: "PAYMENT_UPDATED",
        },
      });

      expect(audit).not.toBeNull();
      expect(audit?.actorUserId).toBe(financeUserId);
      const afterObj = JSON.parse(audit?.afterJson || "{}");
      expect(afterObj.reason).toBe(
        "Corrected UTR transaction reference number from bank debit advice"
      );
      expect(afterObj.payingAccount).toBe("ICICI Bank Project Escrow A/C");
    });
  });
});
