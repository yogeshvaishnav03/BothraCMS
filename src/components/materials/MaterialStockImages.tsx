"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Camera, Package, Receipt, X } from "lucide-react";
import {
  StockAttachmentThumbnails,
  StockAttachmentViewerModal,
  StockMovementAttachmentItem,
  normalizeStockAttachments,
} from "@/components/materials/StockMovementAttachments";
import { formatQuantity } from "@/lib/formatters";

export interface MaterialReceiptImages {
  movementId: string;
  movementAt: string;
  quantity: number;
  unitCode: string;
  referenceDoc: string | null;
  storeName: string | null;
  vendorName: string | null;
  attachments: StockMovementAttachmentItem[];
}

export interface MaterialImageSet {
  materialPhotos: StockMovementAttachmentItem[];
  receipts: MaterialReceiptImages[];
}

const EMPTY_SET: MaterialImageSet = { materialPhotos: [], receipts: [] };

/** Loads material photos and receipt attachments for every material in one request. */
export function useMaterialStockImages(siteId?: string | null, refreshKey?: unknown) {
  const [imagesByMaterial, setImagesByMaterial] = useState<Record<string, MaterialImageSet>>({});

  const load = useCallback(async () => {
    try {
      const url = siteId
        ? `/api/materials/images?siteId=${encodeURIComponent(siteId)}`
        : "/api/materials/images";
      const res = await fetch(url);
      if (!res.ok) return;
      const json = await res.json();
      if (json?.success && json.data && typeof json.data === "object") {
        setImagesByMaterial(json.data);
      }
    } catch (e) {
      console.warn("Failed loading material images:", e);
    }
  }, [siteId]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const getImages = useCallback(
    (materialId: string): MaterialImageSet => imagesByMaterial[materialId] || EMPTY_SET,
    [imagesByMaterial]
  );

  return { getImages, reload: load };
}

function isImageAttachment(att: StockMovementAttachmentItem) {
  const mime = String(att.mimeType || "").toLowerCase();
  if (mime === "application/pdf") return false;
  return mime.startsWith("image/") || /\.(jpe?g|png|webp|gif|avif|bmp|heic|heif)$/i.test(att.fileName || "");
}

/**
 * Photos of the material itself: direct material attachments first, then the
 * "Material photo" uploaded with each receipt (newest first).
 */
function collectMaterialPhotos(set: MaterialImageSet): StockMovementAttachmentItem[] {
  const direct = set.materialPhotos.filter(isImageAttachment);
  const fromReceipts = set.receipts.flatMap((r) =>
    normalizeStockAttachments(r.attachments).filter((a) => a.role === "MATERIAL" && a.isImage)
  );
  // Tag as material photos so the viewer labels every one of them "Material Photo".
  return [...direct, ...fromReceipts].map((a) => ({ ...a, category: "MATERIAL_PHOTO" }));
}

/** Renders modals at <body> level so table cells (nowrap, overflow) never clip or restyle them. */
function BodyPortal({ children }: { children: React.ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? createPortal(children, document.body) : null;
}

function formatDate(value: string) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

/** Square thumbnail shown next to the material name; opens the material photos. */
export function MaterialThumbnail({
  name,
  images,
  size = "md",
}: {
  name: string;
  images: MaterialImageSet;
  size?: "sm" | "md";
}) {
  const photos = useMemo(() => collectMaterialPhotos(images), [images]);
  const [open, setOpen] = useState(false);
  const [idx, setIdx] = useState(0);
  const boxCls = size === "sm" ? "w-10 h-10" : "w-11 h-11";
  const cover = photos[0];

  if (!cover) {
    return (
      <div
        className={`${boxCls} rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0`}
        title="No material photo yet"
      >
        <Package className="w-4 h-4 text-slate-400" />
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setIdx(0);
          setOpen(true);
        }}
        title={`View ${photos.length} material photo${photos.length > 1 ? "s" : ""}`}
        className={`${boxCls} group relative rounded-lg overflow-hidden bg-slate-100 border border-slate-200 dark:border-slate-700 hover:border-amber-400 hover:shadow-xs transition cursor-pointer shrink-0`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={cover.url || `/api/uploads/${cover.fileId}`}
          alt={`${name} photo`}
          loading="lazy"
          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
        />
        {photos.length > 1 && (
          <span className="absolute bottom-0 right-0 px-1 rounded-tl bg-slate-900/80 text-white text-[9px] font-bold leading-tight">
            {photos.length}
          </span>
        )}
      </button>
      {open && (
        <BodyPortal>
          <StockAttachmentViewerModal
            isOpen
            onClose={() => setOpen(false)}
            attachments={photos}
            activeIndex={idx}
            onSelectIndex={setIdx}
            title={name}
            subtitle="Material photos"
          />
        </BodyPortal>
      )}
    </>
  );
}

/**
 * Wraps the "Receipt +N" badge. When the material has receipt attachments the
 * badge becomes a button that opens a gallery of every receipt with its photos.
 */
export function ReceiptImagesBadge({
  name,
  unitCode,
  images,
  children,
  className,
  hideWhenEmpty = false,
}: {
  name: string;
  unitCode: string;
  images: MaterialImageSet;
  children: React.ReactNode;
  className: string;
  hideWhenEmpty?: boolean;
}) {
  const [galleryOpen, setGalleryOpen] = useState(false);
  const receipts = images.receipts.filter((r) => r.attachments.length > 0);
  const fileCount = receipts.reduce((n, r) => n + r.attachments.length, 0);

  if (fileCount === 0) {
    return hideWhenEmpty ? null : <span className={className}>{children}</span>;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setGalleryOpen(true)}
        title={`View receipt photos (${fileCount} file${fileCount > 1 ? "s" : ""})`}
        className={`${className} inline-flex items-center gap-1 hover:bg-emerald-100 hover:border-emerald-400 cursor-pointer transition-colors`}
      >
        <span>{children}</span>
        <span className="inline-flex items-center gap-0.5 pl-1 border-l border-emerald-300/80">
          <Camera className="w-3 h-3" />
          {fileCount}
        </span>
      </button>
      {galleryOpen && (
        <BodyPortal>
          <ReceiptGalleryModal
            name={name}
            unitCode={unitCode}
            receipts={receipts}
            onClose={() => setGalleryOpen(false)}
          />
        </BodyPortal>
      )}
    </>
  );
}

function ReceiptGalleryModal({
  name,
  unitCode,
  receipts,
  onClose,
}: {
  name: string;
  unitCode: string;
  receipts: MaterialReceiptImages[];
  onClose: () => void;
}) {
  const [viewer, setViewer] = useState<{ receipt: MaterialReceiptImages; index: number } | null>(null);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      // The viewer handles Escape itself while it is open.
      if (e.key === "Escape" && !viewer) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose, viewer]);

  return (
    <div
      className="fixed inset-0 z-[90] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 whitespace-normal"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[88dvh] flex flex-col overflow-hidden text-left"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Receipt className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="truncate">{name} — Receipts</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {receipts.length} receipt{receipts.length > 1 ? "s" : ""} with photos. Click a photo to enlarge.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt photos"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <ul className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {receipts.map((r) => (
            <li key={r.movementId} className="px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-emerald-700 dark:text-emerald-400 tabular-nums text-sm">
                    +{formatQuantity(r.quantity, r.unitCode || unitCode)}
                  </span>
                  <span className="text-xs text-slate-500">{formatDate(r.movementAt)}</span>
                  {r.referenceDoc && (
                    <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                      {r.referenceDoc}
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-500 mt-0.5 truncate">
                  {[r.storeName, r.vendorName].filter(Boolean).join(" • ") || "—"}
                </div>
              </div>
              <StockAttachmentThumbnails
                attachments={r.attachments}
                compact
                onOpen={(index) => setViewer({ receipt: r, index })}
              />
            </li>
          ))}
        </ul>
      </div>

      {viewer && (
        <div onClick={(e) => e.stopPropagation()}>
          <StockAttachmentViewerModal
            isOpen
            onClose={() => setViewer(null)}
            attachments={viewer.receipt.attachments}
            activeIndex={viewer.index}
            onSelectIndex={(index) => setViewer({ receipt: viewer.receipt, index })}
            title={name}
            subtitle={[
              formatDate(viewer.receipt.movementAt),
              viewer.receipt.referenceDoc,
              viewer.receipt.vendorName,
            ]
              .filter(Boolean)
              .join(" • ")}
          />
        </div>
      )}
    </div>
  );
}
