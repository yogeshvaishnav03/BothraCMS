import { describe, expect, it } from "vitest";
import { getMaterialStoreQty, pickBestDispatchStoreId } from "@/lib/dispatch-store";

describe("dispatch store auto-selection", () => {
  const stores = [
    { id: "store-a", name: "Yard A", siteId: "site-1" },
    { id: "store-b", name: "Yard B", siteId: "site-2" },
    { id: "store-c", name: "Yard C", siteId: "site-1" },
  ];

  it("picks the store with highest positive stock when no preferred site matches", () => {
    const mat = {
      stockBalances: [
        { storeId: "store-a", quantityOnHand: 0 },
        { storeId: "store-b", quantityOnHand: 5 },
      ],
    };
    expect(pickBestDispatchStoreId(mat, stores, "site-1")).toBe("store-b");
  });

  it("prefers a store on the active site when multiple stores hold positive stock", () => {
    const mat = {
      stockBalances: [
        { storeId: "store-b", quantityOnHand: 20 },
        { storeId: "store-c", quantityOnHand: 4 },
      ],
    };
    expect(pickBestDispatchStoreId(mat, stores, "site-1")).toBe("store-c");
  });

  it("picks highest-stock store on preferred site when preferred site has multiple stores with stock", () => {
    const mat = {
      stockBalances: [
        { storeId: "store-a", quantityOnHand: 2 },
        { storeId: "store-c", quantityOnHand: 10 },
      ],
    };
    expect(pickBestDispatchStoreId(mat, stores, "site-1")).toBe("store-c");
  });

  it("falls back cleanly to preferred site or first store when balances are zero", () => {
    const mat = { stockBalances: [] };
    expect(pickBestDispatchStoreId(mat, stores, "site-2")).toBe("store-b");
    expect(pickBestDispatchStoreId(mat, stores, null)).toBe("store-a");
    expect(pickBestDispatchStoreId(mat, [], "site-1")).toBe("");
  });

  it("reads store stock quantity safely", () => {
    const mat = {
      stockBalances: [{ storeId: "store-b", quantityOnHand: 3 }],
    };
    expect(getMaterialStoreQty(mat, "store-b")).toBe(3);
    expect(getMaterialStoreQty(mat, "store-missing")).toBeNull();
  });
});
