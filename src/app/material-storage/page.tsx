"use client";

import React, { useEffect, useState, useMemo, useCallback } from "react";
import Link from "next/link";
import Shell from "@/components/layout/Shell";
import { PageHeader } from "@/components/ui/PageHeader";
import { Alert } from "@/components/ui/Alert";
import { FileUpload } from "@/components/ui/FileUpload";
import SearchableSelect from "@/components/ui/SearchableSelect";
import { useActiveSite } from "@/hooks/useActiveSite";
import { resolveInitialMenuDate, useActiveDateSync } from "@/hooks/useActiveDate";
import { istDateKey } from "@/lib/ist-date";
import { formatQuantity } from "@/lib/formatters";
import { getMaterialStoreQty, pickBestDispatchStoreId, DispatchStockBalance } from "@/lib/dispatch-store";
import {
  MaterialThumbnail,
  ReceiptImagesBadge,
  useMaterialStockImages,
} from "@/components/materials/MaterialStockImages";
import {
  Boxes,
  PackageMinus,
  Search,
  Filter,
  Calendar,
  Plus,
  RefreshCw,
  Building2,
  User,
  Clock,
  CheckCircle2,
  FileText,
  Paperclip,
  X,
  ExternalLink,
  ChevronDown,
  Warehouse,
  AlertTriangle,
  RotateCcw,
  ArrowDownLeft,
  ArrowUpRight,
  ArrowRight,
} from "lucide-react";

interface StorageMovement {
  id: string;
  materialId: string;
  materialName: string;
  materialSku: string;
  materialCategory: string;
  totalMaterial: number;
  issuedMaterial: number;
  remainingMaterial: number;
  unit: string;
  storeId: string;
  storeName: string;
  projectId: string;
  projectName: string;
  projectCode: string;
  siteId: string;
  siteName: string;
  responsiblePerson: string;
  issuedBy: string;
  issuedByRole: string;
  creationDate: string;
  status: string;
  notes: string;
  movementType?: string;
  isReturn?: boolean;
  quantity?: number;
  attachments?: Array<{
    id: string;
    fileId: string;
    fileName: string;
    mimeType: string;
    category: string;
  }>;
}

interface MaterialOption {
  id: string;
  name: string;
  sku: string;
  unitCode: string;
  categoryName?: string;
  quantityOnHand?: number;
  receiptStock: number;
  returnStock: number;
  inwardStock: number;
  outwardStock: number;
  totalInwardCompany?: number;
  totalOutwardCompany?: number;
  isLowStock?: boolean;
  isZeroStock?: boolean;
  siteBreakdown?: Array<{
    siteId: string;
    siteName: string;
    siteCode?: string;
    stock: number;
    inward?: number;
    outward?: number;
    stores?: Array<{
      storeId: string;
      storeName: string;
      stock: number;
      inward?: number;
      outward?: number;
    }>;
  }>;
  stockBalances?: DispatchStockBalance[];
}

interface StoreOption {
  id: string;
  name: string;
  code: string;
  siteId?: string;
}

interface ProjectOption {
  id: string;
  name: string;
  code: string;
  siteId?: string;
  siteName?: string;
}

interface PartyOption {
  id: string;
  name: string;
  partyType: string;
  phone?: string | null;
}

interface UserOption {
  id: string;
  name: string;
  role: string;
  email?: string;
}

export default function MaterialStoragePage() {
  const { activeSiteId } = useActiveSite();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [movements, setMovements] = useState<StorageMovement[]>([]);

  // Metadata options for issuing
  const [materials, setMaterials] = useState<MaterialOption[]>([]);
  const [stores, setStores] = useState<StoreOption[]>([]);
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [parties, setParties] = useState<PartyOption[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);
  // Material photos + receipt attachments for the stock table (reloads when stock reloads)
  const { getImages: getMaterialImages } = useMaterialStockImages(activeSiteId, materials);

  // Filters (Default to Today or active Dashboard date)
  const todayStr = useMemo(() => istDateKey(), []);
  const [fromDate, setFromDate] = useState<string>(() => resolveInitialMenuDate(["date", "from"]));
  const [toDate, setToDate] = useState<string>(() => resolveInitialMenuDate(["to", "date", "from"]));
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedStatus, setSelectedStatus] = useState<string>("ALL");
  const [datePreset, setDatePreset] = useState<"today" | "last7" | "month" | "all" | "custom">(() => {
    const init = resolveInitialMenuDate(["date", "from"]);
    return init === istDateKey() ? "today" : "custom";
  });

  useActiveDateSync(
    (nextDate) => {
      setFromDate(nextDate);
      setToDate(nextDate);
      setDatePreset(nextDate === todayStr ? "today" : "custom");
    },
    { syncOnMount: false }
  );

  // Modal State
  const [showIssueModal, setShowIssueModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [issueForm, setIssueForm] = useState({
    materialId: "",
    storeId: "",
    projectId: "",
    quantity: "",
    issuedToName: "",
    notes: "",
    movementAt: todayStr,
  });
  const [uploadedFile, setUploadedFile] = useState<{ url: string; name: string } | null>(null);

  // Return Modal State
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [returnForm, setReturnForm] = useState({
    issueId: "",
    materialId: "",
    storeId: "",
    projectId: "",
    quantity: "",
    returnedByName: "",
    notes: "",
    movementAt: todayStr,
  });

  const fetchMovements = async () => {
    try {
      setLoading(true);
      setError(null);

      const params = new URLSearchParams();
      if (datePreset !== "all") {
        if (fromDate) params.set("from", fromDate);
        if (toDate) params.set("to", toDate);
      }
      if (activeSiteId) params.set("siteId", activeSiteId);
      if (selectedStatus !== "ALL") params.set("status", selectedStatus);

      const res = await fetch(`/api/material-storage?${params.toString()}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load material storage data");
      }
      setMovements(json.data || []);
    } catch (err: any) {
      setError(err?.message || "Failed to load material storage");
    } finally {
      setLoading(false);
    }
  };

  const fetchMaterialsSummary = useCallback(async (siteFilter?: string) => {
    try {
      const targetSite = siteFilter !== undefined ? siteFilter : activeSiteId;
      const url = targetSite
        ? `/api/materials?siteId=${encodeURIComponent(targetSite)}`
        : "/api/materials";
      const matRes = await fetch(url);
      if (!matRes.ok) return;
      const matJson = await matRes.json();
      const rawMats = matJson.data || [];
      setMaterials(
        rawMats.map((m: any) => ({
          id: m.id,
          name: m.name,
          sku: m.sku || "",
          unitCode: m.unitCode || "UNIT",
          categoryName: m.category?.name || m.categoryName || "General",
          quantityOnHand: Number(m.totalStock ?? m.quantityOnHand ?? 0) || 0,
          receiptStock: Number(m.receiptStock ?? 0) || 0,
          returnStock: Number(m.returnStock ?? 0) || 0,
          inwardStock: Number(m.inwardStock ?? 0) || 0,
          outwardStock: Number(m.outwardStock ?? 0) || 0,
          totalInwardCompany: Number(m.totalInwardCompany ?? m.inwardStock ?? 0) || 0,
          totalOutwardCompany: Number(m.totalOutwardCompany ?? m.outwardStock ?? 0) || 0,
          isLowStock: Boolean(m.isLowStock),
          isZeroStock: Boolean(m.isZeroStock),
          siteBreakdown: Array.isArray(m.siteBreakdown) ? m.siteBreakdown : [],
          stockBalances: Array.isArray(m.stockBalances) ? m.stockBalances : [],
        }))
      );
    } catch (e) {
      console.warn("Failed loading materials inward/outward stock:", e);
    }
  }, [activeSiteId]);

  const fetchOptions = async () => {
    try {
      const [storeRes, projRes, partyRes, userRes] = await Promise.all([
        fetch("/api/stores"),
        fetch("/api/projects?limit=200"),
        fetch("/api/parties?limit=300"),
        fetch("/api/users").catch(() => null),
      ]);

      if (storeRes.ok) {
        const sJson = await storeRes.json();
        setStores(sJson.data || sJson || []);
      }

      if (projRes.ok) {
        const pJson = await projRes.json();
        const rawProjs = pJson.data || [];
        setProjects(
          rawProjs.map((p: any) => ({
            id: p.id,
            name: p.name,
            code: p.code || "",
            siteId: p.siteId || "",
            siteName: p.site?.name || "",
          }))
        );
      }

      if (partyRes && partyRes.ok) {
        const partyJson = await partyRes.json().catch(() => ({}));
        const rawParties = partyJson.data || [];
        setParties(
          rawParties.map((p: any) => ({
            id: p.id,
            name: p.name,
            partyType: p.partyType || "VENDOR",
            phone: p.phone || null,
          }))
        );
      }

      if (userRes && userRes.ok) {
        const userJson = await userRes.json().catch(() => ({}));
        const rawUsers = userJson.data || userJson.users || [];
        if (Array.isArray(rawUsers)) {
          setUsers(
            rawUsers.map((u: any) => ({
              id: u.id,
              name: u.name,
              role: u.role || "STAFF",
              email: u.email || "",
            }))
          );
        }
      }
    } catch (e) {
      console.warn("Failed loading auxiliary storage options:", e);
    }
  };

  const contractorOptions = useMemo(() => {
    const list: Array<{ value: string; label: string; subLabel?: string; badge?: string }> = [];
    const seenNames = new Set<string>();

    // 1. Registered Contractors (first)
    const contractors = parties.filter(
      (p) => p.partyType === "CONTRACTOR" || p.partyType === "BOTH"
    );
    for (const c of contractors) {
      if (!c.name || seenNames.has(c.name.trim().toLowerCase())) continue;
      seenNames.add(c.name.trim().toLowerCase());
      list.push({
        value: c.name.trim(),
        label: c.name.trim(),
        subLabel: c.phone ? `Phone: ${c.phone}` : "Contractor",
        badge: c.partyType === "BOTH" ? "Contractor & Vendor" : "Contractor",
      });
    }

    // 2. Vendors & Suppliers
    const vendors = parties.filter(
      (p) => p.partyType !== "CONTRACTOR" && p.partyType !== "BOTH"
    );
    for (const v of vendors) {
      if (!v.name || seenNames.has(v.name.trim().toLowerCase())) continue;
      seenNames.add(v.name.trim().toLowerCase());
      list.push({
        value: v.name.trim(),
        label: v.name.trim(),
        subLabel: v.phone ? `Phone: ${v.phone}` : "Vendor",
        badge: v.partyType || "Vendor",
      });
    }

    // 3. Site Supervisors & Staff Team
    for (const u of users) {
      if (!u.name || seenNames.has(u.name.trim().toLowerCase())) continue;
      seenNames.add(u.name.trim().toLowerCase());
      list.push({
        value: u.name.trim(),
        label: u.name.trim(),
        subLabel: u.email || undefined,
        badge: u.role ? u.role.replace(/_/g, " ") : "Site Staff",
      });
    }

    return list;
  }, [parties, users]);

  useEffect(() => {
    fetchOptions();
  }, []);

  useEffect(() => {
    fetchMaterialsSummary(activeSiteId);
  }, [activeSiteId, fetchMaterialsSummary]);

  useEffect(() => {
    fetchMovements();
  }, [fromDate, toDate, datePreset, activeSiteId, selectedStatus]);

  const handlePresetChange = (preset: "today" | "last7" | "month" | "all" | "custom") => {
    setDatePreset(preset);
    const now = new Date();
    const today = now.toISOString().split("T")[0];

    if (preset === "today") {
      setFromDate(today);
      setToDate(today);
    } else if (preset === "last7") {
      const d = new Date();
      d.setDate(d.getDate() - 7);
      setFromDate(d.toISOString().split("T")[0]);
      setToDate(today);
    } else if (preset === "month") {
      const start = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split("T")[0];
      setFromDate(start);
      setToDate(today);
    } else if (preset === "all") {
      setFromDate("");
      setToDate("");
    }
  };

  const handleIssueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const qty = parseFloat(issueForm.quantity);
    if (!issueForm.materialId) {
      setError("Please select a material to provide");
      return;
    }
    if (!issueForm.storeId) {
      setError("Please select the dispatch warehouse/store");
      return;
    }
    if (!issueForm.projectId) {
      setError("Please select a project");
      return;
    }
    if (isNaN(qty) || qty <= 0) {
      setError("Quantity must be greater than zero");
      return;
    }
    if (!issueForm.issuedToName.trim()) {
      setError("Please specify the contractor or person receiving the material");
      return;
    }

    try {
      setSubmitting(true);
      const res = await fetch("/api/material-storage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          materialId: issueForm.materialId,
          storeId: issueForm.storeId,
          projectId: issueForm.projectId,
          quantity: qty,
          issuedToName: issueForm.issuedToName.trim(),
          notes: issueForm.notes ? `${issueForm.notes}${uploadedFile ? ` [Attached: ${uploadedFile.name}]` : ""}` : (uploadedFile ? `[Attached: ${uploadedFile.name}]` : undefined),
          movementAt: issueForm.movementAt ? `${issueForm.movementAt}T12:00:00.000Z` : undefined,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to provide material to contractor");
      }

      setSuccessMsg("Material successfully provided to contractor and storage inventory updated!");
      setShowIssueModal(false);
      setIssueForm({
        materialId: "",
        storeId: "",
        projectId: "",
        quantity: "",
        issuedToName: "",
        notes: "",
        movementAt: todayStr,
      });
      setUploadedFile(null);
      fetchMovements();
      fetchMaterialsSummary();
    } catch (err: any) {
      setError(err?.message || "Failed to provide material to contractor");
    } finally {
      setSubmitting(false);
    }
  };

  const handleReturnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const qty = parseFloat(returnForm.quantity);
    if (!returnForm.materialId) {
      setError("Please select the material being returned");
      return;
    }
    if (!returnForm.storeId) {
      setError("Please select the warehouse/store receiving the returned material");
      return;
    }
    if (isNaN(qty) || qty <= 0) {
      setError("Return quantity must be strictly greater than zero");
      return;
    }
    if (!returnForm.returnedByName.trim()) {
      setError("Please specify the contractor or person returning the material");
      return;
    }

    try {
      setSubmitting(true);
      const res = await fetch("/api/material-storage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "return",
          issueId: returnForm.issueId || undefined,
          materialId: returnForm.materialId,
          storeId: returnForm.storeId,
          projectId: returnForm.projectId || undefined,
          quantity: qty,
          returnedByName: returnForm.returnedByName.trim(),
          notes: returnForm.notes ? returnForm.notes.trim() : undefined,
          movementAt: returnForm.movementAt ? `${returnForm.movementAt}T12:00:00.000Z` : undefined,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to return material to storage");
      }

      setSuccessMsg(`Unused material (${qty}) successfully returned to storage! Live stock balance has been updated.`);
      setShowReturnModal(false);
      setReturnForm({
        issueId: "",
        materialId: "",
        storeId: "",
        projectId: "",
        quantity: "",
        returnedByName: "",
        notes: "",
        movementAt: todayStr,
      });
      fetchMovements();
      fetchMaterialsSummary();
    } catch (err: any) {
      setError(err?.message || "Failed to return material to storage");
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenReturnForIssue = (item: StorageMovement) => {
    setReturnForm({
      issueId: item.id,
      materialId: item.materialId,
      storeId: item.storeId,
      projectId: item.projectId || "",
      quantity: String(item.issuedMaterial > 0 ? item.issuedMaterial : ""),
      returnedByName: item.responsiblePerson || "",
      notes: `Unused material returned from ${item.responsiblePerson || "contractor"}`,
      movementAt: todayStr,
    });
    setShowReturnModal(true);
  };

  // Filtered materials for Inward / Outward stock summary
  const filteredMaterials = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    if (!q) return materials;
    return materials.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.sku.toLowerCase().includes(q) ||
        (m.categoryName || "").toLowerCase().includes(q) ||
        (m.siteBreakdown || []).some(
          (sb) =>
            sb.siteName.toLowerCase().includes(q) ||
            (sb.stores || []).some((st) => st.storeName.toLowerCase().includes(q))
        )
    );
  }, [materials, searchTerm]);

  // Filtered movements based on search query
  const filteredMovements = useMemo(() => {
    return movements.filter((m) => {
      const q = searchTerm.toLowerCase().trim();
      if (!q) return true;
      return (
        m.materialName.toLowerCase().includes(q) ||
        m.materialSku.toLowerCase().includes(q) ||
        m.materialCategory.toLowerCase().includes(q) ||
        m.projectName.toLowerCase().includes(q) ||
        m.siteName.toLowerCase().includes(q) ||
        m.responsiblePerson.toLowerCase().includes(q) ||
        m.issuedBy.toLowerCase().includes(q)
      );
    });
  }, [movements, searchTerm]);

  // Summary Metrics
  const metrics = useMemo(() => {
    let totalIssuedQty = 0;
    let totalRemainingQty = 0;
    let totalInitialQty = 0;

    filteredMovements.forEach((m) => {
      totalIssuedQty += m.issuedMaterial;
      totalRemainingQty += m.remainingMaterial;
      totalInitialQty += m.totalMaterial;
    });

    return {
      count: filteredMovements.length,
      totalIssuedQty,
      totalRemainingQty,
      totalInitialQty,
    };
  }, [filteredMovements]);

  return (
    <Shell>
      <div className="space-y-6 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Header */}
        <PageHeader
          title="Material Storage & Contractor Dispatches"
          subtitle="Track warehouse storage levels, record materials provided to contractors, and manage site returns."
        >
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                fetchMovements();
                fetchMaterialsSummary();
              }}
              disabled={loading}
              className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors"
              title="Refresh Storage Records"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              onClick={() => {
                setReturnForm({
                  issueId: "",
                  materialId: "",
                  storeId: "",
                  projectId: "",
                  quantity: "",
                  returnedByName: "",
                  notes: "",
                  movementAt: todayStr,
                });
                setShowReturnModal(true);
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Return Material
            </button>
            <button
              onClick={() => setShowIssueModal(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-amber-600 hover:bg-amber-700 text-white shadow-sm transition-colors"
            >
              <PackageMinus className="w-4 h-4" />
              Provide to Contractor
            </button>
          </div>
        </PageHeader>

        {error && (
          <Alert tone="error" title="Storage Operation Notice" onDismiss={() => setError(null)}>
            {error}
          </Alert>
        )}

        {successMsg && (
          <Alert tone="success" title="Success" onDismiss={() => setSuccessMsg(null)}>
            {successMsg}
          </Alert>
        )}

        {/* KPI Summary Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs">
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-medium uppercase tracking-wider">
              <span>Total Transactions</span>
              <Boxes className="w-4 h-4 text-blue-500" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
              {metrics.count}
            </div>
            <div className="mt-1 text-xs text-slate-500">Recorded transactions in period</div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs">
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-medium uppercase tracking-wider">
              <span>Total Provided to Contractor</span>
              <PackageMinus className="w-4 h-4 text-amber-500" />
            </div>
            <div className="mt-2 text-2xl font-bold text-amber-600 dark:text-amber-400">
              {formatQuantity(metrics.totalIssuedQty)}
            </div>
            <div className="mt-1 text-xs text-slate-500">Provided to contractors at worksites</div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs">
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-medium uppercase tracking-wider">
              <span>Remaining In Store</span>
              <Warehouse className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="mt-2 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              {formatQuantity(metrics.totalRemainingQty)}
            </div>
            <div className="mt-1 text-xs text-slate-500">Live stock balance</div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs">
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-medium uppercase tracking-wider">
              <span>Initial Available</span>
              <Boxes className="w-4 h-4 text-purple-500" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-800 dark:text-slate-200">
              {formatQuantity(metrics.totalInitialQty)}
            </div>
            <div className="mt-1 text-xs text-slate-500">Provided + Remaining balance</div>
          </div>
        </div>

        {/* Mega Filter Header */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4 shadow-xs">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            {/* Search Input */}
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search material, SKU, site, project, receiver..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-8 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              {searchTerm && (
                <button
                  onClick={() => setSearchTerm("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Quick Date Presets */}
            <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 dark:bg-slate-800/60 p-1 rounded-lg">
              {(
                [
                  { id: "today", label: "Today" },
                  { id: "last7", label: "7 Days" },
                  { id: "month", label: "This Month" },
                  { id: "all", label: "All Time" },
                  { id: "custom", label: "Custom" },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  onClick={() => handlePresetChange(preset.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all ${
                    datePreset === preset.id
                      ? "bg-white dark:bg-slate-700 text-amber-600 dark:text-amber-400 font-semibold shadow-xs"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Secondary Filter Row */}
          <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
            {datePreset === "custom" && (
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-slate-400" />
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200"
                />
                <span className="text-xs text-slate-400">to</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200"
                />
              </div>
            )}

            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-500">Status:</span>
              <select
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200"
              >
                <option value="ALL">All Statuses</option>
                <option value="ISSUED">Provided to Contractor</option>
                <option value="RETURNED">Returned by Contractor</option>
                <option value="COMPLETED">Completed</option>
              </select>
            </div>

            <button
              onClick={() => {
                setSearchTerm("");
                setSelectedStatus("ALL");
                handlePresetChange("today");
              }}
              className="ml-auto text-xs text-slate-500 hover:text-amber-600 transition-colors"
            >
              Reset Filters
            </button>
          </div>
        </div>

        {/* Every Material — Inward & Outward Stock Section */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Boxes className="w-4 h-4 text-amber-500 shrink-0" />
                <span>All Materials — Inward &amp; Outward Stock</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Inward stock (Receipt &amp; Return) vs Outward stock (Provided) and live remaining store balance for every material.
              </p>
            </div>
            <span className="self-start sm:self-auto text-xs font-mono font-bold bg-slate-200/80 dark:bg-slate-800 text-slate-800 dark:text-slate-200 px-2.5 py-1 rounded whitespace-nowrap shrink-0">
              {filteredMaterials.length} Materials
            </span>
          </div>

          {filteredMaterials.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No materials match your search filter.
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse min-w-[760px]">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-900 text-slate-200 font-semibold text-xs uppercase tracking-wider">
                      <th className="py-3 px-4">Material &amp; Category</th>
                      <th className="py-3 px-4">Unit</th>
                      <th className="py-3 px-4 text-right">Inward Stock</th>
                      <th className="py-3 px-4 text-right">Outward Stock</th>
                      <th className="py-3 px-4 text-right">Remaining Stock</th>
                      <th className="py-3 px-4">Site Stores</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredMaterials.map((m) => {
                      const activeSites = (m.siteBreakdown || []).filter(
                        (sb) => (sb.inward || 0) > 0 || (sb.outward || 0) > 0 || sb.stock > 0
                      );
                      const remaining = Number(m.quantityOnHand ?? 0) || 0;
                      return (
                        <tr key={m.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3">
                              <MaterialThumbnail name={m.name} images={getMaterialImages(m.id)} />
                              <div className="min-w-0">
                                <Link
                                  href={`/materials/${m.id}`}
                                  className="font-semibold text-slate-900 dark:text-slate-100 hover:text-amber-600 transition-colors block"
                                >
                                  {m.name}
                                </Link>
                                <div className="text-xs text-slate-500 mt-0.5">
                                  {m.categoryName || "General"} &bull; <span className="font-mono">{m.sku}</span>
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                              {m.unitCode}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <span className="inline-flex items-center justify-end gap-1 font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                              <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              <span>
                                {m.inwardStock > 0
                                  ? `+${formatQuantity(m.inwardStock, m.unitCode)}`
                                  : formatQuantity(0, m.unitCode)}
                              </span>
                            </span>
                            {(m.receiptStock > 0 || m.returnStock > 0) && (
                              <div className="mt-0.5 flex items-center justify-end gap-1 flex-wrap text-[10px] font-semibold">
                                {m.receiptStock > 0 && (
                                  <ReceiptImagesBadge
                                    name={m.name}
                                    unitCode={m.unitCode}
                                    images={getMaterialImages(m.id)}
                                    className="px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-800 border border-emerald-200/70"
                                  >
                                    Receipt +{formatQuantity(m.receiptStock)}
                                  </ReceiptImagesBadge>
                                )}
                                {m.returnStock > 0 && (
                                  <span className="px-1.5 py-0.2 rounded bg-purple-50 text-purple-800 border border-purple-200/70">
                                    Return +{formatQuantity(m.returnStock)}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <span className="inline-flex items-center justify-end gap-1 font-bold text-amber-700 dark:text-amber-400 tabular-nums">
                              <ArrowUpRight className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                              <span>
                                {m.outwardStock > 0
                                  ? `-${formatQuantity(m.outwardStock, m.unitCode)}`
                                  : formatQuantity(0, m.unitCode)}
                              </span>
                            </span>
                            {m.outwardStock > 0 && (
                              <div className="mt-0.5 flex justify-end text-[10px] font-semibold">
                                <span className="px-1.5 py-0.2 rounded bg-amber-50 text-amber-800 border border-amber-200/70">
                                  Provided -{formatQuantity(m.outwardStock)}
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="font-black text-slate-900 dark:text-slate-100 tabular-nums">
                              {formatQuantity(remaining, m.unitCode)}
                            </div>
                            {m.isZeroStock ? (
                              <span className="text-[10px] font-bold text-rose-600">Out of Stock</span>
                            ) : m.isLowStock ? (
                              <span className="text-[10px] font-bold text-amber-600">Low Stock</span>
                            ) : null}
                          </td>
                          <td className="py-3 px-4">
                            {activeSites.length === 0 ? (
                              <span className="text-xs text-slate-400">—</span>
                            ) : (
                              <div className="flex flex-wrap gap-1.5 max-w-[260px]">
                                {activeSites.slice(0, 3).map((sb) => (
                                  <span
                                    key={sb.siteId}
                                    title={`${sb.siteName}: In +${sb.inward ?? 0} | Out -${sb.outward ?? 0} | Rem ${sb.stock} ${m.unitCode}`}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-700 dark:text-slate-300"
                                  >
                                    <span className="truncate max-w-[110px] font-medium">{sb.siteName}:</span>
                                    <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                                      {formatQuantity(sb.stock)}
                                    </span>
                                  </span>
                                ))}
                                {activeSites.length > 3 && (
                                  <span className="text-[11px] text-slate-500 font-medium">
                                    +{activeSites.length - 3} more
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  const autoStoreId = pickBestDispatchStoreId(m, stores, activeSiteId);
                                  setIssueForm({
                                    ...issueForm,
                                    materialId: m.id,
                                    storeId: autoStoreId,
                                  });
                                  setShowIssueModal(true);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-xs font-bold transition cursor-pointer"
                              >
                                Provide
                              </button>
                              <Link
                                href={`/materials/${m.id}`}
                                className="inline-flex items-center gap-1 text-xs font-bold text-slate-600 hover:text-amber-600"
                              >
                                <span>History</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </Link>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards */}
              <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800 p-3 space-y-3 bg-slate-50/50 dark:bg-slate-950/30">
                {filteredMaterials.map((m) => {
                  const remaining = Number(m.quantityOnHand ?? 0) || 0;
                  const activeSites = (m.siteBreakdown || []).filter(
                    (sb) => (sb.inward || 0) > 0 || (sb.outward || 0) > 0 || sb.stock > 0
                  );
                  return (
                    <div
                      key={`mat-card-${m.id}`}
                      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-2.5 shadow-2xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex items-center gap-2.5">
                          <MaterialThumbnail name={m.name} images={getMaterialImages(m.id)} size="sm" />
                          <div className="min-w-0">
                            <Link
                              href={`/materials/${m.id}`}
                              className="font-bold text-slate-900 dark:text-slate-100 hover:text-amber-600 text-sm block"
                            >
                              {m.name}
                            </Link>
                            <div className="text-xs text-slate-500">
                              {m.categoryName || "General"} &bull; <span className="font-mono">{m.sku}</span>
                            </div>
                          </div>
                        </div>
                        <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 shrink-0">
                          {m.unitCode}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 bg-slate-50 dark:bg-slate-800/60 p-2.5 rounded-lg text-center border border-slate-200/70 dark:border-slate-700/60">
                        <div>
                          <div className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">
                            Inward
                          </div>
                          <div className="text-xs font-black text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5">
                            {m.inwardStock > 0
                              ? `+${formatQuantity(m.inwardStock, m.unitCode)}`
                              : formatQuantity(0, m.unitCode)}
                          </div>
                          {(m.receiptStock > 0 || m.returnStock > 0) && (
                            <div className="text-[9px] text-slate-500 mt-0.5 leading-tight">
                              {m.receiptStock > 0 ? `Rcv +${formatQuantity(m.receiptStock)}` : ""}
                              {m.receiptStock > 0 && m.returnStock > 0 ? " • " : ""}
                              {m.returnStock > 0 ? `Ret +${formatQuantity(m.returnStock)}` : ""}
                            </div>
                          )}
                          {m.receiptStock > 0 && getMaterialImages(m.id).receipts.length > 0 && (
                            <div className="mt-1 flex justify-center text-[10px] font-semibold">
                              <ReceiptImagesBadge
                                name={m.name}
                                unitCode={m.unitCode}
                                images={getMaterialImages(m.id)}
                                className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200/70"
                                hideWhenEmpty
                              >
                                Receipts
                              </ReceiptImagesBadge>
                            </div>
                          )}
                        </div>
                        <div className="border-x border-slate-200 dark:border-slate-700 px-1">
                          <div className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-400">
                            Outward
                          </div>
                          <div className="text-xs font-black text-amber-700 dark:text-amber-400 tabular-nums mt-0.5">
                            {m.outwardStock > 0
                              ? `-${formatQuantity(m.outwardStock, m.unitCode)}`
                              : formatQuantity(0, m.unitCode)}
                          </div>
                          {m.outwardStock > 0 && (
                            <div className="text-[9px] text-amber-700/80 mt-0.5 leading-tight">
                              Provided
                            </div>
                          )}
                        </div>
                        <div>
                          <div className="text-[10px] font-bold uppercase text-slate-500">Remaining</div>
                          <div className="text-xs font-black text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                            {formatQuantity(remaining, m.unitCode)}
                          </div>
                        </div>
                      </div>

                      {activeSites.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {activeSites.map((sb) => (
                            <span
                              key={sb.siteId}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px] text-slate-700 dark:text-slate-300"
                            >
                              <span className="font-medium">{sb.siteName}:</span>
                              <span className="text-emerald-700 font-semibold">+{formatQuantity(sb.inward ?? 0)}</span>
                              <span className="text-slate-400">/</span>
                              <span className="text-amber-700 font-semibold">-{formatQuantity(sb.outward ?? 0)}</span>
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800">
                        <Link
                          href={`/materials/${m.id}`}
                          className="inline-flex items-center gap-1 text-xs font-bold text-amber-600 hover:text-amber-700"
                        >
                          <span>Stock History</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => {
                            const autoStoreId = pickBestDispatchStoreId(m, stores, activeSiteId);
                            setIssueForm({
                              ...issueForm,
                              materialId: m.id,
                              storeId: autoStoreId,
                            });
                            setShowIssueModal(true);
                          }}
                          className="px-3 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-xs font-bold"
                        >
                          Provide
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Content Section: Desktop Table & Mobile Cards */}
        {loading ? (
          <div className="py-20 text-center">
            <RefreshCw className="w-8 h-8 animate-spin mx-auto text-amber-500 mb-3" />
            <p className="text-sm text-slate-500">Loading storage movements and stock ledger...</p>
          </div>
        ) : filteredMovements.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center">
            <Boxes className="w-12 h-12 mx-auto text-slate-300 dark:text-slate-600 mb-3" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              No storage records found
            </h3>
            <p className="text-sm text-slate-500 max-w-sm mx-auto mt-1">
              No materials were provided to contractors matching the selected period or filters.
            </p>
            <div className="mt-4 flex items-center justify-center gap-2">
              <button
                onClick={() => setShowIssueModal(true)}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-amber-600 text-white hover:bg-amber-700 transition-colors"
              >
                <PackageMinus className="w-4 h-4" />
                Provide to Contractor Now
              </button>
            </div>
          </div>
        ) : (
          <div>
            {/* Desktop Table View (hidden on mobile) */}
            <div className="hidden md:block overflow-x-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-slate-600 dark:text-slate-300 font-semibold text-xs uppercase tracking-wider">
                    <th className="py-3 px-4">Material & Category</th>
                    <th className="py-3 px-4 text-right">Total Material</th>
                    <th className="py-3 px-4 text-right">Provided to Contractor</th>
                    <th className="py-3 px-4 text-right">Remaining Material</th>
                    <th className="py-3 px-4">Site & Project</th>
                    <th className="py-3 px-4">Responsible Person</th>
                    <th className="py-3 px-4">Dispatched By</th>
                    <th className="py-3 px-4">Creation Date</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4 text-center">Attachments</th>
                    <th className="py-3 px-4 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredMovements.map((item) => (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {item.materialName}
                        </div>
                        <div className="text-xs text-slate-500">
                          {item.materialCategory} &bull; <span className="font-mono">{item.materialSku}</span>
                        </div>
                      </td>

                      <td className="py-3 px-4 text-right font-medium text-slate-700 dark:text-slate-300">
                        {formatQuantity(item.totalMaterial)} {item.unit}
                      </td>

                      <td className="py-3 px-4 text-right">
                        {item.status === "RETURNED" ? (
                          <div>
                            <span className="font-bold text-emerald-600 dark:text-emerald-400">
                              +{formatQuantity(Math.abs(item.issuedMaterial))} {item.unit}
                            </span>
                            <div className="text-[10px] text-emerald-700 dark:text-emerald-300 font-semibold">
                              Returned to Store
                            </div>
                          </div>
                        ) : (
                          <span className="font-bold text-amber-600 dark:text-amber-400">
                            {formatQuantity(item.issuedMaterial)} {item.unit}
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                        {formatQuantity(item.remainingMaterial)} {item.unit}
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-800 dark:text-slate-200">
                          {item.siteName}
                        </div>
                        <div className="text-xs text-slate-500">
                          {item.projectName}
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        <div className="inline-flex items-center gap-1.5 text-slate-800 dark:text-slate-200 font-medium">
                          <User className="w-3.5 h-3.5 text-slate-400" />
                          <span>{item.responsiblePerson}</span>
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        <div className="text-slate-700 dark:text-slate-300">{item.issuedBy}</div>
                        <div className="text-[11px] text-slate-400">{item.issuedByRole}</div>
                      </td>

                      <td className="py-3 px-4 text-slate-600 dark:text-slate-400 text-xs whitespace-nowrap">
                        <div className="flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          <span>{new Date(item.creationDate).toLocaleDateString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}</span>
                        </div>
                      </td>

                      <td className="py-3 px-4 text-center">
                        {item.status === "RETURNED" ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                            <CheckCircle2 className="w-3 h-3" />
                            RETURNED
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                            <CheckCircle2 className="w-3 h-3" />
                            {item.status}
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-center">
                        {item.attachments && item.attachments.length > 0 ? (
                          <div className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 font-medium hover:underline">
                            <Paperclip className="w-3.5 h-3.5" />
                            <span>{item.attachments.length} file{item.attachments.length > 1 ? "s" : ""}</span>
                          </div>
                        ) : item.notes && item.notes.includes("[Attached:") ? (
                          <span className="text-xs text-slate-400 italic">Photo attached</span>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        {item.status !== "RETURNED" && item.issuedMaterial > 0 ? (
                          <button
                            type="button"
                            onClick={() => handleOpenReturnForIssue(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 transition-colors shadow-2xs"
                            title="Return unused material from this contractor back into storage"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Return Unused</span>
                          </button>
                        ) : item.status === "RETURNED" ? (
                          <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-800">
                            Added to Storage
                          </span>
                        ) : (
                          <span className="text-slate-400 text-xs">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card View (hidden on desktop) */}
            <div className="block md:hidden space-y-3">
              {filteredMovements.map((item) => (
                <div
                  key={item.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-xs space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="font-semibold text-slate-900 dark:text-slate-100 text-base">
                        {item.materialName}
                      </h4>
                      <p className="text-xs text-slate-500">
                        {item.materialCategory} &bull; <span className="font-mono">{item.materialSku}</span>
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                      {item.status}
                    </span>
                  </div>

                  {/* Stock Quantities Grid */}
                  <div className="grid grid-cols-3 gap-2 bg-slate-50 dark:bg-slate-800/50 p-2.5 rounded-lg text-xs">
                    <div>
                      <span className="text-slate-500 block">Total</span>
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {formatQuantity(item.totalMaterial)} {item.unit}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Provided to Contractor</span>
                      <span className="font-bold text-amber-600 dark:text-amber-400">
                        {formatQuantity(item.issuedMaterial)} {item.unit}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Remaining</span>
                      <span className="font-bold text-emerald-600 dark:text-emerald-400">
                        {formatQuantity(item.remainingMaterial)} {item.unit}
                      </span>
                    </div>
                  </div>

                  <div className="text-xs space-y-1 text-slate-600 dark:text-slate-400">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Site & Project:</span>
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {item.siteName} &bull; {item.projectName}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Responsible Person:</span>
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {item.responsiblePerson}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Dispatched By:</span>
                      <span>{item.issuedBy} ({item.issuedByRole})</span>
                    </div>
                    <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800">
                      <span className="text-slate-500">Date:</span>
                      <span>
                        {new Date(item.creationDate).toLocaleDateString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                        })}
                      </span>
                    </div>
                  </div>

                  {item.notes && (
                    <div className="text-xs bg-slate-50 dark:bg-slate-800 p-2 rounded text-slate-600 dark:text-slate-300">
                      <span className="font-medium text-slate-700 dark:text-slate-200">Notes: </span>
                      {item.notes}
                    </div>
                  )}

                  {item.status !== "RETURNED" && item.issuedMaterial > 0 && (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleOpenReturnForIssue(item)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 transition-colors w-full justify-center"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Return Unused Material to Storage</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Issue Material Modal */}
        {showIssueModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-xl space-y-5 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <PackageMinus className="w-5 h-5 text-amber-600" />
                  <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    Provide Material to Contractor
                  </h3>
                </div>
                <button
                  onClick={() => setShowIssueModal(false)}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleIssueSubmit} className="space-y-4">
                {/* Material Select */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                    Select Material to Provide *
                  </label>
                  <SearchableSelect
                    options={materials.map((m) => ({
                      value: m.id,
                      label: m.name,
                      subLabel: m.categoryName ? `${m.categoryName}` : undefined,
                      badge: `Stock: ${m.quantityOnHand || 0} ${m.unitCode}`,
                    }))}
                    value={issueForm.materialId}
                    onChange={(val) => {
                      const selectedMat = materials.find((m) => m.id === val);
                      const autoStoreId = val ? pickBestDispatchStoreId(selectedMat, stores, activeSiteId) : "";
                      setIssueForm({ ...issueForm, materialId: val, storeId: autoStoreId });
                    }}
                    placeholder="-- Choose Material to Provide --"
                    searchPlaceholder="Type to search material name or category..."
                    required
                  />
                </div>

                {/* Warehouse & Project */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                      Dispatch Store / Warehouse *
                    </label>
                    <SearchableSelect
                      options={(() => {
                        const selectedMat = materials.find((m) => m.id === issueForm.materialId);
                        return stores.map((s) => {
                          const storeQty = getMaterialStoreQty(selectedMat, s.id);
                          return {
                            value: s.id,
                            label: s.name,
                            badge:
                              selectedMat && storeQty !== null
                                ? `Stock: ${storeQty} ${selectedMat.unitCode}`
                                : s.code || "Store",
                          };
                        });
                      })()}
                      value={issueForm.storeId}
                      onChange={(val) => setIssueForm({ ...issueForm, storeId: val })}
                      placeholder="-- Select Store --"
                      searchPlaceholder="Search warehouse or store..."
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                      Destination Project *
                    </label>
                    <SearchableSelect
                      options={projects.map((p) => ({
                        value: p.id,
                        label: p.name,
                        subLabel: p.siteName ? `${p.siteName}` : undefined,
                        badge: p.code || undefined,
                      }))}
                      value={issueForm.projectId}
                      onChange={(val) => setIssueForm({ ...issueForm, projectId: val })}
                      placeholder="-- Select Project --"
                      searchPlaceholder="Search destination project..."
                      required
                    />
                  </div>
                </div>

                {/* Quantity & Date */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                      Quantity to Provide to Contractor *
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0.01"
                      required
                      placeholder="e.g. 50"
                      value={issueForm.quantity}
                      onChange={(e) => setIssueForm({ ...issueForm, quantity: e.target.value })}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                      Date Provided *
                    </label>
                    <input
                      type="date"
                      required
                      value={issueForm.movementAt}
                      onChange={(e) => setIssueForm({ ...issueForm, movementAt: e.target.value })}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                </div>

                {/* Responsible Person */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                    Contractor / Responsible Person (Receiver) *
                  </label>
                  <SearchableSelect
                    options={contractorOptions}
                    value={issueForm.issuedToName}
                    onChange={(val) => setIssueForm({ ...issueForm, issuedToName: val })}
                    placeholder="-- Select or Search Contractor (Receiver) --"
                    searchPlaceholder="Type contractor name, phone, or enter custom name..."
                    allowCustom={true}
                    required
                  />
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    Choose from registered contractors or type a custom receiver name.
                  </p>
                </div>

                {/* Notes */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                    Dispatch Notes / Remarks
                  </label>
                  <textarea
                    rows={2}
                    placeholder="e.g. Provided to contractor for 2nd floor slab casting..."
                    value={issueForm.notes}
                    onChange={(e) => setIssueForm({ ...issueForm, notes: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                {/* File / Photo Upload */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                    Attachment / Delivery Slip Photo
                  </label>
                  <FileUpload
                    value={uploadedFile}
                    onChange={setUploadedFile}
                    entityType="STOCK_MOVEMENT"
                    projectId={issueForm.projectId || undefined}
                    category="DELIVERY_CHALLAN"
                    label="Upload Delivery Slip / Loading Photo"
                  />
                </div>

                {/* Action Buttons */}
                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setShowIssueModal(false)}
                    className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold rounded-lg bg-amber-600 hover:bg-amber-700 text-white shadow-sm transition-colors disabled:opacity-50"
                  >
                    {submitting ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        Recording...
                      </>
                    ) : (
                      <>
                        <PackageMinus className="w-4 h-4" />
                        Confirm & Provide to Contractor
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
        {/* Return Material Modal */}
        {showReturnModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-xl space-y-5 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <RotateCcw className="w-5 h-5 text-emerald-600" />
                  <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    Return Unused Material to Storage
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowReturnModal(false)}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleReturnSubmit} className="space-y-4">
                {/* Material Select */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                    Select Material *
                  </label>
                  <SearchableSelect
                    options={materials.map((m) => ({
                      value: m.id,
                      label: m.name,
                      subLabel: m.categoryName ? `${m.categoryName}` : undefined,
                      badge: `Stock: ${m.quantityOnHand || 0} ${m.unitCode}`,
                    }))}
                    value={returnForm.materialId}
                    onChange={(val) => setReturnForm({ ...returnForm, materialId: val })}
                    placeholder="-- Choose Material --"
                    searchPlaceholder="Type to search material name or category..."
                    required
                  />
                </div>

                {/* Receiving Store & Project */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                      Receiving Warehouse / Store *
                    </label>
                    <SearchableSelect
                      options={stores.map((s) => ({
                        value: s.id,
                        label: s.name,
                        badge: s.code || "Store",
                      }))}
                      value={returnForm.storeId}
                      onChange={(val) => setReturnForm({ ...returnForm, storeId: val })}
                      placeholder="-- Select Store --"
                      searchPlaceholder="Search warehouse or store..."
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                      Project (Source of Return)
                    </label>
                    <SearchableSelect
                      options={[
                        { value: "", label: "-- None / General Yard --" },
                        ...projects.map((p) => ({
                          value: p.id,
                          label: p.name,
                          subLabel: p.siteName ? `${p.siteName}` : undefined,
                          badge: p.code || undefined,
                        })),
                      ]}
                      value={returnForm.projectId}
                      onChange={(val) => setReturnForm({ ...returnForm, projectId: val })}
                      placeholder="-- Optional: Select Project --"
                      searchPlaceholder="Search project..."
                    />
                  </div>
                </div>

                {/* Return Quantity & Return Date */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                      Unused Return Quantity *
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0.01"
                      required
                      placeholder="e.g. 10"
                      value={returnForm.quantity}
                      onChange={(e) => setReturnForm({ ...returnForm, quantity: e.target.value })}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                      Return Date *
                    </label>
                    <input
                      type="date"
                      required
                      value={returnForm.movementAt}
                      onChange={(e) => setReturnForm({ ...returnForm, movementAt: e.target.value })}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                {/* Returned By (Contractor / Worker) */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                    Returned by (Contractor / Person Name) *
                  </label>
                  <SearchableSelect
                    options={contractorOptions}
                    value={returnForm.returnedByName}
                    onChange={(val) => setReturnForm({ ...returnForm, returnedByName: val })}
                    placeholder="-- Select or Search Contractor (Returning) --"
                    searchPlaceholder="Type contractor name, phone, or enter custom name..."
                    allowCustom={true}
                    required
                  />
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    Choose from registered contractors or type a custom person name.
                  </p>
                </div>

                {/* Return Notes */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                    Return Remarks / Reason
                  </label>
                  <textarea
                    rows={2}
                    placeholder="e.g. 2nd floor plaster work finished; 10 unused bags returned to store..."
                    value={returnForm.notes}
                    onChange={(e) => setReturnForm({ ...returnForm, notes: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                {/* Action Buttons */}
                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setShowReturnModal(false)}
                    className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-colors disabled:opacity-50"
                  >
                    {submitting ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        Recording Return...
                      </>
                    ) : (
                      <>
                        <RotateCcw className="w-4 h-4" />
                        Confirm & Return to Storage
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </Shell>
  );
}
