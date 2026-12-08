import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/lib/db";
import { InventoryService } from "@/services/inventory-service";
import { AttendanceService } from "@/services/attendance-service";

describe("Priority 4: Photo & Document Attachments for Materials and Attendance", () => {
  const orgId = "org-test-p4";
  const userId = "user-p4";
  let siteId: string;
  let storeId: string;
  let materialId: string;
  let workerId: string;
  let projectId: string;

  beforeEach(async () => {
    // Clean up
    await prisma.auditEvent.deleteMany({ where: { organizationId: orgId } });
    await prisma.idempotencyRecord.deleteMany({ where: { organizationId: orgId } });
    await prisma.attachment.deleteMany({ where: { organizationId: orgId } });
    await prisma.attendanceSession.deleteMany({ where: { organizationId: orgId } });
    await prisma.workforceMember.deleteMany({ where: { organizationId: orgId } });
    await prisma.stockMovement.deleteMany({ where: { organizationId: orgId } });
    await prisma.stockBalance.deleteMany({});
    await prisma.material.deleteMany({ where: { organizationId: orgId } });
    await prisma.store.deleteMany({ where: { organizationId: orgId } });
    await prisma.project.deleteMany({ where: { organizationId: orgId } });
    await prisma.site.deleteMany({ where: { organizationId: orgId } });
    await prisma.user.deleteMany({ where: { organizationId: orgId } });
    await prisma.organization.deleteMany({ where: { id: orgId } });

    // Seed org and user
    await prisma.organization.create({
      data: { id: orgId, name: "Priority 4 Org", status: "ACTIVE" },
    });
    await prisma.user.create({
      data: { id: userId, organizationId: orgId, name: "Site Supervisor", email: "ss@p4.test", role: "SITE_SUPERVISOR", passwordHash: "test-hash" },
    });

    const site = await prisma.site.create({
      data: { organizationId: orgId, name: "Metro Site", code: "MS-01", address: "Metro Rail Yard", status: "ACTIVE" },
    });
    siteId = site.id;

    const project = await prisma.project.create({
      data: { organizationId: orgId, siteId: site.id, name: "Metro Station Box", code: "MSB-01", status: "IN_PROGRESS" },
    });
    projectId = project.id;

    const store = await prisma.store.create({
      data: { organizationId: orgId, siteId: site.id, name: "Site Warehouse" },
    });
    storeId = store.id;

    const mat = await prisma.material.create({
      data: {
        organizationId: orgId,
        sku: "STL-20",
        name: "Reinforcement Steel",
        unitCode: "MT",
        minStockQty: 10,
        active: true,
      },
    });
    materialId = mat.id;

    const worker = await prisma.workforceMember.create({
      data: {
        organizationId: orgId,
        employeeCode: "WRK-401",
        name: "Ramesh Mason",
        workerType: "MASON",
        defaultSiteId: site.id,
        dailyWageRate: 80000,
        active: true,
      },
    });
    workerId = worker.id;
  });

  it("4.1 Links photo attachments during goods receipt (e.g. delivery challan / physical inspection)", async () => {
    // Create an uploaded attachment record for the delivery receipt photo
    const attachment = await prisma.attachment.create({
      data: {
        organizationId: orgId,
        fileId: "challan-photo-01",
        fileName: "challan_scan.jpg",
        fileSize: 1024 * 200,
        mimeType: "image/jpeg",
        category: "RECEIPT",
        diskFileName: `${orgId}_challan-photo-01.jpg`,
        entityType: "STOCK_RECEIPT",
        entityId: "temp-receipt-id",
        uploadedById: userId,
      },
    });

    // Receive goods and pass attachmentIds
    const result = await InventoryService.receiveGoods({
      organizationId: orgId,
      storeId,
      projectId,
      items: [{ materialId, quantity: 25 }],
      attachmentIds: [attachment.id],
      userId,
      role: "SITE_SUPERVISOR",
    });

    expect(result.success).toBe(true);
    expect(result.movements.length).toBe(1);
    const movementId = result.movements[0].id;

    // Verify attachment record was linked with stockMovementId
    const linkedAttachment = await prisma.attachment.findUnique({
      where: { id: attachment.id },
    });

    expect(linkedAttachment!.stockMovementId).toBe(movementId);
    expect(linkedAttachment!.projectId).toBe(projectId);
  });

  it("4.2 Links photo attachments during goods issue (e.g. site consumption proof / gate pass)", async () => {
    // First receive stock so we have balance to issue
    await InventoryService.receiveGoods({
      organizationId: orgId,
      storeId,
      projectId,
      items: [{ materialId, quantity: 50 }],
      userId,
      role: "SITE_SUPERVISOR",
    });

    // Create an issue photo attachment
    const attachment = await prisma.attachment.create({
      data: {
        organizationId: orgId,
        fileId: "issue-photo-01",
        fileName: "rebars_on_truck.jpg",
        fileSize: 1024 * 350,
        mimeType: "image/jpeg",
        category: "GENERAL",
        diskFileName: `${orgId}_issue-photo-01.jpg`,
        entityType: "STOCK_ISSUE",
        entityId: "temp-issue-id",
        uploadedById: userId,
      },
    });

    // Issue goods with attachmentIds
    const result = await InventoryService.issueGoods({
      organizationId: orgId,
      storeId,
      projectId,
      materialId,
      quantity: 15,
      attachmentIds: [attachment.id],
      userId,
      role: "SITE_SUPERVISOR",
    });

    expect(result.success).toBe(true);
    const movementId = result.movement.id;

    const linkedAttachment = await prisma.attachment.findUnique({
      where: { id: attachment.id },
    });

    expect(linkedAttachment!.stockMovementId).toBe(movementId);
    expect(linkedAttachment!.projectId).toBe(projectId);
  });

  it("4.3 Links attendance check-in photo and returns it with daily attendance queries", async () => {
    // Create attendance selfie attachment
    const selfie = await prisma.attachment.create({
      data: {
        organizationId: orgId,
        fileId: "worker-selfie-01",
        fileName: "worker_checkin_ramesh.jpg",
        fileSize: 1024 * 180,
        mimeType: "image/jpeg",
        category: "GENERAL",
        diskFileName: `${orgId}_worker-selfie-01.jpg`,
        entityType: "ATTENDANCE",
        entityId: "temp-attendance-id",
        uploadedById: userId,
      },
    });

    // Check in worker with selfie attachment
    const session = await AttendanceService.checkIn({
      organizationId: orgId,
      workforceMemberId: workerId,
      siteId,
      projectId,
      workDate: "2026-10-18",
      attachmentIds: [selfie.id],
      userId,
      role: "SITE_SUPERVISOR",
    });

    expect(session).toBeDefined();

    // Verify attachment is linked
    const linkedSelfie = await prisma.attachment.findUnique({
      where: { id: selfie.id },
    });
    expect(linkedSelfie!.attendanceSessionId).toBe(session.id);

    // Retrieve daily attendance and verify attachments array contains the photo
    const attendanceRecords = await AttendanceService.getDailyAttendance(orgId, siteId, "2026-10-18");
    expect(attendanceRecords.length).toBe(1);
    expect(attendanceRecords[0].attachments).toBeDefined();
    expect(attendanceRecords[0].attachments.length).toBe(1);
    expect(attendanceRecords[0].attachments[0].fileName).toBe("worker_checkin_ramesh.jpg");
  });

  it("4.4 Returns receipt/challan and material attachments in getMaterialLedger ordered 1st receipt, 2nd material", async () => {
    const materialPhoto = await prisma.attachment.create({
      data: {
        organizationId: orgId,
        fileId: "goods-photo-01",
        fileName: "cement_bags.jpg",
        fileSize: 1024 * 250,
        mimeType: "image/jpeg",
        category: "MATERIAL_PHOTO",
        diskFileName: `${orgId}_goods-photo-01.jpg`,
        entityType: "STOCK_MOVEMENT",
        entityId: "temp-movement-id",
        notes: "Material photo: DV-2323",
        uploadedById: userId,
      },
    });

    const receiptPhoto = await prisma.attachment.create({
      data: {
        organizationId: orgId,
        fileId: "receipt-bill-01",
        fileName: "challan_2323.jpg",
        fileSize: 1024 * 300,
        mimeType: "image/jpeg",
        category: "DELIVERY_CHALLAN",
        diskFileName: `${orgId}_receipt-bill-01.jpg`,
        entityType: "STOCK_MOVEMENT",
        entityId: "temp-movement-id",
        notes: "Receipt / Bill / Challan: DV-2323",
        uploadedById: userId,
      },
    });

    const receiptRes = await InventoryService.receiveGoods({
      organizationId: orgId,
      storeId,
      projectId,
      referenceDoc: "DV-2323",
      items: [{ materialId, quantity: 10, unitRate: 39000 }],
      attachmentIds: [materialPhoto.id, receiptPhoto.id],
      userId,
      role: "SITE_SUPERVISOR",
    });

    const movementId = receiptRes.movements[0].id;
    const ledger = await InventoryService.getMaterialLedger(orgId, materialId);
    const entry = ledger.entries.find((e: any) => e.id === movementId);

    expect(entry).toBeDefined();
    expect(entry!.attachments).toBeDefined();
    expect(entry!.attachments.length).toBe(2);
    expect(entry!.attachments[0].fileName).toBe("challan_2323.jpg");
    expect(entry!.attachments[0].url).toBe("/api/uploads/receipt-bill-01");
    expect(entry!.attachments[1].fileName).toBe("cement_bags.jpg");
    expect(entry!.attachments[1].url).toBe("/api/uploads/goods-photo-01");
  });

  it("4.5 Computes inwardStock (RECEIPT + RETURN only) and outwardStock (PROVIDED/ISSUE only) in getAuthoritativeStockSummary", async () => {
    await InventoryService.receiveGoods({
      organizationId: orgId,
      storeId,
      projectId,
      items: [{ materialId, quantity: 40 }],
      userId,
      role: "SITE_SUPERVISOR",
    });

    await InventoryService.issueGoods({
      organizationId: orgId,
      storeId,
      projectId,
      materialId,
      quantity: 15,
      userId,
      role: "SITE_SUPERVISOR",
    });

    // Simulate contractor return (RETURN -> counts toward inwardStock)
    await prisma.stockMovement.create({
      data: {
        organizationId: orgId,
        materialId,
        storeId,
        movementType: "RETURN",
        quantityDelta: 5,
        unitCode: "BAG",
        createdBy: userId,
      },
    });

    // Simulate adjustment (ADJUSTMENT -> excluded from Receipt/Return/Provided inward/outward totals)
    await InventoryService.adjustStock({
      organizationId: orgId,
      storeId,
      materialId,
      quantityDelta: 10,
      reason: "Physical count surplus reconciliation",
      userId,
      role: "ORG_ADMIN",
    });

    const summary = await InventoryService.getAuthoritativeStockSummary(orgId);
    const matRow = summary.find((m: any) => m.id === materialId);

    expect(matRow).toBeDefined();
    expect(matRow!.receiptStock).toBe(40);
    expect(matRow!.returnStock).toBe(5);
    expect(matRow!.inwardStock).toBe(45);
    expect(matRow!.outwardStock).toBe(15);
    expect(matRow!.totalStock).toBe(40);
    expect(matRow!.totalInwardCompany).toBe(45);
    expect(matRow!.totalOutwardCompany).toBe(15);

    const siteRow = matRow!.siteBreakdown.find((sb: any) => sb.siteId === siteId);
    expect(siteRow).toBeDefined();
    expect(siteRow!.receipt).toBe(40);
    expect(siteRow!.returned).toBe(5);
    expect(siteRow!.inward).toBe(45);
    expect(siteRow!.outward).toBe(15);
    expect(siteRow!.stock).toBe(40);

    const siteFiltered = await InventoryService.getAuthoritativeStockSummary(orgId, siteId);
    const filteredMat = siteFiltered.find((m: any) => m.id === materialId);
    expect(filteredMat!.inwardStock).toBe(45);
    expect(filteredMat!.outwardStock).toBe(15);
    expect(filteredMat!.totalStock).toBe(40);
  });
});
