import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import * as auth from "@/lib/auth";
import { DELETE as deleteUser } from "@/app/api/users/[id]/route";

describe("User deletion & removed account purge", () => {
  const stamp = Date.now();
  let orgId = "";
  let adminId = "";

  beforeAll(async () => {
    const org = await prisma.organization.create({
      data: { name: `User Delete Org ${stamp}` },
    });
    orgId = org.id;

    const admin = await prisma.user.create({
      data: {
        organizationId: orgId,
        name: "Admin Delete",
        email: `admin-del-${stamp}@test.local`,
        passwordHash: "x",
        role: "ORG_ADMIN",
      },
    });
    adminId = admin.id;
  });

  afterAll(async () => {
    if (orgId) {
      await prisma.organization.delete({ where: { id: orgId } }).catch(() => {});
    }
  });

  beforeEach(() => vi.restoreAllMocks());

  it("DELETE /api/users/[id] reassigns Attachment.uploadedById and deletes the user", async () => {
    const target = await prisma.user.create({
      data: {
        organizationId: orgId,
        name: "Temp Accountant",
        email: `temp-acc-${stamp}@test.local`,
        passwordHash: "x",
        role: "ACCOUNTANT",
      },
    });

    const attachment = await prisma.attachment.create({
      data: {
        organizationId: orgId,
        entityType: "PAYMENT",
        entityId: `pay-${stamp}`,
        fileId: `file-${stamp}`,
        fileName: "receipt.jpg",
        mimeType: "image/jpeg",
        fileSize: 1024,
        diskFileName: `test-${stamp}.jpg`,
        uploadedById: target.id,
      },
    });

    vi.spyOn(auth, "getUserContext").mockResolvedValue({
      userId: adminId,
      organizationId: orgId,
      email: `admin-del-${stamp}@test.local`,
      name: "Admin Delete",
      role: "ORG_ADMIN",
      organizationName: "User Delete Org",
      currency: "INR",
      timezone: "Asia/Kolkata",
    });

    const res = await deleteUser(
      new NextRequest(`http://localhost:3000/api/users/${target.id}`, { method: "DELETE" }),
      { params: { id: target.id } }
    );
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.data.deletedId).toBe(target.id);

    const remainingUser = await prisma.user.findUnique({ where: { id: target.id } });
    expect(remainingUser).toBeNull();

    const reassignedAttachment = await prisma.attachment.findUnique({ where: { id: attachment.id } });
    expect(reassignedAttachment?.uploadedById).toBe(adminId);
  });

  it("seed data and runtime seeder do not include finance@buildtrack.pro", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const websiteData = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), "data", "website-data.json"), "utf8")
    );
    const emails = (websiteData.users || []).map((u: { email: string }) => u.email.toLowerCase());
    expect(emails).not.toContain("finance@buildtrack.pro");

    const bootstrapSrc = fs.readFileSync(
      path.resolve(process.cwd(), "scripts", "bootstrap-all-users.js"),
      "utf8"
    );
    expect(bootstrapSrc).toContain('"finance@buildtrack.pro"');
    expect(bootstrapSrc).not.toContain('id: "usr-fin-1"');
  });
});
