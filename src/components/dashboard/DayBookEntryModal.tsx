"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  Calendar,
  Clock,
  ExternalLink,
  FileText,
  HardHat,
  MapPin,
  PackageCheck,
  PackageMinus,
  Receipt,
  UserCheck,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { formatCurrency, formatDate, formatDateTime, formatQuantity } from "@/lib/formatters";
import { StockAttachmentThumbnails, StockAttachmentViewerModal } from "@/components/materials/StockMovementAttachments";

export type DayBookTimelineKind =
  | "PAYMENT"
  | "MONEY_IN"
  | "BILL"
  | "RECEIPT"
  | "ISSUE"
  | "ATTENDANCE"
  | "HEADCOUNT"
  | "SITE_REPORT";

export interface DayBookTimelineEntry {
  id: string;
  kind: DayBookTimelineKind;
  at: string;
  title: string;
  detail: string;
  amount?: number;
  actor?: string;
  href: string;
  details?: Record<string, any>;
}

const KIND_STYLES: Record<
  DayBookTimelineKind,
  { label: string; hiLabel: string; badgeCls: string; iconBg: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  PAYMENT: {
    label: "Payment Out",
    hiLabel: "भुगतान",
    badgeCls: "bg-rose-100 text-rose-800 border-rose-200",
    iconBg: "bg-rose-50 text-rose-600 ring-rose-200",
    Icon: Wallet,
  },
  MONEY_IN: {
    label: "Money Received",
    hiLabel: "प्राप्ति",
    badgeCls: "bg-emerald-100 text-emerald-800 border-emerald-200",
    iconBg: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    Icon: Banknote,
  },
  BILL: {
    label: "Bill Logged",
    hiLabel: "बिल",
    badgeCls: "bg-amber-100 text-amber-800 border-amber-200",
    iconBg: "bg-amber-50 text-amber-700 ring-amber-200",
    Icon: Receipt,
  },
  RECEIPT: {
    label: "Material Receipt",
    hiLabel: "माल आया",
    badgeCls: "bg-teal-100 text-teal-800 border-teal-200",
    iconBg: "bg-teal-50 text-teal-700 ring-teal-200",
    Icon: PackageCheck,
  },
  ISSUE: {
    label: "Material Provided",
    hiLabel: "माल दिया",
    badgeCls: "bg-slate-200 text-slate-800 border-slate-300",
    iconBg: "bg-slate-100 text-slate-700 ring-slate-200",
    Icon: PackageMinus,
  },
  ATTENDANCE: {
    label: "Staff Attendance",
    hiLabel: "उपस्थिति",
    badgeCls: "bg-sky-100 text-sky-800 border-sky-200",
    iconBg: "bg-sky-50 text-sky-700 ring-sky-200",
    Icon: UserCheck,
  },
  HEADCOUNT: {
    label: "Site Labour",
    hiLabel: "श्रमिक संख्या",
    badgeCls: "bg-orange-100 text-orange-800 border-orange-200",
    iconBg: "bg-orange-50 text-orange-700 ring-orange-200",
    Icon: HardHat,
  },
  SITE_REPORT: {
    label: "Site Report",
    hiLabel: "साइट रिपोर्ट",
    badgeCls: "bg-indigo-100 text-indigo-800 border-indigo-200",
    iconBg: "bg-indigo-50 text-indigo-700 ring-indigo-200",
    Icon: FileText,
  },
};

function DetailField({
  label,
  value,
  mono = false,
  className = "",
}: {
  label: string;
  value?: React.ReactNode;
  mono?: boolean;
  className?: string;
}) {
  if (value === undefined || value === null || value === "") return null;
  return (
    <div className={`rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2.5 ${className}`}>
      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{label}</div>
      <div className={`text-xs font-semibold text-slate-900 mt-0.5 break-words ${mono ? "font-mono" : ""}`}>
        {value}
      </div>
    </div>
  );
}

function AttachmentGallery({
  attachments,
  label,
}: {
  attachments?: any[];
  label: string;
}) {
  if (!Array.isArray(attachments) || attachments.length === 0) return null;
  return (
    <div className="space-y-2">
      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
        {label} ({attachments.length})
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        {attachments.map((att: any, idx: number) => {
          const url = att.url || (att.fileId ? `/api/uploads/${att.fileId}` : "");
          if (!url) return null;
          const isPdf =
            String(att.mimeType || "").toLowerCase() === "application/pdf" ||
            /\.pdf(\?.*)?$/i.test(att.fileName || "");
          return (
            <a
              key={att.id || `${att.fileId}-${idx}`}
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="group rounded-xl border border-slate-200 bg-white p-2 hover:border-amber-400 hover:shadow-xs transition flex flex-col gap-1.5"
            >
              <div className="w-full h-24 rounded-lg bg-slate-100 overflow-hidden flex items-center justify-center">
                {isPdf ? (
                  <FileText className="w-7 h-7 text-rose-600" />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={url}
                    alt={att.fileName || "Attachment"}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                  />
                )}
              </div>
              <div className="flex items-center justify-between gap-1 text-[11px] text-slate-700 font-medium">
                <span className="truncate">{att.fileName || `Attachment ${idx + 1}`}</span>
                <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
              </div>
            </a>
          );
        })}
      </div>
    </div>
  );
}

export default function DayBookEntryModal({
  entry,
  onClose,
  hi = false,
}: {
  entry: DayBookTimelineEntry | null;
  onClose: () => void;
  hi?: boolean;
}) {
  const [stockViewerIdx, setStockViewerIdx] = useState<number | null>(null);

  useEffect(() => {
    setStockViewerIdx(null);
  }, [entry?.id]);

  if (!entry) return null;

  const meta = KIND_STYLES[entry.kind] || KIND_STYLES.SITE_REPORT;
  const Icon = meta.Icon;
  const d = entry.details || {};

  const actionLabel = (() => {
    switch (entry.kind) {
      case "PAYMENT":
      case "BILL":
        return hi ? "फाइनेंस में खोलें" : "Open in Finance";
      case "RECEIPT":
      case "ISSUE":
        return hi ? "मटेरियल लेज़र देखें" : "Open Material Ledger";
      case "ATTENDANCE":
        return hi ? "अटेंडेंस खोलें" : "Open Attendance";
      case "HEADCOUNT":
        return hi ? "वर्कफोर्स खोलें" : "Open Workforce";
      default:
        return hi ? "डे बुक खोलें" : "Open in Day Book";
    }
  })();

  const isMovement = entry.kind === "RECEIPT" || entry.kind === "ISSUE";
  const unitRate = Number(d.unitRate) || 0;
  const quantity = Number(d.quantity) || 0;
  const computedTotalValue = unitRate > 0 && quantity > 0 ? Math.round(unitRate * quantity) : 0;

  return (
    <div
      className="fixed inset-0 z-[75] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 rounded-3xl max-w-2xl w-full shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[90dvh] flex flex-col overflow-hidden animate-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <span className={`w-10 h-10 rounded-xl flex items-center justify-center ring-1 shrink-0 ${meta.iconBg}`}>
              <Icon className="w-5 h-5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-md border ${meta.badgeCls}`}>
                  {hi ? meta.hiLabel : meta.label}
                </span>
                {d.status && (
                  <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-md bg-slate-200/80 text-slate-800">
                    {String(d.status).replace(/_/g, " ")}
                  </span>
                )}
              </div>
              <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100 leading-snug break-words mt-1">
                {entry.title}
              </h3>
              <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                  {formatDateTime(entry.at)}
                </span>
                {entry.actor && (
                  <span>
                    • {hi ? "द्वारा" : "Logged by"} <strong className="text-slate-700">{entry.actor}</strong>
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close timeline entry details"
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-200/70 transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4 flex-1">
          {/* Primary Highlight Banner for Amount / Quantity / Workers */}
          {typeof entry.amount === "number" && (
            <div
              className={`rounded-2xl border p-4 flex items-center justify-between gap-3 ${
                entry.kind === "PAYMENT"
                  ? "bg-rose-50/70 border-rose-200"
                  : entry.kind === "MONEY_IN"
                  ? "bg-emerald-50/70 border-emerald-200"
                  : "bg-amber-50/70 border-amber-200"
              }`}
            >
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  {entry.kind === "PAYMENT"
                    ? hi
                      ? "भुगतान राशि"
                      : "Payment Amount"
                    : entry.kind === "MONEY_IN"
                    ? hi
                      ? "प्राप्त राशि"
                      : "Amount Received"
                    : hi
                    ? "कुल बिल राशि"
                    : "Total Bill Amount"}
                </div>
                <div
                  className={`text-2xl font-black tabular-nums mt-0.5 ${
                    entry.kind === "PAYMENT"
                      ? "text-rose-700"
                      : entry.kind === "MONEY_IN"
                      ? "text-emerald-700"
                      : "text-slate-900"
                  }`}
                >
                  {entry.kind === "PAYMENT" ? "−" : entry.kind === "MONEY_IN" ? "+" : ""}
                  {formatCurrency(entry.amount)}
                </div>
              </div>
              {entry.kind === "PAYMENT" && Number(d.tdsAmount) > 0 && (
                <div className="text-right text-xs">
                  <div className="text-slate-500">TDS ({d.tdsRate || 0}%{d.tdsSection ? ` • ${d.tdsSection}` : ""})</div>
                  <div className="font-bold text-slate-800 tabular-nums">{formatCurrency(Number(d.tdsAmount))}</div>
                </div>
              )}
            </div>
          )}

          {/* PAYMENT Details */}
          {entry.kind === "PAYMENT" && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <DetailField label={hi ? "प्राप्तकर्ता" : "Payee / Party"} value={d.recipientName} />
                <DetailField label={hi ? "प्रकार" : "Recipient Type"} value={d.recipientType} />
                <DetailField label={hi ? "भुगतान तरीका" : "Payment Method"} value={d.method} mono />
                <DetailField label={hi ? "संदर्भ संख्या" : "Reference Number"} value={d.referenceNumber} mono />
                <DetailField label={hi ? "खाता" : "Paying Account"} value={d.payingAccount} />
                <DetailField label={hi ? "मद / श्रेणी" : "Cost Head"} value={d.costHead} />
                <DetailField label={hi ? "प्रोजेक्ट" : "Project"} value={d.projectName} />
                <DetailField
                  label={hi ? "भुगतान तारीख" : "Payment Date"}
                  value={d.paymentDate ? formatDate(d.paymentDate) : null}
                />
              </div>

              {Array.isArray(d.allocations) && d.allocations.length > 0 && (
                <div className="rounded-xl border border-slate-200 overflow-hidden">
                  <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    {hi ? "संबंधित बिल" : `Settled Bills (${d.allocations.length})`}
                  </div>
                  <div className="divide-y divide-slate-100">
                    {d.allocations.map((al: any, i: number) => (
                      <div key={i} className="px-3 py-2 flex items-center justify-between text-xs">
                        <span className="font-mono font-semibold text-slate-800">
                          {al.billNumber ? `Bill #${al.billNumber}` : "Linked Bill"}
                        </span>
                        <span className="font-bold text-slate-900 tabular-nums">
                          {formatCurrency(Number(al.amount) || 0)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {d.rejectionReason && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                  <div className="font-bold uppercase text-[10px] mb-0.5">Rejection Reason</div>
                  {d.rejectionReason}
                </div>
              )}

              {d.notes && (
                <DetailField label={hi ? "विवरण / नोट्स" : "Purpose / Notes"} value={d.notes} />
              )}

              <AttachmentGallery
                attachments={d.attachments}
                label={hi ? "रसीद / संलग्नक" : "Payment Receipts & Attachments"}
              />
            </>
          )}

          {/* MONEY_IN Details */}
          {entry.kind === "MONEY_IN" && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <DetailField label="Customer" value={d.customerName} />
                <DetailField label="Receipt #" value={d.receiptNumber} mono />
                <DetailField label="Booking #" value={d.bookingNumber} mono />
                <DetailField label="Unit / Flat" value={d.unitNumber} />
                <DetailField label="Installment" value={d.installmentLabel} />
                <DetailField label="Project" value={d.projectName} />
                <DetailField label="Payment Mode" value={d.paymentMode} />
                <DetailField label="Reference" value={d.reference} mono />
              </div>
              {d.notes && <DetailField label="Notes" value={d.notes} />}
            </>
          )}

          {/* BILL Details */}
          {entry.kind === "BILL" && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <DetailField label="Party / Vendor" value={d.partyName} />
                <DetailField label="Bill Number" value={d.billNumber} mono />
                <DetailField label="Project" value={d.projectName} />
                <DetailField label="Cost Head" value={d.costHead} />
                <DetailField label="Bill Date" value={d.billDate ? formatDate(d.billDate) : null} />
                <DetailField label="Due Date" value={d.dueDate ? formatDate(d.dueDate) : null} />
                {Number(d.taxAmount) > 0 && (
                  <DetailField label="Tax / GST" value={formatCurrency(Number(d.taxAmount))} />
                )}
              </div>
              {d.notes && <DetailField label="Notes" value={d.notes} />}
              <AttachmentGallery attachments={d.attachments} label="Bill Invoices & Documents" />
            </>
          )}

          {/* RECEIPT / ISSUE (Stock Movement) Details */}
          {isMovement && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Quantity</div>
                  <div
                    className={`text-lg font-black tabular-nums mt-0.5 flex items-center gap-1 ${
                      entry.kind === "RECEIPT" ? "text-emerald-700" : "text-amber-700"
                    }`}
                  >
                    {entry.kind === "RECEIPT" ? (
                      <ArrowDownLeft className="w-4 h-4 shrink-0" />
                    ) : (
                      <ArrowUpRight className="w-4 h-4 shrink-0" />
                    )}
                    <span>{formatQuantity(quantity, d.unitCode)}</span>
                  </div>
                </div>
                <DetailField
                  label="Unit Rate"
                  value={unitRate > 0 ? `${formatCurrency(unitRate)} / ${d.unitCode || "unit"}` : "—"}
                />
                <DetailField
                  label="Estimated Value"
                  value={computedTotalValue > 0 ? formatCurrency(computedTotalValue) : "—"}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <DetailField label="Material" value={d.materialName} />
                <DetailField label="Item Code (SKU)" value={d.materialSku} mono />
                <DetailField label="Store / Yard" value={d.storeName} />
                {entry.kind === "RECEIPT" ? (
                  <DetailField label="Vendor / Supplier" value={d.vendorName} />
                ) : (
                  <DetailField label="Provided To Contractor" value={d.issuedToName} />
                )}
                <DetailField label="Project" value={d.projectName} />
                <DetailField label="Challan / Ref #" value={d.referenceDoc} mono />
              </div>

              {d.notes && <DetailField label="Notes" value={d.notes} />}

              {Array.isArray(d.attachments) && d.attachments.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Receipt / Bill / Challan &amp; Material Photos
                  </div>
                  <StockAttachmentThumbnails
                    attachments={d.attachments}
                    onOpen={(idx) => setStockViewerIdx(idx)}
                  />
                </div>
              )}
            </>
          )}

          {/* ATTENDANCE Details */}
          {entry.kind === "ATTENDANCE" && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <DetailField label="Staff Name" value={d.name} />
                <DetailField label="Designation / Role" value={d.role} />
                <DetailField label="Employee Code" value={d.employeeCode} mono />
                <DetailField label="Site" value={d.siteName} />
                <DetailField
                  label="Check-In Time"
                  value={d.checkInAt ? formatDateTime(d.checkInAt) : null}
                />
                <DetailField
                  label="Check-Out Time"
                  value={d.checkOutAt ? formatDateTime(d.checkOutAt) : "Still on site"}
                />
                {d.checkInFlag && (
                  <DetailField
                    label="Location Verification"
                    value={`${d.checkInFlag}${typeof d.checkInDistanceM === "number" ? ` (${d.checkInDistanceM}m)` : ""}`}
                  />
                )}
              </div>

              {d.checkInNote && <DetailField label="Check-In Note" value={d.checkInNote} />}

              {d.checkInSelfie && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Check-In Selfie
                  </div>
                  <a
                    href={d.checkInSelfie}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block rounded-xl overflow-hidden border border-slate-200 hover:border-amber-400 transition"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={d.checkInSelfie}
                      alt={`${d.name || "Staff"} check-in selfie`}
                      className="w-40 h-40 object-cover"
                    />
                  </a>
                </div>
              )}
            </>
          )}

          {/* HEADCOUNT (Labour) Details */}
          {entry.kind === "HEADCOUNT" && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Skilled</div>
                  <div className="text-lg font-black text-slate-900 tabular-nums">{d.artisanCount ?? 0}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Craftsmen</div>
                  <div className="text-lg font-black text-slate-900 tabular-nums">{d.craftsmanCount ?? 0}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Male Lab.</div>
                  <div className="text-lg font-black text-slate-900 tabular-nums">{d.laborerMale ?? 0}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Female Lab.</div>
                  <div className="text-lg font-black text-slate-900 tabular-nums">{d.laborerFemale ?? 0}</div>
                </div>
                <div className="col-span-2 sm:col-span-1 rounded-xl border border-orange-200 bg-orange-50 p-3 text-center">
                  <div className="text-[10px] font-bold uppercase text-orange-800 flex items-center justify-center gap-1">
                    <Users className="w-3 h-3" /> Total
                  </div>
                  <div className="text-lg font-black text-orange-900 tabular-nums">{d.grandTotal ?? 0}</div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <DetailField label="Site" value={d.siteName} />
                <DetailField label="Project" value={d.projectName} />
                <DetailField
                  label="Contractor / Source"
                  value={[d.contractorName, d.contractorTrade].filter(Boolean).join(" • ") || d.source}
                />
                <DetailField label="Shift & Date" value={[d.shift, d.date].filter(Boolean).join(" • ")} />
                <DetailField label="Supervisor" value={d.supervisorName} />
                {Number(d.totalExpense) > 0 && (
                  <DetailField label="Daily Labour Cost" value={formatCurrency(Number(d.totalExpense))} />
                )}
              </div>

              {d.notes && <DetailField label="Work Notes" value={d.notes} />}

              <AttachmentGallery attachments={d.attachments} label="Headcount Site Photos" />
            </>
          )}

          {/* SITE_REPORT Details */}
          {entry.kind === "SITE_REPORT" && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <DetailField label="Project" value={d.projectName} />
                <DetailField
                  label="Site"
                  value={d.siteName ? <span className="inline-flex items-center gap-1"><MapPin className="w-3 h-3 text-slate-400" />{d.siteName}</span> : null}
                />
                <DetailField
                  label="Report Date"
                  value={d.reportDate ? (
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-slate-400" />
                      {formatDate(d.reportDate)}
                    </span>
                  ) : null}
                />
                <DetailField label="Weather" value={d.weather} />
              </div>

              {d.progress && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Work Progress Summary
                  </div>
                  <p className="text-xs text-slate-800 mt-1 whitespace-pre-wrap leading-relaxed">
                    {d.progress}
                  </p>
                </div>
              )}

              {d.blockers && (
                <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-rose-700 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Blockers / Issues
                  </div>
                  <p className="text-xs text-rose-900 mt-1 whitespace-pre-wrap leading-relaxed">
                    {d.blockers}
                  </p>
                </div>
              )}

              {d.notes && <DetailField label="Notes" value={d.notes} />}

              <AttachmentGallery attachments={d.attachments} label="Site Report Photos" />
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 transition cursor-pointer"
          >
            {hi ? "बंद करें" : "Close"}
          </button>

          <Link
            href={entry.href}
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition"
          >
            <span>{actionLabel}</span>
            <ArrowRight className="w-3.5 h-3.5 text-amber-400" />
          </Link>
        </div>
      </div>

      {isMovement && stockViewerIdx !== null && (
        <StockAttachmentViewerModal
          isOpen={stockViewerIdx !== null}
          onClose={() => setStockViewerIdx(null)}
          attachments={d.attachments}
          activeIndex={stockViewerIdx}
          onSelectIndex={(idx) => setStockViewerIdx(idx)}
          title={d.materialName || entry.title}
          subtitle={entry.detail}
        />
      )}
    </div>
  );
}
