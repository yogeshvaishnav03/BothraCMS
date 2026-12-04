import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserContext } from "@/lib/server-auth";
import { canUser, resolveCanonicalRole } from "@/lib/permissions";
import { jsonSuccess, jsonError, handleApiError } from "@/lib/api-response";
import {
  CATEGORY_LABELS,
  EXPENSE_CATEGORY_GROUPS,
  type CustomCategoryItem,
} from "@/lib/expense-categories";

export const dynamic = "force-dynamic";

const ALLOWED_CREATE_ROLES = new Set([
  "SUPER_ADMIN",
  "ORG_ADMIN",
  "ACCOUNTANT",
  "PROJECT_MANAGER",
  "SITE_SUPERVISOR",
  "STOREKEEPER",
]);

const createCustomCategorySchema = z.object({
  label: z
    .string()
    .trim()
    .min(2, "Category name must be at least 2 characters")
    .max(60, "Category name cannot exceed 60 characters"),
  group: z.string().trim().max(60).optional(),
});

function parseSettings(settingsJson: string | null | undefined): Record<string, any> {
  if (!settingsJson) return {};
  try {
    const parsed = JSON.parse(settingsJson);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function sanitizeCustomCategories(raw: unknown): CustomCategoryItem[] {
  if (!Array.isArray(raw)) return [];
  const out: CustomCategoryItem[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const label = typeof (item as any).label === "string" ? (item as any).label.trim() : "";
    const value = typeof (item as any).value === "string" ? (item as any).value.trim() : label;
    const group = typeof (item as any).group === "string" && (item as any).group.trim()
      ? (item as any).group.trim()
      : "Custom Categories";
    if (!label || !value) continue;
    const norm = value.toLowerCase();
    if (seen.has(norm)) continue;
    seen.add(norm);
    out.push({ value, label, group });
  }
  return out;
}

/**
 * GET /api/organization/custom-categories
 * Returns custom expense / payment categories saved for the current organization.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await requireUserContext(req);
    const org = await prisma.organization.findUnique({
      where: { id: user.organizationId },
      select: { settingsJson: true },
    });
    if (!org) return jsonError("Organization not found", "NOT_FOUND", 404);

    const settings = parseSettings(org.settingsJson);
    const customCategories = sanitizeCustomCategories(settings.customCategories);
    return jsonSuccess(customCategories);
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * POST /api/organization/custom-categories
 * Saves a new custom category in Organization.settingsJson.customCategories.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUserContext(req);
    const canonicalRole = resolveCanonicalRole(user.role);
    const hasAccess =
      ALLOWED_CREATE_ROLES.has(user.role) ||
      Boolean(canonicalRole && ALLOWED_CREATE_ROLES.has(canonicalRole)) ||
      canUser(user, "finance:write") ||
      canUser(user, "org:settings");

    if (!hasAccess) {
      return jsonError("You are not authorized to add custom categories", "FORBIDDEN", 403);
    }

    const body = await req.json();
    const parsed = createCustomCategorySchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(parsed.error.issues[0]?.message || "Invalid category name", "BAD_REQUEST", 400);
    }

    const cleanLabel = parsed.data.label.replace(/\s+/g, " ").trim();
    const cleanGroup = parsed.data.group?.trim() || "Custom Categories";

    const org = await prisma.organization.findUnique({
      where: { id: user.organizationId },
      select: { id: true, settingsJson: true },
    });
    if (!org) return jsonError("Organization not found", "NOT_FOUND", 404);

    // Check against built-in categories (by value or label)
    const lowerLabel = cleanLabel.toLowerCase();
    for (const g of EXPENSE_CATEGORY_GROUPS) {
      const builtIn = g.options.find(
        (opt) => opt.value.toLowerCase() === lowerLabel || opt.label.toLowerCase() === lowerLabel
      );
      if (builtIn) {
        const settings = parseSettings(org.settingsJson);
        return jsonSuccess({
          category: builtIn,
          categories: sanitizeCustomCategories(settings.customCategories),
          alreadyExists: true,
        });
      }
    }
    const labelKey = cleanLabel.toUpperCase();
    if (CATEGORY_LABELS[labelKey]) {
      const settings = parseSettings(org.settingsJson);
      return jsonSuccess({
        category: { value: labelKey, label: CATEGORY_LABELS[labelKey] },
        categories: sanitizeCustomCategories(settings.customCategories),
        alreadyExists: true,
      });
    }

    const settings = parseSettings(org.settingsJson);
    const existing = sanitizeCustomCategories(settings.customCategories);
    const existingMatch = existing.find(
      (c) => c.label.toLowerCase() === lowerLabel || c.value.toLowerCase() === lowerLabel
    );
    if (existingMatch) {
      return jsonSuccess({
        category: existingMatch,
        categories: existing,
        alreadyExists: true,
      });
    }

    const newCategory: CustomCategoryItem = {
      value: cleanLabel,
      label: cleanLabel,
      group: cleanGroup,
    };
    const updatedList = [...existing, newCategory];

    await prisma.organization.update({
      where: { id: user.organizationId },
      data: {
        settingsJson: JSON.stringify({
          ...settings,
          customCategories: updatedList,
        }),
      },
    });

    return jsonSuccess({
      category: newCategory,
      categories: updatedList,
      alreadyExists: false,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * DELETE /api/organization/custom-categories?value=...
 * Allows Super Admin / Org Admin / Accountant to remove a custom category.
 */
export async function DELETE(req: NextRequest) {
  try {
    const user = await requireUserContext(req);
    const canonicalRole = resolveCanonicalRole(user.role);
    if (
      !["SUPER_ADMIN", "ORG_ADMIN", "ACCOUNTANT"].includes(user.role) &&
      (!canonicalRole || !["SUPER_ADMIN", "ORG_ADMIN", "ACCOUNTANT"].includes(canonicalRole))
    ) {
      return jsonError("Only Admin or Accountant can delete custom categories", "FORBIDDEN", 403);
    }

    const { searchParams } = new URL(req.url);
    const targetVal = searchParams.get("value")?.trim();
    if (!targetVal) {
      return jsonError("Category value is required", "BAD_REQUEST", 400);
    }

    const org = await prisma.organization.findUnique({
      where: { id: user.organizationId },
      select: { settingsJson: true },
    });
    if (!org) return jsonError("Organization not found", "NOT_FOUND", 404);

    const settings = parseSettings(org.settingsJson);
    const existing = sanitizeCustomCategories(settings.customCategories);
    const next = existing.filter(
      (c) => c.value.toLowerCase() !== targetVal.toLowerCase()
    );

    await prisma.organization.update({
      where: { id: user.organizationId },
      data: {
        settingsJson: JSON.stringify({
          ...settings,
          customCategories: next,
        }),
      },
    });

    return jsonSuccess({ categories: next });
  } catch (error) {
    return handleApiError(error);
  }
}
