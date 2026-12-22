"use client";

import React, { useEffect, useState, useMemo } from "react";
import { useExcelTable, ExcelColumnHeader, ExcelTableToolbar, TablePagination, ExcelColumn } from "@/components/ui/ExcelTable";
import Link from "next/link";
import { useParams } from "next/navigation";
import Shell from "@/components/layout/Shell";
import { useAppSession } from "@/components/providers/AppSessionProvider";
import { formatCurrency, formatCompactINR, formatDate, formatQuantity, formatDateTime, rupeesToPaise, paiseToRupees } from "@/lib/formatters";
import {
  Building2,
  ArrowLeft,
  DollarSign,
  Receipt,
  CheckCircle2,
  AlertTriangle,
  Calendar,
  CreditCard,
  FileText,
  Clock,
  Printer,
  ShoppingCart,
  MessageSquare,
  ExternalLink,
  HardHat,
  Truck,
  Paperclip,
  History,
  Package,
  Landmark,
  ShieldAlert,
  Plus,
  RotateCcw,
  X,
  Trash2,
} from "lucide-react";
import PlaceOrderModal from "@/components/materials/PlaceOrderModal";
import AttachmentManager from "@/components/attachments/AttachmentManager";
import AuditHistoryModal from "@/components/audit/AuditHistoryModal";
import { canUser } from "@/lib/permissions";
import OrderWhatsAppButtons from "@/components/whatsapp/OrderWhatsAppButtons";

export default function PartyStatementPage() {
  const params = useParams();
  const partyId = params.id as string;

  const { refreshUser } = useAppSession();
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [statementData, setStatementData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState<any[]>([]);
  const [showPlaceOrderModal, setShowPlaceOrderModal] = useState(false);
  const [showAuditModal, setShowAuditModal] = useState(false);
  const [projects, setProjects] = useState<any[]>([]);

  // Liquidated Damages modal state
  const [showDamageModal, setShowDamageModal] = useState(false);
  const [activeTableTab, setActiveTableTab] = useState<"LEDGER" | "BILLS" | "MATERIALS" | "DAMAGES" | "PO" | "WORKERS">("LEDGER");
  const [ledgerSearch, setLedgerSearch] = useState("");
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState<"ALL" | "BILL" | "PAYMENT" | "DEDUCTION">("ALL");
  const [ledgerModeFilter, setLedgerModeFilter] = useState<string>("ALL");
  const [ledgerFromDate, setLedgerFromDate] = useState("");
  const [ledgerToDate, setLedgerToDate] = useState("");
  const [allHeadcounts, setAllHeadcounts] = useState<any[]>([]);
  const [workersLoading, setWorkersLoading] = useState(false);
  const [selectedLedgerEntry, setSelectedLedgerEntry] = useState<any | null>(null);
  const [ledgerAttachments, setLedgerAttachments] = useState<any[]>([]);
  const [ledgerAttachmentsLoading, setLedgerAttachmentsLoading] = useState(false);

  useEffect(() => {
    if (!partyId) return;
    let cancelled = false;
    setWorkersLoading(true);
    fetch("/api/workforce/headcount")
      .then((r) => r.json())
      .then((json) => {
        if (cancelled) return;
        const rows = Array.isArray(json?.data) ? json.data : Array.isArray(json?.data?.records) ? json.data.records : [];
        setAllHeadcounts(rows);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setWorkersLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [partyId]);

  const openLedgerEntryModal = async (row: any) => {
    setSelectedLedgerEntry(row);
    setLedgerAttachments([]);
    const rawId = row?.raw?.id;
    if (!rawId) return;
    const entityType = row.type === "BILL" ? "BILL" : row.type === "PAYMENT" ? "PAYMENT" : null;
    if (!entityType) return;
    setLedgerAttachmentsLoading(true);
    try {
      const res = await fetch(`/api/attachments?entityType=${entityType}&entityId=${rawId}`);
      const data = await res.json();
      if (res.ok && data?.success) {
        setLedgerAttachments(data.data?.attachments || data.data || []);
      }
    } catch {
      // ignore
    } finally {
      setLedgerAttachmentsLoading(false);
    }
  };
  const [damageAmount, setDamageAmount] = useState("");
  const [damageType, setDamageType] = useState("DELAY");
  const [damageReason, setDamageReason] = useState("");
  const [damageRef, setDamageRef] = useState("");
  const [damageDate, setDamageDate] = useState(new Date().toISOString().slice(0, 10));
  const [damageProjectId, setDamageProjectId] = useState("");
  const [damageNotes, setDamageNotes] = useState("");
  const [damageSubmitting, setDamageSubmitting] = useState(false);
  const [damageError, setDamageError] = useState<string | null>(null);

  // Waive damage modal state
  const [waiveTarget, setWaiveTarget] = useState<any | null>(null);
  const [waiveReason, setWaiveReason] = useState("");
  const [waiveSubmitting, setWaiveSubmitting] = useState(false);

  const loadStatementAndOrders = () => {
    if (!partyId) return;
    fetch(`/api/parties/${partyId}/statement`)
      .then((r) => r.json())
      .then((res) => {
        if (res.success && res.data) {
          setStatementData(res.data);
        } else {
          setStatementData(null);
        }
      })
      .catch((err) => {
        console.error("Authoritative party statement load failed:", err);
        setStatementData(null);
      })
      .finally(() => setLoading(false));

    fetch(`/api/orders?vendorPartyId=${partyId}`)
      .then((r) => r.json())
      .then((res) => {
        if (res.success && res.data) {
          setOrders(res.data);
        }
      })
      .catch((err) => {
        console.error("Failed to load vendor purchase orders:", err);
      });
  };

  useEffect(() => {
    refreshUser()
      .then((u) => {
        if (u) setCurrentUser(u);
      })
      .catch(() => {});
    loadStatementAndOrders();
    fetch("/api/projects")
      .then((r) => r.json())
      .then((res) => {
        if (res.success && res.data) setProjects(res.data);
        else if (Array.isArray(res)) setProjects(res);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partyId, refreshUser]);

  const handleDamageSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmount = parseFloat(damageAmount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      setDamageError("Please enter a valid deduction amount in ₹.");
      return;
    }
    setDamageSubmitting(true);
    setDamageError(null);
    try {
      const res = await fetch(`/api/parties/${partyId}/damages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: rupeesToPaise(parsedAmount),
          damageType,
          reason: damageReason.trim(),
          referenceNumber: damageRef.trim() || undefined,
          deductionDate: damageDate || undefined,
          projectId: damageProjectId || undefined,
          notes: damageNotes.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setDamageError(data.error?.message || "Failed to record liquidated damage deduction.");
        return;
      }
      setShowDamageModal(false);
      loadStatementAndOrders();
    } catch (err: any) {
      setDamageError(err.message || "Network error. Please try again.");
    } finally {
      setDamageSubmitting(false);
    }
  };

  const handleWaiveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!waiveTarget) return;
    if (!waiveReason.trim()) return;
    setWaiveSubmitting(true);
    try {
      const res = await fetch(`/api/parties/damages/${waiveTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ waiveReason: waiveReason.trim() }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setWaiveTarget(null);
        setWaiveReason("");
        loadStatementAndOrders();
      }
    } catch {
      // ignore
    } finally {
      setWaiveSubmitting(false);
    }
  };

  const bills = useMemo(() => statementData?.bills || [], [statementData]);
  const payments = useMemo(() => statementData?.payments || [], [statementData]);

  const materialSummaries = useMemo(() => {
    const map: Record<string, { description: string; qty: number; spend: number }> = {};
    bills.forEach((b: any) => {
      (b.lines || []).forEach((line: any) => {
        const key = line.materialId || line.description || "General Supply";
        if (!map[key]) {
          map[key] = {
            description: line.description || "General Material Supply",
            qty: 0,
            spend: 0,
          };
        }
        map[key].qty += line.quantity || 0;
        map[key].spend += line.lineTotal || 0;
      });
    });
    return Object.values(map);
  }, [bills]);

  const materialSummaryColumns: ExcelColumn<any>[] = useMemo(
    () => [
      { key: "description", label: "Material / Item Description", accessor: (m) => m.description, type: "text" },
      { key: "qty", label: "Cumulative Quantity", accessor: (m) => Number(m.qty) || 0, type: "number", align: "right" },
      { key: "spend", label: "Total Spend", accessor: (m) => (Number(m.spend) || 0) / 100, type: "currency", align: "right" },
    ],
    []
  );

  const excelMaterialSummaries = useExcelTable({
    data: materialSummaries,
    columns: materialSummaryColumns,
  });

  const billColumns: ExcelColumn<any>[] = useMemo(
    () => [
      { key: "billNumber", label: "Bill #", accessor: (b) => b.billNumber, type: "text" },
      { key: "billDate", label: "Bill Date", accessor: (b) => formatDate(b.billDate), type: "date" },
      { key: "dueDate", label: "Due Date", accessor: (b) => b.dueDate ? formatDate(b.dueDate) : "—", type: "date" },
      { key: "totalAmount", label: "Bill Total", accessor: (b) => (Number(b.totalAmount) || 0) / 100, type: "currency", align: "right" },
      { key: "paidAmount", label: "Amount Paid", accessor: (b) => (Number(b.paidAmount) || 0) / 100, type: "currency", align: "right" },
      { key: "outstandingAmount", label: "Pending Balance", accessor: (b) => (Number(b.outstandingAmount) || 0) / 100, type: "currency", align: "right" },
      { key: "status", label: "Status", accessor: (b) => b.outstandingAmount === 0 ? "PAID" : "PENDING", type: "text", align: "center" },
    ],
    []
  );

  const excelBills = useExcelTable({
    data: bills,
    columns: billColumns,
  });

  const paymentColumns: ExcelColumn<any>[] = useMemo(
    () => [
      { key: "paymentDate", label: "Payment Date", accessor: (p) => formatDate(p.paymentDate), type: "date" },
      { key: "methodRef", label: "Method / UTR #", accessor: (p) => `${p.method} ${p.referenceNumber || ""}`, type: "text" },
      { key: "payingAccount", label: "Paying Account", accessor: (p) => p.payingAccount || "Primary Operating A/C", type: "text" },
      { key: "allocatedTo", label: "Allocated To Bill", accessor: (p) => (p.allocations && p.allocations.length > 0) ? p.allocations.map((a: any) => `Bill #${a.bill?.billNumber || a.billId}`).join(", ") : "Unallocated", type: "text" },
      { key: "amount", label: "Payment Amount", accessor: (p) => (Number(p.amount) || 0) / 100, type: "currency", align: "right" },
      { key: "status", label: "Status", accessor: (p) => p.status, type: "text", align: "center" },
    ],
    []
  );

  const excelPayments = useExcelTable({
    data: payments,
    columns: paymentColumns,
  });

  const liquidatedDamages = useMemo(() => statementData?.liquidatedDamages || [], [statementData]);
  const totalDamagesDeducted = statementData?.totalDamagesDeducted || 0;

  const damageColumns: ExcelColumn<any>[] = useMemo(
    () => [
      { key: "deductionDate", label: "Date", accessor: (d) => formatDate(d.deductionDate), type: "date" },
      { key: "referenceNumber", label: "Notice / Ref #", accessor: (d) => d.referenceNumber || "—", type: "text" },
      { key: "project", label: "Project / Site", accessor: (d) => d.project?.name || "General / Head Office", type: "text" },
      { key: "damageType", label: "Category", accessor: (d) => d.damageType || "DELAY", type: "text" },
      { key: "reason", label: "Damage Assessment / Reason", accessor: (d) => d.reason, type: "text" },
      { key: "amount", label: "Deducted Amount", accessor: (d) => (Number(d.amount) || 0) / 100, type: "currency", align: "right" },
      { key: "status", label: "Status", accessor: (d) => d.status, type: "text", align: "center" },
    ],
    []
  );

  const excelDamages = useExcelTable({
    data: liquidatedDamages,
    columns: damageColumns,
  });

  const orderColumns: ExcelColumn<any>[] = useMemo(
    () => [
      { key: "orderNumber", label: "PO Number", accessor: (po) => po.orderNumber, type: "text" },
      { key: "createdAt", label: "Date Placed", accessor: (po) => formatDateTime(po.createdAt), type: "date" },
      { key: "material", label: "Material Item", accessor: (po) => po.material?.name || "Material", type: "text" },
      { key: "quantity", label: "Quantity", accessor: (po) => Number(po.quantity) || 0, type: "number", align: "right" },
      { key: "totalAmount", label: "Estimated Total", accessor: (po) => (Number(po.totalAmount) || 0) / 100, type: "currency", align: "right" },
      { key: "expectedDate", label: "Expected Date", accessor: (po) => po.expectedDeliveryDate ? formatDate(po.expectedDeliveryDate) : "—", type: "date" },
      { key: "status", label: "Status", accessor: (po) => po.status, type: "text" },
    ],
    []
  );

  const excelOrders = useExcelTable({
    data: orders,
    columns: orderColumns,
  });

  if (loading) {
    return (
      <Shell>
        <div className="space-y-4">
          <div className="h-8 w-48 bg-slate-200 rounded animate-pulse" />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="h-24 bg-slate-200 rounded-xl animate-pulse" />
            ))}
          </div>
          <div className="h-64 bg-slate-200 rounded-xl animate-pulse" />
        </div>
        {/* Ledger Entry Details & Attachments Modal */}
      {selectedLedgerEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${
                      selectedLedgerEntry.type === "BILL"
                        ? "bg-amber-100 text-amber-800"
                        : selectedLedgerEntry.type === "PAYMENT"
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-rose-100 text-rose-800"
                    }`}
                  >
                    {selectedLedgerEntry.type}
                  </span>
                  {selectedLedgerEntry.method && (
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-800 uppercase">
                      {selectedLedgerEntry.method}
                    </span>
                  )}
                </div>
                <h3 className="text-sm font-black text-slate-900 mt-1 truncate">
                  {selectedLedgerEntry.particulars}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLedgerEntry(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg transition"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                <div>
                  <div className="text-[10px] text-slate-400 uppercase font-bold">Date</div>
                  <div className="font-mono font-bold text-slate-800 mt-0.5">
                    {formatDate(selectedLedgerEntry.date)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400 uppercase font-bold">
                    {selectedLedgerEntry.credit > 0 ? "Credit (Billed)" : "Debit (Paid)"}
                  </div>
                  <div
                    className={`font-mono font-black mt-0.5 ${
                      selectedLedgerEntry.credit > 0 ? "text-slate-900" : "text-emerald-700"
                    }`}
                  >
                    {formatCurrency(selectedLedgerEntry.credit > 0 ? selectedLedgerEntry.credit : selectedLedgerEntry.debit)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400 uppercase font-bold">Running Balance</div>
                  <div className="font-mono font-black text-slate-900 mt-0.5">
                    {formatCurrency(Math.abs(selectedLedgerEntry.balance))}{" "}
                    {selectedLedgerEntry.balance > 0 ? "Cr" : selectedLedgerEntry.balance < 0 ? "Dr" : ""}
                  </div>
                </div>
              </div>

              {/* Extra Details */}
              <div className="space-y-2">
                {selectedLedgerEntry.raw?.project?.name && (
                  <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                    <span className="text-slate-500 font-semibold">Site / Project</span>
                    <span className="font-bold text-slate-800">{selectedLedgerEntry.raw.project.name}</span>
                  </div>
                )}
                {selectedLedgerEntry.raw?.payingAccount && (
                  <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                    <span className="text-slate-500 font-semibold">Paying Account</span>
                    <span className="font-bold text-slate-800">{selectedLedgerEntry.raw.payingAccount}</span>
                  </div>
                )}
                {selectedLedgerEntry.raw?.referenceNumber && (
                  <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                    <span className="text-slate-500 font-semibold">Reference / UTR #</span>
                    <span className="font-mono font-bold text-slate-800">{selectedLedgerEntry.raw.referenceNumber}</span>
                  </div>
                )}
                {selectedLedgerEntry.raw?.status && (
                  <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                    <span className="text-slate-500 font-semibold">Status</span>
                    <span className="font-bold text-slate-800 uppercase">{selectedLedgerEntry.raw.status}</span>
                  </div>
                )}
                {(selectedLedgerEntry.raw?.notes || selectedLedgerEntry.raw?.reason || selectedLedgerEntry.subtext) && (
                  <div className="py-1.5">
                    <div className="text-slate-500 font-semibold mb-1">Notes / Purpose</div>
                    <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-2.5 text-slate-700 whitespace-pre-wrap">
                      {selectedLedgerEntry.raw?.notes || selectedLedgerEntry.raw?.reason || selectedLedgerEntry.subtext}
                    </div>
                  </div>
                )}
              </div>

              {/* Uploaded Images / Attachments */}
              <div>
                <div className="text-[11px] font-bold text-slate-700 uppercase mb-2">
                  Uploaded Images &amp; Attachments
                </div>
                {ledgerAttachmentsLoading ? (
                  <div className="py-6 text-center text-slate-400">Loading attachments...</div>
                ) : ledgerAttachments.length === 0 ? (
                  <div className="py-4 text-center text-slate-400 bg-slate-50 rounded-xl border border-slate-200/70">
                    No images or attachments uploaded for this entry.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {ledgerAttachments.map((att: any) => {
                      const fileUrl = att.fileId?.startsWith("/api/") ? att.fileId : `/api/uploads/${att.fileId}`;
                      const isImage = att.mimeType?.startsWith("image/");
                      return (
                        <a
                          key={att.id}
                          href={fileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="group block rounded-xl border border-slate-200 overflow-hidden bg-slate-50 hover:border-amber-400 transition"
                        >
                          {isImage ? (
                            <img
                              src={fileUrl}
                              alt={att.fileName || "Attachment"}
                              className="w-full h-28 object-cover group-hover:scale-105 transition-transform"
                            />
                          ) : (
                            <div className="w-full h-28 flex flex-col items-center justify-center p-2 text-center text-slate-600">
                              <FileText className="w-6 h-6 text-amber-600 mb-1" />
                              <span className="text-[10px] font-semibold truncate w-full">{att.fileName}</span>
                            </div>
                          )}
                          <div className="px-2 py-1 text-[10px] font-medium text-slate-600 truncate border-t border-slate-200 bg-white">
                            {att.fileName || "View File"}
                          </div>
                        </a>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </Shell>
    );
  }

  if (!statementData) {
    return (
      <Shell>
        <div className="text-center py-12">
          <div className="text-base font-bold text-slate-700">Vendor / Contractor not found</div>
          <Link href="/parties" className="text-xs text-amber-600 font-semibold hover:underline mt-2 inline-block">
            ← Back to Directory
          </Link>
        </div>
        {/* Ledger Entry Details & Attachments Modal */}
      {selectedLedgerEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${
                      selectedLedgerEntry.type === "BILL"
                        ? "bg-amber-100 text-amber-800"
                        : selectedLedgerEntry.type === "PAYMENT"
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-rose-100 text-rose-800"
                    }`}
                  >
                    {selectedLedgerEntry.type}
                  </span>
                  {selectedLedgerEntry.method && (
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-800 uppercase">
                      {selectedLedgerEntry.method}
                    </span>
                  )}
                </div>
                <h3 className="text-sm font-black text-slate-900 mt-1 truncate">
                  {selectedLedgerEntry.particulars}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLedgerEntry(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg transition"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                <div>
                  <div className="text-[10px] text-slate-400 uppercase font-bold">Date</div>
                  <div className="font-mono font-bold text-slate-800 mt-0.5">
                    {formatDate(selectedLedgerEntry.date)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400 uppercase font-bold">
                    {selectedLedgerEntry.credit > 0 ? "Credit (Billed)" : "Debit (Paid)"}
                  </div>
                  <div
                    className={`font-mono font-black mt-0.5 ${
                      selectedLedgerEntry.credit > 0 ? "text-slate-900" : "text-emerald-700"
                    }`}
                  >
                    {formatCurrency(selectedLedgerEntry.credit > 0 ? selectedLedgerEntry.credit : selectedLedgerEntry.debit)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400 uppercase font-bold">Running Balance</div>
                  <div className="font-mono font-black text-slate-900 mt-0.5">
                    {formatCurrency(Math.abs(selectedLedgerEntry.balance))}{" "}
                    {selectedLedgerEntry.balance > 0 ? "Cr" : selectedLedgerEntry.balance < 0 ? "Dr" : ""}
                  </div>
                </div>
              </div>

              {/* Extra Details */}
              <div className="space-y-2">
                {selectedLedgerEntry.raw?.project?.name && (
                  <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                    <span className="text-slate-500 font-semibold">Site / Project</span>
                    <span className="font-bold text-slate-800">{selectedLedgerEntry.raw.project.name}</span>
                  </div>
                )}
                {selectedLedgerEntry.raw?.payingAccount && (
                  <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                    <span className="text-slate-500 font-semibold">Paying Account</span>
                    <span className="font-bold text-slate-800">{selectedLedgerEntry.raw.payingAccount}</span>
                  </div>
                )}
                {selectedLedgerEntry.raw?.referenceNumber && (
                  <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                    <span className="text-slate-500 font-semibold">Reference / UTR #</span>
                    <span className="font-mono font-bold text-slate-800">{selectedLedgerEntry.raw.referenceNumber}</span>
                  </div>
                )}
                {selectedLedgerEntry.raw?.status && (
                  <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                    <span className="text-slate-500 font-semibold">Status</span>
                    <span className="font-bold text-slate-800 uppercase">{selectedLedgerEntry.raw.status}</span>
                  </div>
                )}
                {(selectedLedgerEntry.raw?.notes || selectedLedgerEntry.raw?.reason || selectedLedgerEntry.subtext) && (
                  <div className="py-1.5">
                    <div className="text-slate-500 font-semibold mb-1">Notes / Purpose</div>
                    <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-2.5 text-slate-700 whitespace-pre-wrap">
                      {selectedLedgerEntry.raw?.notes || selectedLedgerEntry.raw?.reason || selectedLedgerEntry.subtext}
                    </div>
                  </div>
                )}
              </div>

              {/* Uploaded Images / Attachments */}
              <div>
                <div className="text-[11px] font-bold text-slate-700 uppercase mb-2">
                  Uploaded Images &amp; Attachments
                </div>
                {ledgerAttachmentsLoading ? (
                  <div className="py-6 text-center text-slate-400">Loading attachments...</div>
                ) : ledgerAttachments.length === 0 ? (
                  <div className="py-4 text-center text-slate-400 bg-slate-50 rounded-xl border border-slate-200/70">
                    No images or attachments uploaded for this entry.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {ledgerAttachments.map((att: any) => {
                      const fileUrl = att.fileId?.startsWith("/api/") ? att.fileId : `/api/uploads/${att.fileId}`;
                      const isImage = att.mimeType?.startsWith("image/");
                      return (
                        <a
                          key={att.id}
                          href={fileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="group block rounded-xl border border-slate-200 overflow-hidden bg-slate-50 hover:border-amber-400 transition"
                        >
                          {isImage ? (
                            <img
                              src={fileUrl}
                              alt={att.fileName || "Attachment"}
                              className="w-full h-28 object-cover group-hover:scale-105 transition-transform"
                            />
                          ) : (
                            <div className="w-full h-28 flex flex-col items-center justify-center p-2 text-center text-slate-600">
                              <FileText className="w-6 h-6 text-amber-600 mb-1" />
                              <span className="text-[10px] font-semibold truncate w-full">{att.fileName}</span>
                            </div>
                          )}
                          <div className="px-2 py-1 text-[10px] font-medium text-slate-600 truncate border-t border-slate-200 bg-white">
                            {att.fileName || "View File"}
                          </div>
                        </a>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </Shell>
    );
  }

  const { party, totalBilled, totalPaid, outstandingBalance } = statementData;
  const isContractor = party.partyType === "CONTRACTOR" || party.partyType === "BOTH";
  const isVendor = party.partyType === "VENDOR" || party.partyType === "BOTH";
  const contractorWorkers = allHeadcounts.filter(
    (r: any) =>
      r.contractorId === party.id ||
      (party.name && r.contractorName && r.contractorName.trim().toLowerCase() === party.name.trim().toLowerCase())
  );

  // Contractor contract progress
  const contractVal = party.contractValue || 0;
  const billedPct = contractVal > 0 ? Math.min(100, Math.round((totalBilled / contractVal) * 100)) : 0;
  const paidPct = contractVal > 0 ? Math.min(100, Math.round((totalPaid / contractVal) * 100)) : 0;
  const remainingContract = Math.max(0, contractVal - totalBilled);

  const canReadFinance = canUser(currentUser, "finance:read");
  const canWriteFinance = canUser(currentUser, "finance:write");
  const canPlaceOrder =
    canUser(currentUser, "inventory:receipt") ||
    canUser(currentUser, "inventory:adjust") ||
    canUser(currentUser, "projects:write") ||
    ["SUPER_ADMIN", "ORG_ADMIN", "PROJECT_MANAGER", "SITE_SUPERVISOR", "STOREKEEPER"].includes(currentUser?.role);

  return (
    <Shell>
      <div className="space-y-6">
        {/* Header & Breadcrumb */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <Link
              href="/parties"
              className="mt-0.5 p-2 bg-white border border-slate-200 rounded-xl text-slate-600 hover:text-slate-900 shadow-2xs shrink-0 print:hidden"
              aria-label="Back to Vendors and Contractors"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] text-slate-500 font-semibold uppercase tracking-wider">
                {isContractor ? "Subcontractor Contract & Statement" : "Material Supplier Financial Statement"}
              </div>
              <h1 className="font-display text-xl sm:text-[26px] font-extrabold text-slate-900 tracking-tight leading-snug mt-0.5">
                {party.name}
              </h1>
              <div className="flex flex-wrap items-center gap-2 mt-1.5">
                <span
                  className={`font-mono text-[11px] px-2.5 py-0.5 rounded-md font-bold ring-1 ${
                    isContractor
                      ? "bg-amber-50 text-amber-800 ring-amber-200"
                      : "bg-slate-100 text-slate-700 ring-slate-200"
                  }`}
                >
                  {party.partyType}
                </span>
                {party.taxIdentifier && (
                  <span className="text-xs font-mono text-slate-500 font-medium">
                    GSTIN: {party.taxIdentifier}
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 print:hidden w-full sm:w-auto shrink-0">
            {canWriteFinance && (
              <button
                onClick={() => {
                  setDamageAmount("");
                  setDamageReason("");
                  setDamageRef(`LD-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`);
                  setDamageDate(new Date().toISOString().slice(0, 10));
                  setDamageProjectId("");
                  setDamageNotes("");
                  setDamageError(null);
                  setShowDamageModal(true);
                }}
                className="flex-1 sm:flex-initial justify-center flex items-center gap-1.5 px-3 py-2 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 font-bold rounded-xl text-xs shadow-sm transition whitespace-nowrap cursor-pointer"
                title="Deduct Liquidated Damages for delays or site damages"
              >
                <ShieldAlert className="w-4 h-4 text-rose-600" />
                <span>Deduct Liquidated Damages</span>
              </button>
            )}
            {isVendor && canPlaceOrder && (
              <button
                onClick={() => setShowPlaceOrderModal(true)}
                className="flex-1 sm:flex-initial justify-center flex items-center gap-1.5 px-3.5 py-2 bg-gradient-brand hover:brightness-105 text-slate-950 font-bold rounded-xl text-xs shadow-sm transition cursor-pointer whitespace-nowrap"
              >
                <ShoppingCart className="w-4 h-4" />
                <span>New Purchase Order</span>
              </button>
            )}
            <button
              onClick={() => setShowAuditModal(true)}
              className="flex-1 sm:flex-initial justify-center flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-bold rounded-xl text-xs shadow-sm transition whitespace-nowrap"
              title="Change History"
            >
              <History className="w-4 h-4 text-amber-600" />
              <span>Change History</span>
            </button>
            {canReadFinance && (
              <Link
                href={`/exports?partyId=${party.id}`}
                className="flex-1 sm:flex-initial justify-center flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-bold rounded-xl text-xs shadow-sm transition whitespace-nowrap"
                title="Download Tally XML and GST / Bank spreadsheets for this party"
              >
                <Landmark className="w-4 h-4 text-emerald-600" />
                <span>Export Tally & GST</span>
              </Link>
            )}
            <button
              onClick={() => window.print()}
              className="flex-1 sm:flex-initial justify-center flex items-center gap-2 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold shadow-sm transition whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              <span>Print / PDF</span>
            </button>
          </div>
        </div>

        {/* Contractor Contract Summary (if Contractor) */}
        {canReadFinance && isContractor && contractVal > 0 && (
          <div className="bg-gradient-to-br from-slate-900 via-slate-900 to-slate-800 border border-slate-800 rounded-2xl p-4 sm:p-5 text-white shadow-sm">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-700/70">
              <div>
                <div className="text-[11px] text-amber-400 uppercase tracking-wider font-bold flex items-center gap-1.5">
                  <HardHat className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Subcontractor Contract Milestone Tracking</span>
                </div>
                <div className="font-display text-lg sm:text-xl font-extrabold mt-1 tabular-nums text-white" title={formatCurrency(contractVal)}>
                  Contract Value: {formatCompactINR(contractVal)}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4 sm:flex sm:items-center sm:gap-6 text-sm">
                <div>
                  <div className="text-xs text-slate-400">Remaining Contract Balance</div>
                  <div className="font-display text-lg sm:text-xl font-extrabold text-amber-400 tabular-nums mt-0.5" title={formatCurrency(remainingContract)}>
                    {formatCompactINR(remainingContract)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Work Billed %</div>
                  <div className="font-display text-lg sm:text-xl font-extrabold text-white tabular-nums mt-0.5">{billedPct}%</div>
                </div>
              </div>
            </div>

            {/* Progress Bars */}
            <div className="pt-3 space-y-2">
              <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-300">
                <span className="tabular-nums" title={formatCurrency(totalBilled)}>
                  Progress Billed: <strong className="text-white">{formatCompactINR(totalBilled)}</strong> ({billedPct}%)
                </span>
                <span className="tabular-nums whitespace-nowrap" title={formatCurrency(totalPaid)}>
                  Total Paid: <strong className="text-emerald-400">{formatCompactINR(totalPaid)}</strong> ({paidPct}%)
                </span>
              </div>
              <div className="w-full h-2.5 bg-slate-800 border border-slate-700/60 rounded-full overflow-hidden flex">
                <div
                  style={{ width: `${paidPct}%` }}
                  className="bg-emerald-400 h-full rounded-l-full"
                  title={`Paid: ${paidPct}%`}
                />
                <div
                  style={{ width: `${Math.max(0, billedPct - paidPct)}%` }}
                  className="bg-amber-400 h-full"
                  title={`Billed Unpaid: ${billedPct - paidPct}%`}
                />
              </div>
            </div>
          </div>
        )}

        {/* Financial Summary Cards */}
        {canReadFinance ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              {isContractor ? "Cumulative Work Certified / Billed" : "Total Billed (Liability)"}
            </span>
            <div className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 mt-1 tabular-nums tracking-tight leading-tight truncate">
              <span title={formatCurrency(totalBilled)}>{formatCompactINR(totalBilled)}</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Sum of all posted bills ({bills.length} bills)
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Total Paid
            </span>
            <div className="font-display text-xl sm:text-2xl font-extrabold text-emerald-600 mt-1 tabular-nums tracking-tight leading-tight truncate">
              <span title={formatCurrency(totalPaid)}>{formatCompactINR(totalPaid)}</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Payments released ({payments.length} payments)
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-rose-200 shadow-sm bg-gradient-to-br from-rose-50/60 to-white">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-rose-800 uppercase tracking-wider">
                Damages Deducted
              </span>
              {canWriteFinance && (
                <button
                  onClick={() => {
                    setDamageAmount("");
                    setDamageReason("");
                    setDamageRef(`LD-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`);
                    setDamageDate(new Date().toISOString().slice(0, 10));
                    setDamageProjectId("");
                    setDamageNotes("");
                    setDamageError(null);
                    setShowDamageModal(true);
                  }}
                  className="text-[10px] font-bold text-rose-700 bg-rose-100 hover:bg-rose-200 px-2 py-0.5 rounded-md transition cursor-pointer"
                >
                  + Deduct
                </button>
              )}
            </div>
            <div className="font-display text-xl sm:text-2xl font-extrabold text-rose-600 mt-1 tabular-nums tracking-tight leading-tight truncate">
              <span title={formatCurrency(totalDamagesDeducted)}>{formatCompactINR(totalDamagesDeducted)}</span>
            </div>
            <div className="text-[11px] text-rose-700 font-medium mt-1">
              {liquidatedDamages.filter((d: any) => d.status === "APPLIED").length} applied deduction(s)
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-amber-200 shadow-sm bg-gradient-to-br from-amber-50/50 to-white">
            <span className="text-xs font-semibold text-amber-800 uppercase tracking-wider">
              Net Unpaid Balance
            </span>
            <div className="font-display text-xl sm:text-2xl font-extrabold text-amber-600 mt-1 tabular-nums tracking-tight leading-tight truncate">
              <span title={formatCurrency(outstandingBalance)}>{formatCompactINR(outstandingBalance)}</span>
            </div>
            <div className="text-[11px] text-amber-700 font-medium mt-1">
              Net balance = Billed − Paid − Damages
            </div>
          </div>
        </div>
        ) : (
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-xs text-slate-600 flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-slate-400 shrink-0" />
            <span>Financial figures, invoices, and payment records for this vendor/contractor are restricted to Finance and Admin accounts.</span>
          </div>
        )}

        {/* Table Navigation Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 border-b border-slate-200">
          {canReadFinance && (
            <button
              type="button"
              onClick={() => setActiveTableTab("LEDGER")}
              className={`px-3.5 py-2 rounded-t-xl text-xs font-bold whitespace-nowrap transition cursor-pointer border-b-2 ${
                activeTableTab === "LEDGER"
                  ? "border-amber-500 text-slate-900 bg-white"
                  : "border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-100/70"
              }`}
            >
              {isVendor ? "Vendor" : "Contractor"} Ledger
            </button>
          )}
          {canReadFinance && (
            <button
              type="button"
              onClick={() => setActiveTableTab("BILLS")}
              className={`px-3.5 py-2 rounded-t-xl text-xs font-bold whitespace-nowrap transition cursor-pointer border-b-2 ${
                activeTableTab === "BILLS"
                  ? "border-amber-500 text-slate-900 bg-white"
                  : "border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-100/70"
              }`}
            >
              Posted Bills ({bills.length})
            </button>
          )}
          {materialSummaries.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveTableTab("MATERIALS")}
              className={`px-3.5 py-2 rounded-t-xl text-xs font-bold whitespace-nowrap transition cursor-pointer border-b-2 ${
                activeTableTab === "MATERIALS"
                  ? "border-amber-500 text-slate-900 bg-white"
                  : "border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-100/70"
              }`}
            >
              Materials ({materialSummaries.length})
            </button>
          )}
          {canReadFinance && (
            <button
              type="button"
              onClick={() => setActiveTableTab("DAMAGES")}
              className={`px-3.5 py-2 rounded-t-xl text-xs font-bold whitespace-nowrap transition cursor-pointer border-b-2 ${
                activeTableTab === "DAMAGES"
                  ? "border-amber-500 text-slate-900 bg-white"
                  : "border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-100/70"
              }`}
            >
              Damages ({(excelDamages?.totalRecords ?? 0)})
            </button>
          )}
          {!isVendor && (
            <button
              type="button"
              onClick={() => setActiveTableTab("WORKERS")}
              className={`px-3.5 py-2 rounded-t-xl text-xs font-bold whitespace-nowrap transition cursor-pointer border-b-2 ${
                activeTableTab === "WORKERS"
                  ? "border-amber-500 text-slate-900 bg-white"
                  : "border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-100/70"
              }`}
            >
              Workers Entry ({contractorWorkers.length})
            </button>
          )}
          {isVendor && (
            <button
              type="button"
              onClick={() => setActiveTableTab("PO")}
              className={`px-3.5 py-2 rounded-t-xl text-xs font-bold whitespace-nowrap transition cursor-pointer border-b-2 ${
                activeTableTab === "PO"
                  ? "border-amber-500 text-slate-900 bg-white"
                  : "border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-100/70"
              }`}
            >
              Purchase Orders
            </button>
          )}
        </div>

        {/* Material-wise Purchase Breakdown for Vendors */}
        {activeTableTab === "MATERIALS" && materialSummaries.length > 0 && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
              <h2 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <Package className="w-4 h-4 text-amber-600" />
                <span>Material Supply & Item-wise Breakdown</span>
              </h2>
              <span className="text-xs font-mono font-bold bg-slate-200 text-slate-700 px-2 py-0.5 rounded">
                {materialSummaries.length} Items
              </span>
            </div>
            <ExcelTableToolbar
              table={excelMaterialSummaries}
              columns={materialSummaryColumns}
              tableName="materials"
              showSearch={true}
              showExport={true}
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-900 text-slate-200 text-xs uppercase tracking-wider font-semibold">
                  <tr>
                    {materialSummaryColumns.map((col) => (
                      <ExcelColumnHeader
                        key={col.key}
                        column={col}
                        table={excelMaterialSummaries}
                        theme="darkHeader"
                      />
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {excelMaterialSummaries.paginatedData.map((m, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 font-bold text-slate-900">{m.description}</td>
                      <td className="py-3 px-4 text-right font-medium text-slate-700">
                        {m.qty > 0 ? m.qty.toLocaleString() : "—"}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-slate-900 tabular-nums">
                        {formatCurrency(m.spend)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <TablePagination
              currentPage={excelMaterialSummaries.currentPage}
              totalPages={excelMaterialSummaries.totalPages}
              totalItems={excelMaterialSummaries.filteredCount}
              totalUnfiltered={excelMaterialSummaries.totalRecords}
              pageSize={excelMaterialSummaries.pageSize}
              startItem={excelMaterialSummaries.startItem}
              endItem={excelMaterialSummaries.endItem}
              onPageChange={excelMaterialSummaries.setCurrentPage}
              itemLabel="material items"
            />
          </div>
        )}

        {/* Posted Bills Table */}
        {activeTableTab === "BILLS" && canReadFinance && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
            <h2 className="font-bold text-slate-900 text-sm flex items-center gap-2">
              <Receipt className="w-4 h-4 text-blue-600" />
              <span>Posted Invoices & Work Bills</span>
            </h2>
            <span className="text-xs font-mono font-bold bg-slate-200 text-slate-700 px-2 py-0.5 rounded">
              {bills.length} Bills
            </span>
          </div>

          {bills.length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-xs">
              No bills posted for this party yet.
            </div>
          ) : (
            <>
              <ExcelTableToolbar
                table={excelBills}
                columns={billColumns}
                tableName="bills"
                showSearch={true}
                showExport={true}
              />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-900 text-slate-200 text-xs uppercase tracking-wider font-semibold">
                  <tr>
                    {billColumns.map((col) => (
                      <ExcelColumnHeader
                        key={col.key}
                        column={col}
                        table={excelBills}
                        theme="darkHeader"
                      />
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {excelBills.paginatedData.map((b: any) => (
                    <tr key={b.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-slate-900">
                        {b.billNumber}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        {formatDate(b.billDate)}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500">
                        {b.dueDate ? formatDate(b.dueDate) : "—"}
                      </td>
                      <td className="py-3 px-4 text-right font-medium text-slate-900 tabular-nums">
                        {formatCurrency(b.totalAmount)}
                      </td>
                      <td className="py-3 px-4 text-right font-medium text-emerald-600 tabular-nums">
                        {formatCurrency(b.paidAmount)}
                      </td>
                      <td className="py-3 px-4 text-right font-black tabular-nums">
                        <span className={b.outstandingAmount > 0 ? "text-amber-600" : "text-slate-400"}>
                          {formatCurrency(b.outstandingAmount)}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center">
                        {b.outstandingAmount === 0 ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                            SETTLED
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                            PENDING
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <TablePagination
              currentPage={excelBills.currentPage}
              totalPages={excelBills.totalPages}
              totalItems={excelBills.filteredCount}
              totalUnfiltered={excelBills.totalRecords}
              pageSize={excelBills.pageSize}
              startItem={excelBills.startItem}
              endItem={excelBills.endItem}
              onPageChange={excelBills.setCurrentPage}
              itemLabel="bills"
            />
            </>
          )}
        </div>
        )}

        {/* Liquidated Damages Deductions Register Table */}
        {activeTableTab === "DAMAGES" && canReadFinance && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center font-bold">
                  <ShieldAlert className="w-4 h-4 text-rose-600" />
                </div>
                <div>
                  <h2 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                    <span>Liquidated Damages &amp; Deductions Register</span>
                    <span className="text-xs font-mono font-bold bg-rose-100 text-rose-800 px-2 py-0.5 rounded">
                      {liquidatedDamages.length} Records
                    </span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {party.liquidatedDamagesTerms
                      ? `Contract Clause: ${party.liquidatedDamagesTerms}${party.liquidatedDamagesPercent ? ` (Max Cap: ${party.liquidatedDamagesPercent}%)` : ""}`
                      : "Deduct money for contractual milestone delays, defective works, or damaged materials."}
                  </p>
                </div>
              </div>
              {canWriteFinance && (
                <button
                  onClick={() => {
                    setDamageAmount("");
                    setDamageReason("");
                    setDamageRef(`LD-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`);
                    setDamageDate(new Date().toISOString().slice(0, 10));
                    setDamageProjectId("");
                    setDamageNotes("");
                    setDamageError(null);
                    setShowDamageModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-lg text-xs shadow-xs transition cursor-pointer self-start sm:self-auto"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Deduct Damages</span>
                </button>
              )}
            </div>

            {liquidatedDamages.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-xs">
                No liquidated damages or penalty deductions recorded for this party yet.
                {canWriteFinance && (
                  <div className="mt-2">
                    <button
                      onClick={() => {
                        setDamageAmount("");
                        setDamageReason("");
                        setDamageRef(`LD-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`);
                        setDamageDate(new Date().toISOString().slice(0, 10));
                        setDamageProjectId("");
                        setDamageNotes("");
                        setDamageError(null);
                        setShowDamageModal(true);
                      }}
                      className="text-xs text-rose-600 font-semibold hover:underline"
                    >
                      + Deduct money for damages or delay penalties
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <ExcelTableToolbar
                  table={excelDamages}
                  columns={damageColumns}
                  tableName="liquidated damages"
                  showSearch={true}
                  showExport={true}
                />
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-900 text-slate-200 text-xs uppercase tracking-wider font-semibold">
                      <tr>
                        {damageColumns.map((col) => (
                          <ExcelColumnHeader
                            key={col.key}
                            column={col}
                            table={excelDamages}
                            theme="darkHeader"
                          />
                        ))}
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {excelDamages.paginatedData.map((d: any) => (
                        <tr key={d.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 px-4 text-xs font-mono text-slate-600">
                            {formatDate(d.deductionDate)}
                          </td>
                          <td className="py-3 px-4 text-xs font-mono font-bold text-slate-900">
                            {d.referenceNumber || "—"}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-700">
                            {d.project?.name || "General / Head Office"}
                          </td>
                          <td className="py-3 px-4 text-xs">
                            <span className="font-semibold text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200/60">
                              {d.damageType === "DELAY"
                                ? "Timeline Delay"
                                : d.damageType === "DEFECT"
                                ? "Quality Defect"
                                : d.damageType === "BREAKAGE"
                                ? "Site Breakage"
                                : d.damageType === "SAFETY"
                                ? "Safety Breach"
                                : d.damageType === "BREACH"
                                ? "Contract Breach"
                                : "Damages"}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-800">
                            <div className="font-medium text-slate-900">{d.reason}</div>
                            {d.notes && <div className="text-[11px] text-slate-500 mt-0.5">{d.notes}</div>}
                            {d.waiveReason && (
                              <div className="text-[11px] text-amber-700 font-medium mt-0.5 italic">
                                Waived: {d.waiveReason}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-black text-rose-600 tabular-nums">
                            −{formatCurrency(d.amount)}
                          </td>
                          <td className="py-3 px-4 text-center">
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${
                                d.status === "APPLIED"
                                  ? "bg-rose-100 text-rose-800"
                                  : "bg-slate-100 text-slate-600 line-through"
                              }`}
                            >
                              {d.status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {canWriteFinance && d.status === "APPLIED" && (
                              <button
                                onClick={() => {
                                  setWaiveTarget(d);
                                  setWaiveReason("");
                                }}
                                className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 transition"
                                title="Waive or reverse this damage deduction"
                              >
                                <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                                <span>Waive</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <TablePagination
                  currentPage={excelDamages.currentPage}
                  totalPages={excelDamages.totalPages}
                  totalItems={excelDamages.filteredCount}
                  totalUnfiltered={excelDamages.totalRecords}
                  pageSize={excelDamages.pageSize}
                  startItem={excelDamages.startItem}
                  endItem={excelDamages.endItem}
                  onPageChange={excelDamages.setCurrentPage}
                  itemLabel="damage deductions"
                />
              </>
            )}
          </div>
        )}

        {/* Party Ledger (Vendor / Contractor Statement of Account) */}
        {activeTableTab === "LEDGER" && canReadFinance && (() => {
          type LedgerRow = {
            id: string;
            date: string;
            timestamp: number;
            particulars: string;
            subtext?: string;
            type: "BILL" | "PAYMENT" | "DEDUCTION";
            method?: string;
            credit: number;
            debit: number;
            balance: number;
            raw?: any;
          };

          const rawEntries: Omit<LedgerRow, "balance">[] = [];

          (bills || []).forEach((b: any) => {
            if (b.status === "CHALLAN" && (!b.totalAmount || b.totalAmount === 0)) return;
            const d = b.billDate || b.createdAt;
            rawEntries.push({
              id: `bill-${b.id}`,
              date: d,
              timestamp: new Date(d).getTime() || 0,
              particulars: `Bill #${b.billNumber || b.id}`,
              subtext: b.project?.name || b.notes || undefined,
              type: "BILL",
              credit: Number(b.totalAmount || 0),
              debit: 0,
              raw: b,
            });
          });

          (payments || []).forEach((p: any) => {
            if (p.status === "REJECTED" || p.status === "REVERSED" || p.reversedAt) return;
            const d = p.paymentDate || p.createdAt;
            rawEntries.push({
              id: `pay-${p.id}`,
              date: d,
              timestamp: new Date(d).getTime() || 0,
              particulars: `Payment (${p.method || "BANK"}${p.referenceNumber ? ` · Ref: ${p.referenceNumber}` : ""})`,
              subtext: p.payingAccount || undefined,
              type: "PAYMENT",
              method: p.method || "BANK",
              credit: 0,
              debit: Number(p.amount || 0),
              raw: p,
            });
          });

          (excelDamages?.filteredData || []).forEach((dmg: any) => {
            const d = dmg.date || dmg.createdAt;
            rawEntries.push({
              id: `dmg-${dmg.id}`,
              date: d,
              timestamp: new Date(d).getTime() || 0,
              particulars: `Damage / Deduction`,
              subtext: dmg.reason || dmg.description || undefined,
              type: "DEDUCTION",
              credit: 0,
              debit: Number(dmg.amount || 0),
              raw: dmg,
            });
          });

          rawEntries.sort((a, b) => a.timestamp - b.timestamp);

          let running = 0;
          const ledgerRows: LedgerRow[] = rawEntries.map((entry) => {
            running += entry.credit - entry.debit;
            return { ...entry, balance: running };
          });

          const filteredLedgerRows = ledgerRows.filter((row) => {
            if (ledgerTypeFilter !== "ALL" && row.type !== ledgerTypeFilter) return false;
            if (ledgerModeFilter !== "ALL" && (row.method || "").toUpperCase() !== ledgerModeFilter) return false;
            const rowDateStr = row.date ? new Date(row.date).toISOString().slice(0, 10) : "";
            if (ledgerFromDate && rowDateStr && rowDateStr < ledgerFromDate) return false;
            if (ledgerToDate && rowDateStr && rowDateStr > ledgerToDate) return false;
            if (ledgerSearch.trim()) {
              const q = ledgerSearch.trim().toLowerCase();
              const hay = `${row.particulars} ${row.subtext || ""} ${row.type} ${row.method || ""}`.toLowerCase();
              if (!hay.includes(q)) return false;
            }
            return true;
          });

          const totalCredit = filteredLedgerRows.reduce((s, r) => s + r.credit, 0);
          const totalDebit = filteredLedgerRows.reduce((s, r) => s + r.debit, 0);
          const availableModes = Array.from(new Set(ledgerRows.map((r) => (r.method || "").toUpperCase()).filter(Boolean)));

          return (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                  <FileText className="w-4 h-4 text-indigo-600" />
                  <span>{isVendor ? "Vendor" : "Contractor"} Ledger (Statement of Account)</span>
                </h2>
                <div className="flex items-center gap-2 text-xs font-mono">
                  <span className="bg-slate-200 text-slate-700 font-bold px-2 py-0.5 rounded">
                    {ledgerRows.length} Entries
                  </span>
                  <span
                    className={`font-bold px-2 py-0.5 rounded ${
                      running > 0
                        ? "bg-amber-100 text-amber-800"
                        : running < 0
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    Net: {formatCurrency(Math.abs(running))} {running > 0 ? "Cr (Payable)" : running < 0 ? "Dr (Advance)" : "Settled"}
                  </span>
                </div>
              </div>

              {ledgerRows.length === 0 ? (
                <div className="p-8 text-center text-slate-400 text-xs">
                  No ledger entries recorded for this {isVendor ? "vendor" : "contractor"} yet.
                </div>
              ) : (
                <>
                  {/* Mega Filter Bar */}
                  <div className="p-3 border-b border-slate-200 bg-slate-50/50 flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={ledgerSearch}
                      onChange={(e) => setLedgerSearch(e.target.value)}
                      placeholder="Search bill #, ref #, account, notes..."
                      className="flex-1 min-w-[180px] px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                    />
                    <select
                      value={ledgerTypeFilter}
                      onChange={(e) => setLedgerTypeFilter(e.target.value as any)}
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-white font-semibold text-slate-700"
                    >
                      <option value="ALL">All Types</option>
                      <option value="BILL">Bills (Credit)</option>
                      <option value="PAYMENT">Payments (Debit)</option>
                      <option value="DEDUCTION">Deductions</option>
                    </select>
                    <select
                      value={ledgerModeFilter}
                      onChange={(e) => setLedgerModeFilter(e.target.value)}
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-white font-semibold text-slate-700"
                    >
                      <option value="ALL">All Modes</option>
                      {availableModes.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                    <input
                      type="date"
                      value={ledgerFromDate}
                      onChange={(e) => setLedgerFromDate(e.target.value)}
                      title="From Date"
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-white text-slate-700"
                    />
                    <input
                      type="date"
                      value={ledgerToDate}
                      onChange={(e) => setLedgerToDate(e.target.value)}
                      title="To Date"
                      className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-white text-slate-700"
                    />
                    {(ledgerSearch || ledgerTypeFilter !== "ALL" || ledgerModeFilter !== "ALL" || ledgerFromDate || ledgerToDate) && (
                      <button
                        type="button"
                        onClick={() => {
                          setLedgerSearch("");
                          setLedgerTypeFilter("ALL");
                          setLedgerModeFilter("ALL");
                          setLedgerFromDate("");
                          setLedgerToDate("");
                        }}
                        className="px-2.5 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-50 rounded-lg border border-rose-200 transition"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                  <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-900 text-slate-200 text-xs uppercase tracking-wider font-semibold">
                      <tr>
                        <th className="py-3 px-4">Date</th>
                        <th className="py-3 px-4">Particulars</th>
                        <th className="py-3 px-4 text-center">Type</th>
                        <th className="py-3 px-4 text-center">Mode</th>
                        <th className="py-3 px-4 text-right">Credit (Billed)</th>
                        <th className="py-3 px-4 text-right">Debit (Paid)</th>
                        <th className="py-3 px-4 text-right">Balance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredLedgerRows.map((row) => (
                        <tr
                          key={row.id}
                          onClick={() => openLedgerEntryModal(row)}
                          className="hover:bg-amber-50/60 transition-colors cursor-pointer"
                          title="Click to view full details & attachments"
                        >
                          <td className="py-3 px-4 text-xs font-mono text-slate-600 whitespace-nowrap">
                            {formatDate(row.date)}
                          </td>
                          <td className="py-3 px-4 text-xs">
                            <div className="font-bold text-slate-900">{row.particulars}</div>
                            {row.subtext && (
                              <div className="text-[11px] text-slate-500 truncate max-w-xs">{row.subtext}</div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-center">
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${
                                row.type === "BILL"
                                  ? "bg-amber-100 text-amber-800"
                                  : row.type === "PAYMENT"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-rose-100 text-rose-800"
                              }`}
                            >
                              {row.type}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-center">
                            {row.method ? (
                              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 uppercase">
                                {row.method}
                              </span>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-semibold text-slate-800 tabular-nums">
                            {row.credit > 0 ? formatCurrency(row.credit) : "—"}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                            {row.debit > 0 ? formatCurrency(row.debit) : "—"}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-black tabular-nums whitespace-nowrap">
                            <span className={row.balance > 0 ? "text-amber-700" : row.balance < 0 ? "text-emerald-700" : "text-slate-600"}>
                              {formatCurrency(Math.abs(row.balance))} {row.balance > 0 ? "Cr" : row.balance < 0 ? "Dr" : ""}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-slate-50 border-t-2 border-slate-200 text-xs font-bold">
                      <tr>
                        <td colSpan={4} className="py-3 px-4 text-slate-700 uppercase">
                          Total
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-slate-900 tabular-nums">
                          {formatCurrency(totalCredit)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-emerald-700 tabular-nums">
                          {formatCurrency(totalDebit)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-slate-900 tabular-nums">
                          {formatCurrency(Math.abs(running))} {running > 0 ? "Cr" : running < 0 ? "Dr" : ""}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
                </>
              )}
            </div>
          );
        })()}

        {/* Contractor Workers Entry Table */}
        {activeTableTab === "WORKERS" && !isVendor && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
              <h2 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <FileText className="w-4 h-4 text-amber-600" />
                <span>Contractor Workers Deployment Log</span>
              </h2>
              <span className="text-xs font-mono font-bold bg-slate-200 text-slate-700 px-2 py-0.5 rounded">
                {contractorWorkers.length} Entries
              </span>
            </div>
            {workersLoading ? (
              <div className="p-8 text-center text-slate-400 text-xs">Loading workers entries...</div>
            ) : contractorWorkers.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-xs">
                No worker headcount entries recorded for this contractor yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-900 text-slate-200 text-xs uppercase tracking-wider font-semibold">
                    <tr>
                      <th className="py-3 px-4">Date &amp; Shift</th>
                      <th className="py-3 px-4">Site</th>
                      <th className="py-3 px-4">Total Workers</th>
                      <th className="py-3 px-4 text-right">Labour Expense</th>
                      <th className="py-3 px-4">Logged By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {contractorWorkers.map((w: any) => (
                      <tr key={w.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 text-xs">
                          <div className="font-bold text-slate-900">{w.date}</div>
                          <div className="text-[10px] text-slate-500 uppercase">{w.shift || "GENERAL"}</div>
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold text-slate-700">
                          {w.siteName || "—"}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <span className="inline-block px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 font-bold font-mono border border-emerald-200">
                            {w.grandTotal} Workers
                          </span>
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            Artisans: {w.artisanCount ?? 0} · Laborers: {w.laborerTotal ?? 0} (M: {w.laborerMale ?? 0}, F: {w.laborerFemale ?? 0})
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700 tabular-nums">
                          {w.totalExpense ? formatCurrency(w.totalExpense) : "—"}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          {w.supervisorName || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-slate-50 border-t-2 border-slate-200 text-xs font-bold">
                    <tr>
                      <td colSpan={2} className="py-3 px-4 text-slate-700 uppercase">
                        Total
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-block px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 font-black font-mono border border-emerald-200">
                          {contractorWorkers.reduce((s, w) => s + (Number(w.grandTotal) || 0), 0)} Workers
                        </span>
                        <div className="text-[10px] text-slate-500 mt-0.5 font-medium">
                          Artisans: {contractorWorkers.reduce((s, w) => s + (Number(w.artisanCount) || 0), 0)} · Laborers:{" "}
                          {contractorWorkers.reduce((s, w) => s + (Number(w.laborerTotal) || 0), 0)} (M:{" "}
                          {contractorWorkers.reduce((s, w) => s + (Number(w.laborerMale) || 0), 0)}, F:{" "}
                          {contractorWorkers.reduce((s, w) => s + (Number(w.laborerFemale) || 0), 0)})
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-black text-emerald-800 tabular-nums">
                        {formatCurrency(contractorWorkers.reduce((s, w) => s + (Number(w.totalExpense) || 0), 0))}
                      </td>
                      <td className="py-3 px-4" />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Purchase Orders to this Vendor */}
        {activeTableTab === "PO" && isVendor && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-800 flex items-center justify-center font-bold">
                  <ShoppingCart className="w-4 h-4 text-amber-600" />
                </div>
                <div>
                  <h2 className="font-bold text-slate-900 text-sm">
                    Material Supply Purchase Orders
                  </h2>
                  <p className="text-xs text-slate-500">
                    All supply orders placed with this vendor, complete with automated notification tracking.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowPlaceOrderModal(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-lg text-xs font-bold transition shadow-xs cursor-pointer"
              >
                <ShoppingCart className="w-3.5 h-3.5" />
                <span>New Order</span>
              </button>
            </div>

            {orders.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-xs">
                No purchase orders placed with this vendor yet. Click &ldquo;New Order&rdquo; to send a purchase order.
              </div>
            ) : (
              <>
                <ExcelTableToolbar
                  table={excelOrders}
                  columns={orderColumns}
                  tableName="purchase orders"
                  showSearch={true}
                  showExport={true}
                />
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-900 text-slate-200 text-xs uppercase tracking-wider font-semibold">
                    <tr>
                      {orderColumns.map((col) => (
                        <ExcelColumnHeader
                          key={col.key}
                          column={col}
                          table={excelOrders}
                          theme="darkHeader"
                        />
                      ))}
                      <th className="py-3 px-4 text-right">Vendor Notification</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {excelOrders.paginatedData.map((po: any) => (
                      <tr key={po.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 font-mono font-bold text-xs text-slate-900">
                          {po.orderNumber}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 font-mono whitespace-nowrap">
                          {formatDateTime(po.createdAt)}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <div className="font-bold text-slate-900">{po.material?.name}</div>
                          <div className="text-[10px] text-slate-400 font-mono">{po.material?.sku}</div>
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-slate-900 tabular-nums">
                          {formatQuantity(po.quantity, po.unitCode)}
                        </td>
                        <td className="py-3 px-4 text-right text-xs font-mono text-slate-700 tabular-nums">
                          {po.totalAmount ? formatCurrency(po.totalAmount) : "—"}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          {po.expectedDeliveryDate ? formatDate(po.expectedDeliveryDate) : "—"}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider ${
                              po.status === "DELIVERED"
                                ? "bg-emerald-100 text-emerald-800"
                                : po.status === "CONFIRMED"
                                ? "bg-blue-100 text-blue-800"
                                : po.status === "CANCELLED"
                                ? "bg-rose-100 text-rose-800"
                                : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {po.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <OrderWhatsAppButtons po={po} onSent={loadStatementAndOrders} />
                          {po.whatsappUrl ? (
                            <a
                              href={po.whatsappUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 rounded-lg text-xs font-bold transition shadow-2xs"
                              title="Open WhatsApp on this device with the order typed in"
                            >
                              <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Phone</span>
                              <ExternalLink className="w-3 h-3 opacity-60" />
                            </a>
                          ) : (
                            <span className="text-xs text-slate-400 italic">Sent</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-slate-50 border-t-2 border-slate-200 text-xs font-bold">
                    <tr>
                      <td colSpan={2} className="py-3 px-4 text-slate-700 uppercase">
                        Total
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-block px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 font-black font-mono border border-emerald-200">
                          {contractorWorkers.reduce((s, w) => s + (Number(w.grandTotal) || 0), 0)} Workers
                        </span>
                        <div className="text-[10px] text-slate-500 mt-0.5 font-medium">
                          Artisans: {contractorWorkers.reduce((s, w) => s + (Number(w.artisanCount) || 0), 0)} · Laborers:{" "}
                          {contractorWorkers.reduce((s, w) => s + (Number(w.laborerTotal) || 0), 0)} (M:{" "}
                          {contractorWorkers.reduce((s, w) => s + (Number(w.laborerMale) || 0), 0)}, F:{" "}
                          {contractorWorkers.reduce((s, w) => s + (Number(w.laborerFemale) || 0), 0)})
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-black text-emerald-800 tabular-nums">
                        {formatCurrency(contractorWorkers.reduce((s, w) => s + (Number(w.totalExpense) || 0), 0))}
                      </td>
                      <td className="py-3 px-4" />
                    </tr>
                  </tfoot>
                </table>
              </div>
              <TablePagination
                currentPage={excelOrders.currentPage}
                totalPages={excelOrders.totalPages}
                totalItems={excelOrders.filteredCount}
                totalUnfiltered={excelOrders.totalRecords}
                pageSize={excelOrders.pageSize}
                startItem={excelOrders.startItem}
                endItem={excelOrders.endItem}
                onPageChange={excelOrders.setCurrentPage}
                itemLabel="purchase orders"
              />
              </>
            )}
          </div>
        )}

        {/* Documents, Agreements & Challans */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
            <div className="flex items-center gap-2">
              <Paperclip className="w-5 h-5 text-amber-500" />
              <h2 className="font-bold text-slate-900 text-base">
                {isContractor ? "Subcontractor Documents & Work Agreements" : "Vendor Documents, GST & Invoices"}
              </h2>
            </div>
            <span className="text-xs text-slate-400 font-medium">Vendor &amp; Contractor Documents</span>
          </div>

          <AttachmentManager
            entityType="PARTY"
            entityId={party.id}
            title={`${party.name} Files`}
            allowUpload={canWriteFinance}
            categoryDefault="INVOICE"
            highlightMissing={false}
          />
        </div>

        {/* Audit History Modal */}
        {showAuditModal && (
          <AuditHistoryModal
            entityType="PARTY"
            entityId={party.id}
            title={`Change History: ${party.name}`}
            onClose={() => setShowAuditModal(false)}
          />
        )}
      </div>

      {/* Place Order Modal */}
      {showPlaceOrderModal && canPlaceOrder && (
        <PlaceOrderModal
          isOpen={showPlaceOrderModal}
          onClose={() => setShowPlaceOrderModal(false)}
          onOrderPlaced={() => loadStatementAndOrders()}
        />
      )}

      {/* Deduct Liquidated Damages Modal */}
      {showDamageModal && canWriteFinance && (
        <div className="fixed inset-0 z-[70] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in">
          <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden animate-scale-in">
            <div className="flex items-center justify-between p-5 pb-4 border-b border-slate-100 bg-rose-50/50">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center">
                  <ShieldAlert className="w-5 h-5 text-rose-600" />
                </div>
                <div>
                  <h3 className="font-display font-bold text-slate-900 text-base">
                    Deduct Liquidated Damages
                  </h3>
                  <p className="text-xs text-slate-500 font-medium truncate">
                    {party.name} ({party.partyType})
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowDamageModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleDamageSubmit} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
              {damageError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 font-medium">
                  {damageError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                    Deduction Amount (₹) *
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    required
                    placeholder="e.g. 25000"
                    value={damageAmount}
                    onChange={(e) => setDamageAmount(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-sm font-mono font-bold text-rose-700 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                    Damage Category *
                  </label>
                  <select
                    value={damageType}
                    onChange={(e) => setDamageType(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                  >
                    <option value="DELAY">Timeline / Milestone Delay (LD)</option>
                    <option value="DEFECT">Work Quality / Defect Rectification</option>
                    <option value="BREAKAGE">Material Breakage &amp; Site Damage</option>
                    <option value="SAFETY">Safety &amp; Compliance Violation</option>
                    <option value="BREACH">Contract Breach / Non-Performance</option>
                    <option value="OTHER">Other Contractual Damages</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                    Project / Site (Optional)
                  </label>
                  <select
                    value={damageProjectId}
                    onChange={(e) => setDamageProjectId(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                  >
                    <option value="">-- General / Head Office --</option>
                    {projects.map((proj) => (
                      <option key={proj.id} value={proj.id}>
                        {proj.name} {proj.code ? `(${proj.code})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                    Deduction Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={damageDate}
                    onChange={(e) => setDamageDate(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                  Notice / Reference # (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. LD-2026-081 or NOTICE-04"
                  value={damageRef}
                  onChange={(e) => setDamageRef(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                  Damage Assessment / Reason *
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder="e.g. 14 days delay in completion of Phase 2 RCC slab casting beyond agreed contractual milestone"
                  value={damageReason}
                  onChange={(e) => setDamageReason(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                  Contract Clause / Additional Notes (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. As per Clause 14.2 of Subcontract Agreement"
                  value={damageNotes}
                  onChange={(e) => setDamageNotes(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                />
              </div>

              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-amber-900 text-xs">
                ℹ️ <strong>Financial Impact:</strong> This deduction will directly decrease the outstanding payable balance for this party and be recorded permanently in the financial audit trail.
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowDamageModal(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={damageSubmitting}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl shadow-sm disabled:opacity-50 transition flex items-center gap-1.5"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>{damageSubmitting ? "Deducting..." : "Confirm & Deduct Damages"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Waive Damage Deduction Modal */}
      {waiveTarget && canWriteFinance && (
        <div className="fixed inset-0 z-[70] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-200 p-5 space-y-4 animate-scale-in">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <RotateCcw className="w-5 h-5 text-amber-600" />
                <h3 className="font-display font-bold text-slate-900 text-base">
                  Waive Damage Deduction
                </h3>
              </div>
              <button onClick={() => setWaiveTarget(null)} className="p-1 text-slate-400 hover:text-slate-600 rounded">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-amber-900 text-xs leading-relaxed">
              Are you sure you want to waive / cancel deduction <strong className="font-mono">#{waiveTarget.referenceNumber || waiveTarget.id}</strong> of <strong>{formatCurrency(waiveTarget.amount)}</strong>? This will restore the party&apos;s payable balance.
            </div>

            <form onSubmit={handleWaiveSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                  Reason for Waiving Deduction *
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder="e.g. Contractor rectified defective casting at their own expense / Extension of Time (EOT) granted"
                  value={waiveReason}
                  onChange={(e) => setWaiveReason(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setWaiveTarget(null)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={waiveSubmitting}
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-xl shadow-sm disabled:opacity-50 transition"
                >
                  {waiveSubmitting ? "Waiving..." : "Confirm Waive"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Ledger Entry Details & Attachments Modal */}
      {selectedLedgerEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${
                      selectedLedgerEntry.type === "BILL"
                        ? "bg-amber-100 text-amber-800"
                        : selectedLedgerEntry.type === "PAYMENT"
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-rose-100 text-rose-800"
                    }`}
                  >
                    {selectedLedgerEntry.type}
                  </span>
                  {selectedLedgerEntry.method && (
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-800 uppercase">
                      {selectedLedgerEntry.method}
                    </span>
                  )}
                </div>
                <h3 className="text-sm font-black text-slate-900 mt-1 truncate">
                  {selectedLedgerEntry.particulars}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLedgerEntry(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg transition"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                <div>
                  <div className="text-[10px] text-slate-400 uppercase font-bold">Date</div>
                  <div className="font-mono font-bold text-slate-800 mt-0.5">
                    {formatDate(selectedLedgerEntry.date)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400 uppercase font-bold">
                    {selectedLedgerEntry.credit > 0 ? "Credit (Billed)" : "Debit (Paid)"}
                  </div>
                  <div
                    className={`font-mono font-black mt-0.5 ${
                      selectedLedgerEntry.credit > 0 ? "text-slate-900" : "text-emerald-700"
                    }`}
                  >
                    {formatCurrency(selectedLedgerEntry.credit > 0 ? selectedLedgerEntry.credit : selectedLedgerEntry.debit)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400 uppercase font-bold">Running Balance</div>
                  <div className="font-mono font-black text-slate-900 mt-0.5">
                    {formatCurrency(Math.abs(selectedLedgerEntry.balance))}{" "}
                    {selectedLedgerEntry.balance > 0 ? "Cr" : selectedLedgerEntry.balance < 0 ? "Dr" : ""}
                  </div>
                </div>
              </div>

              {/* Extra Details */}
              <div className="space-y-2">
                {selectedLedgerEntry.raw?.project?.name && (
                  <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                    <span className="text-slate-500 font-semibold">Site / Project</span>
                    <span className="font-bold text-slate-800">{selectedLedgerEntry.raw.project.name}</span>
                  </div>
                )}
                {selectedLedgerEntry.raw?.payingAccount && (
                  <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                    <span className="text-slate-500 font-semibold">Paying Account</span>
                    <span className="font-bold text-slate-800">{selectedLedgerEntry.raw.payingAccount}</span>
                  </div>
                )}
                {selectedLedgerEntry.raw?.referenceNumber && (
                  <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                    <span className="text-slate-500 font-semibold">Reference / UTR #</span>
                    <span className="font-mono font-bold text-slate-800">{selectedLedgerEntry.raw.referenceNumber}</span>
                  </div>
                )}
                {selectedLedgerEntry.raw?.status && (
                  <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                    <span className="text-slate-500 font-semibold">Status</span>
                    <span className="font-bold text-slate-800 uppercase">{selectedLedgerEntry.raw.status}</span>
                  </div>
                )}
                {(selectedLedgerEntry.raw?.notes || selectedLedgerEntry.raw?.reason || selectedLedgerEntry.subtext) && (
                  <div className="py-1.5">
                    <div className="text-slate-500 font-semibold mb-1">Notes / Purpose</div>
                    <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-2.5 text-slate-700 whitespace-pre-wrap">
                      {selectedLedgerEntry.raw?.notes || selectedLedgerEntry.raw?.reason || selectedLedgerEntry.subtext}
                    </div>
                  </div>
                )}
              </div>

              {/* Uploaded Images / Attachments */}
              <div>
                <div className="text-[11px] font-bold text-slate-700 uppercase mb-2">
                  Uploaded Images &amp; Attachments
                </div>
                {ledgerAttachmentsLoading ? (
                  <div className="py-6 text-center text-slate-400">Loading attachments...</div>
                ) : ledgerAttachments.length === 0 ? (
                  <div className="py-4 text-center text-slate-400 bg-slate-50 rounded-xl border border-slate-200/70">
                    No images or attachments uploaded for this entry.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {ledgerAttachments.map((att: any) => {
                      const fileUrl = att.fileId?.startsWith("/api/") ? att.fileId : `/api/uploads/${att.fileId}`;
                      const isImage = att.mimeType?.startsWith("image/");
                      return (
                        <a
                          key={att.id}
                          href={fileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="group block rounded-xl border border-slate-200 overflow-hidden bg-slate-50 hover:border-amber-400 transition"
                        >
                          {isImage ? (
                            <img
                              src={fileUrl}
                              alt={att.fileName || "Attachment"}
                              className="w-full h-28 object-cover group-hover:scale-105 transition-transform"
                            />
                          ) : (
                            <div className="w-full h-28 flex flex-col items-center justify-center p-2 text-center text-slate-600">
                              <FileText className="w-6 h-6 text-amber-600 mb-1" />
                              <span className="text-[10px] font-semibold truncate w-full">{att.fileName}</span>
                            </div>
                          )}
                          <div className="px-2 py-1 text-[10px] font-medium text-slate-600 truncate border-t border-slate-200 bg-white">
                            {att.fileName || "View File"}
                          </div>
                        </a>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </Shell>
  );
}
