"use client";

import React, { useEffect, useRef, useState, useCallback } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

interface ActiveTableState {
  left: number;
  width: number;
  scrollWidth: number;
  clientWidth: number;
  scrollLeft: number;
  inDialog: boolean;
}

/**
 * StickyTableScroller keeps a synchronized, high-contrast horizontal scrollbar
 * pinned within the viewport whenever any visible data table (including inside
 * open modals/dialogs) overflows horizontally. Uses a pointer-draggable track/thumb
 * instead of a nested scroll container so scroll syncing has zero feedback loops.
 */
export function StickyTableScroller() {
  const [bar, setBar] = useState<ActiveTableState | null>(null);
  const activeElRef = useRef<HTMLElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const dragStateRef = useRef<{ startX: number; startScrollLeft: number } | null>(null);

  const measureActiveTable = useCallback(() => {
    if (typeof window === "undefined") return;

    const openDialogs = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).filter(
      (d) => d.offsetParent !== null
    );
    const activeDialog = openDialogs.length > 0 ? openDialogs[openDialogs.length - 1] : null;
    const scopeRoot = activeDialog || document.querySelector(".app-main");

    if (!scopeRoot) {
      activeElRef.current = null;
      setBar(null);
      return;
    }

    const candidates = Array.from(scopeRoot.querySelectorAll<HTMLElement>(".overflow-x-auto"));
    let chosen: HTMLElement | null = null;
    let chosenRect: DOMRect | null = null;

    const vh = window.innerHeight;
    let bestVisiblePx = 0;
    for (const el of candidates) {
      if (el.offsetParent === null) continue;
      if (!el.querySelector("table")) continue;
      if (el.scrollWidth <= el.clientWidth + 2) continue;

      const rect = el.getBoundingClientRect();
      if (rect.bottom < 80 || rect.top > vh - 40) continue;

      const visiblePx = Math.min(rect.bottom, vh) - Math.max(rect.top, 0);
      if (visiblePx > bestVisiblePx) {
        bestVisiblePx = visiblePx;
        chosen = el;
        chosenRect = rect;
      }
    }

    if (!chosen || !chosenRect) {
      activeElRef.current = null;
      setBar(null);
      return;
    }

    activeElRef.current = chosen;
    const left = Math.max(8, Math.round(chosenRect.left));
    const maxAvailWidth = Math.max(160, window.innerWidth - left - 12);
    const nextState: ActiveTableState = {
      left,
      width: Math.max(160, Math.round(Math.min(chosenRect.width, maxAvailWidth))),
      scrollWidth: chosen.scrollWidth,
      clientWidth: chosen.clientWidth,
      scrollLeft: chosen.scrollLeft,
      inDialog: Boolean(activeDialog),
    };

    setBar((prev) => {
      if (
        prev &&
        prev.left === nextState.left &&
        prev.width === nextState.width &&
        prev.scrollWidth === nextState.scrollWidth &&
        prev.clientWidth === nextState.clientWidth &&
        prev.scrollLeft === nextState.scrollLeft &&
        prev.inDialog === nextState.inDialog
      ) {
        return prev;
      }
      return nextState;
    });
  }, []);

  useEffect(() => {
    const scheduleMeasure = () => {
      if (rafRef.current !== null) return;
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        measureActiveTable();
      });
    };

    measureActiveTable();

    const handleTableScroll = (e: Event) => {
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      if (target !== activeElRef.current) {
        if (target.classList.contains("overflow-x-auto") && target.querySelector("table")) {
          scheduleMeasure();
        }
        return;
      }
      setBar((prev) =>
        prev
          ? {
              ...prev,
              scrollLeft: target.scrollLeft,
              scrollWidth: target.scrollWidth,
              clientWidth: target.clientWidth,
            }
          : prev
      );
    };

    // Enable Shift + MouseWheel horizontal scrolling on any table wrapper
    const handleWheel = (e: WheelEvent) => {
      if (!e.shiftKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const target = e.target instanceof Element ? e.target.closest<HTMLElement>(".overflow-x-auto") : null;
      if (!target || !target.querySelector("table")) return;
      if (target.scrollWidth <= target.clientWidth + 2) return;
      target.scrollLeft += e.deltaY;
      e.preventDefault();
    };

    window.addEventListener("scroll", scheduleMeasure, { passive: true, capture: true });
    window.addEventListener("resize", scheduleMeasure, { passive: true });
    document.addEventListener("scroll", handleTableScroll, { passive: true, capture: true });
    document.addEventListener("wheel", handleWheel, { passive: false });

    const resizeObs = typeof ResizeObserver !== "undefined" ? new ResizeObserver(scheduleMeasure) : null;
    if (resizeObs) resizeObs.observe(document.body);

    const mutObs =
      typeof MutationObserver !== "undefined"
        ? new MutationObserver(scheduleMeasure)
        : null;
    if (mutObs) {
      mutObs.observe(document.body, { childList: true, subtree: true });
    }

    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
      window.removeEventListener("scroll", scheduleMeasure, true);
      window.removeEventListener("resize", scheduleMeasure);
      document.removeEventListener("scroll", handleTableScroll, true);
      document.removeEventListener("wheel", handleWheel);
      resizeObs?.disconnect();
      mutObs?.disconnect();
    };
  }, [measureActiveTable]);

  const setTableScroll = (nextLeft: number) => {
    const tableWrap = activeElRef.current;
    if (!tableWrap) return;
    const maxScroll = Math.max(0, tableWrap.scrollWidth - tableWrap.clientWidth);
    const clamped = Math.min(maxScroll, Math.max(0, nextLeft));
    tableWrap.scrollLeft = clamped;
    setBar((prev) => (prev ? { ...prev, scrollLeft: clamped } : prev));
  };

  const nudge = (delta: number) => {
    const tableWrap = activeElRef.current;
    if (!tableWrap) return;
    const maxScroll = Math.max(0, tableWrap.scrollWidth - tableWrap.clientWidth);
    const targetLeft = Math.min(maxScroll, Math.max(0, tableWrap.scrollLeft + delta));
    tableWrap.scrollTo({ left: targetLeft, behavior: "smooth" });
    setBar((prev) => (prev ? { ...prev, scrollLeft: targetLeft } : prev));
  };

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const track = trackRef.current;
    const tableWrap = activeElRef.current;
    if (!track || !tableWrap) return;

    const trackRect = track.getBoundingClientRect();
    const maxScroll = Math.max(1, tableWrap.scrollWidth - tableWrap.clientWidth);
    const thumbRatio = Math.min(1, Math.max(0.14, tableWrap.clientWidth / Math.max(1, tableWrap.scrollWidth)));
    const thumbPx = Math.max(36, Math.round(trackRect.width * thumbRatio));
    const travelPx = Math.max(1, trackRect.width - thumbPx);
    const currentThumbLeft = (tableWrap.scrollLeft / maxScroll) * travelPx;
    const clickX = e.clientX - trackRect.left;

    if (clickX < currentThumbLeft || clickX > currentThumbLeft + thumbPx) {
      const targetThumbLeft = Math.min(travelPx, Math.max(0, clickX - thumbPx / 2));
      const jumpedScrollLeft = (targetThumbLeft / travelPx) * maxScroll;
      setTableScroll(jumpedScrollLeft);
      dragStateRef.current = { startX: e.clientX, startScrollLeft: jumpedScrollLeft };
    } else {
      dragStateRef.current = { startX: e.clientX, startScrollLeft: tableWrap.scrollLeft };
    }

    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    const track = trackRef.current;
    const tableWrap = activeElRef.current;
    if (!drag || !track || !tableWrap) return;

    const trackRect = track.getBoundingClientRect();
    const maxScroll = Math.max(1, tableWrap.scrollWidth - tableWrap.clientWidth);
    const thumbRatio = Math.min(1, Math.max(0.14, tableWrap.clientWidth / Math.max(1, tableWrap.scrollWidth)));
    const thumbPx = Math.max(36, Math.round(trackRect.width * thumbRatio));
    const travelPx = Math.max(1, trackRect.width - thumbPx);
    const deltaX = e.clientX - drag.startX;
    setTableScroll(drag.startScrollLeft + (deltaX / travelPx) * maxScroll);
  };

  const handleTrackPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current) return;
    dragStateRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  if (!bar) return null;

  const maxScroll = Math.max(1, bar.scrollWidth - bar.clientWidth);
  const atStart = bar.scrollLeft <= 1;
  const atEnd = bar.scrollLeft >= maxScroll - 2;
  const thumbWidthPct = Math.min(100, Math.max(14, (bar.clientWidth / Math.max(1, bar.scrollWidth)) * 100));
  const thumbLeftPct = ((100 - thumbWidthPct) * Math.min(maxScroll, Math.max(0, bar.scrollLeft))) / maxScroll;

  return (
    <div
      style={{ left: `${bar.left}px`, width: `${bar.width}px` }}
      className={`fixed flex items-center gap-2 rounded-xl border border-slate-300/90 bg-white/95 backdrop-blur-xs px-2.5 py-1.5 shadow-lg shadow-slate-900/10 print:hidden no-print ${
        bar.inDialog
          ? "bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] z-[95]"
          : "bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] lg:bottom-3 z-30"
      }`}
      role="region"
      aria-label="Floating horizontal table scroller"
    >
      <button
        type="button"
        onClick={() => nudge(-240)}
        disabled={atStart}
        aria-label="Scroll table left"
        title="Scroll left"
        className="shrink-0 w-7 h-7 rounded-lg border border-slate-200 bg-slate-50 hover:bg-amber-50 hover:border-amber-300 text-slate-700 disabled:opacity-35 disabled:pointer-events-none flex items-center justify-center transition"
      >
        <ChevronLeft className="w-4 h-4" />
      </button>

      <div
        ref={trackRef}
        role="scrollbar"
        aria-controls="app-main-content"
        aria-label="Drag to scroll table horizontally"
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={Math.round(maxScroll)}
        aria-valuenow={Math.round(bar.scrollLeft)}
        onPointerDown={handleTrackPointerDown}
        onPointerMove={handleTrackPointerMove}
        onPointerUp={handleTrackPointerEnd}
        onPointerCancel={handleTrackPointerEnd}
        className="relative flex-1 min-w-0 h-3.5 rounded-full bg-slate-200/80 border border-slate-300/70 cursor-pointer touch-none select-none overflow-hidden"
      >
        <div
          style={{ width: `${thumbWidthPct}%`, left: `${thumbLeftPct}%` }}
          className="absolute top-0.5 bottom-0.5 rounded-full bg-slate-600 hover:bg-amber-600 active:bg-amber-700 transition-colors"
        />
      </div>

      <button
        type="button"
        onClick={() => nudge(240)}
        disabled={atEnd}
        aria-label="Scroll table right"
        title="Scroll right"
        className="shrink-0 w-7 h-7 rounded-lg border border-slate-200 bg-slate-50 hover:bg-amber-50 hover:border-amber-300 text-slate-700 disabled:opacity-35 disabled:pointer-events-none flex items-center justify-center transition"
      >
        <ChevronRight className="w-4 h-4" />
      </button>
    </div>
  );
}
