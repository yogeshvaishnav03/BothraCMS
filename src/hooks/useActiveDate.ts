"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { istDateKey } from "@/lib/ist-date";

export const ACTIVE_DATE_STORAGE_KEY = "buildtrack_active_date";

export function isValidYmd(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/**
 * Returns the shared dashboard date stored in localStorage if it was set during
 * the current IST calendar day; otherwise falls back to today's IST date.
 */
export function getStoredActiveDate(): string {
  const today = istDateKey();
  if (typeof window === "undefined") return today;
  try {
    const raw = localStorage.getItem(ACTIVE_DATE_STORAGE_KEY);
    if (!raw) return today;
    if (isValidYmd(raw)) return raw;
    const parsed = JSON.parse(raw);
    if (parsed && isValidYmd(parsed.date)) {
      if (parsed.setDay && parsed.setDay !== today) {
        return today;
      }
      return parsed.date;
    }
  } catch {
    // Ignore storage parse failures
  }
  return today;
}

/**
 * Checks URL search params first (e.g. ?date= or ?from=), falling back to the
 * shared dashboard date in localStorage, and finally to today's IST date.
 */
export function resolveInitialMenuDate(urlParamNames: string[] = ["date", "from"]): string {
  if (typeof window !== "undefined") {
    try {
      const params = new URLSearchParams(window.location.search);
      for (const name of urlParamNames) {
        const val = params.get(name);
        if (isValidYmd(val)) return val;
      }
    } catch {
      // Ignore URL parse errors
    }
  }
  return getStoredActiveDate();
}

export function broadcastActiveDate(newDate: string): void {
  if (!isValidYmd(newDate) || typeof window === "undefined") return;
  try {
    localStorage.setItem(
      ACTIVE_DATE_STORAGE_KEY,
      JSON.stringify({ date: newDate, setDay: istDateKey() })
    );
  } catch {
    // Ignore quota / privacy mode failures
  }
  window.dispatchEvent(new CustomEvent("activeDateChanged", { detail: { date: newDate } }));
}

export function useActiveDate() {
  const [activeDate, setActiveDateState] = useState<string>(() => istDateKey());

  useEffect(() => {
    const handleDateChanged = (e: Event) => {
      const detailDate = (e as CustomEvent<{ date?: string }>).detail?.date;
      const next = isValidYmd(detailDate) ? detailDate : getStoredActiveDate();
      setActiveDateState(next);
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === ACTIVE_DATE_STORAGE_KEY) {
        setActiveDateState(getStoredActiveDate());
      }
    };

    const latest = getStoredActiveDate();
    setActiveDateState((prev) => (prev !== latest ? latest : prev));

    window.addEventListener("activeDateChanged", handleDateChanged);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener("activeDateChanged", handleDateChanged);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const setActiveDate = useCallback((newDate: string) => {
    if (!isValidYmd(newDate)) return;
    setActiveDateState(newDate);
    broadcastActiveDate(newDate);
  }, []);

  return { activeDate, setActiveDate };
}

/**
 * Synchronizes a menu page's date filter with the global dashboard date.
 * Starts cleanly on mount (unless skipped via options) and listens for live updates.
 */
export function useActiveDateSync(
  onDateSync: (date: string) => void,
  options?: {
    urlParamNames?: string[];
    syncOnMount?: boolean;
    skipMountSyncIf?: () => boolean;
  }
) {
  const onSyncRef = useRef(onDateSync);
  onSyncRef.current = onDateSync;

  useEffect(() => {
    if (options?.syncOnMount !== false) {
      const hasUrlOverride =
        typeof window !== "undefined" &&
        (options?.urlParamNames || ["date", "from"]).some((name) =>
          isValidYmd(new URLSearchParams(window.location.search).get(name))
        );
      const customSkip = options?.skipMountSyncIf ? options.skipMountSyncIf() : false;
      if (!hasUrlOverride && !customSkip) {
        const stored = getStoredActiveDate();
        if (stored !== istDateKey()) {
          onSyncRef.current(stored);
        }
      }
    }

    const handleDateChanged = (e: Event) => {
      const detailDate = (e as CustomEvent<{ date?: string }>).detail?.date;
      const next = isValidYmd(detailDate) ? detailDate : getStoredActiveDate();
      onSyncRef.current(next);
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === ACTIVE_DATE_STORAGE_KEY) {
        onSyncRef.current(getStoredActiveDate());
      }
    };

    window.addEventListener("activeDateChanged", handleDateChanged);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener("activeDateChanged", handleDateChanged);
      window.removeEventListener("storage", handleStorage);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

export default useActiveDate;
