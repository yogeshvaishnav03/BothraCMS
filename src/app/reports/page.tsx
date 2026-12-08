"use client";

import { PageHeader } from "@/components/ui/PageHeader";
import Link from "next/link";
import React, { useEffect, useState, useMemo, useCallback } from "react";
import { useExcelTable, ExcelColumnHeader, ExcelTableToolbar, TablePagination, ExcelColumn } from "@/components/ui/ExcelTable";
import { useActiveSite } from "@/hooks/useActiveSite";
import Shell from "@/components/layout/Shell";
import { useAppSession } from "@/components/providers/AppSessionProvider";
import { formatCurrency, formatCompactINR, formatQuantity, formatDate } from "@/lib/formatters";
import { downloadCsv } from "@/lib/csv-download";
import { canUser } from "@/lib/permissions";
import {
  FileText,
  Download,
  Calendar,
  Boxes,
  DollarSign,
  HardHat,
  X,
  Phone,
  Mail,
  MapPin,
  CreditCard,
  ShieldCheck,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  Star,
  User,
} from "lucide-react";
import { istDateKey } from "@/lib/ist-date";
import { useActiveDateSync } from "@/hooks/useActiveDate";
import {
  StockAttachmentThumbnails,
  StockAttachmentViewerModal,
} from "@/components/materials/StockMovementAttachments";

export default function ReportsPage() {
  const { activeSiteId } = useActiveSite();
  const { refreshUser } = useAppSession();
  const [currentUser, setCurrentUser] = useState<any>(null);
  const canReadFinance = canUser(currentUser, "finance:read");
  const [reportType, setReportType] = useState<"STOCK" | "PAYABLES" | "ATTENDANCE">("STOCK");
  const [materials, setMaterials] = useState<any[]>([]);
  const [parties, setParties] = useState<any[]>([]);
  const [stockAttachmentViewer, setStockAttachmentViewer] = useState<{ entry: any; index: number } | null>(null);

  useEffect(() => {
    if (currentUser && !canReadFinance && reportType === "PAYABLES") {
      setReportType("STOCK");
    }
  }, [currentUser, canReadFinance, reportType]);
  const [attendance, setAttendance] = useState<any[]>([]);
  const [startDate, setStartDate] = useState(() => istDateKey());
  const [endDate, setEndDate] = useState(() => istDateKey());

  useActiveDateSync((nextDate) => {
    setStartDate(nextDate);
    setEndDate(nextDate);
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedPartySummary, setSelectedPartySummary] = useState<any | null>(null);
  const [selectedPartyDetail, setSelectedPartyDetail] = useState<any | null>(null);
  const [partyDetailLoading, setPartyDetailLoading] = useState(false);
  const [partyDetailError, setPartyDetailError] = useState<string | null>(null);
  const [selectedMaterialSummary, setSelectedMaterialSummary] = useState<any | null>(null);
  const [selectedMaterialDetail, setSelectedMaterialDetail] = useState<any | null>(null);
  const [selectedMaterialLedger, setSelectedMaterialLedger] = useState<any | null>(null);
  const [materialDetailLoading, setMaterialDetailLoading] = useState(false);
  const [materialDetailError, setMaterialDetailError] = useState<string | null>(null);
  const [selectedAttendanceEmployee, setSelectedAttendanceEmployee] = useState<{
    workforceMemberId?: string;
    name: string;
    workerType?: string;
    employeeCode?: string;
    phone?: string;
  } | null>(null);
  const [employeeAttendanceMonth, setEmployeeAttendanceMonth] = useState<string>(() => istDateKey().slice(0, 7));

  const closePartyDetails = useCallback(() => {
    setSelectedPartySummary(null);
    setSelectedPartyDetail(null);
    setPartyDetailError(null);
    setPartyDetailLoading(false);
  }, []);

  const closeMaterialDetails = useCallback(() => {
    setSelectedMaterialSummary(null);
    setSelectedMaterialDetail(null);
    setSelectedMaterialLedger(null);
    setMaterialDetailError(null);
    setMaterialDetailLoading(false);
  }, []);

  const closeEmployeeAttendance = useCallback(() => {
    setSelectedAttendanceEmployee(null);
  }, []);

  const openEmployeeAttendance = useCallback((record: any) => {
    const member = record?.workforceMember;
    const name = member?.name || "Employee";
    const initialMonth =
      typeof record?.workDate === "string" && /^\d{4}-\d{2}/.test(record.workDate)
        ? record.workDate.slice(0, 7)
        : istDateKey().slice(0, 7);

    setEmployeeAttendanceMonth(initialMonth);
    setSelectedAttendanceEmployee({
      workforceMemberId: record?.workforceMemberId || member?.id,
      name,
      workerType: member?.workerType,
      employeeCode: member?.employeeCode,
      phone: member?.phone,
    });
  }, []);

  const openPartyDetails = useCallback((party: any) => {
    if (!party?.id) return;
    setSelectedPartySummary(party);
    setSelectedPartyDetail(null);
    setPartyDetailError(null);
    setPartyDetailLoading(true);
    fetch(`/api/parties/${encodeURIComponent(party.id)}`)
      .then(async (r) => {
        const res = await r.json().catch(() => ({}));
        if (!r.ok || !res.success) {
          throw new Error(res.error || `Failed to load vendor details (HTTP ${r.status})`);
        }
        setSelectedPartyDetail(res.data);
      })
      .catch((err) => {
        setPartyDetailError(err.message || "Could not load full vendor/contractor details.");
      })
      .finally(() => {
        setPartyDetailLoading(false);
      });
  }, []);

  const openMaterialDetails = useCallback((material: any) => {
    if (!material?.id) return;
    setSelectedMaterialSummary(material);
    setSelectedMaterialDetail(null);
    setSelectedMaterialLedger(null);
    setMaterialDetailError(null);
    setMaterialDetailLoading(true);

    const encodedId = encodeURIComponent(material.id);
    Promise.all([
      fetch(`/api/materials/${encodedId}`).then(async (r) => {
        const res = await r.json().catch(() => ({}));
        if (!r.ok || !res.success) {
          throw new Error(res.error || `Failed to load material details (HTTP ${r.status})`);
        }
        return res.data;
      }),
      fetch(`/api/materials/${encodedId}/ledger`).then(async (r) => {
        const res = await r.json().catch(() => ({}));
        if (!r.ok || !res.success) return null;
        return res.data;
      }),
    ])
      .then(([matData, ledgerData]) => {
        setSelectedMaterialDetail(matData);
        setSelectedMaterialLedger(ledgerData);
      })
      .catch((err) => {
        setMaterialDetailError(err.message || "Could not load full material details.");
      })
      .finally(() => {
        setMaterialDetailLoading(false);
      });
  }, []);

  useEffect(() => {
    if (!selectedPartySummary && !selectedMaterialSummary && !selectedAttendanceEmployee) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (selectedPartySummary) closePartyDetails();
        if (selectedMaterialSummary) closeMaterialDetails();
        if (selectedAttendanceEmployee) closeEmployeeAttendance();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    selectedPartySummary,
    selectedMaterialSummary,
    selectedAttendanceEmployee,
    closePartyDetails,
    closeMaterialDetails,
    closeEmployeeAttendance,
  ]);

  const fetchReportsData = useCallback((siteIdFilter?: string) => {
    setLoading(true);
    setError(null);
    const targetSite = siteIdFilter !== undefined ? siteIdFilter : activeSiteId;
    const matUrl = targetSite ? `/api/materials?siteId=${encodeURIComponent(targetSite)}` : "/api/materials";
    refreshUser().then((u) => {
      if (u) setCurrentUser(u);
    }).catch(() => {});
    Promise.all([
      fetch(matUrl).then(async (r) => {
        if (!r.ok) throw new Error(`Materials fetch failed (HTTP ${r.status})`);
        return r.json();
      }),
      fetch("/api/parties").then(async (r) => {
        if (!r.ok) throw new Error(`Could not load vendors & contractors (Error ${r.status})`);
        return r.json();
      }),
      fetch("/api/attendance").then(async (r) => {
        if (!r.ok) throw new Error(`Attendance fetch failed (HTTP ${r.status})`);
        return r.json();
      }),
    ])
      .then(([matRes, partyRes, attRes]) => {
        setMaterials(matRes.data || []);
        setParties(partyRes.data || []);
        setAttendance(attRes.data || []);
      })
      .catch((err) => {
        console.error("Authoritative reports load failed:", err);
        setError(err.message || "Could not load report data. Please refresh and try again.");
      })
      .finally(() => setLoading(false));
  }, [activeSiteId, refreshUser]);

  useEffect(() => {
    fetchReportsData(activeSiteId);
  }, [activeSiteId, fetchReportsData]);

  const filteredMaterials = useMemo(() => {
    return materials.filter((m) => {
      const d = m.updatedAt || m.createdAt;
      if (!d) return true;
      const dateStr = new Date(d).toISOString().split("T")[0];
      if (startDate && dateStr < startDate) return false;
      if (endDate && dateStr > endDate) return false;
      return true;
    });
  }, [materials, startDate, endDate]);

  const filteredParties = useMemo(() => {
    return parties.filter((p) => {
      const d = p.updatedAt || p.createdAt;
      if (!d) return true;
      const dateStr = new Date(d).toISOString().split("T")[0];
      if (startDate && dateStr < startDate) return false;
      if (endDate && dateStr > endDate) return false;
      return true;
    });
  }, [parties, startDate, endDate]);

  const filteredAttendance = useMemo(() => {
    return attendance.filter((a) => {
      if (activeSiteId && a.siteId && a.siteId !== activeSiteId) return false;
      if (startDate && a.workDate < startDate) return false;
      if (endDate && a.workDate > endDate) return false;
      return true;
    });
  }, [attendance, startDate, endDate, activeSiteId]);

  const stockColumns: ExcelColumn<any>[] = useMemo(
    () => [
      { key: "sku", label: "Item Code", accessor: (m) => m.sku, type: "text" },
      { key: "name", label: "Material Name", accessor: (m) => m.name, type: "text" },
      { key: "category", label: "Category", accessor: (m) => m.category?.name || "General", type: "text" },
      { key: "totalStock", label: "Stock On Hand", accessor: (m) => Number(m.totalStock) || 0, type: "number", align: "right" },
      { key: "minStockQty", label: "Low-Stock Alert", accessor: (m) => Number(m.minStockQty) || 0, type: "number", align: "right" },
      { key: "status", label: "Status", accessor: (m) => (m.isLowStock ? "LOW STOCK" : "OK"), type: "text", align: "center" },
    ],
    []
  );

  const excelStock = useExcelTable({
    data: filteredMaterials,
    columns: stockColumns,
  });

  const payablesColumns: ExcelColumn<any>[] = useMemo(
    () => [
      { key: "name", label: "Vendor / Contractor", accessor: (p) => p.name, type: "text" },
      { key: "partyType", label: "Type", accessor: (p) => p.partyType, type: "text" },
      { key: "totalBilled", label: "Total Billed", accessor: (p) => (Number(p.totalBilled) || 0) / 100, type: "currency", align: "right" },
      { key: "totalPaid", label: "Total Paid", accessor: (p) => (Number(p.totalPaid) || 0) / 100, type: "currency", align: "right" },
      { key: "outstandingBalance", label: "Outstanding Liability", accessor: (p) => (Number(p.outstandingBalance) || 0) / 100, type: "currency", align: "right" },
    ],
    []
  );

  const excelPayables = useExcelTable({
    data: filteredParties,
    columns: payablesColumns,
  });

  const attendanceReportColumns: ExcelColumn<any>[] = useMemo(
    () => [
      { key: "workDate", label: "Date", accessor: (a) => formatDate(a.workDate), type: "date" },
      { key: "worker", label: "Employee", accessor: (a) => `${a.workforceMember?.name || ""} (${a.workforceMember?.workerType || ""})`, type: "text" },
      { key: "site", label: "Site", accessor: (a) => a.site?.name || "—", type: "text" },
      { key: "checkInAt", label: "Check-In", accessor: (a) => (a.checkInAt ? formatDate(a.checkInAt) : "—"), type: "date" },
      { key: "checkOutAt", label: "Check-Out", accessor: (a) => (a.checkOutAt ? formatDate(a.checkOutAt) : "—"), type: "date" },
      { key: "status", label: "Status", accessor: (a) => a.status || "PRESENT", type: "text", align: "center" },
    ],
    []
  );

  const excelAttendanceReport = useExcelTable({
    data: filteredAttendance,
    columns: attendanceReportColumns,
  });

  const dateRangeConfig = useMemo(
    () => ({
      startDate,
      endDate,
      onStartDateChange: setStartDate,
      onEndDateChange: setEndDate,
      onReset: () => {
        setStartDate("");
        setEndDate("");
      },
    }),
    [startDate, endDate]
  );

  const exportStockCSV = () => {
    const headers = ["SKU", "Material Name", "Category", "Unit", "Current Stock", "Min Stock", "Status"];
    const rows = excelStock.filteredData.map((m) => [
      m.sku,
      `"${m.name}"`,
      m.category?.name || "General",
      m.unitCode,
      m.totalStock,
      m.minStockQty,
      m.isLowStock ? "LOW_STOCK" : "OK",
    ]);

    const csvString = [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    downloadCsv(`BothraCMS_Stock_Report_${Date.now()}.csv`, csvString);
  };

  const exportPayablesCSV = () => {
    const headers = ["Party Name", "Type", "Total Billed (INR)", "Total Paid (INR)", "Outstanding Balance (INR)"];
    const rows = excelPayables.filteredData.map((p) => [
      `"${p.name}"`,
      p.partyType,
      (p.totalBilled / 100).toFixed(2),
      (p.totalPaid / 100).toFixed(2),
      (p.outstandingBalance / 100).toFixed(2),
    ]);

    const csvString = [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    downloadCsv(`BothraCMS_Payables_Report_${Date.now()}.csv`, csvString);
  };

  const exportAttendanceCSV = () => {
    const headers = [
      "Work Date",
      "Worker Name",
      "Employee Code",
      "Trade",
      "Site",
      "Check In Time",
      "Check Out Time",
      "Status",
      "Notes",
    ];
    const rows = excelAttendanceReport.filteredData.map((a) => [
      a.workDate,
      `"${a.workforceMember?.name || ""}"`,
      a.workforceMember?.employeeCode || "",
      a.workforceMember?.workerType || "",
      `"${a.site?.name || ""}"`,
      a.checkInAt ? new Date(a.checkInAt).toISOString() : "",
      a.checkOutAt ? new Date(a.checkOutAt).toISOString() : "",
      a.status,
      `"${a.notes || ""}"`,
    ]);

    const csvString = [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    downloadCsv(`BothraCMS_Attendance_Report_${Date.now()}.csv`, csvString);
  };

  const totalStockQty = useMemo(
    () => excelStock.filteredData.reduce((acc, m) => acc + (Number(m.totalStock) || 0), 0),
    [excelStock.filteredData]
  );
  const lowStockCount = useMemo(
    () => excelStock.filteredData.filter((m) => m.isLowStock).length,
    [excelStock.filteredData]
  );

  const totalPayablesBilled = useMemo(
    () => excelPayables.filteredData.reduce((acc, p) => acc + (Number(p.totalBilled) || 0), 0),
    [excelPayables.filteredData]
  );
  const totalPayablesPaid = useMemo(
    () => excelPayables.filteredData.reduce((acc, p) => acc + (Number(p.totalPaid) || 0), 0),
    [excelPayables.filteredData]
  );
  const totalOutstandingLiability = useMemo(
    () => excelPayables.filteredData.reduce((acc, p) => acc + (Number(p.outstandingBalance) || 0), 0),
    [excelPayables.filteredData]
  );

  const presentAttendanceCount = useMemo(
    () => excelAttendanceReport.filteredData.filter((a) => a.status === "PRESENT" || a.status === "OVERTIME").length,
    [excelAttendanceReport.filteredData]
  );

  return (
    <Shell>
      <div className="space-y-6">
        {/* Header */}
        <PageHeader icon={FileText} title="Reports & Downloads" subtitle="Check current material stock, unpaid vendor balances, and worker attendance, or download spreadsheet files for your accountant.">

          <div className="flex items-center gap-2">
            {reportType === "STOCK" && (
              <button
                onClick={exportStockCSV}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-sm transition-all"
              >
                <Download className="w-4 h-4 text-amber-400" />
                <span>Export Stock CSV</span>
              </button>
            )}

            {canReadFinance && reportType === "PAYABLES" && (
              <button
                onClick={exportPayablesCSV}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-sm transition-all"
              >
                <Download className="w-4 h-4 text-amber-400" />
                <span>Export Payables CSV</span>
              </button>
            )}

            {reportType === "ATTENDANCE" && (
              <button
                onClick={exportAttendanceCSV}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-sm transition-all"
              >
                <Download className="w-4 h-4 text-amber-400" />
                <span>Export Attendance CSV</span>
              </button>
            )}
          </div>
        </PageHeader>

        {/* Report Selectors */}
        <div className="flex items-center gap-1.5 sm:gap-2 border-b border-slate-200 pb-2 overflow-x-auto max-w-full [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <button
            onClick={() => setReportType("STOCK")}
            className={`px-3 sm:px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              reportType === "STOCK"
                ? "bg-slate-900 text-white shadow-sm"
                : "text-slate-600 hover:bg-slate-200/60"
            }`}
          >
            <Boxes className="w-4 h-4 shrink-0" />
            <span className="sm:hidden">Stock</span>
            <span className="hidden sm:inline">Material Stock Report</span>
          </button>

          {canReadFinance && (
            <button
              onClick={() => setReportType("PAYABLES")}
              className={`px-3 sm:px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                reportType === "PAYABLES"
                  ? "bg-slate-900 text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-200/60"
              }`}
            >
              <DollarSign className="w-4 h-4 shrink-0" />
              <span className="sm:hidden">Payables</span>
              <span className="hidden sm:inline">Vendor &amp; Contractor Payables</span>
            </button>
          )}

          <button
            onClick={() => setReportType("ATTENDANCE")}
            className={`px-3 sm:px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              reportType === "ATTENDANCE"
                ? "bg-slate-900 text-white shadow-sm"
                : "text-slate-600 hover:bg-slate-200/60"
            }`}
          >
            <HardHat className="w-4 h-4 shrink-0" />
            <span className="sm:hidden">Attendance ({filteredAttendance.length})</span>
            <span className="hidden sm:inline">Daily Employee Attendance ({filteredAttendance.length})</span>
          </button>
        </div>

        {/* Quick Date Presets Bar / Mega Filter */}
        <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 shadow-xs space-y-3">
          <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1 mr-1">
                <Calendar className="w-3.5 h-3.5 text-amber-500" />
                <span>Period:</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  const today = istDateKey();
                  setStartDate(today);
                  setEndDate(today);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  startDate === istDateKey() && endDate === istDateKey()
                    ? "bg-amber-500 text-slate-950 shadow-xs"
                    : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                }`}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => {
                  const y = istDateKey(new Date(Date.now() - 24 * 3600 * 1000));
                  setStartDate(y);
                  setEndDate(y);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  startDate === istDateKey(new Date(Date.now() - 24 * 3600 * 1000)) && endDate === istDateKey(new Date(Date.now() - 24 * 3600 * 1000))
                    ? "bg-amber-500 text-slate-950 shadow-xs"
                    : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                }`}
              >
                Yesterday
              </button>
              <button
                type="button"
                onClick={() => {
                  const d7 = istDateKey(new Date(Date.now() - 7 * 24 * 3600 * 1000));
                  setStartDate(d7);
                  setEndDate(istDateKey());
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  startDate === istDateKey(new Date(Date.now() - 7 * 24 * 3600 * 1000)) && endDate === istDateKey()
                    ? "bg-amber-500 text-slate-950 shadow-xs"
                    : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                }`}
              >
                Last 7 Days
              </button>
              <button
                type="button"
                onClick={() => {
                  const today = istDateKey();
                  setStartDate(`${today.slice(0, 7)}-01`);
                  setEndDate(today);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  startDate === `${istDateKey().slice(0, 7)}-01` && endDate === istDateKey()
                    ? "bg-amber-500 text-slate-950 shadow-xs"
                    : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                }`}
              >
                This Month
              </button>
              <button
                type="button"
                onClick={() => {
                  setStartDate("");
                  setEndDate("");
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  !startDate && !endDate
                    ? "bg-slate-900 text-white shadow-xs"
                    : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                }`}
              >
                All Time
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs w-full lg:w-auto">
              <div className="flex items-center gap-1.5">
                <span className="text-slate-500 font-semibold text-[11px]">From:</span>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="px-2.5 py-1 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-800 font-medium focus:ring-2 focus:ring-amber-500 focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-slate-500 font-semibold text-[11px]">To:</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="px-2.5 py-1 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-800 font-medium focus:ring-2 focus:ring-amber-500 focus:outline-none"
                />
              </div>
              {(startDate || endDate) && (
                <button
                  type="button"
                  onClick={() => {
                    setStartDate("");
                    setEndDate("");
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold hover:bg-rose-100 transition cursor-pointer"
                  title="Clear date filter"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Report Content */}
        {error ? (
          <div className="p-4 bg-red-50 border border-red-200 rounded-xl flex items-center justify-between text-xs text-red-800">
            <span>{error}</span>
            <button
              onClick={() => fetchReportsData()}
              className="px-3 py-1 bg-red-600 text-white font-bold rounded-lg hover:bg-red-700 transition"
            >
              Try Again
            </button>
          </div>
        ) : loading ? (
          <div className="h-64 bg-slate-200/60 rounded-xl animate-pulse" />
        ) : reportType === "STOCK" ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-2xs">
                <span className="text-[11px] font-bold text-slate-500 uppercase">Materials Tracked</span>
                <div className="text-lg font-black text-slate-900 mt-0.5">{excelStock.filteredData.length} Items</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-2xs">
                <span className="text-[11px] font-bold text-slate-500 uppercase">Total Stock Quantity</span>
                <div className="text-lg font-black text-emerald-700 mt-0.5">{totalStockQty.toLocaleString()} Units</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-2xs">
                <span className="text-[11px] font-bold text-slate-500 uppercase">Low Stock Alerts</span>
                <div className="text-lg font-black text-amber-600 mt-0.5">{lowStockCount} Low Items</div>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm min-h-[400px]">
              <ExcelTableToolbar
                table={excelStock}
                columns={stockColumns}
                tableName="stock inventory"
                showSearch={true}
                showExport={true}
                dateRangeFilter={dateRangeConfig}
              />
              {/* Desktop Table View */}
              <div className="hidden md:block overflow-x-auto md:min-h-[400px]">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-900 text-slate-200 text-xs uppercase tracking-wider font-semibold">
                    <tr>
                      {stockColumns.map((col) => (
                        <ExcelColumnHeader
                          key={col.key}
                          column={col}
                          table={excelStock}
                          theme="darkHeader"
                        />
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {excelStock.filteredData.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                          No stock inventory records match the current filters.
                        </td>
                      </tr>
                    ) : (
                      excelStock.paginatedData.map((m) => (
                        <tr
                          key={m.id}
                          onClick={() => openMaterialDetails(m)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              openMaterialDetails(m);
                            }
                          }}
                          tabIndex={0}
                          role="button"
                          title={`Click to view full details for ${m.name}`}
                          className="cursor-pointer hover:bg-amber-50/50 focus:bg-amber-50/60 focus:outline-none transition-colors group"
                        >
                          <td className="py-3.5 px-4 font-mono text-xs font-bold text-slate-900">
                            {m.sku}
                          </td>
                          <td className="py-3.5 px-4 font-bold text-slate-800">
                            <div className="flex items-center justify-between gap-2">
                              <span className="group-hover:text-amber-700 transition-colors">{m.name}</span>
                              <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-amber-600 group-hover:translate-x-0.5 transition-all shrink-0" />
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-slate-600">{m.category?.name || "General"}</td>
                          <td className="py-3.5 px-4 text-right font-black tabular-nums text-slate-900">
                            {formatQuantity(m.totalStock, m.unitCode)}
                          </td>
                          <td className="py-3.5 px-4 text-right font-medium text-slate-500 tabular-nums">
                            {formatQuantity(m.minStockQty, m.unitCode)}
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            {m.isLowStock ? (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                                LOW STOCK
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                                OK
                              </span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Mobile Responsive Cards */}
              <div className="block md:hidden divide-y divide-slate-100 p-3 space-y-3">
                {excelStock.filteredData.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500">
                    No stock inventory records match the current filters.
                  </div>
                ) : (
                  excelStock.paginatedData.map((m) => (
                    <div
                      key={m.id}
                      onClick={() => openMaterialDetails(m)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          openMaterialDetails(m);
                        }
                      }}
                      role="button"
                      tabIndex={0}
                      className="bg-slate-50/60 hover:bg-amber-50/50 active:bg-amber-50 rounded-xl p-3 border border-slate-200/80 hover:border-amber-300 space-y-2 cursor-pointer transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-mono text-xs font-bold text-slate-500">{m.sku}</div>
                          <div className="font-bold text-slate-900 text-sm flex items-center gap-1">
                            <span>{m.name}</span>
                            <ChevronRight className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          </div>
                          <div className="text-xs text-slate-500">{m.category?.name || "General"}</div>
                        </div>
                        {m.isLowStock ? (
                          <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                            LOW STOCK
                          </span>
                        ) : (
                          <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                            OK
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200/60 text-xs">
                        <div>
                          <span className="text-slate-500 block text-[11px]">Stock on Hand</span>
                          <span className="font-black text-slate-900">{formatQuantity(m.totalStock, m.unitCode)}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[11px]">Low Alert Level</span>
                          <span className="font-semibold text-slate-600">{formatQuantity(m.minStockQty, m.unitCode)}</span>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
              <TablePagination
                currentPage={excelStock.currentPage}
                totalPages={excelStock.totalPages}
                totalItems={excelStock.filteredCount}
                totalUnfiltered={excelStock.totalRecords}
                pageSize={excelStock.pageSize}
                startItem={excelStock.startItem}
                endItem={excelStock.endItem}
                onPageChange={excelStock.setCurrentPage}
                itemLabel="stock inventory"
              />
            </div>
          </div>
        ) : (canReadFinance && reportType === "PAYABLES") ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-2xs">
                <span className="text-[11px] font-bold text-slate-500 uppercase">Total Billed by Vendors</span>
                <div className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 mt-0.5 tabular-nums tracking-tight leading-tight truncate" title={formatCurrency(totalPayablesBilled)}>{formatCompactINR(totalPayablesBilled)}</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-2xs">
                <span className="text-[11px] font-bold text-slate-500 uppercase">Total Paid</span>
                <div className="font-display text-xl sm:text-2xl font-extrabold text-emerald-700 mt-0.5 tabular-nums tracking-tight leading-tight truncate" title={formatCurrency(totalPayablesPaid)}>{formatCompactINR(totalPayablesPaid)}</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-2xs">
                <span className="text-[11px] font-bold text-slate-500 uppercase">Outstanding Liability</span>
                <div className="font-display text-xl sm:text-2xl font-extrabold text-rose-600 mt-0.5 tabular-nums tracking-tight leading-tight truncate" title={formatCurrency(totalOutstandingLiability)}>{formatCompactINR(totalOutstandingLiability)}</div>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
              <ExcelTableToolbar
                table={excelPayables}
                columns={payablesColumns}
                tableName="payables"
                showSearch={true}
                showExport={true}
                dateRangeFilter={dateRangeConfig}
              />
              {/* Desktop Table View */}
              <div className="hidden md:block overflow-x-auto md:min-h-[400px]">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-900 text-slate-200 text-xs uppercase tracking-wider font-semibold">
                    <tr>
                      {payablesColumns.map((col) => (
                        <ExcelColumnHeader
                          key={col.key}
                          column={col}
                          table={excelPayables}
                          theme="darkHeader"
                        />
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {excelPayables.filteredData.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-xs text-slate-500">
                          No vendor or contractor records match your filters.
                        </td>
                      </tr>
                    ) : (
                      excelPayables.paginatedData.map((p) => (
                        <tr
                          key={p.id}
                          onClick={() => openPartyDetails(p)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              openPartyDetails(p);
                            }
                          }}
                          tabIndex={0}
                          role="button"
                          title={`Click to view full details for ${p.name}`}
                          className="cursor-pointer hover:bg-amber-50/50 focus:bg-amber-50/60 focus:outline-none transition-colors group"
                        >
                          <td className="py-3.5 px-4 font-bold text-slate-900">
                            <div className="flex items-center justify-between gap-2">
                              <div>
                                <div className="group-hover:text-amber-700 transition-colors">{p.name}</div>
                                {(p.category || p.city) && (
                                  <div className="text-[11px] font-normal text-slate-500 mt-0.5">
                                    {[p.category, p.city].filter(Boolean).join(" • ")}
                                  </div>
                                )}
                              </div>
                              <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-amber-600 group-hover:translate-x-0.5 transition-all shrink-0" />
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                              {p.partyType}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right font-medium text-slate-700 tabular-nums">
                            {formatCurrency(p.totalBilled)}
                          </td>
                          <td className="py-3.5 px-4 text-right font-medium text-emerald-600 tabular-nums">
                            {formatCurrency(p.totalPaid)}
                          </td>
                          <td className="py-3.5 px-4 text-right font-black tabular-nums">
                            <span className={p.outstandingBalance > 0 ? "text-amber-600" : "text-slate-900"}>
                              {formatCurrency(p.outstandingBalance)}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  {excelPayables.filteredData.length > 0 && (
                    <tfoot>
                      <tr className="bg-slate-100 font-bold text-xs text-slate-900">
                        <td colSpan={2} className="py-3 px-4 text-right">Grand Total:</td>
                        <td className="py-3 px-4 text-right">{formatCurrency(totalPayablesBilled)}</td>
                        <td className="py-3 px-4 text-right text-emerald-700">{formatCurrency(totalPayablesPaid)}</td>
                        <td className="py-3 px-4 text-right text-rose-700">{formatCurrency(totalOutstandingLiability)}</td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>

              {/* Mobile Responsive Cards */}
              <div className="block md:hidden divide-y divide-slate-100 p-3 space-y-3">
                {excelPayables.filteredData.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500">
                    No vendor or contractor records match your filters.
                  </div>
                ) : (
                  excelPayables.paginatedData.map((p) => (
                    <div
                      key={p.id}
                      onClick={() => openPartyDetails(p)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          openPartyDetails(p);
                        }
                      }}
                      role="button"
                      tabIndex={0}
                      className="bg-slate-50/60 hover:bg-amber-50/50 active:bg-amber-50 rounded-xl p-3 border border-slate-200/80 hover:border-amber-300 space-y-2 cursor-pointer transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-bold text-slate-900 text-sm flex items-center gap-1">
                            <span>{p.name}</span>
                            <ChevronRight className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          </div>
                          {(p.category || p.city) && (
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {[p.category, p.city].filter(Boolean).join(" • ")}
                            </div>
                          )}
                        </div>
                        <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-700">
                          {p.partyType}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200/60 text-xs">
                        <div>
                          <span className="text-slate-500 block text-[10px]">Billed</span>
                          <span className="font-medium text-slate-800">{formatCurrency(p.totalBilled)}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[10px]">Paid</span>
                          <span className="font-medium text-emerald-600">{formatCurrency(p.totalPaid)}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[10px]">Outstanding</span>
                          <span className={`font-black ${p.outstandingBalance > 0 ? "text-amber-600" : "text-slate-900"}`}>{formatCurrency(p.outstandingBalance)}</span>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
              <TablePagination
                currentPage={excelPayables.currentPage}
                totalPages={excelPayables.totalPages}
                totalItems={excelPayables.filteredCount}
                totalUnfiltered={excelPayables.totalRecords}
                pageSize={excelPayables.pageSize}
                startItem={excelPayables.startItem}
                endItem={excelPayables.endItem}
                onPageChange={excelPayables.setCurrentPage}
                itemLabel="payables"
              />
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-2xs">
                <span className="text-[11px] font-bold text-slate-500 uppercase">Attendance Entries</span>
                <div className="text-lg font-black text-slate-900 mt-0.5">{excelAttendanceReport.filteredData.length} Records</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-2xs">
                <span className="text-[11px] font-bold text-slate-500 uppercase">Present / Overtime</span>
                <div className="text-lg font-black text-emerald-700 mt-0.5">{presentAttendanceCount} Employees</div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-2xs">
                <span className="text-[11px] font-bold text-slate-500 uppercase">Active Filter Period</span>
                <div className="text-xs font-bold text-slate-700 mt-1">
                  {startDate || endDate ? `${startDate || "Beginning"} to ${endDate || "Present"}` : "All Records"}
                </div>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
            <ExcelTableToolbar
              table={excelAttendanceReport}
              columns={attendanceReportColumns}
              tableName="employee attendance"
              showSearch={true}
              showExport={true}
              dateRangeFilter={dateRangeConfig}
            />
            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto md:min-h-[400px]">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-900 text-slate-200 text-xs uppercase tracking-wider font-semibold">
                  <tr>
                    {attendanceReportColumns.map((col) => (
                      <ExcelColumnHeader
                        key={col.key}
                        column={col}
                        table={excelAttendanceReport}
                        theme="darkHeader"
                      />
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {excelAttendanceReport.filteredData.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                        No attendance records match the selected filters.
                      </td>
                    </tr>
                  ) : (
                    excelAttendanceReport.paginatedData.map((a) => (
                      <tr
                        key={a.id}
                        onClick={() => openEmployeeAttendance(a)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            openEmployeeAttendance(a);
                          }
                        }}
                        tabIndex={0}
                        role="button"
                        title={`Click to view 1-month attendance for ${a.workforceMember?.name || "employee"}`}
                        className="cursor-pointer hover:bg-amber-50/50 focus:bg-amber-50/60 focus:outline-none transition-colors group"
                      >
                        <td className="py-3.5 px-4 text-xs font-mono text-slate-600">
                          {formatDate(a.workDate)}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <div className="font-bold text-slate-900 group-hover:text-amber-700 transition-colors">
                                {a.workforceMember?.name}
                              </div>
                              <div className="text-xs text-slate-500 font-mono">
                                {a.workforceMember?.workerType} ({a.workforceMember?.employeeCode})
                              </div>
                            </div>
                            <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-amber-600 group-hover:translate-x-0.5 transition-all shrink-0" />
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-700">{a.site?.name}</td>
                        <td className="py-3.5 px-4 text-xs font-mono text-slate-600">
                          {formatDate(a.checkInAt)}
                        </td>
                        <td className="py-3.5 px-4 text-xs font-mono text-slate-600">
                          {a.checkOutAt ? formatDate(a.checkOutAt) : "—"}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                            {a.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile Responsive Cards */}
            <div className="block md:hidden divide-y divide-slate-100 p-3 space-y-3">
              {excelAttendanceReport.filteredData.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  No attendance records match the selected filters.
                </div>
              ) : (
                excelAttendanceReport.paginatedData.map((a) => (
                  <div
                    key={a.id}
                    onClick={() => openEmployeeAttendance(a)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        openEmployeeAttendance(a);
                      }
                    }}
                    role="button"
                    tabIndex={0}
                    className="bg-slate-50/60 hover:bg-amber-50/50 active:bg-amber-50 rounded-xl p-3 border border-slate-200/80 hover:border-amber-300 space-y-2 cursor-pointer transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-900 text-sm flex items-center gap-1">
                          <span>{a.workforceMember?.name}</span>
                          <ChevronRight className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        </div>
                        <div className="text-xs text-slate-500 font-mono">
                          {a.workforceMember?.workerType} ({a.workforceMember?.employeeCode})
                        </div>
                      </div>
                      <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                        {a.status}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200/60 text-xs">
                      <div>
                        <span className="text-slate-500 block text-[10px]">Date</span>
                        <span className="font-mono text-slate-800">{formatDate(a.workDate)}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[10px]">Site</span>
                        <span className="text-slate-700 truncate block">{a.site?.name || "—"}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[10px]">Check-In</span>
                        <span className="font-mono text-slate-700">{a.checkInAt ? formatDate(a.checkInAt) : "—"}</span>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
            <TablePagination
              currentPage={excelAttendanceReport.currentPage}
              totalPages={excelAttendanceReport.totalPages}
              totalItems={excelAttendanceReport.filteredCount}
              totalUnfiltered={excelAttendanceReport.totalRecords}
              pageSize={excelAttendanceReport.pageSize}
              startItem={excelAttendanceReport.startItem}
              endItem={excelAttendanceReport.endItem}
              onPageChange={excelAttendanceReport.setCurrentPage}
              itemLabel="attendance records"
            />
          </div>
        </div>
      )}

      {selectedPartySummary && (() => {
        const activeParty = selectedPartyDetail || selectedPartySummary;
        const bills = Array.isArray(selectedPartyDetail?.bills) ? selectedPartyDetail.bills : [];
        const payments = Array.isArray(selectedPartyDetail?.payments) ? selectedPartyDetail.payments : [];
        const purchaseOrders = Array.isArray(selectedPartyDetail?.purchaseOrders) ? selectedPartyDetail.purchaseOrders : [];

        let parsedTax: {
          gstRate?: number;
          cgstRate?: number;
          sgstRate?: number;
          tdsRate?: number;
          tdsSection?: string;
        } | null = null;
        let plainNotes: string | null = null;

        if (typeof activeParty.notes === "string" && activeParty.notes.trim()) {
          const trimmedNotes = activeParty.notes.trim();
          if (trimmedNotes.startsWith("{")) {
            try {
              const obj = JSON.parse(trimmedNotes);
              if (obj && typeof obj === "object") {
                if (
                  obj.gstRate !== undefined ||
                  obj.cgstRate !== undefined ||
                  obj.sgstRate !== undefined ||
                  obj.tdsRate !== undefined ||
                  obj.tdsSection !== undefined
                ) {
                  parsedTax = obj;
                }
                if (typeof obj.notes === "string" && obj.notes.trim()) {
                  plainNotes = obj.notes.trim();
                } else if (typeof obj.text === "string" && obj.text.trim()) {
                  plainNotes = obj.text.trim();
                }
              } else {
                plainNotes = trimmedNotes;
              }
            } catch {
              plainNotes = trimmedNotes;
            }
          } else {
            plainNotes = trimmedNotes;
          }
        }

        const effectiveTdsSection = activeParty.tdsSection || parsedTax?.tdsSection || null;

        return (
          <div
            className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
            onClick={closePartyDetails}
          >
            <div
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="px-4 sm:px-5 py-4 border-b border-slate-200 bg-slate-50/80 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-base sm:text-lg font-black text-slate-900 leading-snug break-words min-w-0 flex-1">
                    {activeParty.name}
                  </h2>

                  <div className="flex items-center gap-2 shrink-0">
                    <Link
                      href={`/parties/${activeParty.id}`}
                      className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors whitespace-nowrap"
                    >
                      <span>Open Statement</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </Link>
                    <button
                      type="button"
                      onClick={closePartyDetails}
                      aria-label="Close vendor details"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-700 whitespace-nowrap">
                    {activeParty.partyType}
                  </span>
                  {activeParty.category && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800 whitespace-nowrap">
                      {activeParty.category}
                    </span>
                  )}
                  {activeParty.rating != null && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-2 py-0.5 rounded bg-yellow-50 text-amber-700 border border-amber-200 whitespace-nowrap">
                      <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                      {activeParty.rating}/5
                    </span>
                  )}
                  {activeParty.active === false && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-rose-100 text-rose-700 whitespace-nowrap">
                      INACTIVE
                    </span>
                  )}
                </div>

                {(activeParty.contactPerson || activeParty.city) ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-slate-500">
                      {[activeParty.contactPerson, activeParty.city].filter(Boolean).join(" • ")}
                    </p>
                    <Link
                      href={`/parties/${activeParty.id}`}
                      className="sm:hidden inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold transition-colors whitespace-nowrap"
                    >
                      <span>Open Statement</span>
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  </div>
                ) : (
                  <div className="sm:hidden">
                    <Link
                      href={`/parties/${activeParty.id}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold transition-colors whitespace-nowrap"
                    >
                      <span>Open Statement</span>
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  </div>
                )}
              </div>

              {/* Modal Body */}
              <div className="p-5 overflow-y-auto space-y-5">
                {partyDetailError && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                    {partyDetailError} Showing summary figures from report.
                  </div>
                )}

                {/* Financial Summary Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Total Billed</div>
                    <div className="text-lg font-black text-slate-900 mt-1 tabular-nums">
                      {formatCurrency(activeParty.totalBilled ?? 0)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Total Paid</div>
                    <div className="text-lg font-black text-emerald-700 mt-1 tabular-nums">
                      {formatCurrency(activeParty.totalPaid ?? 0)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800">Outstanding Liability</div>
                    <div className={`text-lg font-black mt-1 tabular-nums ${(activeParty.outstandingBalance ?? 0) > 0 ? "text-amber-700" : "text-slate-900"}`}>
                      {formatCurrency(activeParty.outstandingBalance ?? 0)}
                    </div>
                  </div>
                </div>

                {/* Contact & Tax / Banking Grids */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-slate-200 p-4 space-y-2.5">
                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-slate-500" />
                      Contact & Address
                    </h3>
                    <dl className="space-y-1.5 text-xs">
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Contact Person</dt>
                        <dd className="font-semibold text-slate-800 text-right">{activeParty.contactPerson || "—"}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500 flex items-center gap-1"><Phone className="w-3 h-3" /> Phone</dt>
                        <dd className="font-mono text-slate-800 text-right">{activeParty.phone || "—"}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">WhatsApp</dt>
                        <dd className="font-mono text-slate-800 text-right">{activeParty.whatsappNumber || activeParty.phone || "—"}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500 flex items-center gap-1"><Mail className="w-3 h-3" /> Email</dt>
                        <dd className="text-slate-800 text-right break-all">{activeParty.email || "—"}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500 flex items-center gap-1"><MapPin className="w-3 h-3" /> City / Address</dt>
                        <dd className="text-slate-800 text-right">
                          {[activeParty.address, activeParty.city].filter(Boolean).join(", ") || "—"}
                        </dd>
                      </div>
                      {Number(activeParty.contractValue) > 0 && (
                        <div className="flex justify-between gap-2 pt-1 border-t border-slate-100">
                          <dt className="text-slate-500">Contract Value</dt>
                          <dd className="font-bold text-slate-900">{formatCurrency(activeParty.contractValue)}</dd>
                        </div>
                      )}
                    </dl>
                  </div>

                  <div className="rounded-xl border border-slate-200 p-4 space-y-2.5">
                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                      <CreditCard className="w-3.5 h-3.5 text-slate-500" />
                      Tax & Bank Details
                    </h3>
                    <dl className="space-y-1.5 text-xs">
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500 flex items-center gap-1"><ShieldCheck className="w-3 h-3" /> GST / Tax ID</dt>
                        <dd className="font-mono font-semibold text-slate-800 text-right">{activeParty.taxIdentifier || "—"}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">PAN Number</dt>
                        <dd className="font-mono text-slate-800 text-right">{activeParty.panNumber || "—"}</dd>
                      </div>
                      {parsedTax?.gstRate !== undefined && (
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-500">Default GST Rate</dt>
                          <dd className="font-semibold text-slate-800 text-right">
                            {parsedTax.gstRate}%
                            {parsedTax.cgstRate !== undefined && parsedTax.sgstRate !== undefined
                              ? ` (CGST ${parsedTax.cgstRate}% + SGST ${parsedTax.sgstRate}%)`
                              : ""}
                          </dd>
                        </div>
                      )}
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">TDS Section</dt>
                        <dd className="font-semibold text-slate-800 text-right">
                          {effectiveTdsSection
                            ? parsedTax?.tdsRate !== undefined
                              ? `${effectiveTdsSection} (${parsedTax.tdsRate}%)`
                              : effectiveTdsSection
                            : "Default"}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2 pt-1 border-t border-slate-100">
                        <dt className="text-slate-500">Account Holder</dt>
                        <dd className="text-slate-800 text-right">{activeParty.bankAccountName || "—"}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Bank & Branch</dt>
                        <dd className="text-slate-800 text-right">
                          {[activeParty.bankName, activeParty.bankBranch].filter(Boolean).join(" • ") || "—"}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">Account / IFSC</dt>
                        <dd className="font-mono text-slate-800 text-right">
                          {[activeParty.bankAccountMasked, activeParty.bankIfsc].filter(Boolean).join(" / ") || "—"}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slate-500">UPI ID</dt>
                        <dd className="font-mono text-slate-800 text-right">{activeParty.upiId || "—"}</dd>
                      </div>
                    </dl>
                  </div>
                </div>

                {/* Contractor Wage Card / Liquidated Damages / Notes if present */}
                {(activeParty.dailyWageRate != null ||
                  activeParty.maleHelperWageRate != null ||
                  activeParty.femaleHelperWageRate != null ||
                  activeParty.liquidatedDamagesTerms ||
                  plainNotes) && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-2 text-xs">
                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                      Terms, Rates & Notes
                    </h3>
                    {(activeParty.dailyWageRate != null ||
                      activeParty.maleHelperWageRate != null ||
                      activeParty.femaleHelperWageRate != null) && (
                      <div className="flex flex-wrap gap-3 text-slate-700">
                        {activeParty.dailyWageRate != null && (
                          <span>Skilled: <strong>{formatCurrency(activeParty.dailyWageRate)}</strong>/day</span>
                        )}
                        {activeParty.maleHelperWageRate != null && (
                          <span>Male Helper: <strong>{formatCurrency(activeParty.maleHelperWageRate)}</strong>/day</span>
                        )}
                        {activeParty.femaleHelperWageRate != null && (
                          <span>Female Helper: <strong>{formatCurrency(activeParty.femaleHelperWageRate)}</strong>/day</span>
                        )}
                      </div>
                    )}
                    {activeParty.liquidatedDamagesTerms && (
                      <div className="text-slate-700">
                        <span className="font-semibold text-slate-600">Penalty / LD Clause: </span>
                        {activeParty.liquidatedDamagesTerms}
                        {activeParty.liquidatedDamagesPercent != null ? ` (Cap: ${activeParty.liquidatedDamagesPercent}%)` : ""}
                      </div>
                    )}
                    {plainNotes && (
                      <div className="text-slate-700 whitespace-pre-wrap">{plainNotes}</div>
                    )}
                  </div>
                )}

                {/* Activity Lists: Bills, Payments, Purchase Orders */}
                {partyDetailLoading ? (
                  <div className="rounded-xl border border-slate-200 p-6 text-center text-xs text-slate-500">
                    Loading full bills, payments, and purchase order history...
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Recent Bills */}
                    <div className="rounded-xl border border-slate-200 overflow-hidden">
                      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                        <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                          Recent Bills ({bills.length})
                        </h3>
                      </div>
                      {bills.length === 0 ? (
                        <div className="p-4 text-xs text-slate-500">No bills recorded for this party.</div>
                      ) : (
                        <div className="divide-y divide-slate-100 max-h-48 overflow-y-auto">
                          {bills.map((b: any) => (
                            <div key={b.id} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                              <div className="min-w-0">
                                <div className="font-bold text-slate-900">{b.billNumber}</div>
                                <div className="text-[11px] text-slate-500">
                                  {b.billDate ? formatDate(b.billDate) : "—"}
                                  {b.costHead ? ` • ${b.costHead}` : ""}
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                                  {b.status}
                                </span>
                                <span className="font-bold text-slate-900 tabular-nums">
                                  {formatCurrency(b.totalAmount ?? 0)}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Recent Payments */}
                    <div className="rounded-xl border border-slate-200 overflow-hidden">
                      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                        <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                          Recent Payments ({payments.length})
                        </h3>
                      </div>
                      {payments.length === 0 ? (
                        <div className="p-4 text-xs text-slate-500">No payments recorded for this party.</div>
                      ) : (
                        <div className="divide-y divide-slate-100 max-h-48 overflow-y-auto">
                          {payments.map((pay: any) => (
                            <div key={pay.id} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                              <div className="min-w-0">
                                <div className="font-bold text-slate-900">
                                  {pay.referenceNumber || pay.method}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {pay.paymentDate ? formatDate(pay.paymentDate) : "—"}
                                  {pay.method ? ` • ${pay.method}` : ""}
                                  {pay.notes ? ` • ${pay.notes}` : ""}
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span
                                  className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                                    pay.status === "POSTED"
                                      ? "bg-emerald-100 text-emerald-800"
                                      : pay.status === "PENDING_APPROVAL"
                                        ? "bg-amber-100 text-amber-800"
                                        : "bg-slate-100 text-slate-700"
                                  }`}
                                >
                                  {pay.status}
                                </span>
                                <span className="font-bold text-emerald-700 tabular-nums">
                                  {formatCurrency(pay.amount ?? 0)}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Recent Purchase Orders */}
                    {purchaseOrders.length > 0 && (
                      <div className="rounded-xl border border-slate-200 overflow-hidden">
                        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                          <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                            Recent Purchase Orders ({purchaseOrders.length})
                          </h3>
                        </div>
                        <div className="divide-y divide-slate-100 max-h-44 overflow-y-auto">
                          {purchaseOrders.map((po: any) => (
                            <div key={po.id} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                              <div className="min-w-0">
                                <div className="font-bold text-slate-900">{po.orderNumber}</div>
                                <div className="text-[11px] text-slate-500">
                                  {po.createdAt ? formatDate(po.createdAt) : "—"} • Qty: {po.quantity} {po.unitCode}
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                                  {po.status}
                                </span>
                                <span className="font-bold text-slate-900 tabular-nums">
                                  {po.totalAmount != null ? formatCurrency(po.totalAmount) : "—"}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
                <span className="text-[11px] text-slate-500 hidden sm:inline">
                  Full ledger statement, receipts & audit trail available on the dedicated statement page.
                </span>
                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={closePartyDetails}
                    className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 transition-colors"
                  >
                    Close
                  </button>
                  <Link
                    href={`/parties/${activeParty.id}`}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors"
                  >
                    <span>View Full Statement Page</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {selectedMaterialSummary && (() => {
        const activeMat = selectedMaterialDetail || selectedMaterialSummary;
        const balances = Array.isArray(selectedMaterialDetail?.stockBalances)
          ? selectedMaterialDetail.stockBalances
          : [];
        const ledgerEntries = Array.isArray(selectedMaterialLedger?.entries)
          ? selectedMaterialLedger.entries
          : [];
        const totalStock =
          selectedMaterialSummary?.totalStock ??
          balances.reduce((sum: number, b: any) => sum + (Number(b.quantityOnHand ?? b.qtyOnHand) || 0), 0);
        const minStock = Number(activeMat.minStockQty) || 0;
        const reorderQty = Number(activeMat.reorderQty) || 0;
        const isLow =
          selectedMaterialSummary?.isLowStock ?? (minStock > 0 && totalStock <= minStock);

        return (
          <div
            className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
            onClick={closeMaterialDetails}
          >
            <div
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              {/* Modal Header */}
              <div className="px-4 sm:px-5 py-4 border-b border-slate-200 bg-slate-50/80 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-base sm:text-lg font-black text-slate-900 leading-snug break-words min-w-0 flex-1">
                    {activeMat.name}
                  </h2>

                  <div className="flex items-center gap-2 shrink-0">
                    <Link
                      href="/materials"
                      className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors whitespace-nowrap"
                    >
                      <span>Materials Page</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </Link>
                    <button
                      type="button"
                      onClick={closeMaterialDetails}
                      aria-label="Close material details"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-800 whitespace-nowrap">
                    {activeMat.sku}
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap">
                    {activeMat.category?.name || "General"}
                  </span>
                  {isLow ? (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800 whitespace-nowrap">
                      LOW STOCK
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 whitespace-nowrap">
                      OK
                    </span>
                  )}
                  {activeMat.active === false && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-rose-100 text-rose-700 whitespace-nowrap">
                      INACTIVE
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-slate-500">
                    Unit: <strong className="text-slate-700">{activeMat.unitCode}</strong>
                    {activeMat.updatedAt ? ` • Updated ${formatDate(activeMat.updatedAt)}` : ""}
                  </p>
                  <Link
                    href="/materials"
                    className="sm:hidden inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold transition-colors whitespace-nowrap"
                  >
                    <span>Materials Page</span>
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                </div>
              </div>

              {/* Modal Body */}
              <div className="p-5 overflow-y-auto space-y-5">
                {materialDetailError && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                    {materialDetailError} Showing inventory summary from report.
                  </div>
                )}

                {/* Summary Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Stock On Hand</div>
                    <div className="text-base font-black text-slate-900 mt-1 tabular-nums">
                      {formatQuantity(totalStock, activeMat.unitCode)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800">Low-Stock Alert</div>
                    <div className="text-base font-black text-amber-700 mt-1 tabular-nums">
                      {formatQuantity(minStock, activeMat.unitCode)}
                    </div>
                    {reorderQty > 0 && (
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        Reorder: {formatQuantity(reorderQty, activeMat.unitCode)}
                      </div>
                    )}
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Unit Rate</div>
                    <div className="text-base font-black text-slate-900 mt-1 tabular-nums">
                      {Number(activeMat.unitPrice) > 0
                        ? `₹${Number(activeMat.unitPrice).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                        : "—"}
                    </div>
                    {Number(activeMat.unitPrice) > 0 && (
                      <div className="text-[10px] text-slate-500 mt-0.5">per {activeMat.unitCode}</div>
                    )}
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Total In / Out</div>
                    <div className="text-xs font-bold mt-1 space-y-0.5 tabular-nums">
                      <div className="text-emerald-700">
                        +{formatQuantity(selectedMaterialLedger?.totalReceived ?? 0, activeMat.unitCode)} In
                      </div>
                      <div className="text-rose-600">
                        -{formatQuantity(selectedMaterialLedger?.totalIssued ?? 0, activeMat.unitCode)} Out
                      </div>
                    </div>
                  </div>
                </div>

                {materialDetailLoading ? (
                  <div className="rounded-xl border border-slate-200 p-6 text-center text-xs text-slate-500">
                    Loading store stock balances and movement ledger...
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Store / Site Stock Balances */}
                    <div className="rounded-xl border border-slate-200 overflow-hidden">
                      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                        <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                          <Boxes className="w-3.5 h-3.5 text-slate-500" />
                          Store & Site Stock Breakdown ({balances.length})
                        </h3>
                      </div>
                      {balances.length === 0 ? (
                        <div className="p-4 text-xs text-slate-500">No store stock balances recorded yet.</div>
                      ) : (
                        <div className="divide-y divide-slate-100 max-h-48 overflow-y-auto">
                          {balances.map((b: any) => (
                            <div key={b.id} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                              <div className="min-w-0">
                                <div className="font-bold text-slate-900">{b.store?.name || "Store"}</div>
                                <div className="text-[11px] text-slate-500">
                                  {b.store?.site?.name || "All Sites"}
                                  {b.updatedAt ? ` • Updated ${formatDate(b.updatedAt)}` : ""}
                                </div>
                              </div>
                              <div className="font-black text-slate-900 tabular-nums shrink-0">
                                {formatQuantity(Number(b.quantityOnHand ?? b.qtyOnHand) || 0, activeMat.unitCode)}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Recent Stock Ledger Movements */}
                    <div className="rounded-xl border border-slate-200 overflow-hidden">
                      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                        <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                          Stock Movement History ({ledgerEntries.length})
                        </h3>
                      </div>
                      {ledgerEntries.length === 0 ? (
                        <div className="p-4 text-xs text-slate-500">No stock movements logged for this material yet.</div>
                      ) : (
                        <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                          {ledgerEntries.map((entry: any) => {
                            const delta = Number(entry.quantityDelta) || 0;
                            const isIn = delta >= 0;
                            return (
                              <div key={entry.id} className="px-4 py-2.5 flex items-start justify-between gap-3 text-xs">
                                <div className="min-w-0 space-y-0.5">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span
                                      className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                                        isIn ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-700"
                                      }`}
                                    >
                                      {entry.type}
                                    </span>
                                    <span className="font-semibold text-slate-800">{entry.storeName}</span>
                                    {entry.vendorName && (
                                      <span className="text-[11px] text-slate-500">• Vendor: {entry.vendorName}</span>
                                    )}
                                    {entry.projectName && (
                                      <span className="text-[11px] text-slate-500">• Project: {entry.projectName}</span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    {entry.date ? formatDate(entry.date) : "—"}
                                    {entry.createdByName ? ` • By ${entry.createdByName}` : ""}
                                    {entry.referenceDoc ? ` • Ref: ${entry.referenceDoc}` : ""}
                                    {entry.unitRate ? ` • Rate: ${formatCurrency(entry.unitRate)}` : ""}
                                  </div>
                                  {entry.notes && (
                                    <div className="text-[11px] text-slate-600">{entry.notes}</div>
                                  )}
                                  {Array.isArray(entry.attachments) && entry.attachments.length > 0 && (
                                    <div className="pt-1.5">
                                      <StockAttachmentThumbnails
                                        compact
                                        attachments={entry.attachments}
                                        onOpen={(idx) =>
                                          setStockAttachmentViewer({ entry, index: idx })
                                        }
                                      />
                                    </div>
                                  )}
                                </div>
                                <div className="text-right shrink-0 tabular-nums">
                                  <div className={`font-black ${isIn ? "text-emerald-700" : "text-rose-600"}`}>
                                    {isIn ? "+" : ""}
                                    {formatQuantity(delta, entry.unitCode || activeMat.unitCode)}
                                  </div>
                                  <div className="text-[10px] text-slate-500">
                                    Bal: {formatQuantity(entry.runningBalance ?? 0, entry.unitCode || activeMat.unitCode)}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
                <span className="text-[11px] text-slate-500 hidden sm:inline">
                  Edit rates, alert levels, or adjust store stock on the Materials Inventory page.
                </span>
                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={closeMaterialDetails}
                    className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 transition-colors"
                  >
                    Close
                  </button>
                  <Link
                    href="/materials"
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors"
                  >
                    <span>Open Materials Inventory</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {selectedAttendanceEmployee && (() => {
        const [yearStr, monthStr] = employeeAttendanceMonth.split("-");
        const yearNum = Number(yearStr) || new Date().getFullYear();
        const monthNum = Number(monthStr) || new Date().getMonth() + 1;
        const daysInMonth = new Date(yearNum, monthNum, 0).getDate();
        const firstDayOfWeek = new Date(yearNum, monthNum - 1, 1).getDay();
        const monthLabel = new Date(yearNum, monthNum - 1, 1).toLocaleDateString("en-IN", {
          month: "long",
          year: "numeric",
        });

        const shiftMonth = (delta: number) => {
          const d = new Date(yearNum, monthNum - 1 + delta, 1);
          const nextY = d.getFullYear();
          const nextM = String(d.getMonth() + 1).padStart(2, "0");
          setEmployeeAttendanceMonth(`${nextY}-${nextM}`);
        };

        const empRecordsForMonth = attendance
          .filter((a) => {
            const matchesMember = selectedAttendanceEmployee.workforceMemberId
              ? a.workforceMemberId === selectedAttendanceEmployee.workforceMemberId ||
                a.workforceMember?.id === selectedAttendanceEmployee.workforceMemberId
              : a.workforceMember?.name === selectedAttendanceEmployee.name;
            if (!matchesMember) return false;
            return typeof a.workDate === "string" && a.workDate.startsWith(employeeAttendanceMonth);
          })
          .sort((a, b) => (a.workDate > b.workDate ? -1 : a.workDate < b.workDate ? 1 : 0));

        const recordByDay = new Map<string, any>();
        for (const rec of empRecordsForMonth) {
          if (!recordByDay.has(rec.workDate)) {
            recordByDay.set(rec.workDate, rec);
          }
        }

        const countPresent = empRecordsForMonth.filter((r) => r.status === "PRESENT").length;
        const countOvertime = empRecordsForMonth.filter((r) => r.status === "OVERTIME").length;
        const countHalfDay = empRecordsForMonth.filter((r) => r.status === "HALF_DAY").length;
        const countAbsentLeave = empRecordsForMonth.filter(
          (r) => r.status === "ABSENT" || r.status === "ON_LEAVE"
        ).length;

        const formatIstTime = (iso?: string | null) => {
          if (!iso) return "—";
          try {
            return new Date(iso).toLocaleTimeString("en-IN", {
              hour: "2-digit",
              minute: "2-digit",
              hour12: true,
              timeZone: "Asia/Kolkata",
            });
          } catch {
            return "—";
          }
        };

        const statusBadgeClass = (status?: string) => {
          switch (status) {
            case "PRESENT":
              return "bg-emerald-100 text-emerald-800 border-emerald-200";
            case "OVERTIME":
              return "bg-sky-100 text-sky-800 border-sky-200";
            case "HALF_DAY":
              return "bg-amber-100 text-amber-800 border-amber-200";
            case "ABSENT":
              return "bg-rose-100 text-rose-800 border-rose-200";
            case "ON_LEAVE":
              return "bg-slate-200 text-slate-700 border-slate-300";
            default:
              return "bg-slate-100 text-slate-600 border-slate-200";
          }
        };

        const shortStatusCode = (status?: string) => {
          switch (status) {
            case "PRESENT":
              return "P";
            case "OVERTIME":
              return "OT";
            case "HALF_DAY":
              return "HD";
            case "ABSENT":
              return "A";
            case "ON_LEAVE":
              return "L";
            default:
              return "—";
          }
        };

        return (
          <div
            className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
            onClick={closeEmployeeAttendance}
          >
            <div
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="px-4 sm:px-5 py-4 border-b border-slate-200 bg-slate-50/80 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-base sm:text-lg font-black text-slate-900 leading-snug break-words min-w-0 flex-1">
                    {selectedAttendanceEmployee.name}
                  </h2>

                  <div className="flex items-center gap-2 shrink-0">
                    <Link
                      href="/attendance"
                      className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors whitespace-nowrap"
                    >
                      <span>Attendance Page</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </Link>
                    <button
                      type="button"
                      onClick={closeEmployeeAttendance}
                      aria-label="Close employee monthly attendance"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {(selectedAttendanceEmployee.workerType || selectedAttendanceEmployee.employeeCode) && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {selectedAttendanceEmployee.workerType && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-700 whitespace-nowrap">
                        {selectedAttendanceEmployee.workerType}
                      </span>
                    )}
                    {selectedAttendanceEmployee.employeeCode && (
                      <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800 whitespace-nowrap">
                        {selectedAttendanceEmployee.employeeCode}
                      </span>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-slate-500">
                    1-Month Employee Attendance • <strong className="text-slate-700">{monthLabel}</strong>
                    {selectedAttendanceEmployee.phone ? ` • ${selectedAttendanceEmployee.phone}` : ""}
                  </p>
                  <Link
                    href="/attendance"
                    className="sm:hidden inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold transition-colors whitespace-nowrap"
                  >
                    <span>Attendance Page</span>
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                </div>
              </div>

              {/* Month Picker Toolbar */}
              <div className="px-5 py-3 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => shiftMonth(-1)}
                    className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 transition-colors cursor-pointer"
                    title="Previous month"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <input
                    type="month"
                    value={employeeAttendanceMonth}
                    onChange={(e) => {
                      if (e.target.value) setEmployeeAttendanceMonth(e.target.value);
                    }}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-800 focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => shiftMonth(1)}
                    className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 transition-colors cursor-pointer"
                    title="Next month"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="text-xs font-semibold text-slate-600">
                  Showing <strong className="text-slate-900">{recordByDay.size}</strong> marked day
                  {recordByDay.size === 1 ? "" : "s"} in {monthLabel}
                </div>
              </div>

              {/* Modal Body */}
              <div className="p-5 overflow-y-auto space-y-5">
                {/* Summary Stats */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Present</div>
                    <div className="text-lg font-black text-emerald-800 mt-0.5">{countPresent} Days</div>
                  </div>
                  <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-sky-700">Overtime</div>
                    <div className="text-lg font-black text-sky-800 mt-0.5">{countOvertime} Days</div>
                  </div>
                  <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800">Half Day</div>
                    <div className="text-lg font-black text-amber-800 mt-0.5">{countHalfDay} Days</div>
                  </div>
                  <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-rose-700">Absent / Leave</div>
                    <div className="text-lg font-black text-rose-700 mt-0.5">{countAbsentLeave} Days</div>
                  </div>
                </div>

                {/* 1-Month Calendar Grid */}
                <div className="rounded-xl border border-slate-200 overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-slate-500" />
                      Monthly Attendance Calendar ({monthLabel})
                    </h3>
                    <div className="hidden sm:flex items-center gap-2 text-[10px] font-bold">
                      <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">P: Present</span>
                      <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-800">OT: Overtime</span>
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">HD: Half Day</span>
                      <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800">A: Absent</span>
                    </div>
                  </div>
                  <div className="p-3 bg-white">
                    <div className="grid grid-cols-7 gap-1.5 text-center text-[10px] font-bold text-slate-400 mb-1.5">
                      <div>Sun</div>
                      <div>Mon</div>
                      <div>Tue</div>
                      <div>Wed</div>
                      <div>Thu</div>
                      <div>Fri</div>
                      <div>Sat</div>
                    </div>
                    <div className="grid grid-cols-7 gap-1.5">
                      {Array.from({ length: firstDayOfWeek }).map((_, idx) => (
                        <div key={`empty-${idx}`} className="h-12 rounded-lg bg-slate-50/50" />
                      ))}
                      {Array.from({ length: daysInMonth }).map((_, idx) => {
                        const dayNum = idx + 1;
                        const dayKey = `${employeeAttendanceMonth}-${String(dayNum).padStart(2, "0")}`;
                        const rec = recordByDay.get(dayKey);
                        return (
                          <div
                            key={dayKey}
                            title={
                              rec
                                ? `${formatDate(dayKey)} — ${rec.status}${rec.site?.name ? ` (${rec.site.name})` : ""}`
                                : `${formatDate(dayKey)} — No record`
                            }
                            className={`h-12 rounded-lg border p-1 flex flex-col items-center justify-between text-[10px] ${
                              rec ? statusBadgeClass(rec.status) : "bg-slate-50 text-slate-400 border-slate-100"
                            }`}
                          >
                            <span className="font-mono font-bold leading-none self-start">{dayNum}</span>
                            <span className="font-black text-[11px] leading-none">
                              {rec ? shortStatusCode(rec.status) : "—"}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Detailed Daily Log Table */}
                <div className="rounded-xl border border-slate-200 overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                      Daily Check-In / Check-Out Log ({empRecordsForMonth.length})
                    </h3>
                  </div>
                  {empRecordsForMonth.length === 0 ? (
                    <div className="p-4 text-xs text-slate-500">
                      No attendance entries recorded for {selectedAttendanceEmployee.name} in {monthLabel}.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                      {empRecordsForMonth.map((rec: any) => (
                        <div key={rec.id} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900">
                              {formatDate(rec.workDate)}
                              {rec.site?.name ? ` • ${rec.site.name}` : ""}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              In: {formatIstTime(rec.checkInAt)} • Out: {formatIstTime(rec.checkOutAt)}
                              {rec.shift ? ` • ${rec.shift}` : ""}
                            </div>
                            {rec.notes && (
                              <div className="text-[11px] text-slate-600 mt-0.5">{rec.notes}</div>
                            )}
                          </div>
                          <span
                            className={`shrink-0 text-[10px] font-bold px-2 py-0.5 rounded border ${statusBadgeClass(rec.status)}`}
                          >
                            {rec.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Modal Footer */}
              <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={closeEmployeeAttendance}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 transition-colors"
                >
                  Close
                </button>
                <Link
                  href="/attendance"
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors"
                >
                  <span>Open Employee Attendance</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          </div>
        );
      })()}
      <StockAttachmentViewerModal
        isOpen={!!stockAttachmentViewer}
        onClose={() => setStockAttachmentViewer(null)}
        attachments={stockAttachmentViewer?.entry?.attachments}
        activeIndex={stockAttachmentViewer?.index ?? 0}
        onSelectIndex={(idx) =>
          setStockAttachmentViewer((prev) => (prev ? { ...prev, index: idx } : null))
        }
        title={(selectedMaterialDetail || selectedMaterialSummary)?.name}
        subtitle={
          stockAttachmentViewer?.entry
            ? [
                stockAttachmentViewer.entry.type,
                stockAttachmentViewer.entry.date
                  ? formatDate(stockAttachmentViewer.entry.date)
                  : null,
                stockAttachmentViewer.entry.storeName,
                stockAttachmentViewer.entry.vendorName,
                stockAttachmentViewer.entry.referenceDoc
                  ? `Ref: ${stockAttachmentViewer.entry.referenceDoc}`
                  : null,
              ]
                .filter(Boolean)
                .join(" • ")
            : undefined
        }
      />
    </div>
  </Shell>
  );
}
