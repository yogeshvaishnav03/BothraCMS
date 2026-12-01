"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { buildCategoryGroups, type CustomCategoryItem } from "@/lib/expense-categories";

const CUSTOM_CATEGORIES_EVENT = "customCategoriesUpdated";

export function useCustomCategories() {
  const [customCategories, setCustomCategories] = useState<CustomCategoryItem[]>([]);
  const [loading, setLoading] = useState(false);

  const refreshCustomCategories = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/organization/custom-categories", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success && Array.isArray(json.data)) {
        setCustomCategories(json.data);
      }
    } catch {
      // Non-blocking fallback to built-in categories
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshCustomCategories();

    const handleUpdated = (e: Event) => {
      const detail = (e as CustomEvent<{ categories?: CustomCategoryItem[] }>).detail;
      if (detail?.categories && Array.isArray(detail.categories)) {
        setCustomCategories(detail.categories);
      } else {
        void refreshCustomCategories();
      }
    };

    window.addEventListener(CUSTOM_CATEGORIES_EVENT, handleUpdated);
    return () => window.removeEventListener(CUSTOM_CATEGORIES_EVENT, handleUpdated);
  }, [refreshCustomCategories]);

  const addCustomCategory = useCallback(async (label: string, group?: string) => {
    const clean = label.replace(/\s+/g, " ").trim();
    if (clean.length < 2) {
      throw new Error("Category name must be at least 2 characters");
    }
    const res = await fetch("/api/organization/custom-categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: clean, group }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.success) {
      throw new Error(json.error?.message || "Failed to save custom category");
    }

    const updatedList: CustomCategoryItem[] = Array.isArray(json.data?.categories)
      ? json.data.categories
      : [];
    setCustomCategories(updatedList);
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent(CUSTOM_CATEGORIES_EVENT, { detail: { categories: updatedList } })
      );
    }
    return json.data?.category as CustomCategoryItem;
  }, []);

  const categoryGroups = useMemo(
    () => buildCategoryGroups(customCategories),
    [customCategories]
  );

  return {
    customCategories,
    categoryGroups,
    loading,
    refreshCustomCategories,
    addCustomCategory,
  };
}

export default useCustomCategories;
