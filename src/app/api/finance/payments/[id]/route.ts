import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserContext, requirePermission, requireProjectAccess } from "@/lib/server-auth";
import { FinanceService } from "@/services/finance-service";
import { jsonSuccess, jsonError, handleApiError } from "@/lib/api-response";

export const dynamic = "force-dynamic";

const updatePaymentSchema = z.object({
  partyId: z.string().nullable().optional(),
  projectId: z.string().nullable().optional(),
  recipientType: z.enum(["VENDOR", "CONTRACTOR", "EMPLOYEE", "OTHER"]).nullable().optional(),
  recipientName: z.string().nullable().optional(),
  payingAccount: z.string().nullable().optional(),
  paymentDate: z.string().optional(),
  amount: z.number().positive().optional(), // in paise
  method: z.enum(["BANK_TRANSFER", "UPI", "CASH", "CHEQUE", "NEFT_RTGS"]).optional(),
  referenceNumber: z.string().min(1).optional(),
  costHead: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  approvalQuery: z.string().nullable().optional(),
  reason: z.string().min(5, "A detailed justification reason (minimum 5 characters) is required for modifying an official payment record"),
});

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const user = await requireUserContext(req);
    requirePermission(user, "finance:read");

    const payment = await prisma.payment.findFirst({
      where: { id: params.id, organizationId: user.organizationId },
      include: {
        party: true,
        project: true,
        allocations: {
          where: { reversedAt: null },
          include: { bill: true },
        },
      },
    });

    if (!payment) {
      return jsonError("Payment not found", "NOT_FOUND", 404);
    }

    if (payment.projectId) {
      await requireProjectAccess(user, payment.projectId, "finance:read");
    }

    return jsonSuccess(payment);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  return handleUpdate(req, params.id);
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  return handleUpdate(req, params.id);
}

async function handleUpdate(req: NextRequest, paymentId: string) {
  try {
    const user = await requireUserContext(req);
    requirePermission(user, "finance:write");

    const body = await req.json();
    const data = updatePaymentSchema.parse(body);

    if (data.projectId) {
      await requireProjectAccess(user, data.projectId, "finance:write");
    }

    const updated = await FinanceService.updatePayment({
      organizationId: user.organizationId,
      paymentId,
      partyId: data.partyId,
      projectId: data.projectId,
      recipientType: data.recipientType,
      recipientName: data.recipientName,
      payingAccount: data.payingAccount,
      paymentDate: data.paymentDate ? new Date(data.paymentDate) : undefined,
      amount: data.amount ? Math.round(data.amount) : undefined,
      method: data.method,
      referenceNumber: data.referenceNumber,
      costHead: data.costHead,
      notes: data.notes,
      approvalQuery: data.approvalQuery,
      reason: data.reason,
      userId: user.userId,
      role: user.role,
      permissions: user.permissions,
    });

    return jsonSuccess({
      message: "Payment modified successfully with audit trail recorded",
      payment: updated,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
