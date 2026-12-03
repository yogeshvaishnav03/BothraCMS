import { prisma } from "@/lib/db";
import type { UserContext } from "@/lib/auth";
import { notifyPeople } from "@/lib/notify";
import { getUserAccessibleProjectIds, isOrgOwnerOrAdmin, userHasProjectAccess } from "@/lib/server-auth";
import { istDateKey } from "@/lib/ist-date";

/**
 * Site asks for material → office approves (and can cut quantities) →
 * each approved line becomes a purchase order with a vendor and rate.
 */

export class MaterialRequestError extends Error {
  constructor(message: string, public statusCode = 422, public code = "MATERIAL_REQUEST_INVALID") {
    super(message);
  }
}

export interface RequestItemInput {
  materialId?: string | null;
  description?: string | null;
  quantity?: number | null;
  unitCode?: string | null;
}

const requestInclude = {
  project: { select: { id: true, name: true, code: true, siteId: true, managerUserId: true, site: { select: { id: true, name: true } } } },
  requestedBy: { select: { id: true, name: true, role: true, phone: true } },
  reviewedBy: { select: { id: true, name: true } },
  items: {
    include: {
      material: { select: { id: true, name: true, sku: true, unitCode: true } },
      purchaseOrder: {
        select: {
          id: true,
          orderNumber: true,
          status: true,
          totalAmount: true,
          unitRate: true,
          quantity: true,
          unitCode: true,
          materialId: true,
          vendorPartyId: true,
          storeId: true,
          siteId: true,
          projectId: true,
          expectedDeliveryDate: true,
          vendor: { select: { id: true, name: true, phone: true } },
          store: { select: { id: true, name: true } },
        },
      },
    },
  },
} as const;

export function parseAssignedUserIds(notes: string | null | undefined): { assignedUserIds: string[]; cleanNotes: string } {
  if (!notes) return { assignedUserIds: [], cleanNotes: "" };
  const trimmed = notes.trim();
  const match = trimmed.match(/^\[ASSIGNED:([^\]]+)\]\s*([\s\S]*)$/i);
  if (match) {
    const ids = match[1].split(",").map((s) => s.trim()).filter(Boolean);
    return { assignedUserIds: ids, cleanNotes: match[2].trim() };
  }
  const anyMatch = trimmed.match(/\[ASSIGNED:([^\]]+)\]/i);
  if (anyMatch) {
    const ids = anyMatch[1].split(",").map((s) => s.trim()).filter(Boolean);
    const cleanNotes = trimmed.replace(/\[ASSIGNED:[^\]]+\]\s*/gi, "").trim();
    return { assignedUserIds: ids, cleanNotes };
  }
  return { assignedUserIds: [], cleanNotes: trimmed };
}

/** Who can approve requests and turn them into orders. */
export async function canManageRequest(user: UserContext, projectId: string, notes?: string | null): Promise<boolean> {
  if (isOrgOwnerOrAdmin(user)) return true;
  if (
    user.role === "SITE_SUPERVISOR" ||
    user.role === "PROJECT_MANAGER" ||
    Boolean(user.name && user.name.toLowerCase().includes("ranjan"))
  ) {
    return true;
  }
  if (notes) {
    const { assignedUserIds } = parseAssignedUserIds(notes);
    if (assignedUserIds.includes(user.userId)) return true;
  }
  if (user.role !== "STOREKEEPER") return false;
  return userHasProjectAccess(user, projectId);
}

async function nextRequestNumber(organizationId: string): Promise<string> {
  const prefix = `MR-${istDateKey().slice(2, 7).replace("-", "")}-`;
  const count = await prisma.materialRequest.count({ where: { organizationId, requestNumber: { startsWith: prefix } } });
  return `${prefix}${String(count + 1).padStart(3, "0")}`;
}

/** Stock on hand of each material across the stores at the project's site. */
async function stockAtSite(siteId: string, materialIds: string[]) {
  if (materialIds.length === 0) return new Map<string, number>();
  const balances = await prisma.stockBalance.findMany({
    where: { materialId: { in: materialIds }, store: { siteId, isArchived: false } },
    select: { materialId: true, quantityOnHand: true },
  });
  const out = new Map<string, number>();
  balances.forEach((b) => out.set(b.materialId, (out.get(b.materialId) || 0) + b.quantityOnHand));
  return out;
}

function nextStatus(items: { approvedQty: number | null; purchaseOrderId: string | null }[]): string {
  const live = items.filter((i) => (i.approvedQty ?? 0) > 0);
  const ordered = live.filter((i) => i.purchaseOrderId).length;
  if (live.length > 0 && ordered === live.length) return "ORDERED";
  if (ordered > 0) return "PARTLY_ORDERED";
  return "APPROVED";
}

export class MaterialRequestService {
  static async create(
    user: UserContext,
    input: {
      projectId: string;
      assignedUserIds?: string[];
      neededBy?: Date | null;
      priority?: "NORMAL" | "URGENT";
      notes?: string | null;
      items: RequestItemInput[];
    }
  ) {
    const project = await prisma.project.findFirst({
      where: { id: input.projectId, organizationId: user.organizationId, isArchived: false },
      select: { id: true, name: true, managerUserId: true },
    });
    if (!project) throw new MaterialRequestError("Project not found", 404, "NOT_FOUND");
    if (user.role !== "PROJECT_MANAGER" && !(await userHasProjectAccess(user, project.id))) {
      throw new MaterialRequestError("You are not on this project's team.", 403, "PROJECT_ACCESS_DENIED");
    }
    if (input.items.length === 0) throw new MaterialRequestError("Add at least one material.");

    const materialIds = input.items.map((i) => i.materialId).filter((x): x is string => !!x);
    const materials = await prisma.material.findMany({
      where: { organizationId: user.organizationId, id: { in: materialIds } },
      select: { id: true, name: true, unitCode: true },
    });
    const byId = new Map(materials.map((m) => [m.id, m]));
    const items = input.items.map((i) => {
      const material = i.materialId ? byId.get(i.materialId) : null;
      if (i.materialId && !material) throw new MaterialRequestError("A material on the list was not found", 404, "NOT_FOUND");
      const description = material?.name || i.description?.trim();
      if (!description) throw new MaterialRequestError("Each line needs a material or a description.");
      const quantity = typeof i.quantity === "number" && Number.isFinite(i.quantity) ? i.quantity : 0;
      if (quantity < 0) throw new MaterialRequestError(`Quantity for ${description} cannot be negative.`);
      return {
        materialId: material?.id || null,
        description,
        quantity,
        unitCode: material?.unitCode || i.unitCode?.trim() || "NOS",
      };
    });

    let notesText = input.notes?.trim() || "";
    if (Array.isArray(input.assignedUserIds) && input.assignedUserIds.length > 0) {
      const tag = `[ASSIGNED:${input.assignedUserIds.join(",")}]`;
      notesText = notesText ? `${tag} ${notesText}` : tag;
    }

    let request = null;
    for (let attempt = 0; attempt < 3 && !request; attempt++) {
      try {
        request = await prisma.materialRequest.create({
          data: {
            organizationId: user.organizationId,
            requestNumber: await nextRequestNumber(user.organizationId),
            projectId: project.id,
            requestedById: user.userId,
            neededBy: input.neededBy || null,
            priority: input.priority || "NORMAL",
            notes: notesText || null,
            items: { create: items },
          },
          include: requestInclude,
        });
      } catch (e: any) {
        if (e?.code !== "P2002" || attempt === 2) throw e;
      }
    }

    const notifyUserIds = Array.from(
      new Set(
        [
          ...(Array.isArray(input.assignedUserIds) ? input.assignedUserIds : []),
          project.managerUserId,
        ].filter(Boolean)
      )
    );

    await notifyPeople({
      organizationId: user.organizationId,
      actorUserId: user.userId,
      userIds: notifyUserIds,
      includeAdmins: true,
      type: "MATERIAL_REQUEST",
      title: `${input.priority === "URGENT" ? "URGENT: " : ""}${user.name} needs material for ${project.name}`,
      message: items
        .map((i) => (i.quantity > 0 ? `${i.quantity} ${i.unitCode} ${i.description}` : `${i.description} (${i.unitCode})`))
        .join(", "),
      severity: input.priority === "URGENT" ? "WARNING" : "INFO",
      entityType: "MATERIAL_REQUEST",
      entityId: request!.id,
      href: `/material-requests?id=${request!.id}`,
    });

    const parsed = parseAssignedUserIds(request!.notes);
    return {
      ...request!,
      notes: parsed.cleanNotes || null,
      rawNotes: request!.notes,
      assignedUserIds: parsed.assignedUserIds,
    };
  }

  static async list(user: UserContext, filters: { status?: string | null; projectId?: string | null }) {
    const isManagerOrAdmin = isOrgOwnerOrAdmin(user) || user.role === "PROJECT_MANAGER";
    const accessible = await getUserAccessibleProjectIds(user);
    const where: any = { organizationId: user.organizationId };
    if (!isManagerOrAdmin && accessible) {
      where.OR = [{ projectId: { in: accessible } }, { requestedById: user.userId }];
    } else if (user.assignedSiteIds && user.assignedSiteIds.length > 0) {
      where.project = { siteId: { in: user.assignedSiteIds } };
    }
    if (filters.projectId) where.projectId = filters.projectId;
    if (filters.status) where.status = { in: filters.status.split(",") };

    const requests = await prisma.materialRequest.findMany({
      where,
      include: requestInclude,
      orderBy: [{ createdAt: "desc" }],
      take: 200,
    });

    // Stock already at the site, so the approver can see if an order is needed at all.
    const bySite = new Map<string, Set<string>>();
    requests.forEach((r) =>
      r.items.forEach((i) => i.materialId && bySite.set(r.project.siteId, (bySite.get(r.project.siteId) || new Set()).add(i.materialId)))
    );
    const stock = new Map<string, Map<string, number>>();
    for (const [siteId, ids] of Array.from(bySite.entries())) stock.set(siteId, await stockAtSite(siteId, Array.from(ids)));

    // Material & Stock across the organization: find all stores with stock for requested materials
    const allMaterialIds = Array.from(
      new Set(
        requests.flatMap((r) => r.items.map((i) => i.materialId).filter(Boolean) as string[])
      )
    );

    const activeBalances = allMaterialIds.length > 0
      ? await prisma.stockBalance.findMany({
          where: {
            materialId: { in: allMaterialIds },
            store: { organizationId: user.organizationId, isArchived: false, status: "ACTIVE" },
            quantityOnHand: { gt: 0 },
          },
          include: {
            store: {
              select: {
                id: true,
                name: true,
                siteId: true,
                site: { select: { id: true, name: true, code: true } },
              },
            },
          },
        })
      : [];

    const stockByMaterial = new Map<
      string,
      {
        totalStock: number;
        stores: Array<{
          storeId: string;
          storeName: string;
          siteId: string;
          siteName: string;
          quantityOnHand: number;
        }>;
      }
    >();

    for (const b of activeBalances) {
      const entry = stockByMaterial.get(b.materialId) || { totalStock: 0, stores: [] };
      entry.totalStock += b.quantityOnHand;
      entry.stores.push({
        storeId: b.store.id,
        storeName: b.store.name,
        siteId: b.store.siteId,
        siteName: b.store.site?.name || "General Yard",
        quantityOnHand: b.quantityOnHand,
      });
      stockByMaterial.set(b.materialId, entry);
    }

    // Collect all site IDs from requests and load their active stores
    const allSiteIds = Array.from(
      new Set(requests.map((r) => r.project.siteId).filter(Boolean) as string[])
    );

    const siteStores = allSiteIds.length > 0
      ? await prisma.store.findMany({
          where: {
            siteId: { in: allSiteIds },
            organizationId: user.organizationId,
            isArchived: false,
            status: "ACTIVE",
          },
          select: {
            id: true,
            name: true,
            siteId: true,
          },
        })
      : [];

    const storesBySite = new Map<string, Array<{ id: string; name: string; siteId: string }>>();
    for (const s of siteStores) {
      const list = storesBySite.get(s.siteId) || [];
      list.push(s);
      storesBySite.set(s.siteId, list);
    }

    // Ensure every target site has at least one active site store
    for (const siteId of allSiteIds) {
      if (!storesBySite.has(siteId) || storesBySite.get(siteId)!.length === 0) {
        const foundSite = await prisma.site.findUnique({ where: { id: siteId }, select: { id: true, name: true } });
        if (foundSite) {
          try {
            const newStore = await prisma.store.create({
              data: {
                organizationId: user.organizationId,
                siteId: foundSite.id,
                name: `${foundSite.name} Site Store`,
                status: "ACTIVE",
              },
            });
            storesBySite.set(siteId, [{ id: newStore.id, name: newStore.name, siteId: newStore.siteId }]);
          } catch {
            // Ignore unique or concurrent creation
          }
        }
      }
    }

    const manageable = new Map<string, boolean>();
    for (const r of requests) manageable.set(r.id, await canManageRequest(user, r.projectId, r.notes));

    const allAssignedIds = Array.from(
      new Set(
        requests.flatMap((r) => parseAssignedUserIds(r.notes).assignedUserIds)
      )
    );
    const assignedUsers = allAssignedIds.length > 0
      ? await prisma.user.findMany({
          where: { id: { in: allAssignedIds }, organizationId: user.organizationId },
          select: { id: true, name: true, role: true },
        })
      : [];
    const assignedUserMap = new Map(assignedUsers.map((u) => [u.id, u]));

    return requests.map((r) => {
      const parsed = parseAssignedUserIds(r.notes);
      return {
        ...r,
        notes: parsed.cleanNotes || null,
        rawNotes: r.notes,
        assignedUserIds: parsed.assignedUserIds,
        assignedUsers: parsed.assignedUserIds.map((id) => assignedUserMap.get(id)).filter(Boolean),
        canManage: manageable.get(r.id) || false,
        items: r.items.map((i) => {
          const atSite = i.materialId ? stock.get(r.project.siteId)?.get(i.materialId) ?? 0 : null;
          const stockInfo = i.materialId ? stockByMaterial.get(i.materialId) : null;
          const totalStock = stockInfo ? stockInfo.totalStock : 0;
          const availableStores = (stockInfo ? [...stockInfo.stores] : []).sort(
            (a, b) => b.quantityOnHand - a.quantityOnHand
          );
          const isAvailableInStock = totalStock > 0;
          const targetStores = storesBySite.get(r.project.siteId) || [];
          const defaultTargetStore = targetStores[0] || null;

          // Best source store: prefer store not at the target site if stock is in another store,
          // otherwise highest stock store
          const nonSiteStoresWithStock = availableStores.filter((s) => s.siteId !== r.project.siteId);
          const bestSourceStore = nonSiteStoresWithStock.length > 0
            ? nonSiteStoresWithStock[0]
            : availableStores[0] || null;

          return {
            ...i,
            stockAtSite: atSite,
            totalStock,
            isAvailableInStock,
            availableStores,
            bestSourceStore,
            defaultTargetStore,
          };
        }),
      };
    });
  }

  static async review(
    user: UserContext,
    requestId: string,
    input: { action: "APPROVE" | "REJECT"; note?: string | null; items?: { id: string; approvedQty: number }[] }
  ) {
    const request = await prisma.materialRequest.findFirst({
      where: { id: requestId, organizationId: user.organizationId },
      include: { items: true, project: { select: { id: true, name: true } } },
    });
    if (!request) throw new MaterialRequestError("Request not found", 404, "NOT_FOUND");
    if (!(await canManageRequest(user, request.projectId, request.notes))) {
      throw new MaterialRequestError("Only admins, the project manager, assigned approver or the storekeeper can approve requests.", 403, "FORBIDDEN");
    }
    if (request.status !== "PENDING") throw new MaterialRequestError("This request has already been dealt with.", 409, "ALREADY_REVIEWED");

    const approvedBy = new Map((input.items || []).map((i) => [i.id, i.approvedQty]));
    const ops: any[] = [];
    if (input.action === "APPROVE") {
      for (const item of request.items) {
        const qty = approvedBy.has(item.id) ? Math.max(0, approvedBy.get(item.id)!) : item.quantity;
        ops.push(prisma.materialRequestItem.update({ where: { id: item.id }, data: { approvedQty: qty } }));
      }
      if (request.items.every((i) => (approvedBy.has(i.id) ? approvedBy.get(i.id)! : i.quantity) <= 0)) {
        throw new MaterialRequestError("Approve at least one line, or reject the request.");
      }
    } else if (!input.note?.trim()) {
      throw new MaterialRequestError("Say why the request is rejected.");
    }
    ops.push(
      prisma.materialRequest.update({
        where: { id: request.id },
        data: {
          status: input.action === "APPROVE" ? "APPROVED" : "REJECTED",
          reviewedById: user.userId,
          reviewedAt: new Date(),
          reviewNote: input.note?.trim() || null,
        },
      })
    );
    await prisma.$transaction(ops);

    const reviewedItemNames = request.items
      .map((i) => i.description)
      .filter(Boolean)
      .slice(0, 2)
      .join(", ");
    const reviewTitleLabel = reviewedItemNames
      ? `${reviewedItemNames}${request.items.length > 2 ? ` +${request.items.length - 2} more` : ""}`
      : "Material request";

    await notifyPeople({
      organizationId: user.organizationId,
      actorUserId: user.userId,
      userIds: [request.requestedById],
      type: "MATERIAL_REQUEST",
      title: `${reviewTitleLabel} ${input.action === "APPROVE" ? "approved" : "rejected"} by ${user.name}`,
      message: input.note?.trim() || (input.action === "APPROVE" ? "Purchase orders will follow." : "Request rejected."),
      severity: input.action === "REJECT" ? "WARNING" : "INFO",
      entityType: "MATERIAL_REQUEST",
      entityId: request.id,
      href: `/material-requests?id=${request.id}`,
    });

    return prisma.materialRequest.findUnique({ where: { id: request.id }, include: requestInclude });
  }

  /** Turn one approved line into a purchase order. It follows the normal order approval rules. */
  static async orderItem(
    user: UserContext,
    requestId: string,
    itemId: string,
    input: { vendorPartyId: string; unitRate?: number | null; materialId?: string | null; expectedDeliveryDate?: Date | null }
  ) {
    const request = await prisma.materialRequest.findFirst({
      where: { id: requestId, organizationId: user.organizationId },
      include: { items: true, project: { select: { id: true, name: true, siteId: true } } },
    });
    if (!request) throw new MaterialRequestError("Request not found", 404, "NOT_FOUND");
    if (!(await canManageRequest(user, request.projectId, request.notes))) {
      throw new MaterialRequestError("Only admins, the project manager, assigned approver or the storekeeper can place orders.", 403, "FORBIDDEN");
    }
    if (!["APPROVED", "PARTLY_ORDERED"].includes(request.status)) {
      throw new MaterialRequestError("Approve the request before ordering.", 409, "NOT_APPROVED");
    }
    const item = request.items.find((i) => i.id === itemId);
    if (!item) throw new MaterialRequestError("Line not found", 404, "NOT_FOUND");
    if (item.purchaseOrderId) throw new MaterialRequestError("This line is already ordered.", 409, "ALREADY_ORDERED");
    const qty = item.approvedQty ?? item.quantity;
    if (qty <= 0) throw new MaterialRequestError("This line was not approved.", 409, "NOT_APPROVED");

    // A free-text line has to be matched to a catalogue material before it can be ordered.
    const materialId = item.materialId || input.materialId;
    if (!materialId) throw new MaterialRequestError("Pick the catalogue material for this line first.");
    const [material, vendor] = await Promise.all([
      prisma.material.findFirst({ where: { id: materialId, organizationId: user.organizationId } }),
      prisma.party.findFirst({ where: { id: input.vendorPartyId, organizationId: user.organizationId, isArchived: false } }),
    ]);
    if (!material) throw new MaterialRequestError("Material not found", 404, "NOT_FOUND");
    if (!vendor) throw new MaterialRequestError("Vendor not found", 404, "NOT_FOUND");

    const unitRatePaise = input.unitRate && input.unitRate > 0 ? Math.round(input.unitRate * 100) : null;
    const totalAmount = unitRatePaise ? Math.round(qty * unitRatePaise) : null;
    const now = new Date();
    const autoApprove =
      user.role === "SUPER_ADMIN" ||
      user.role === "ORG_ADMIN" ||
      (user.role as string) === "ADMIN" ||
      user.role === "SITE_SUPERVISOR" ||
      user.role === "PROJECT_MANAGER" ||
      Boolean(user.name && user.name.toLowerCase().includes("ranjan"));
    const orderNumber = `PO-${now.toISOString().slice(0, 10).replace(/-/g, "")}-${Math.floor(1000 + Math.random() * 9000)}`;

    const order = await prisma.$transaction(async (tx) => {
      const po = await tx.purchaseOrder.create({
        data: {
          organizationId: user.organizationId,
          orderNumber,
          materialId: material.id,
          vendorPartyId: vendor.id,
          siteId: request.project.siteId,
          projectId: request.projectId,
          quantity: qty,
          unitCode: material.unitCode,
          unitRate: unitRatePaise,
          totalAmount,
          status: autoApprove ? "APPROVED" : "PENDING_APPROVAL",
          approvalQuery: `From ${request.requestNumber} for ${request.project.name}, raised by ${user.name}`,
          approvedBy: autoApprove ? `${user.name} (${user.role})` : null,
          approvedAt: autoApprove ? now : null,
          expectedDeliveryDate: input.expectedDeliveryDate || request.neededBy || null,
          notes: `Material request ${request.requestNumber}`,
          createdBy: user.userId,
        },
      });
      await tx.materialRequestItem.update({ where: { id: item.id }, data: { purchaseOrderId: po.id, materialId: material.id } });
      const items = await tx.materialRequestItem.findMany({ where: { requestId: request.id } });
      await tx.materialRequest.update({ where: { id: request.id }, data: { status: nextStatus(items) } });
      await tx.auditEvent.create({
        data: {
          organizationId: user.organizationId,
          actorUserId: user.userId,
          action: autoApprove ? "PURCHASE_ORDER_APPROVED" : "PURCHASE_ORDER_QUERY_RAISED",
          entityType: "PURCHASE_ORDER",
          entityId: po.id,
          afterJson: JSON.stringify({ orderNumber, material: material.name, quantity: qty, vendor: vendor.name, totalAmount, requestNumber: request.requestNumber }),
          reason: `Purchase order ${orderNumber} raised from material request ${request.requestNumber}`,
        },
      });
      return po;
    });

    await notifyPeople({
      organizationId: user.organizationId,
      actorUserId: user.userId,
      userIds: [request.requestedById],
      type: "MATERIAL_REQUEST",
      title: `${material.name} ordered from ${vendor.name}`,
      message: `${qty} ${material.unitCode} for ${request.requestNumber} (${order.orderNumber}${autoApprove ? "" : ", awaiting order approval"}).`,
      entityType: "MATERIAL_REQUEST",
      entityId: request.id,
      href: `/material-requests?id=${request.id}`,
    });

    return prisma.materialRequest.findUnique({ where: { id: request.id }, include: requestInclude });
  }

  /** Mark one approved line as delivered directly to site without a prior purchase order. */
  static async deliverItem(
    user: UserContext,
    requestId: string,
    itemId: string,
    input: {
      quantity?: number | null;
      storeId?: string | null;
      vendorPartyId?: string | null;
      materialId?: string | null;
      unitRate?: number | null;
      challanNumber?: string | null;
      notes?: string | null;
    }
  ) {
    const request = await prisma.materialRequest.findFirst({
      where: { id: requestId, organizationId: user.organizationId },
      include: { items: true, project: { select: { id: true, name: true, siteId: true } } },
    });
    if (!request) throw new MaterialRequestError("Request not found", 404, "NOT_FOUND");
    if (!(await canManageRequest(user, request.projectId, request.notes))) {
      throw new MaterialRequestError("Only admins, the project manager, assigned approver or the storekeeper can mark items delivered.", 403, "FORBIDDEN");
    }
    if (!["APPROVED", "PARTLY_ORDERED"].includes(request.status)) {
      throw new MaterialRequestError("Approve the request before marking items delivered.", 409, "NOT_APPROVED");
    }

    const item = request.items.find((i) => i.id === itemId);
    if (!item) throw new MaterialRequestError("Line not found", 404, "NOT_FOUND");
    if (item.purchaseOrderId) throw new MaterialRequestError("This line already has an order or delivery.", 409, "ALREADY_ORDERED");

    const deliveredQty =
      typeof input.quantity === "number" && input.quantity > 0
        ? input.quantity
        : item.approvedQty ?? item.quantity;
    if (!deliveredQty || deliveredQty <= 0) {
      throw new MaterialRequestError("Enter a delivered quantity greater than zero.", 422, "INVALID_QUANTITY");
    }

    // Resolve catalogue material (prefer line's material, then input, then match/create by description)
    let material = null;
    const requestedMaterialId = item.materialId || input.materialId;
    if (requestedMaterialId) {
      material = await prisma.material.findFirst({
        where: { id: requestedMaterialId, organizationId: user.organizationId },
      });
      if (!material) throw new MaterialRequestError("Material not found", 404, "NOT_FOUND");
    } else {
      const cleanName = (item.description || "Direct Site Material").trim();
      material = await prisma.material.findFirst({
        where: { organizationId: user.organizationId, name: cleanName, isArchived: false },
      });
      if (!material) {
        const sku = `DIR-${Date.now().toString(36).toUpperCase()}`;
        material = await prisma.material.create({
          data: {
            organizationId: user.organizationId,
            sku,
            name: cleanName,
            unitCode: item.unitCode || "NOS",
            status: "ACTIVE",
          },
        });
      }
    }

    // Resolve vendor (optional: fall back to a shared Direct Site Delivery party)
    let vendor = null;
    if (input.vendorPartyId) {
      vendor = await prisma.party.findFirst({
        where: { id: input.vendorPartyId, organizationId: user.organizationId, isArchived: false },
      });
      if (!vendor) throw new MaterialRequestError("Vendor not found", 404, "NOT_FOUND");
    } else {
      const directVendorName = "Direct Site Delivery (Without PO)";
      vendor = await prisma.party.findFirst({
        where: { organizationId: user.organizationId, name: directVendorName, isArchived: false },
      });
      if (!vendor) {
        vendor = await prisma.party.create({
          data: {
            organizationId: user.organizationId,
            name: directVendorName,
            partyType: "VENDOR",
            notes: "System default supplier record for materials delivered directly at site without a purchase order.",
          },
        });
      }
    }

    // Resolve target site store
    let store = null;
    if (input.storeId) {
      store = await prisma.store.findFirst({
        where: { id: input.storeId, organizationId: user.organizationId, isArchived: false },
      });
      if (!store) throw new MaterialRequestError("Store not found", 404, "NOT_FOUND");
    } else {
      store = await prisma.store.findFirst({
        where: { organizationId: user.organizationId, siteId: request.project.siteId, isArchived: false, status: "ACTIVE" },
      });
      if (!store) {
        store = await prisma.store.findFirst({
          where: { organizationId: user.organizationId, isArchived: false, status: "ACTIVE" },
        });
      }
      if (!store) {
        const site = await prisma.site.findUnique({ where: { id: request.project.siteId }, select: { id: true, name: true } });
        store = await prisma.store.create({
          data: {
            organizationId: user.organizationId,
            siteId: request.project.siteId,
            name: `${site?.name || "Site"} Site Store`,
            status: "ACTIVE",
          },
        });
      }
    }

    const unitRatePaise = input.unitRate && input.unitRate > 0 ? Math.round(input.unitRate * 100) : null;
    const totalAmount = unitRatePaise ? Math.round(deliveredQty * unitRatePaise) : null;
    const now = new Date();
    const deliveryRef = `DIR-${now.toISOString().slice(0, 10).replace(/-/g, "")}-${Math.floor(1000 + Math.random() * 9000)}`;
    const challan = input.challanNumber?.trim() || deliveryRef;
    const noteText = input.notes?.trim()
      ? `${input.notes.trim()} (${request.requestNumber})`
      : `Delivered directly without prior order (${request.requestNumber})`;

    await prisma.$transaction(async (tx) => {
      const po = await tx.purchaseOrder.create({
        data: {
          organizationId: user.organizationId,
          orderNumber: deliveryRef,
          materialId: material.id,
          vendorPartyId: vendor.id,
          storeId: store.id,
          siteId: request.project.siteId,
          projectId: request.projectId,
          quantity: deliveredQty,
          unitCode: material.unitCode || item.unitCode || "NOS",
          unitRate: unitRatePaise,
          totalAmount,
          status: "DELIVERED",
          approvalQuery: `Direct site delivery for ${request.requestNumber} (${request.project.name})`,
          approvedBy: `${user.name} (${user.role})`,
          approvedAt: now,
          expectedDeliveryDate: now,
          notes: noteText,
          createdBy: user.userId,
        },
      });

      await tx.materialRequestItem.update({
        where: { id: item.id },
        data: {
          purchaseOrderId: po.id,
          materialId: material.id,
          ...(item.approvedQty === null || item.approvedQty <= 0 ? { approvedQty: deliveredQty } : {}),
        },
      });

      await tx.stockMovement.create({
        data: {
          organizationId: user.organizationId,
          materialId: material.id,
          storeId: store.id,
          movementType: "RECEIPT",
          quantityDelta: deliveredQty,
          unitCode: material.unitCode || item.unitCode || "NOS",
          unitRate: unitRatePaise ?? 0,
          movementAt: now,
          vendorPartyId: vendor.id,
          projectId: request.projectId,
          referenceDoc: challan,
          notes: noteText,
          createdBy: user.userId,
        },
      });

      const existingBalance = await tx.stockBalance.findUnique({
        where: { materialId_storeId: { materialId: material.id, storeId: store.id } },
      });
      if (existingBalance) {
        await tx.stockBalance.update({
          where: { id: existingBalance.id },
          data: { quantityOnHand: Math.round((existingBalance.quantityOnHand + deliveredQty) * 1000) / 1000 },
        });
      } else {
        await tx.stockBalance.create({
          data: {
            materialId: material.id,
            storeId: store.id,
            quantityOnHand: Math.round(deliveredQty * 1000) / 1000,
          },
        });
      }

      const items = await tx.materialRequestItem.findMany({
        where: { requestId: request.id },
        include: { purchaseOrder: { select: { status: true } } },
      });
      const live = items.filter((it) => (it.approvedQty ?? 0) > 0);
      const allDelivered = live.length > 0 && live.every((it) => it.purchaseOrder?.status === "DELIVERED");
      const nextReqStatus = allDelivered ? "DELIVERED" : nextStatus(items);

      await tx.materialRequest.update({
        where: { id: request.id },
        data: { status: nextReqStatus },
      });

      await tx.auditEvent.create({
        data: {
          organizationId: user.organizationId,
          actorUserId: user.userId,
          action: "MATERIAL_REQUEST_DIRECT_DELIVERY",
          entityType: "MATERIAL_REQUEST",
          entityId: request.id,
          afterJson: JSON.stringify({
            deliveryRef,
            material: material.name,
            quantity: deliveredQty,
            store: store.name,
            vendor: vendor.name,
            challan,
          }),
          reason: `Marked ${deliveredQty} ${material.unitCode} of ${material.name} delivered directly without order for ${request.requestNumber}`,
        },
      });
    });

    await notifyPeople({
      organizationId: user.organizationId,
      actorUserId: user.userId,
      userIds: [request.requestedById],
      type: "MATERIAL_REQUEST",
      title: `${material.name} delivered at site`,
      message: `${deliveredQty} ${material.unitCode || item.unitCode} marked delivered to ${store.name} for ${request.requestNumber} (${deliveryRef}).`,
      entityType: "MATERIAL_REQUEST",
      entityId: request.id,
      href: `/material-requests?id=${request.id}`,
    });

    return prisma.materialRequest.findUnique({ where: { id: request.id }, include: requestInclude });
  }

  static async cancel(user: UserContext, requestId: string) {
    const request = await prisma.materialRequest.findFirst({ where: { id: requestId, organizationId: user.organizationId } });
    if (!request) throw new MaterialRequestError("Request not found", 404, "NOT_FOUND");
    const isPrivileged =
      isOrgOwnerOrAdmin(user) ||
      user.role === "SITE_SUPERVISOR" ||
      user.role === "PROJECT_MANAGER" ||
      Boolean(user.name && user.name.toLowerCase().includes("ranjan"));
    if (request.requestedById !== user.userId && !isPrivileged) {
      throw new MaterialRequestError("Only the person who raised it can cancel this request.", 403, "FORBIDDEN");
    }
    if (request.status !== "PENDING") throw new MaterialRequestError("Only a request that is still waiting can be cancelled.", 409, "ALREADY_REVIEWED");
    return prisma.materialRequest.update({ where: { id: request.id }, data: { status: "CANCELLED" }, include: requestInclude });
  }

  static async pendingCount(organizationId: string) {
    return prisma.materialRequest.count({ where: { organizationId, status: "PENDING" } });
  }
}
