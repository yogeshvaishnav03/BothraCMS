import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserContext } from "@/lib/server-auth";
import { jsonSuccess, handleApiError } from "@/lib/api-response";

export const dynamic = "force-dynamic";

// Upper bounds so one request stays cheap even for large organisations.
const MAX_RECEIPT_ATTACHMENTS = 3000;
const MAX_MATERIAL_ATTACHMENTS = 1000;
const MAX_RECEIPTS_PER_MATERIAL = 25;

const attachmentSelect = {
  id: true,
  fileId: true,
  fileName: true,
  mimeType: true,
  fileSize: true,
  category: true,
  notes: true,
  createdAt: true,
} as const;

type AttachmentRow = {
  id: string;
  fileId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  category: string;
  notes: string | null;
  createdAt: Date;
};

function toClientAttachment(a: AttachmentRow) {
  return { ...a, url: `/api/uploads/${a.fileId}` };
}

/**
 * GET /api/materials/images?siteId=...
 *
 * Returns, per material, the photos attached directly to the material and the
 * attachments (receipt/bill/challan + material photo) uploaded with each
 * inward RECEIPT stock movement. Same access as the material ledger
 * (inventory:read), which already exposes these attachments per material.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await requireUserContext(req, "inventory:read");
    const { searchParams } = new URL(req.url);
    const siteId = searchParams.get("siteId") || undefined;

    const receiptAttachments = await prisma.attachment.findMany({
      where: {
        organizationId: user.organizationId,
        isArchived: false,
        stockMovement: {
          is: {
            organizationId: user.organizationId,
            movementType: "RECEIPT",
            isArchived: false,
            ...(siteId ? { store: { is: { siteId } } } : {}),
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: MAX_RECEIPT_ATTACHMENTS,
      select: {
        ...attachmentSelect,
        stockMovement: {
          select: {
            id: true,
            materialId: true,
            movementAt: true,
            quantityDelta: true,
            unitCode: true,
            referenceDoc: true,
            store: { select: { name: true } },
            vendor: { select: { name: true } },
          },
        },
      },
    });

    const materialAttachments = await prisma.attachment.findMany({
      where: {
        organizationId: user.organizationId,
        isArchived: false,
        OR: [{ materialId: { not: null } }, { entityType: "MATERIAL" }],
      },
      orderBy: { createdAt: "desc" },
      take: MAX_MATERIAL_ATTACHMENTS,
      select: { ...attachmentSelect, materialId: true, entityType: true, entityId: true },
    });

    type ReceiptGroup = {
      movementId: string;
      movementAt: Date;
      quantity: number;
      unitCode: string;
      referenceDoc: string | null;
      storeName: string | null;
      vendorName: string | null;
      attachments: ReturnType<typeof toClientAttachment>[];
    };

    const result: Record<
      string,
      { materialPhotos: ReturnType<typeof toClientAttachment>[]; receipts: ReceiptGroup[] }
    > = {};
    const ensure = (materialId: string) =>
      (result[materialId] ??= { materialPhotos: [], receipts: [] });

    const receiptIndex = new Map<string, ReceiptGroup>();
    for (const row of receiptAttachments) {
      const mv = row.stockMovement;
      if (!mv) continue;
      const { stockMovement: _mv, ...att } = row;
      let group = receiptIndex.get(mv.id);
      if (!group) {
        group = {
          movementId: mv.id,
          movementAt: mv.movementAt,
          quantity: mv.quantityDelta,
          unitCode: mv.unitCode,
          referenceDoc: mv.referenceDoc,
          storeName: mv.store?.name ?? null,
          vendorName: mv.vendor?.name ?? null,
          attachments: [],
        };
        receiptIndex.set(mv.id, group);
        ensure(mv.materialId).receipts.push(group);
      }
      group.attachments.push(toClientAttachment(att));
    }

    for (const row of materialAttachments) {
      const materialId =
        row.materialId || (row.entityType === "MATERIAL" ? row.entityId : null);
      if (!materialId) continue;
      const { materialId: _m, entityType: _t, entityId: _e, ...att } = row;
      ensure(materialId).materialPhotos.push(toClientAttachment(att));
    }

    for (const entry of Object.values(result)) {
      entry.receipts.sort(
        (a, b) => new Date(b.movementAt).getTime() - new Date(a.movementAt).getTime()
      );
      entry.receipts = entry.receipts.slice(0, MAX_RECEIPTS_PER_MATERIAL);
      for (const r of entry.receipts) {
        r.attachments.sort(
          (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        );
      }
    }

    return jsonSuccess(result);
  } catch (error) {
    return handleApiError(error);
  }
}
