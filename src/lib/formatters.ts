/**
 * Formatting utilities for Build Track Pro
 * Integer minor units (paise) <-> Rupees
 */

export function formatCurrency(
  amountInPaise: number | null | undefined,
  currency: string = "INR"
): string {
  if (amountInPaise === null || amountInPaise === undefined) return "₹0.00";
  const rupees = amountInPaise / 100;

  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(rupees);
  } catch {
    return `₹${rupees.toFixed(2)}`;
  }
}

export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

export function paiseToRupees(paise: number): number {
  return paise / 100;
}

export function formatQuantity(
  qty: number | null | undefined,
  unitCode: string = ""
): string {
  if (qty === null || qty === undefined) return `0 ${unitCode}`.trim();
  const formatted = Number.isInteger(qty) ? qty.toString() : qty.toFixed(2);
  return `${formatted} ${unitCode}`.trim();
}

export function formatDate(
  dateInput: Date | string | null | undefined,
  timezone: string = "Asia/Kolkata"
): string {
  if (!dateInput) return "—";
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (isNaN(date.getTime())) return "—";

  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: timezone,
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(date);
  } catch {
    return date.toISOString().split("T")[0];
  }
}

export function formatDateTime(
  dateInput: Date | string | null | undefined,
  timezone: string = "Asia/Kolkata"
): string {
  if (!dateInput) return "—";
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (isNaN(date.getTime())) return "—";

  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: timezone,
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(date);
  } catch {
    return date.toISOString().replace("T", " ").slice(0, 16);
  }
}

/**
 * Full Indian currency amount: always displays the full amount with exact paise (e.g. ₹82,715.87),
 * never abbreviated as ₹82K, ₹3.4L, or ₹1.2Cr.
 */
export function formatCompactINR(amountInPaise: number | null | undefined): string {
  return formatCurrency(amountInPaise);
}

/** Short compact number for KPI and mobile cards (e.g., 950, 12.5K, 3.4M, 9.88B). */
export function formatCompactNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || isNaN(value)) return "0";
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  const fmt = (n: number) =>
    n >= 100
      ? Math.round(n).toString()
      : n >= 10
      ? n.toFixed(1).replace(/\.0$/, "")
      : n.toFixed(2).replace(/\.?0+$/, "");
  if (abs >= 1e12) return `${sign}${fmt(abs / 1e12)}T`;
  if (abs >= 1e9) return `${sign}${fmt(abs / 1e9)}B`;
  if (abs >= 1e6) return `${sign}${fmt(abs / 1e6)}M`;
  if (abs >= 1e3) return `${sign}${fmt(abs / 1e3)}K`;
  return `${sign}${Number.isInteger(abs) ? abs : fmt(abs)}`;
}

/** Short compact quantity with optional unit code for KPI cards (e.g., 12.5K BAG). */
export function formatCompactQuantity(
  qty: number | null | undefined,
  unitCode: string = ""
): string {
  return `${formatCompactNumber(qty ?? 0)} ${unitCode}`.trim();
}

/** Standard human-readable file size formatter (e.g., 512 B, 450 KB, 12.5 MB, 1.8 GB) */
export function formatFileSize(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || isNaN(bytes) || bytes <= 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), sizes.length - 1);
  const val = bytes / Math.pow(k, i);
  return `${val >= 10 || i === 0 ? Math.round(val) : val.toFixed(1)} ${sizes[i]}`;
}

/** Strip redundant embedded YYYYMMDD / YYYY-MM-DD date segments from generated bill or ref codes. */
export function formatShortBillNumber(billNumber: string | null | undefined): string {
  if (!billNumber) return "—";
  return billNumber.replace(/-(?:19|20)\d{2}-?(?:0[1-9]|1[0-2])-?(?:0[1-9]|[12]\d|3[01])(?=-|$)/g, "");
}

/** Shorten long party or payee names cleanly for compact mobile cards (keeps full value in title). */
export function formatShortName(
  name: string | null | undefined,
  maxLength: number = 18
): string {
  if (!name) return "";
  const trimmed = name.trim();
  if (trimmed.length <= maxLength) return trimmed;
  return `${trimmed.slice(0, Math.max(1, maxLength - 1)).trimEnd()}…`;
}

/** Strip internal [ASSIGNED:id1,id2,...] metadata tags from display notes or reasons. */
export function stripAssignedTag(text: string | null | undefined): string {
  if (!text) return "";
  return text.replace(/\[ASSIGNED:[^\]]*\]\s*/gi, "").trim();
}

/** Extract assigned user IDs from an internal metadata tag [ASSIGNED:id1,id2,...]. */
export function extractAssignedUserIds(text: string | null | undefined): string[] {
  if (!text) return [];
  const match = text.match(/\[ASSIGNED:([^\]]*)\]/i);
  if (!match) return [];
  return match[1].split(",").map((s) => s.trim()).filter(Boolean);
}

/** Extract "[Paid to: ...]" receiver name metadata from payment notes. */
export function extractPaidTo(text: string | null | undefined): string | null {
  if (!text) return null;
  const match = text.match(/\[Paid to:\s*([^\]]+)\]/i);
  return match ? match[1].trim() || null : null;
}

/** Remove "[Paid to: ...]" metadata tag from displayed payment notes. */
export function stripPaidToTag(text: string | null | undefined): string {
  if (!text) return "";
  return text.replace(/\[Paid to:\s*[^\]]*\]\s*/gi, "").trim();
}

/** Extract "[Trade: ...]" metadata from workforce headcount notes. */
export function extractTradeTag(text: string | null | undefined): string | null {
  if (!text) return null;
  const match = text.match(/\[Trade:\s*([^\]]+)\]/i);
  return match ? match[1].trim() || null : null;
}

/** Remove "[Trade: ...]" metadata tag from displayed workforce headcount notes. */
export function stripTradeTag(text: string | null | undefined): string {
  if (!text) return "";
  return text.replace(/\[Trade:\s*[^\]]*\]\s*/gi, "").trim();
}

