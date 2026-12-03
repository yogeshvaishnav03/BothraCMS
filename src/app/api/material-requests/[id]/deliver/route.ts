import { NextRequest } from "next/server";
import { z } from "zod";
import { requireUserContext } from "@/lib/server-auth";
import { jsonSuccess, handleApiError } from "@/lib/api-response";
import { MaterialRequestService } from "@/services/material-request-service";

export const dynamic = "force-dynamic";

const deliverSchema = z.object({
  itemId: z.string().min(1),
  quantity: z.number().positive().max(1e9).nullable().optional(),
  storeId: z.string().nullable().optional(),
  vendorPartyId: z.string().nullable().optional(),
  materialId: z.string().nullable().optional(),
  unitRate: z.number().min(0).max(1e9).nullable().optional(),
  challanNumber: z.string().max(120).nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
});

/** Mark an approved material request line as delivered directly without raising a prior purchase order. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await requireUserContext(req);
    const { itemId, ...rest } = deliverSchema.parse(await req.json());
    return jsonSuccess(await MaterialRequestService.deliverItem(user, params.id, itemId, rest), 201);
  } catch (error) {
    return handleApiError(error);
  }
}
