import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@/lib/db";
import { WorkforceHeadcountService } from "@/services/workforce-headcount-service";
import { extractTradeTag, stripTradeTag } from "@/lib/formatters";

describe("Workforce Deployment Log Contractor Trade Resolution", () => {
  const testOrgId = `test-org-hc-trade-${Date.now()}`;
  const testUserId = `user-hc-trade-${Date.now()}`;
  let testSiteId: string;
  let carpenterContractorId: string;
  let noCatContractorId: string;

  beforeAll(async () => {
    await prisma.organization.create({
      data: {
        id: testOrgId,
        name: "Trade Column Test Org",
        currency: "INR",
        timezone: "Asia/Kolkata",
      },
    });

    const site = await prisma.site.create({
      data: {
        organizationId: testOrgId,
        name: "Peva Nagar Site",
        code: `PN-${Date.now().toString().slice(-4)}`,
        address: "Peva Nagar Road",
      },
    });
    testSiteId = site.id;

    await prisma.user.create({
      data: {
        id: testUserId,
        organizationId: testOrgId,
        name: "Site Supervisor",
        email: `sup-${Date.now()}@test.com`,
        passwordHash: "hash",
        role: "SITE_SUPERVISOR",
      },
    });

    const p1 = await prisma.party.create({
      data: {
        organizationId: testOrgId,
        name: "Pradeep ji",
        partyType: "CONTRACTOR",
        category: "Carpenter & Shuttering",
      },
    });
    carpenterContractorId = p1.id;

    const p2 = await prisma.party.create({
      data: {
        organizationId: testOrgId,
        name: "Fakir Works",
        partyType: "CONTRACTOR",
      },
    });
    noCatContractorId = p2.id;

    await prisma.workforceMember.create({
      data: {
        organizationId: testOrgId,
        employeeCode: `EMP-${Date.now().toString().slice(-4)}`,
        name: "Fakir Mason Helper",
        workerType: "ELECTRICIAN",
        contractorId: noCatContractorId,
      },
    });
  });

  afterAll(async () => {
    await prisma.workforceHeadcount.deleteMany({ where: { organizationId: testOrgId } }).catch(() => {});
    await prisma.workforceMember.deleteMany({ where: { organizationId: testOrgId } }).catch(() => {});
    await prisma.party.deleteMany({ where: { organizationId: testOrgId } }).catch(() => {});
    await prisma.auditEvent.deleteMany({ where: { organizationId: testOrgId } }).catch(() => {});
    await prisma.user.deleteMany({ where: { organizationId: testOrgId } }).catch(() => {});
    await prisma.site.deleteMany({ where: { organizationId: testOrgId } }).catch(() => {});
    await prisma.organization.deleteMany({ where: { id: testOrgId } }).catch(() => {});
  });

  it("populates contractorTrade from Party.category, linked WorkforceMember.workerType, and Direct Labour", async () => {
    const today = "2026-12-01";
    const user = { userId: testUserId, name: "Site Supervisor", role: "SITE_SUPERVISOR" as const };

    await WorkforceHeadcountService.saveBulkRecords(
      testOrgId,
      [
        {
          siteId: testSiteId,
          date: today,
          shift: "GENERAL",
          source: "CONTRACTOR",
          contractorId: carpenterContractorId,
          contractorName: "Pradeep ji",
          artisanCount: 3,
          laborerMale: 0,
          laborerFemale: 0,
        },
        {
          siteId: testSiteId,
          date: today,
          shift: "GENERAL",
          source: "CONTRACTOR",
          contractorId: noCatContractorId,
          contractorName: "Fakir Works",
          artisanCount: 1,
          laborerMale: 1,
          laborerFemale: 0,
        },
        {
          siteId: testSiteId,
          date: today,
          shift: "GENERAL",
          source: "DIRECT",
          artisanCount: 1,
          laborerMale: 0,
          laborerFemale: 0,
        },
      ],
      user
    );

    const records = await WorkforceHeadcountService.listRecords(testOrgId, { siteId: testSiteId, date: today });
    const byContractor = new Map(records.map((r) => [r.contractorName || "DIRECT", r]));

    expect(byContractor.get("Pradeep ji")?.contractorTrade).toBe("Carpenter & Shuttering");
    expect(byContractor.get("Fakir Works")?.contractorTrade).toBe("Electrician");
    expect(byContractor.get("DIRECT")?.contractorTrade).toBe("Direct Labour");
  });

  it("saves and resolves user-selected or custom Trade on Direct / Extra Workforce records", async () => {
    const targetDate = "2026-12-02";
    const user = { userId: testUserId, name: "Site Supervisor", role: "SITE_SUPERVISOR" as const };

    const saved = await WorkforceHeadcountService.saveBulkRecords(
      testOrgId,
      [
        {
          siteId: testSiteId,
          date: targetDate,
          shift: "GENERAL",
          source: "DIRECT",
          trade: "Marble Polish",
          artisanCount: 2,
          laborerMale: 1,
          laborerFemale: 0,
          notes: "Lobby flooring work",
        },
      ],
      user
    );

    expect(saved).toHaveLength(1);
    const savedId = saved[0].id;

    const listed = await WorkforceHeadcountService.listRecords(testOrgId, { siteId: testSiteId, date: targetDate });
    expect(listed).toHaveLength(1);
    expect(listed[0].contractorTrade).toBe("Marble Polish");
    expect(extractTradeTag(listed[0].notes)).toBe("Marble Polish");
    expect(stripTradeTag(listed[0].notes)).toBe("Lobby flooring work");

    // Updating trade replaces existing tag cleanly
    await WorkforceHeadcountService.saveBulkRecords(
      testOrgId,
      [
        {
          id: savedId,
          siteId: testSiteId,
          date: targetDate,
          shift: "GENERAL",
          source: "DIRECT",
          trade: "Painter",
          artisanCount: 2,
          laborerMale: 1,
          laborerFemale: 0,
          notes: "Lobby wall coat",
        },
      ],
      user
    );

    const updated = await WorkforceHeadcountService.listRecords(testOrgId, { siteId: testSiteId, date: targetDate });
    expect(updated[0].contractorTrade).toBe("Painter");
    expect(stripTradeTag(updated[0].notes)).toBe("Lobby wall coat");
  });
});
