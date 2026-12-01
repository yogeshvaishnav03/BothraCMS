import { NextRequest } from "next/server";
import { z } from "zod";
import { requireUserContext } from "@/lib/server-auth";
import { jsonSuccess, jsonError, handleApiError } from "@/lib/api-response";
import {
  canUserAccessApprovalComments,
  createApprovalComment,
  getCommentsForApprovalItem,
  resolveApprovalTarget,
  type ApprovalEntityType,
} from "@/lib/approval-comments";

export const dynamic = "force-dynamic";

const entityTypeEnum = z.enum([
  "PAYMENT",
  "EXPENSE",
  "MATERIAL_REQUEST",
  "MEASUREMENT_CHANGE",
  "PURCHASE_ORDER",
]);

const createCommentSchema = z.object({
  entityType: entityTypeEnum,
  entityId: z.string().min(1),
  message: z.string().trim().min(1, "Please enter a comment or question").max(1000, "Comment cannot exceed 1000 characters"),
});

export async function GET(req: NextRequest) {
  try {
    const user = await requireUserContext(req);
    const { searchParams } = new URL(req.url);
    const parsedType = entityTypeEnum.safeParse(searchParams.get("entityType"));
    const entityId = searchParams.get("entityId")?.trim() || "";

    if (!parsedType.success || !entityId) {
      return jsonError("Valid entityType and entityId are required", "BAD_REQUEST", 400);
    }

    const target = await resolveApprovalTarget(
      user.organizationId,
      parsedType.data as ApprovalEntityType,
      entityId
    );
    if (!target.found) {
      return jsonError("Approval request not found", "NOT_FOUND", 404);
    }

    if (
      !canUserAccessApprovalComments({
        role: user.role,
        name: user.name,
        userId: user.userId,
        requesterId: target.requesterId,
        assignedUserIds: target.assignedUserIds,
      })
    ) {
      return jsonError("You are not authorized to view comments on this request", "FORBIDDEN", 403);
    }

    const comments = await getCommentsForApprovalItem(
      user.organizationId,
      parsedType.data as ApprovalEntityType,
      entityId
    );
    return jsonSuccess({ comments });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUserContext(req);
    const body = await req.json();
    const parsed = createCommentSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(parsed.error.issues[0]?.message || "Invalid comment payload", "BAD_REQUEST", 400);
    }

    const { entityType, entityId, message } = parsed.data;
    const target = await resolveApprovalTarget(user.organizationId, entityType, entityId);
    if (!target.found) {
      return jsonError("Approval request not found", "NOT_FOUND", 404);
    }

    if (
      !canUserAccessApprovalComments({
        role: user.role,
        name: user.name,
        userId: user.userId,
        requesterId: target.requesterId,
        assignedUserIds: target.assignedUserIds,
      })
    ) {
      return jsonError("You are not authorized to comment on this request", "FORBIDDEN", 403);
    }

    const comment = await createApprovalComment({
      organizationId: user.organizationId,
      actorUserId: user.userId,
      actorName: user.name || "User",
      actorRole: user.role || "USER",
      entityType,
      entityId,
      message,
      target,
    });

    return jsonSuccess({ comment, message: "Comment sent successfully" });
  } catch (error) {
    return handleApiError(error);
  }
}
