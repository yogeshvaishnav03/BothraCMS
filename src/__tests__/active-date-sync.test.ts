import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  ACTIVE_DATE_STORAGE_KEY,
  broadcastActiveDate,
  getStoredActiveDate,
  resolveInitialMenuDate,
} from "@/hooks/useActiveDate";
import { istDateKey, shiftDate } from "@/lib/ist-date";

describe("Dashboard Active Date Sync Across Menus", () => {
  const originalWindow = globalThis.window;
  const originalLocalStorage = globalThis.localStorage;
  const originalCustomEvent = globalThis.CustomEvent;

  let store: Record<string, string>;
  let dispatchedEvents: Array<{ type: string; detail?: any }>;

  beforeEach(() => {
    store = {};
    dispatchedEvents = [];

    const mockStorage = {
      getItem: (key: string) => (key in store ? store[key] : null),
      setItem: (key: string, val: string) => {
        store[key] = String(val);
      },
      removeItem: (key: string) => {
        delete store[key];
      },
      clear: () => {
        store = {};
      },
      key: (i: number) => Object.keys(store)[i] ?? null,
      get length() {
        return Object.keys(store).length;
      },
    };

    class MockCustomEvent<T = any> {
      type: string;
      detail?: T;
      constructor(type: string, init?: { detail?: T }) {
        this.type = type;
        this.detail = init?.detail;
      }
    }

    (globalThis as any).localStorage = mockStorage;
    (globalThis as any).CustomEvent = MockCustomEvent;
    (globalThis as any).window = {
      location: { search: "" },
      dispatchEvent: vi.fn((ev: any) => {
        dispatchedEvents.push({ type: ev.type, detail: ev.detail });
        return true;
      }),
    };
  });

  afterEach(() => {
    (globalThis as any).window = originalWindow;
    (globalThis as any).localStorage = originalLocalStorage;
    (globalThis as any).CustomEvent = originalCustomEvent;
  });

  it("defaults to today's IST date when nothing is stored", () => {
    expect(getStoredActiveDate()).toBe(istDateKey());
    expect(resolveInitialMenuDate()).toBe(istDateKey());
  });

  it("persists and broadcasts active date changes made on the dashboard", () => {
    const yesterday = shiftDate(istDateKey(), -1);
    broadcastActiveDate(yesterday);

    expect(store[ACTIVE_DATE_STORAGE_KEY]).toBeDefined();
    expect(getStoredActiveDate()).toBe(yesterday);
    expect(resolveInitialMenuDate()).toBe(yesterday);
    expect(dispatchedEvents).toEqual([
      { type: "activeDateChanged", detail: { date: yesterday } },
    ]);
  });

  it("resets stored date automatically when stored on a previous calendar day", () => {
    const yesterday = shiftDate(istDateKey(), -1);
    store[ACTIVE_DATE_STORAGE_KEY] = JSON.stringify({
      date: "2026-10-15",
      setDay: yesterday,
    });

    expect(getStoredActiveDate()).toBe(istDateKey());
  });

  it("prioritizes explicit URL query params (?date= / ?from= / ?to=) over stored dashboard date", () => {
    broadcastActiveDate("2026-11-28");
    (globalThis as any).window.location.search = "?from=2026-11-25&to=2026-11-26";

    expect(resolveInitialMenuDate(["date", "from"])).toBe("2026-11-25");
    expect(resolveInitialMenuDate(["to", "date", "from"])).toBe("2026-11-26");
  });

  it("ignores invalid date formats cleanly", () => {
    broadcastActiveDate("not-a-date");
    expect(store[ACTIVE_DATE_STORAGE_KEY]).toBeUndefined();
    expect(dispatchedEvents).toHaveLength(0);
    expect(getStoredActiveDate()).toBe(istDateKey());
  });
});
