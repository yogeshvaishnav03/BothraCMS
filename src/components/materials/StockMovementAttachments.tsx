"use client";

import React, { useEffect } from "react";
import { ExternalLink, FileText, Image as ImageIcon, Package, Receipt, X } from "lucide-react";

export interface StockMovementAttachmentItem {
  id: string;
  fileId: string;
  fileName: string;
  mimeType: string;
  fileSize?: number;
  category?: string;
  notes?: string | null;
  createdAt?: string | Date;
  url?: string;
}

export interface NormalizedStockAttachment extends StockMovementAttachmentItem {
  resolvedUrl: string;
  isImage: boolean;
  isPdf: boolean;
  role: "RECEIPT" | "MATERIAL" | "OTHER";
  shortLabel: string;
  fullLabel: string;
}

function isExplicitMaterialAttachment(att: StockMovementAttachmentItem): boolean {
  const cat = String(att.category || "").toUpperCase();
  const note = String(att.notes || "").toLowerCase();
  return (
    cat === "MATERIAL_PHOTO" ||
    cat === "GOODS_PHOTO" ||
    cat === "MATERIAL" ||
    note.startsWith("material photo")
  );
}

function isExplicitReceiptAttachment(att: StockMovementAttachmentItem): boolean {
  const cat = String(att.category || "").toUpperCase();
  const note = String(att.notes || "").toLowerCase();
  return (
    cat === "INVOICE" ||
    cat === "BILL" ||
    cat === "RECEIPT" ||
    note.startsWith("receipt / bill / challan")
  );
}

/**
 * Orders and labels stock movement attachments so Receipt/Bill/Challan appears 1st
 * and delivered Material appears 2nd, including legacy pairs uploaded together.
 */
export function normalizeStockAttachments(
  attachments?: StockMovementAttachmentItem[] | null
): NormalizedStockAttachment[] {
  if (!Array.isArray(attachments) || attachments.length === 0) return [];

  const sorted = [...attachments].sort((a, b) => {
    const rankA = isExplicitMaterialAttachment(a) ? 1 : 0;
    const rankB = isExplicitMaterialAttachment(b) ? 1 : 0;
    if (rankA !== rankB) return rankA - rankB;
    return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
  });

  const hasExplicitMaterial = sorted.some(isExplicitMaterialAttachment);

  return sorted.map((att, idx) => {
    const fileName = att.fileName || "attachment";
    const mime = String(att.mimeType || "").toLowerCase();
    const isPdf = mime === "application/pdf" || /\.pdf(\?.*)?$/i.test(fileName);
    const isImage =
      !isPdf &&
      (mime.startsWith("image/") || /\.(jpe?g|png|webp|gif|avif|bmp|heic|heif)(\?.*)?$/i.test(fileName));

    let role: "RECEIPT" | "MATERIAL" | "OTHER" = "OTHER";
    let shortLabel = `File ${idx + 1}`;
    let fullLabel = `Attachment #${idx + 1}`;

    if (isExplicitMaterialAttachment(att)) {
      role = "MATERIAL";
      shortLabel = "2. Material";
      fullLabel = "2nd • Material Photo";
    } else if (isExplicitReceiptAttachment(att) || idx === 0) {
      role = "RECEIPT";
      shortLabel = "1. Receipt/Bill";
      fullLabel = "1st • Receipt / Bill / Challan";
    } else if (!hasExplicitMaterial && idx === 1) {
      // Legacy Receive Goods uploads stored both photos under DELIVERY_CHALLAN in sequence.
      role = "MATERIAL";
      shortLabel = "2. Material";
      fullLabel = "2nd • Material Photo";
    } else {
      role = "OTHER";
      shortLabel = `Photo ${idx + 1}`;
      fullLabel = `Attachment #${idx + 1}`;
    }

    return {
      ...att,
      resolvedUrl: att.url || `/api/uploads/${att.fileId}`,
      isImage,
      isPdf,
      role,
      shortLabel,
      fullLabel,
    };
  });
}

export function StockAttachmentThumbnails({
  attachments,
  onOpen,
  compact = false,
}: {
  attachments?: StockMovementAttachmentItem[] | null;
  onOpen: (index: number) => void;
  compact?: boolean;
}) {
  const items = normalizeStockAttachments(attachments);
  if (items.length === 0) {
    return compact ? null : <span className="text-xs text-slate-400">—</span>;
  }

  const visible = items.slice(0, 2);
  const overflowCount = items.length - visible.length;

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {visible.map((att, idx) => {
        const badgeCls =
          att.role === "RECEIPT"
            ? "bg-emerald-100 text-emerald-800 border-emerald-200"
            : att.role === "MATERIAL"
            ? "bg-amber-100 text-amber-800 border-amber-200"
            : "bg-slate-100 text-slate-700 border-slate-200";

        return (
          <button
            key={att.id || `${att.fileId}-${idx}`}
            type="button"
            onClick={() => onOpen(idx)}
            title={`${att.fullLabel}: ${att.fileName}`}
            className={`group flex flex-col items-center rounded-lg border border-slate-200 bg-white hover:border-amber-400 hover:shadow-xs transition cursor-pointer overflow-hidden ${
              compact ? "p-1" : "p-1"
            }`}
          >
            <div
              className={`${
                compact ? "w-10 h-10" : "w-11 h-11"
              } rounded-md overflow-hidden bg-slate-100 flex items-center justify-center relative shrink-0`}
            >
              {att.isImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={att.resolvedUrl}
                  alt={`${att.fullLabel} - ${att.fileName}`}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                  loading="lazy"
                />
              ) : att.isPdf ? (
                <FileText className="w-5 h-5 text-rose-600" />
              ) : (
                <ImageIcon className="w-5 h-5 text-slate-500" />
              )}
            </div>
            <span
              className={`mt-1 px-1.5 py-0.2 rounded border text-[9px] font-bold leading-tight whitespace-nowrap ${badgeCls}`}
            >
              {att.shortLabel}
            </span>
          </button>
        );
      })}

      {overflowCount > 0 && (
        <button
          type="button"
          onClick={() => onOpen(2)}
          className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-[10px] font-bold text-slate-700 cursor-pointer whitespace-nowrap"
          title={`View all ${items.length} attachments`}
        >
          +{overflowCount} more
        </button>
      )}
    </div>
  );
}

export function StockAttachmentViewerModal({
  isOpen,
  onClose,
  attachments,
  activeIndex,
  onSelectIndex,
  title,
  subtitle,
}: {
  isOpen: boolean;
  onClose: () => void;
  attachments?: StockMovementAttachmentItem[] | null;
  activeIndex: number;
  onSelectIndex: (idx: number) => void;
  title?: string;
  subtitle?: string;
}) {
  const items = normalizeStockAttachments(attachments);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen || items.length === 0) return null;

  const safeIdx = Math.min(Math.max(activeIndex, 0), items.length - 1);
  const current = items[safeIdx];

  return (
    <div
      className="fixed inset-0 z-[95] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl max-w-3xl w-full shadow-2xl border border-slate-200 max-h-[92dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md border ${
                  current.role === "RECEIPT"
                    ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                    : current.role === "MATERIAL"
                    ? "bg-amber-100 text-amber-800 border-amber-200"
                    : "bg-slate-200 text-slate-800 border-slate-300"
                }`}
              >
                {current.role === "RECEIPT" ? (
                  <Receipt className="w-3 h-3" />
                ) : (
                  <Package className="w-3 h-3" />
                )}
                <span>{current.fullLabel}</span>
              </span>
              {title && (
                <h3 className="text-sm sm:text-base font-bold text-slate-900 break-words">
                  {title}
                </h3>
              )}
            </div>
            {subtitle && (
              <p className="text-xs text-slate-500 mt-1 break-words">{subtitle}</p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href={current.resolvedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors whitespace-nowrap"
            >
              <span>Open</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close receipt and material viewer"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 bg-slate-900/5 flex flex-col items-center justify-center min-h-[260px]">
          {current.isImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={current.resolvedUrl}
              alt={`${current.fullLabel} - ${current.fileName}`}
              className="max-h-[58vh] w-auto max-w-full rounded-xl border border-slate-200 bg-white shadow-sm object-contain"
            />
          ) : current.isPdf ? (
            <iframe
              src={current.resolvedUrl}
              title={current.fileName}
              className="w-full h-[55vh] rounded-xl border border-slate-200 bg-white"
            />
          ) : (
            <div className="text-center py-8 space-y-2">
              <FileText className="w-10 h-10 text-slate-400 mx-auto" />
              <p className="text-xs font-medium text-slate-700">{current.fileName}</p>
              <a
                href={current.resolvedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold"
              >
                <span>Open Attachment</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}
          <div className="mt-2.5 text-[11px] text-slate-500 text-center break-all">
            {current.fileName}
            {current.fileSize ? ` • ${(current.fileSize / 1024).toFixed(0)} KB` : ""}
          </div>
        </div>

        {items.length > 1 && (
          <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center gap-2 overflow-x-auto">
            {items.map((att, idx) => {
              const isSelected = idx === safeIdx;
              return (
                <button
                  key={att.id || `${att.fileId}-${idx}`}
                  type="button"
                  onClick={() => onSelectIndex(idx)}
                  className={`flex items-center gap-2 p-1.5 pr-2.5 rounded-xl border text-left transition cursor-pointer shrink-0 ${
                    isSelected
                      ? "border-amber-500 bg-amber-50 ring-1 ring-amber-400"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="w-9 h-9 rounded-lg overflow-hidden bg-slate-100 flex items-center justify-center shrink-0">
                    {att.isImage ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={att.resolvedUrl}
                        alt={att.fileName}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <FileText className="w-4 h-4 text-rose-600" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-slate-900 whitespace-nowrap">
                      {att.shortLabel}
                    </div>
                    <div className="text-[10px] text-slate-500 max-w-[120px] truncate">
                      {att.fileName}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
