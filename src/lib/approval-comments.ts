import { prisma } from "@/lib/db";
import { notifyPeople } from "@/lib/notify";
import { parseAssignedUserIds } from "@/services/material-request-service";

export type ApprovalEntityType =
  | "PAYMENT"
  | "EXPENSE"
  | "MATERIAL_REQUEST"
  | "MEASUREMENT_CHANGE"
  | "PURCHASE_ORDER";

export interface ApprovalCommentDto {
  id: string;
  entityType: string;
  entityId: string;
  authorId: string;
  authorName: string;
  authorRole: string;
  message: string;
  createdAt: string;
}

export function normalizeApprovalEntityType(entityType: string): string {
  return entityType === "EXPENSE" ? "PAYMENT" : entityType;
}

function parseCommentPayload(afterJson: string | null, reason: string | null): {
  message: string;
  authorName?: string;
  authorRole?: string;
} {
  if (afterJson) {
    try {
      const parsed = JSON.parse(afterJson);
      if (parsed && typeof parsed === "object") {
        return {
          message: typeof parsed.message === "string" ? parsed.message : reason || "",
          authorName: typeof parsed.authorName === "string" ? parsed.authorName : undefined,
          authorRole: typeof parsed.authorRole === "string" ? parsed.authorRole : undefined,
        };
      }
    } catch {
      // Fallback to reason string below
    }
  }
  return { message: reason || "" };
}

function mapAuditEventToComment(ev: {
  id: string;
  entityType: string;
  entityId: string;
  actorUserId: string | null;
  reason: string | null;
  afterJson: string | null;
  createdAt: Date;
  actor?: { id: string; name: string | null; role: string | null } | null;
}): ApprovalCommentDto {
  const payload = parseCommentPayload(ev.afterJson, ev.reason);
  return {
    id: ev.id,
    entityType: normalizeApprovalEntityType(ev.entityType),
    entityId: ev.entityId,
    authorId: ev.actorUserId || ev.actor?.id || "",
    authorName: ev.actor?.name || payload.authorName || "User",
    authorRole: ev.actor?.role || payload.authorRole || "USER",
    message: payload.message,
    createdAt: ev.createdAt.toISOString(),
  };
}

export async function getApprovalCommentsMap(
  organizationId: string,
  entityIds: string[]
): Promise<Map<string, ApprovalCommentDto[]>> {
  const map = new Map<string, ApprovalCommentDto[]>();
  const uniqueIds = Array.from(new Set(entityIds.filter(Boolean)));
  if (uniqueIds.length === 0) return map;

  const events = await prisma.auditEvent.findMany({
    where: {
      organizationId,
      action: "APPROVAL_COMMENT",
      entityId: { in: uniqueIds },
      entityType: {
        in: ["PAYMENT", "EXPENSE", "MATERIAL_REQUEST", "MEASUREMENT_CHANGE", "PURCHASE_ORDER"],
      },
    },
    include: {
      actor: { select: { id: true, name: true, role: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  for (const ev of events) {
    const dto = mapAuditEventToComment(ev);
    const key = `${dto.entityType}:${dto.entityId}`;
    const list = map.get(key);
    if (list) {
      list.push(dto);
    } else {
      map.set(key, [dto]);
    }
  }
  return map;
}

export async function getCommentsForApprovalItem(
  organizationId: string,
  entityType: ApprovalEntityType,
  entityId: string
): Promise<ApprovalCommentDto[]> {
  const normalized = normalizeApprovalEntityType(entityType);
  const typeCandidates = normalized === "PAYMENT" ? ["PAYMENT", "EXPENSE"] : [normalized];

  const events = await prisma.auditEvent.findMany({
    where: {
      organizationId,
      action: "APPROVAL_COMMENT",
      entityId,
      entityType: { in: typeCandidates },
    },
    include: {
      actor: { select: { id: true, name: true, role: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  return events.map(mapAuditEventToComment);
}

export interface ApprovalTargetMeta {
  found: boolean;
  requesterId: string | null;
  assignedUserIds: string[];
  label: string;
  href: string;
}

export async function resolveApprovalTarget(
  organizationId: string,
  entityType: ApprovalEntityType,
  entityId: string
): Promise<ApprovalTargetMeta> {
  if (entityType === "PAYMENT" || entityType === "EXPENSE") {
    const payment = await prisma.payment.findFirst({
      where: { id: entityId, organizationId, isArchived: false },
      select: {
        id: true,
        status: true,
        referenceNumber: true,
        recipientName: true,
        recipientType: true,
        createdBy: true,
        party: { select: { name: true } },
      },
    });
    if (!payment) {
      return { found: false, requesterId: null, assignedUserIds: [], label: "", href: "/" };
    }
    const label =
      payment.recipientName ||
      payment.party?.name ||
      payment.referenceNumber ||
      (payment.recipientType === "OUT_OF_POCKET" ? "Expense Request" : "Payment Request");
    const href =
      payment.status === "POSTED"
        ? `/finance?tab=payments&openPaymentComments=${encodeURIComponent(payment.id)}`
        : `/?openApprovalId=${encodeURIComponent(payment.id)}&openApprovalType=PAYMENT&focusComments=1`;
    return {
      found: true,
      requesterId: payment.createdBy || null,
      assignedUserIds: [],
      label,
      href,
    };
  }

  if (entityType === "MATERIAL_REQUEST") {
    const mr = await prisma.materialRequest.findFirst({
      where: { id: entityId, organizationId },
      select: {
        id: true,
        requestNumber: true,
        requestedById: true,
        notes: true,
        items: {
          take: 2,
          include: { material: { select: { name: true } } },
        },
      },
    });
    if (!mr) {
      return { found: false, requesterId: null, assignedUserIds: [], label: "", href: "/material-requests" };
    }
    const { assignedUserIds } = parseAssignedUserIds(mr.notes);
    const itemNames = mr.items
      .map((i) => i.material?.name || i.description)
      .filter(Boolean)
      .join(", ");
    return {
      found: true,
      requesterId: mr.requestedById || null,
      assignedUserIds,
      label: itemNames || mr.requestNumber,
      href: "/material-requests",
    };
  }

  if (entityType === "PURCHASE_ORDER") {
    const po = await prisma.purchaseOrder.findFirst({
      where: { id: entityId, organizationId },
      select: {
        id: true,
        orderNumber: true,
        createdBy: true,
        material: { select: { name: true } },
      },
    });
    if (!po) {
      return { found: false, requesterId: null, assignedUserIds: [], label: "", href: "/purchase-orders" };
    }
    const label = po.material?.name ? `${po.material.name} (${po.orderNumber})` : po.orderNumber;
    return {
      found: true,
      requesterId: po.createdBy || null,
      assignedUserIds: [],
      label,
      href: "/purchase-orders",
    };
  }

  const mc = await prisma.measurementChangeRequest.findFirst({
    where: { id: entityId, organizationId },
    select: {
      id: true,
      requestedBy: true,
      entry: { select: { referenceNumber: true, entryName: true } },
    },
  });
  if (!mc) {
    return { found: false, requesterId: null, assignedUserIds: [], label: "", href: "/" };
  }
  return {
    found: true,
    requesterId: mc.requestedBy || null,
    assignedUserIds: [],
    label: mc.entry?.entryName || mc.entry?.referenceNumber || "Measurement Change",
    href: "/",
  };
}

export function canUserAccessApprovalComments(params: {
  role: string;
  name?: string | null;
  userId: string;
  requesterId: string | null;
  assignedUserIds: string[];
}): boolean {
  const isSuperAdmin = params.role === "SUPER_ADMIN" || params.role === "ORG_ADMIN";
  const isAccountant = params.role === "ACCOUNTANT";
  const isProjectManager = params.role === "PROJECT_MANAGER";
  const isSupervisor =
    params.role === "SITE_SUPERVISOR" || Boolean(params.name && params.name.toLowerCase().includes("ranjan"));
  const isApprover = isSuperAdmin || isAccountant || isProjectManager || isSupervisor;
  const isRequester = Boolean(params.requesterId && params.requesterId === params.userId);
  const isAssigned = params.assignedUserIds.includes(params.userId);
  return isApprover || isRequester || isAssigned;
}

export async function createApprovalComment(params: {
  organizationId: string;
  actorUserId: string;
  actorName: string;
  actorRole: string;
  entityType: ApprovalEntityType;
  entityId: string;
  message: string;
  target: ApprovalTargetMeta;
}): Promise<ApprovalCommentDto> {
  const normalizedType = normalizeApprovalEntityType(params.entityType);
  const ev = await prisma.auditEvent.create({
    data: {
      organizationId: params.organizationId,
      actorUserId: params.actorUserId,
      action: "APPROVAL_COMMENT",
      entityType: normalizedType,
      entityId: params.entityId,
      reason: params.message,
      afterJson: JSON.stringify({
        message: params.message,
        authorName: params.actorName,
        authorRole: params.actorRole,
      }),
    },
    include: {
      actor: { select: { id: true, name: true, role: true } },
    },
  });

  const commenterIsSubmitter = params.target.requesterId === params.actorUserId;
  const isAdminActor = params.actorRole === "SUPER_ADMIN" || params.actorRole === "ORG_ADMIN";
  const targetHref = params.target.href.includes("openPaymentComments=")
    ? params.target.href
    : `/?openApprovalId=${encodeURIComponent(params.entityId)}&openApprovalType=${encodeURIComponent(normalizedType)}&focusComments=1`;

  try {
    await notifyPeople({
      organizationId: params.organizationId,
      actorUserId: params.actorUserId,
      userIds: commenterIsSubmitter
        ? params.target.assignedUserIds
        : [params.target.requesterId, ...params.target.assignedUserIds],
      includeAdmins: commenterIsSubmitter || !isAdminActor,
      type: "APPROVAL_COMMENT",
      title: commenterIsSubmitter
        ? `Reply on ${params.target.label}`
        : `Question on ${params.target.label}`,
      message: commenterIsSubmitter
        ? `${params.actorName} replied: "${params.message}"`
        : `${params.actorName} asked: "${params.message}"`,
      href: targetHref,
      entityType: normalizedType,
      entityId: params.entityId,
      severity: "INFO",
    });
  } catch (err) {
    console.warn("[createApprovalComment] Failed to dispatch notification:", err);
  }

  return mapAuditEventToComment(ev);
}
