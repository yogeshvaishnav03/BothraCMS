import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { createSessionToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import {
  GET as getCustomCategories,
  POST as postCustomCategory,
  DELETE as deleteCustomCategory,
} from "@/app/api/organization/custom-categories/route";
import { buildCategoryGroups, formatExpenseCategory } from "@/lib/expense-categories";

describe("Organization Custom Categories Feature", () => {
  const testOrgId = `org-custom-cat-${Date.now()}`;
  let superAdminUser: any;
  let supervisorUser: any;
  let viewerUser: any;
  let superAdminToken: string;
  let supervisorToken: string;
  let viewerToken: string;

  beforeAll(async () => {
    await prisma.organization.create({
      data: {
        id: testOrgId,
        name: "Custom Category Test Org",
      },
    });

    const ts = Date.now();
    superAdminUser = await prisma.user.create({
      data: {
        organizationId: testOrgId,
        name: "Master Super Admin",
        email: `admin-cat-${ts}@bothracms.com`,
        passwordHash: "dummy-hash",
        role: "SUPER_ADMIN",
        status: "ACTIVE",
      },
    });
    supervisorUser = await prisma.user.create({
      data: {
        organizationId: testOrgId,
        name: "Ranjan Sharma",
        email: `sup-cat-${ts}@bothracms.com`,
        passwordHash: "dummy-hash",
        role: "SITE_SUPERVISOR",
        status: "ACTIVE",
      },
    });
    viewerUser = await prisma.user.create({
      data: {
        organizationId: testOrgId,
        name: "Viewer User",
        email: `viewer-cat-${ts}@bothracms.com`,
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
    viewerToken = await createSessionToken({
      userId: viewerUser.id,
      email: viewerUser.email,
      role: viewerUser.role,
      organizationId: testOrgId,
    });
  });

  afterAll(async () => {
    try {
      await prisma.user.deleteMany({ where: { organizationId: testOrgId } });
      await prisma.organization.deleteMany({ where: { id: testOrgId } });
    } catch (e) {
      console.warn("Cleanup warning:", e);
    }
  });

  const makeReq = (url: string, token: string, init?: RequestInit) =>
    new NextRequest(new URL(url, "http://localhost:3000"), {
      ...init,
      headers: {
        "Content-Type": "application/json",
        Cookie: `${SESSION_COOKIE_NAME}=${token}`,
        ...(init?.headers || {}),
      },
    });

  it("allows creating and fetching organization custom categories", async () => {
    const createRes = await postCustomCategory(
      makeReq("http://localhost:3000/api/organization/custom-categories", superAdminToken, {
        method: "POST",
        body: JSON.stringify({ label: "Plywood & Veneer" }),
      })
    );
    expect(createRes.status).toBe(200);
    const createJson = await createRes.json();
    expect(createJson.success).toBe(true);
    expect(createJson.data.category).toEqual({
      value: "Plywood & Veneer",
      label: "Plywood & Veneer",
      group: "Custom Categories",
    });

    const supCreateRes = await postCustomCategory(
      makeReq("http://localhost:3000/api/organization/custom-categories", supervisorToken, {
        method: "POST",
        body: JSON.stringify({ label: "Site Security" }),
      })
    );
    expect(supCreateRes.status).toBe(200);

    const getRes = await getCustomCategories(
      makeReq("http://localhost:3000/api/organization/custom-categories", viewerToken)
    );
    expect(getRes.status).toBe(200);
    const getJson = await getRes.json();
    expect(getJson.data).toHaveLength(2);
    expect(getJson.data.map((c: any) => c.label)).toEqual([
      "Plywood & Veneer",
      "Site Security",
    ]);

    const groups = buildCategoryGroups(getJson.data);
    const customGroup = groups.find((g) => g.group === "Custom Categories");
    expect(customGroup?.options).toHaveLength(2);
    expect(formatExpenseCategory("Plywood & Veneer", getJson.data)).toBe("Plywood & Veneer");
  });

  it("deduplicates built-in and existing custom categories case-insensitively", async () => {
    const dupBuiltIn = await postCustomCategory(
      makeReq("http://localhost:3000/api/organization/custom-categories", superAdminToken, {
        method: "POST",
        body: JSON.stringify({ label: "cement & binding materials" }),
      })
    );
    const dupBuiltInJson = await dupBuiltIn.json();
    expect(dupBuiltIn.status).toBe(200);
    expect(dupBuiltInJson.data.alreadyExists).toBe(true);
    expect(dupBuiltInJson.data.category.value).toBe("CEMENT_BINDING");

    const dupCustom = await postCustomCategory(
      makeReq("http://localhost:3000/api/organization/custom-categories", superAdminToken, {
        method: "POST",
        body: JSON.stringify({ label: "  plywood & veneer  " }),
      })
    );
    const dupCustomJson = await dupCustom.json();
    expect(dupCustom.status).toBe(200);
    expect(dupCustomJson.data.alreadyExists).toBe(true);
    expect(dupCustomJson.data.categories).toHaveLength(2);
  });

  it("validates permissions and input length, and supports admin delete", async () => {
    const shortRes = await postCustomCategory(
      makeReq("http://localhost:3000/api/organization/custom-categories", superAdminToken, {
        method: "POST",
        body: JSON.stringify({ label: "A" }),
      })
    );
    expect(shortRes.status).toBe(400);

    const viewerPost = await postCustomCategory(
      makeReq("http://localhost:3000/api/organization/custom-categories", viewerToken, {
        method: "POST",
        body: JSON.stringify({ label: "Unauthorized Cat" }),
      })
    );
    expect(viewerPost.status).toBe(403);

    const supDelete = await deleteCustomCategory(
      makeReq(
        "http://localhost:3000/api/organization/custom-categories?value=Site%20Security",
        supervisorToken,
        { method: "DELETE" }
      )
    );
    expect(supDelete.status).toBe(403);

    const adminDelete = await deleteCustomCategory(
      makeReq(
        "http://localhost:3000/api/organization/custom-categories?value=Site%20Security",
        superAdminToken,
        { method: "DELETE" }
      )
    );
    expect(adminDelete.status).toBe(200);
    const delJson = await adminDelete.json();
    expect(delJson.data.categories.map((c: any) => c.label)).toEqual(["Plywood & Veneer"]);
  });
});
