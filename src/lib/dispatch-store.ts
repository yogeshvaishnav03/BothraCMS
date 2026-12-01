export interface DispatchStockBalance {
  storeId: string;
  quantityOnHand?: number | null;
  qtyOnHand?: number | null;
  store?: {
    id?: string;
    name?: string | null;
    siteId?: string | null;
  } | null;
}

export interface DispatchStoreOption {
  id: string;
  name?: string;
  siteId?: string | null;
  site?: { id?: string; name?: string | null } | null;
}

/**
 * Reads the quantity on hand for a given material in a specific store.
 */
export function getMaterialStoreQty(
  material: { stockBalances?: DispatchStockBalance[] | null } | null | undefined,
  storeId: string
): number | null {
  if (!material?.stockBalances || !storeId) return null;
  const match = material.stockBalances.find((b) => b?.storeId === storeId);
  if (!match) return null;
  return Number(match.quantityOnHand ?? match.qtyOnHand ?? 0) || 0;
}

/**
 * Selects the best default dispatch store/warehouse when a material is chosen.
 * Priority:
 *  1. Store on preferredSiteId holding positive stock (> 0), highest balance first.
 *  2. Any valid store holding positive stock (> 0), highest balance first.
 *  3. Store on preferredSiteId (with or without balance record).
 *  4. Any valid store referenced in the material's stockBalances.
 *  5. First available store.
 */
export function pickBestDispatchStoreId(
  material: { stockBalances?: DispatchStockBalance[] | null } | null | undefined,
  stores: DispatchStoreOption[],
  preferredSiteId?: string | null
): string {
  if (!stores || stores.length === 0) return "";
  const validStoreIds = new Set(stores.map((s) => s.id));
  const storeSiteById = new Map<string, string | null | undefined>(
    stores.map((s) => [s.id, s.siteId ?? s.site?.id])
  );

  const balances = (material?.stockBalances || [])
    .filter((b) => b && b.storeId && validStoreIds.has(b.storeId))
    .map((b) => ({
      storeId: b.storeId,
      qty: Number(b.quantityOnHand ?? b.qtyOnHand ?? 0) || 0,
      siteId: b.store?.siteId ?? storeSiteById.get(b.storeId) ?? null,
    }));

  const positive = balances
    .filter((b) => b.qty > 0)
    .sort((a, b) => b.qty - a.qty);

  if (preferredSiteId) {
    const preferredPositive = positive.find((b) => b.siteId === preferredSiteId);
    if (preferredPositive) return preferredPositive.storeId;
  }

  if (positive.length > 0) {
    return positive[0].storeId;
  }

  if (preferredSiteId) {
    const preferredBalance = balances.find((b) => b.siteId === preferredSiteId);
    if (preferredBalance) return preferredBalance.storeId;
    const preferredStore = stores.find((s) => (s.siteId ?? s.site?.id) === preferredSiteId);
    if (preferredStore) return preferredStore.id;
  }

  if (balances.length > 0) {
    return balances[0].storeId;
  }

  return stores[0].id;
}
