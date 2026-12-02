import { NextRequest } from "next/server";
import { z } from "zod";
import { COST_HEAD_KEYS } from "@/services/project-budget-service";
import { prisma } from "@/lib/db";
import { requireUserContext, requirePermission, requireProjectAccess } from "@/lib/server-auth";
import { FinanceService } from "@/services/finance-service";
import { alertStaffNow } from "@/services/staff-alerts";
import { pushToPeople } from "@/lib/push";
import { jsonSuccess, jsonError, handleApiError } from "@/lib/api-response";
import { getApprovalCommentsMap } from "@/lib/approval-comments";

export const dynamic = "force-dynamic";

const createPaymentSchema = z.object({
  partyId: z.string().optional(),
  recipientType: z.enum(["VENDOR", "CONTRACTOR", "EMPLOYEE", "OTHER"]).optional().default("VENDOR"),
  recipientName: z.string().optional(),
  payingAccount: z.string().optional().default("Primary Operating Account"),
  approvalQuery: z.string().optional(),
  reason: z.string().optional(),
  projectId: z.string().min(1).optional(),
  paymentDate: z.string(),
  amount: z.number().positive(),
  method: z.enum(["BANK_TRANSFER", "UPI", "CASH", "CHEQUE", "NEFT_RTGS"]),
  referenceNumber: z.string().min(1),
  idempotencyKey: z.string().min(1),
  costHead: z.string().optional().nullable(),
  notes: z.string().optional(),
  attachmentFileId: z.string().optional(),
  materialAttachmentFileId: z.string().optional(),
  attachmentFileIds: z.array(z.string()).optional(),
  requireAttachments: z.boolean().optional(),
  isAdvancePayment: z.boolean().optional().default(false),
  autoApprove: z.boolean().optional(),
  tds: z
    .object({
      mode: z.enum(["AUTO", "NONE", "MANUAL"]),
      amount: z.number().min(0).optional(),
      reason: z.string().max(200).nullable().optional(),
    })
    .nullable()
    .optional(),
  allocations: z
    .array(
      z.object({
        billId: z.string().min(1),
        amount: z.number().positive(),
      })
    )
    .optional(),
});

export async function GET(req: NextRequest) {
  try {
    const user = await requireUserContext(req);
    requirePermission(user, "finance:read");

    const { searchParams } = new URL(req.url);
    const partyId = searchParams.get("partyId");
    const projectId = searchParams.get("projectId");
    const status = searchParams.get("status");
    const allTenants = searchParams.get("allTenants") === "true";
    const includeArchived = searchParams.get("includeArchived") === "true";

    if (projectId) {
      await requireProjectAccess(user, projectId, "finance:read");
    }

    const where: any = {};
    if (!allTenants || user.role !== "SUPER_ADMIN") {
      where.organizationId = user.organizationId;
    }
    if (!includeArchived) {
      where.isArchived = false;
    }

    if (partyId) where.partyId = partyId;
    if (projectId) where.projectId = projectId;
    if (status) where.status = status;

    const payments = await prisma.payment.findMany({
      where,
      include: {
        party: true,
        project: true,
        organization: { select: { id: true, name: true } },
        creator: { select: { id: true, name: true, role: true, email: true } },
        allocations: { include: { bill: true } },
        attachments: {
          where: { isArchived: false },
          select: { id: true, fileId: true, fileName: true, category: true, mimeType: true },
        },
      },
      orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
    });

    const commentsMap = await getApprovalCommentsMap(
      user.organizationId,
      payments.map((p) => p.id)
    );
    const enrichedPayments = payments.map((p) => ({
      ...p,
      comments: commentsMap.get(`PAYMENT:${p.id}`) || [],
    }));

    return jsonSuccess(enrichedPayments);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUserContext(req);
    const roleStr = user.role as string;
    const isStaffSubmission =
      user.role === "SITE_SUPERVISOR" ||
      roleStr === "SITE_ENGINEER" ||
      user.role === "PROJECT_MANAGER";

    if (!isStaffSubmission) {
      requirePermission(user, "finance:write");
    }

    const body = await req.json();
    const data = createPaymentSchema.parse(body);

    const fileIdsToLink = Array.from(
      new Set(
        [
          ...(data.isAdvancePayment ? [] : data.attachmentFileIds || []),
          data.attachmentFileId,
          ...(data.isAdvancePayment ? [] : [data.materialAttachmentFileId]),
        ].filter(Boolean) as string[]
      )
    );

    if (data.requireAttachments) {
      if (!data.attachmentFileId) {
        return jsonError(
          data.isAdvancePayment
            ? "Payment proof photo is mandatory for advance payments."
            : "Both Payment Photo and Material Photo are mandatory.",
          "MISSING_REQUIRED_ATTACHMENTS",
          400
        );
      }
      if (!data.isAdvancePayment && !data.materialAttachmentFileId) {
        return jsonError(
          "Both Payment Photo and Material Photo are mandatory.",
          "MISSING_REQUIRED_ATTACHMENTS",
          400
        );
      }
    }

    if (data.projectId) {
      await requireProjectAccess(user, data.projectId, isStaffSubmission ? "projects:read" : "finance:write");
    }

    const APPROVAL_THRESHOLD_PAISE = 20000 * 100;
    const isUnderThreshold = data.amount < APPROVAL_THRESHOLD_PAISE;

    const result = await FinanceService.recordPayment({
      organizationId: user.organizationId,
      partyId: data.partyId,
      recipientType: data.recipientType,
      recipientName: data.recipientName,
      payingAccount: data.payingAccount,
      approvalQuery: data.approvalQuery || data.reason,
      projectId: data.projectId,
      paymentDate: new Date(data.paymentDate),
      amount: data.amount,
      method: data.method,
      referenceNumber: data.referenceNumber,
      idempotencyKey: data.idempotencyKey,
      costHead: data.costHead,
      notes: data.notes,
      userId: user.userId,
      role: user.role,
      permissions: user.permissions,
      autoApprove: isUnderThreshold ? true : (isStaffSubmission ? false : data.autoApprove),
      allocations: data.isAdvancePayment ? undefined : data.allocations,
      tds: data.tds,
    });

    if (fileIdsToLink.length > 0 && result.payment?.id) {
      try {
        await prisma.attachment.updateMany({
          where: {
            fileId: { in: fileIdsToLink },
            organizationId: user.organizationId,
          },
          data: {
            entityId: result.payment.id,
            paymentId: result.payment.id,
            entityType: "PAYMENT",
            projectId: data.projectId || null,
          },
        });
      } catch (err) {
        console.warn("[payments] Could not link attachments to payment:", err);
      }
    }

    // Tell admins on mobile push & WhatsApp that a payment is waiting for approval ONLY when >= ₹20,000 threshold
    if (!result.idempotentReplay && result.payment.status === "PENDING_APPROVAL" && result.payment.amount >= APPROVAL_THRESHOLD_PAISE) {
      try {
        const admins = await prisma.user.findMany({
          where: {
            organizationId: user.organizationId,
            status: "ACTIVE",
            role: { in: ["SUPER_ADMIN", "ORG_ADMIN"] },
            id: { not: user.userId },
          },
          select: { id: true },
        });
        const adminIds = admins.map((a) => a.id);
        if (adminIds.length > 0) {
          const payee = result.payment.recipientName || result.payment.party?.name || "payee";
          const amountRupees = Math.round(result.payment.amount / 100).toLocaleString("en-IN");
          await pushToPeople(user.organizationId, adminIds, {
            title: `Payment Approval: ₹${amountRupees}`,
            body: `${user.name} submitted payment to ${payee} awaiting approval.`,
            href: "/admin",
            tag: `PAYMENT:${result.payment.id}`,
          });
        }
      } catch (pushErr) {
        console.warn("[payments] Push notification warning:", pushErr);
      }
      await alertStaffNow(user.organizationId);
    }

    return jsonSuccess(result, result.idempotentReplay ? 200 : 201);
  } catch (error) {
    return handleApiError(error);
  }
}
