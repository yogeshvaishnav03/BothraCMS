"use client";

import React, { useEffect, useState, useMemo } from "react";
import Shell from "@/components/layout/Shell";
import { formatCurrency, formatQuantity, formatCompactINR, rupeesToPaise } from "@/lib/formatters";
import { downloadCsv } from "@/lib/csv-download";
import { compressImageFile } from "@/lib/image-compression";
import { canUser } from "@/lib/permissions";
import { istDateKey } from "@/lib/ist-date";
import { useTablePagination, ShowEntriesControl, TablePagination } from "@/components/ui/ExcelTable";
import SearchableSelect from "@/components/ui/SearchableSelect";
import { useActiveSite } from "@/hooks/useActiveSite";
import { useAppSession } from "@/components/providers/AppSessionProvider";
import MeasurementFormFields, {
  getMeasurementType,
  measurementInputClass,
  type MeasurementFormValues,
} from "@/components/measurement-book/MeasurementFormFields";
import { getUnitMetadata } from "@/lib/measurement-units";
import {
  BookOpen,
  Plus,
  Search,
  Filter,
  CheckCircle2,
  XCircle,
  FileCheck,
  Receipt,
  Download,
  AlertCircle,
  Clock,
  Calculator,
  X,
  FileText,
  ChevronDown,
  ChevronRight,
  FolderPlus,
  Layers,
  Image as ImageIcon,
  History,
  Edit2,
  Trash2,
  Copy,
  Printer,
  Upload,
  ExternalLink,
  RefreshCw,
  GitPullRequest,
  Play,
} from "lucide-react";

interface AttachmentItem {
  id: string;
  entryId: string;
  fileName: string;
  fileUrl: string;
  fileSize?: number | null;
  mimeType?: string | null;
  caption?: string | null;
  version: number;
  isDeleted: boolean;
  deleteReason?: string | null;
  replacedById?: string | null;
  replaceReason?: string | null;
  uploadedBy: string;
  uploadedByName?: string | null;
  createdAt: string;
}

interface MeasurementEntryItem {
  id: string;
  organizationId: string;
  projectId: string;
  partyId: string;
  groupId?: string | null;
  subgroupId?: string | null;
  referenceNumber?: string | null;
  entryName?: string | null;
  itemDescription: string;
  measurementType: string;
  formula: string;
  unit: string;
  count: number;
  length: number;
  breadth?: number | null;
  depth?: number | null;
  grossQuantity: number;
  deduction: number;
  quantity: number;
  unitRate: number; // paise
  totalAmount: number; // paise
  status: "DRAFT" | "SUBMITTED" | "VERIFIED" | "APPROVED" | "REJECTED" | "BILLED";
  billId?: string | null;
  notes?: string | null;
  remarks?: string | null;
  measurementDate: string;
  version: number;
  isDeleted: boolean;
  createdBy: string;
  createdByName?: string | null;
  approvedBy?: string | null;
  createdAt: string;
  updatedAt: string;
  project?: { id: string; name: string; code: string; siteId?: string | null; site?: { id: string; name: string } | null };
  party?: { id: string; name: string; partyType?: string | null };
  attachments?: AttachmentItem[];
}

interface SubgroupItem {
  id: string;
  organizationId: string;
  groupId: string;
  name: string;
  type: string;
  description?: string | null;
  remarks?: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  entries?: MeasurementEntryItem[];
  entriesCount?: number;
  quantitiesByUnit?: Record<string, number>;
  totalAmount?: number;
}

interface MainGroupItem {
  id: string;
  organizationId: string;
  projectId: string;
  partyId: string;
  siteId?: string | null;
  name?: string | null;
  description?: string | null;
  createdAt: string;
  updatedAt: string;
  project?: { id: string; name: string; code: string; siteId?: string | null; site?: { id: string; name: string } | null };
  party?: { id: string; name: string; partyType?: string | null };
  subgroups: SubgroupItem[];
  subgroupsCount?: number;
  entriesCount?: number;
  quantitiesByUnit?: Record<string, number>;
  totalAmount?: number;
}

const STANDARD_ROOMS = [
  "General / Main Work Section",
  "Living Room / Hall",
  "Master Bedroom",
  "Bedroom 1",
  "Bedroom 2",
  "Kitchen",
  "Dining Area",
  "Balcony / Terrace",
  "Bathroom / Toilet",
  "Passage / Corridor",
  "Staircase",
  "External Elevation / Plaster",
  "Boundary Wall / Compound",
  "Basement / Parking",
];

const STATUS_TABS = [
  { value: "ALL", label: "All" },
  { value: "SUBMITTED", label: "To verify" },
  { value: "VERIFIED", label: "To approve" },
  { value: "APPROVED", label: "Approved" },
  { value: "BILLED", label: "Billed" },
  { value: "REJECTED", label: "Declined" },
];

function MeasurementSubgroupEntries({
  entries,
  subgroupName,
  canManageMeasurements,
  canWriteFinance,
  getStatusBadge,
  openImagesModal,
  openEditModal,
  openDuplicateMeasurementModal,
  openHistoryModal,
  handleStatusChange,
  openConvertBillModal,
  openDeleteModal,
}: {
  entries: MeasurementEntryItem[];
  subgroupName: string;
  canManageMeasurements: boolean;
  canWriteFinance: boolean;
  getStatusBadge: (status: string) => React.ReactNode;
  openImagesModal: (entry: MeasurementEntryItem) => void;
  openEditModal: (entry: MeasurementEntryItem) => void;
  openDuplicateMeasurementModal: (entry: MeasurementEntryItem) => void;
  openHistoryModal: (entryId?: string) => Promise<void> | void;
  handleStatusChange: (entryId: string, newStatus: "VERIFIED" | "APPROVED" | "REJECTED") => Promise<void> | void;
  openConvertBillModal: (entry: MeasurementEntryItem) => void;
  openDeleteModal: (entry: MeasurementEntryItem) => void;
}) {
  const pagination = useTablePagination(entries);

  if (entries.length === 0) {
    return (
      <div className="p-5 text-center text-xs text-slate-400">
        No measurements in {subgroupName} yet.
      </div>
    );
  }

  return (
    <>
      {pagination.totalRecords > 10 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-slate-100 bg-slate-50/40">
          <ShowEntriesControl
            pageSize={pagination.pageSize}
            onPageSizeChange={pagination.setPageSize}
          />
          <span className="text-[11px] text-slate-500">
            {pagination.filteredCount} {pagination.filteredCount === 1 ? "measurement" : "measurements"}
          </span>
        </div>
      )}
      <div className="lg:hidden divide-y divide-slate-100">
        {pagination.paginatedData.map((entry) => {
          const photosCount = (entry.attachments || []).filter((a) => !a.isDeleted).length;
          return (
            <div key={`m-${entry.id}`} className="p-3.5 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-sm text-slate-900">{entry.entryName || "Item"}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{entry.itemDescription}</div>
                  {entry.referenceNumber && (
                    <div className="text-[11px] text-slate-400 font-mono mt-0.5">Ref: {entry.referenceNumber}</div>
                  )}
                </div>
                <div className="shrink-0">{getStatusBadge(entry.status)}</div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="px-2 py-0.5 rounded font-semibold bg-slate-100 text-slate-800 border border-slate-200">
                  {entry.measurementType.replace(/_/g, " ")}
                </span>
                <span className="px-2 py-0.5 rounded font-mono bg-slate-50 text-slate-600 border border-slate-200">
                  {entry.formula}: {entry.count} × {entry.length}
                  {entry.breadth !== null && entry.breadth !== undefined ? ` × ${entry.breadth}` : ""}
                  {entry.depth !== null && entry.depth !== undefined ? ` × ${entry.depth}` : ""}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-2.5 text-xs">
                <div>
                  <div className="text-[10px] text-slate-500 uppercase">Net Qty</div>
                  <div className="font-mono font-bold text-slate-900">
                    {formatQuantity(entry.quantity)} {entry.unit}
                  </div>
                  {entry.deduction > 0 && (
                    <div className="text-[10px] font-mono text-rose-600">
                      Gross {formatQuantity(entry.grossQuantity)} − {formatQuantity(entry.deduction)}
                    </div>
                  )}
                </div>
                <div className="text-right">
                  <div
                    className="text-[10px] text-slate-500 uppercase truncate"
                    title={`${formatCurrency(entry.unitRate)}/${entry.unit}`}
                  >
                    Amount ({formatCompactINR(entry.unitRate)}/{entry.unit})
                  </div>
                  <div className="font-mono font-bold text-slate-900 tabular-nums" title={formatCurrency(entry.totalAmount)}>
                    {formatCompactINR(entry.totalAmount)}
                  </div>
                  {entry.measurementDate && (
                    <div className="text-[10px] text-slate-400">{entry.measurementDate.split("T")[0]}</div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  onClick={() => openImagesModal(entry)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                    photosCount > 0
                      ? "bg-amber-100 text-amber-900 hover:bg-amber-200 border border-amber-300"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  {photosCount > 0 ? `${photosCount} Evidence` : "+ Add Evidence"}
                </button>

                <div className="flex flex-wrap items-center gap-1.5 ml-auto">
                  {canManageMeasurements && entry.status !== "BILLED" && (
                    <button onClick={() => openEditModal(entry)} className="p-2 rounded-lg text-slate-600 hover:text-blue-600 hover:bg-blue-50 border border-slate-200" title="Edit">
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {canManageMeasurements && (
                    <button onClick={() => openDuplicateMeasurementModal(entry)} className="p-2 rounded-lg text-slate-600 hover:text-amber-600 hover:bg-amber-50 border border-slate-200" title="Duplicate">
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button onClick={() => openHistoryModal(entry.id)} className="p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200" title="History">
                    <History className="w-3.5 h-3.5" />
                  </button>
                  {canManageMeasurements && entry.status === "SUBMITTED" && (
                    <button onClick={() => handleStatusChange(entry.id, "VERIFIED")} className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200">
                      Verify
                    </button>
                  )}
                  {canWriteFinance && entry.status === "VERIFIED" && (
                    <button onClick={() => handleStatusChange(entry.id, "APPROVED")} className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Approve
                    </button>
                  )}
                  {canWriteFinance && entry.status === "APPROVED" && !entry.billId && (
                    <button onClick={() => openConvertBillModal(entry)} className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-purple-50 text-purple-700 border border-purple-200 inline-flex items-center gap-1">
                      <Receipt className="w-3 h-3" /> Bill
                    </button>
                  )}
                  {canManageMeasurements && entry.status !== "BILLED" && (
                    <button onClick={() => openDeleteModal(entry)} className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 border border-rose-200" title="Delete">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <div className="hidden lg:block overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold uppercase tracking-wider text-[11px]">
              <th className="py-2.5 px-2">Work</th>
              <th className="py-2.5 px-2">Size</th>
              <th className="py-2.5 px-2 text-right">Quantity</th>
              <th className="py-2.5 px-2 text-right font-bold text-slate-900">Amount</th>
              <th className="py-2.5 px-2">Status</th>
              <th className="py-2.5 px-2 text-center">Photos</th>
              <th className="py-2.5 px-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {pagination.paginatedData.map((entry) => {
              const photosCount = (entry.attachments || []).filter((a) => !a.isDeleted).length;

              return (
                <tr key={entry.id} className="hover:bg-amber-50/40 transition">
                  {/* Column 1: Work Item & Ref */}
                  <td className="py-2.5 px-2 max-w-[240px]">
                    <div className="font-bold text-slate-900 text-sm">
                      {entry.entryName || "Item"}
                    </div>
                    <div className="text-[11px] text-slate-500 line-clamp-1">
                      {entry.itemDescription}
                    </div>
                    {entry.referenceNumber && (
                      <span className="text-[10px] text-slate-400 font-mono block mt-0.5">
                        Ref: {entry.referenceNumber}
                      </span>
                    )}
                  </td>

                  {/* Column 2: Type & Dimensions */}
                  <td className="py-2.5 px-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-800 border border-slate-200">
                        {entry.measurementType.replace(/_/g, " ")}
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono font-bold">
                        {entry.formula}
                      </span>
                    </div>
                    <div className="font-mono text-xs text-slate-700 mt-1">
                      {entry.count} × {entry.length}
                      {entry.breadth !== null && entry.breadth !== undefined ? ` × ${entry.breadth}` : ""}
                      {entry.depth !== null && entry.depth !== undefined ? ` × ${entry.depth}` : ""}
                    </div>
                  </td>

                  {/* Column 3: Net Billable Qty */}
                  <td className="py-2.5 px-2 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <span className="font-mono font-bold text-sm text-slate-900">
                        {formatQuantity(entry.quantity)}
                      </span>
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${getUnitMetadata(entry.unit).badgeBg}`}>
                        {entry.unit}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                      Gross: {formatQuantity(entry.grossQuantity)}
                      {entry.deduction > 0 && (
                        <span className="text-rose-600 font-semibold ml-1">
                          (−{formatQuantity(entry.deduction)})
                        </span>
                      )}
                    </div>
                  </td>

                  {/* Column 4: Amount & Rate */}
                  <td className="py-2.5 px-2 text-right">
                    <div className="font-bold text-sm text-slate-900 font-mono">
                      {formatCurrency(entry.totalAmount)}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                      @ {formatCurrency(entry.unitRate)} / {entry.unit}
                    </div>
                  </td>

                  {/* Column 5: Date & Status */}
                  <td className="py-2.5 px-2 whitespace-nowrap">
                    <div>{getStatusBadge(entry.status)}</div>
                    <div className="text-[11px] text-slate-500 mt-1 font-mono">
                      {entry.measurementDate ? entry.measurementDate.split("T")[0] : ""}
                    </div>
                  </td>

                  {/* Column 6: Evidence / Photos */}
                  <td className="py-2.5 px-2 text-center">
                    <button
                      onClick={() => openImagesModal(entry)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                        photosCount > 0
                          ? "bg-amber-100 text-amber-900 hover:bg-amber-200 border border-amber-300"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                      title="Evidence photos & version history"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      {photosCount > 0 ? `${photosCount} Photos` : "+ Add"}
                    </button>
                  </td>

                  {/* Column 7: Actions */}
                  <td className="py-2.5 px-2 text-right">
                    <div className="flex items-center justify-end gap-0.5">
                      {canManageMeasurements && entry.status !== "BILLED" && (
                        <button
                          onClick={() => openEditModal(entry)}
                          className="p-1.5 rounded text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition"
                          title="Edit measurement (reason required)"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                      )}

                      {canManageMeasurements && (
                        <button
                          onClick={() => openDuplicateMeasurementModal(entry)}
                          className="p-1.5 rounded text-slate-500 hover:text-amber-600 hover:bg-amber-50 transition"
                          title="Duplicate measurement entry"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                      )}

                      <button
                        onClick={() => openHistoryModal(entry.id)}
                        className="p-1.5 rounded text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition"
                        title="View change history"
                      >
                        <History className="w-4 h-4" />
                      </button>

                      {canManageMeasurements && entry.status === "SUBMITTED" && (
                        <button
                          onClick={() => handleStatusChange(entry.id, "VERIFIED")}
                          className="px-2.5 py-1 rounded-lg text-xs font-bold bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 transition"
                          title="Mark as site verified"
                        >
                          Verify
                        </button>
                      )}

                      {canWriteFinance && entry.status === "VERIFIED" && (
                        <button
                          onClick={() => handleStatusChange(entry.id, "APPROVED")}
                          className="px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 transition"
                          title="Approve measurement for contractor billing"
                        >
                          Approve
                        </button>
                      )}

                      {canWriteFinance && entry.status === "APPROVED" && !entry.billId && (
                        <button
                          onClick={() => openConvertBillModal(entry)}
                          className="px-2.5 py-1 rounded-lg text-xs font-bold bg-purple-50 text-purple-700 hover:bg-purple-100 border border-purple-200 transition flex items-center gap-1"
                          title="Generate Contractor Bill"
                        >
                          <Receipt className="w-3 h-3" /> Bill
                        </button>
                      )}

                      {canManageMeasurements && entry.status !== "BILLED" && (
                        <button
                          onClick={() => openDeleteModal(entry)}
                          className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                          title="Delete measurement (reason required)"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <TablePagination
        currentPage={pagination.currentPage}
        totalPages={pagination.totalPages}
        totalItems={pagination.filteredCount}
        totalUnfiltered={pagination.totalRecords}
        pageSize={pagination.pageSize}
        startItem={pagination.startItem}
        endItem={pagination.endItem}
        onPageChange={pagination.setCurrentPage}
        itemLabel="measurements"
      />
    </>
  );
}

export default function MeasurementBookPage() {
  const { activeSiteId, setActiveSiteId } = useActiveSite();
  const { refreshUser, refreshSites } = useAppSession();
  const [currentUser, setCurrentUser] = useState<any>(null);
  const canWriteProjects = canUser(currentUser, "projects:write");
  const canWriteFinance = canUser(currentUser, "finance:write");
  const isSuperAdminOrAdmin = currentUser?.role === "SUPER_ADMIN" || currentUser?.role === "ORG_ADMIN";
  const isSupervisor = currentUser?.role === "SITE_SUPERVISOR" || (currentUser?.role as string) === "SUPERVISOR";
  const canManageMeasurements = canWriteProjects || isSupervisor;

  const [groups, setGroups] = useState<MainGroupItem[]>([]);
  const [projects, setProjects] = useState<any[]>([]);
  const [parties, setParties] = useState<any[]>([]);
  const [sites, setSites] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);

  // Filters & search
  const [search, setSearch] = useState("");
  const [selectedProject, setSelectedProject] = useState("ALL");
  const [selectedSite, setSelectedSite] = useState("ALL");
  const [selectedPartyType, setSelectedPartyType] = useState("ALL");
  const [selectedParty, setSelectedParty] = useState("ALL");
  const [selectedStatus, setSelectedStatus] = useState("ALL");

  // Expansion state
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [expandedSubgroups, setExpandedSubgroups] = useState<Record<string, boolean>>({});

  // Notifications
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Modals
  const [showAddGroupModal, setShowAddGroupModal] = useState(false);
  const [showAddSubgroupModal, setShowAddSubgroupModal] = useState(false);
  const [showAddEntryModal, setShowAddEntryModal] = useState(false);
  const [showEditEntryModal, setShowEditEntryModal] = useState(false);
  const [showDeleteEntryModal, setShowDeleteEntryModal] = useState(false);
  const [showDeleteGroupModal, setShowDeleteGroupModal] = useState(false);
  const [groupToDelete, setGroupToDelete] = useState<MainGroupItem | null>(null);
  const [showDeleteSubgroupModal, setShowDeleteSubgroupModal] = useState(false);
  const [subgroupToDelete, setSubgroupToDelete] = useState<{ subgroup: SubgroupItem; group: MainGroupItem } | null>(null);
  const [showImagesModal, setShowImagesModal] = useState(false);
  const [showChangeRequestsModal, setShowChangeRequestsModal] = useState(false);
  const [showAbstractModal, setShowAbstractModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [showBillModal, setShowBillModal] = useState(false);
  const [pendingDeleteAtt, setPendingDeleteAtt] = useState<AttachmentItem | null>(null);
  const [deleteAttReason, setDeleteAttReason] = useState("");
  const [pendingReviewCr, setPendingReviewCr] = useState<{ requestId: string; action: "APPROVE" | "REJECT" } | null>(null);
  const [reviewComments, setReviewComments] = useState("");

  // Modal active targets
  const [targetGroupForSubgroup, setTargetGroupForSubgroup] = useState<string>("");
  const [targetGroupForEntry, setTargetGroupForEntry] = useState<string>("");
  const [targetSubgroupForEntry, setTargetSubgroupForEntry] = useState<string>("");
  const [activeEntry, setActiveEntry] = useState<MeasurementEntryItem | null>(null);
  const [billTargetEntry, setBillTargetEntry] = useState<MeasurementEntryItem | null>(null);

  // Change requests list
  const [changeRequests, setChangeRequests] = useState<any[]>([]);
  const [historyList, setHistoryList] = useState<any[]>([]);
  const [abstractData, setAbstractData] = useState<any>(null);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showFilters, setShowFilters] = useState(false);

  // Add Group Form
  const [grpProjectId, setGrpProjectId] = useState("");
  const [grpPartyId, setGrpPartyId] = useState("");
  const [grpSiteId, setGrpSiteId] = useState("");
  const [grpName, setGrpName] = useState("");
  const [grpDescription, setGrpDescription] = useState("");

  // Add Subgroup Form
  const [subgrpGroupId, setSubgrpGroupId] = useState("");
  const [subgrpName, setSubgrpName] = useState("");
  const [subgrpType, setSubgrpType] = useState("ROOM");
  const [subgrpDescription, setSubgrpDescription] = useState("");

  // Add/Edit Measurement Form
  const [formGroupId, setFormGroupId] = useState("");
  const [formSubgroupId, setFormSubgroupId] = useState("");
  const [formProjectId, setFormProjectId] = useState("");
  const [formPartyId, setFormPartyId] = useState("");
  const [formCustomRoom, setFormCustomRoom] = useState("");
  const [isCustomRoom, setIsCustomRoom] = useState(false);
  const [useDirectSelection, setUseDirectSelection] = useState(false);
  const [formRefNumber, setFormRefNumber] = useState("");
  const [formEntryName, setFormEntryName] = useState("");
  // While false, a new measurement is named after its type of work, e.g. "Brick Wall 2"
  const [isNameEdited, setIsNameEdited] = useState(false);
  const [formItemDesc, setFormItemDesc] = useState("");
  const [formMeasurementType, setFormMeasurementType] = useState("WALL");
  const [formFormula, setFormFormula] = useState("AREA");
  const [formUnit, setFormUnit] = useState("SQFT");

  const [formCount, setFormCount] = useState<number | string>(1);
  const [formLength, setFormLength] = useState<number | string>("");
  const [formBreadth, setFormBreadth] = useState<number | string>("");
  const [formDepth, setFormDepth] = useState<number | string>("");
  const [formDeduction, setFormDeduction] = useState<number | string>("");
  const [formRateRupees, setFormRateRupees] = useState<number | string>("");
  const [formDate, setFormDate] = useState(() => istDateKey());
  const [formNotes, setFormNotes] = useState("");
  const [formRemarks, setFormRemarks] = useState("");

  // Mandatory Reason State
  const [mandatoryReason, setMandatoryReason] = useState("");
  const [formBillNumber, setFormBillNumber] = useState("");

  // Image upload & replace state
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [replaceTargetAtt, setReplaceTargetAtt] = useState<AttachmentItem | null>(null);
  const [imageReason, setImageReason] = useState("");
  const [imageModalTab, setImageModalTab] = useState<"ACTIVE" | "HISTORY">("ACTIVE");

  // Load Data
  const loadData = async () => {
    setLoading(true);
    try {
      const queryParams = new URLSearchParams({
        hierarchical: "true",
      });
      if (selectedProject !== "ALL") queryParams.set("projectId", selectedProject);
      if (selectedSite !== "ALL") queryParams.set("siteId", selectedSite);
      if (selectedParty !== "ALL") queryParams.set("partyId", selectedParty);
      if (selectedPartyType !== "ALL") queryParams.set("partyType", selectedPartyType);
      if (selectedStatus !== "ALL") queryParams.set("status", selectedStatus);
      if (search.trim()) queryParams.set("search", search.trim());
      queryParams.set("_t", Date.now().toString());

      const noCacheInit: RequestInit = {
        cache: "no-store",
        headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
      };

      const [mbRes, projRes, partyRes, siteRes, meRes, crRes] = await Promise.all([
        fetch(`/api/measurement-book?${queryParams.toString()}`, noCacheInit),
        fetch(`/api/projects?_t=${Date.now()}`, noCacheInit),
        fetch(`/api/parties?_t=${Date.now()}`, noCacheInit),
        refreshSites().then((data) => ({ success: true, data })),
        refreshUser().then((user) => ({ success: Boolean(user), data: { user } })),
        fetch(`/api/measurement-book/change-requests?_t=${Date.now()}`, noCacheInit),
      ]);

      const mbData = await mbRes.json();
      const projData = await projRes.json();
      const partyData = await partyRes.json();
      const siteData = await siteRes;
      const crData = await crRes.json();

      if (meRes.success && meRes.data) {
        setCurrentUser(meRes.data.user);
      }

      if (mbData.success && Array.isArray(mbData.data)) {
        setGroups(mbData.data);
        if (mbData.data.length > 0 && !formGroupId) {
          setFormGroupId(mbData.data[0].id);
          setFormProjectId(mbData.data[0].projectId);
          setFormPartyId(mbData.data[0].partyId);
          setFormSubgroupId(mbData.data[0].subgroups?.[0]?.id || STANDARD_ROOMS[0]);
        }
        // Default expand first 2 groups
        const initExpanded: Record<string, boolean> = {};
        const initSubExpanded: Record<string, boolean> = {};
        mbData.data.forEach((g: MainGroupItem, idx: number) => {
          if (idx < 3) initExpanded[g.id] = true;
          g.subgroups.forEach((sg: SubgroupItem) => {
            initSubExpanded[sg.id] = true;
          });
        });
        setExpandedGroups((prev) => (Object.keys(prev).length === 0 ? initExpanded : prev));
        setExpandedSubgroups((prev) => (Object.keys(prev).length === 0 ? initSubExpanded : prev));
      }

      if (projData.success && Array.isArray(projData.data)) {
        setProjects(projData.data);
        if (projData.data.length > 0 && !grpProjectId) {
          setGrpProjectId(projData.data[0].id);
        }
        if (projData.data.length > 0 && !formProjectId) {
          setFormProjectId(projData.data[0].id);
        }
      }

      if (partyData.success && Array.isArray(partyData.data)) {
        setParties(partyData.data);
        if (partyData.data.length > 0 && !grpPartyId) {
          setGrpPartyId(partyData.data[0].id);
        }
        if (partyData.data.length > 0 && !formPartyId) {
          setFormPartyId(partyData.data[0].id);
        }
      }

      if (siteData.success && Array.isArray(siteData.data)) {
        setSites(siteData.data);
      }

      if (crData.success && Array.isArray(crData.data)) {
        setChangeRequests(crData.data);
      }
    } catch (err: any) {
      setErrorMessage("Failed to load Measurement Book data: " + (err.message || "Network error"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const anyModalOpen =
      showAddGroupModal ||
      showAddSubgroupModal ||
      showAddEntryModal ||
      showEditEntryModal ||
      showDeleteEntryModal ||
      showDeleteGroupModal ||
      showDeleteSubgroupModal ||
      showImagesModal ||
      showChangeRequestsModal ||
      showAbstractModal ||
      showHistoryModal ||
      showBillModal ||
      Boolean(pendingDeleteAtt) ||
      Boolean(pendingReviewCr);
    if (!anyModalOpen) return;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (pendingDeleteAtt) {
          setPendingDeleteAtt(null);
          return;
        }
        if (pendingReviewCr) {
          setPendingReviewCr(null);
          return;
        }
        setShowAddGroupModal(false);
        setShowAddSubgroupModal(false);
        setShowAddEntryModal(false);
        setShowEditEntryModal(false);
        setShowDeleteEntryModal(false);
        setShowDeleteGroupModal(false);
        setShowDeleteSubgroupModal(false);
        setShowImagesModal(false);
        setShowChangeRequestsModal(false);
        setShowAbstractModal(false);
        setShowHistoryModal(false);
        setShowBillModal(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [
    showAddGroupModal,
    showAddSubgroupModal,
    showAddEntryModal,
    showEditEntryModal,
    showDeleteEntryModal,
    showDeleteGroupModal,
    showDeleteSubgroupModal,
    showImagesModal,
    showChangeRequestsModal,
    showAbstractModal,
    showHistoryModal,
    showBillModal,
    pendingDeleteAtt,
    pendingReviewCr,
  ]);

  // Synchronize Measurement Book with activeSiteId
  useEffect(() => {
    setSelectedSite(activeSiteId || "ALL");
    if (activeSiteId) {
      setGrpSiteId(activeSiteId);
    }
  }, [activeSiteId]);

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProject, selectedSite, selectedPartyType, selectedParty, selectedStatus, search]);

  // Expand / Collapse All
  const handleExpandAll = () => {
    const grpExp: Record<string, boolean> = {};
    const subExp: Record<string, boolean> = {};
    groups.forEach((g) => {
      grpExp[g.id] = true;
      g.subgroups.forEach((sg) => {
        subExp[sg.id] = true;
      });
    });
    setExpandedGroups(grpExp);
    setExpandedSubgroups(subExp);
  };

  const handleCollapseAll = () => {
    setExpandedGroups({});
    setExpandedSubgroups({});
  };

  // Toggle individual
  const toggleGroup = (id: string) => {
    setExpandedGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleSubgroup = (id: string) => {
    setExpandedSubgroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // Calculated Quantity & Total for Add/Edit Form
  const calculatedFormGross = useMemo(() => {
    const n = Number(formCount) || 1;
    const l = Number(formLength) || 1;
    const b = Number(formBreadth) || 1;
    const h = Number(formDepth) || 1;
    const f = (formFormula || "AREA").toUpperCase();

    let raw = 0;
    if (f === "AREA") {
      const heightOrBreadth = formDepth !== "" ? h : b;
      raw = n * l * heightOrBreadth;
    } else if (f === "VOLUME") {
      raw = n * l * b * h;
    } else if (f === "LENGTH") {
      raw = n * l;
    } else {
      raw = n * l;
    }
    return Math.round(raw * 10000) / 10000;
  }, [formCount, formLength, formBreadth, formDepth, formFormula]);

  const calculatedFormNet = useMemo(() => {
    const ded = Number(formDeduction) || 0;
    return Math.round(Math.max(0, calculatedFormGross - ded) * 10000) / 10000;
  }, [calculatedFormGross, formDeduction]);

  const calculatedFormTotalRupees = useMemo(() => {
    const rate = Number(formRateRupees) || 0;
    return Math.round(calculatedFormNet * rate * 100) / 100;
  }, [calculatedFormNet, formRateRupees]);

  // Overall KPIs
  const kpis = useMemo(() => {
    let totalEntries = 0;
    let totalPaise = 0;
    const statusCounts: Record<string, number> = {};
    const unitQuantities: Record<string, number> = {};

    groups.forEach((g) => {
      g.subgroups.forEach((sg) => {
        (sg.entries || []).forEach((e) => {
          totalEntries += 1;
          totalPaise += e.totalAmount;
          const u = e.unit.toUpperCase();
          unitQuantities[u] = Math.round(((unitQuantities[u] || 0) + e.quantity) * 10000) / 10000;

          statusCounts[e.status] = (statusCounts[e.status] || 0) + 1;
        });
      });
    });

    const pendingChangeRequestsCount = changeRequests.filter((cr) => cr.status === "PENDING").length;

    return {
      totalEntries,
      totalPaise,
      statusCounts: { ...statusCounts, ALL: totalEntries } as Record<string, number>,
      unitQuantities,
      pendingChangeRequestsCount,
    };
  }, [groups, changeRequests]);

  // Rooms already recorded for the project and contractor chosen in the form
  const roomsInForm = useMemo(() => {
    const grp = groups.find((g) =>
      useDirectSelection ? g.projectId === formProjectId && g.partyId === formPartyId : g.id === formGroupId
    );
    return grp ? grp.subgroups : [];
  }, [groups, useDirectSelection, formProjectId, formPartyId, formGroupId]);

  const suggestedEntryName = useMemo(() => {
    const roomName = (formSubgroupId === "__CUSTOM__" ? formCustomRoom.trim() : formSubgroupId).toLowerCase();
    const room = roomsInForm.find((sg) => sg.id === formSubgroupId || sg.name.toLowerCase() === roomName);
    const sameType = (room?.entries || []).filter((entry) => entry.measurementType === formMeasurementType).length;
    return `${getMeasurementType(formMeasurementType)?.name || "Item"} ${sameType + 1}`;
  }, [roomsInForm, formSubgroupId, formCustomRoom, formMeasurementType]);

  const formValues: MeasurementFormValues = {
    entryName: isNameEdited ? formEntryName : suggestedEntryName,
    itemDesc: formItemDesc,
    measurementType: formMeasurementType,
    formula: formFormula,
    unit: formUnit,
    count: formCount,
    length: formLength,
    breadth: formBreadth,
    depth: formDepth,
    deduction: formDeduction,
    rateRupees: formRateRupees,
    refNumber: formRefNumber,
    notes: formNotes,
  };

  const updateForm = (patch: Partial<MeasurementFormValues>) => {
    if (patch.entryName !== undefined) {
      setFormEntryName(patch.entryName);
      setIsNameEdited(true);
    }
    if (patch.itemDesc !== undefined) setFormItemDesc(patch.itemDesc);
    if (patch.measurementType !== undefined) setFormMeasurementType(patch.measurementType);
    if (patch.formula !== undefined) setFormFormula(patch.formula);
    if (patch.unit !== undefined) setFormUnit(patch.unit);
    if (patch.count !== undefined) setFormCount(patch.count);
    if (patch.length !== undefined) setFormLength(patch.length);
    if (patch.breadth !== undefined) setFormBreadth(patch.breadth);
    if (patch.depth !== undefined) setFormDepth(patch.depth);
    if (patch.deduction !== undefined) setFormDeduction(patch.deduction);
    if (patch.rateRupees !== undefined) setFormRateRupees(patch.rateRupees);
    if (patch.refNumber !== undefined) setFormRefNumber(patch.refNumber);
    if (patch.notes !== undefined) setFormNotes(patch.notes);
  };

  // The description is optional on screen but always stored
  const describeWork = () => formItemDesc.trim() || getMeasurementType(formMeasurementType)?.label || formMeasurementType;

  const resetFormSizes = () => {
    setIsNameEdited(false);
    setFormEntryName("");
    setFormRefNumber("");
    setFormCount(1);
    setFormLength("");
    setFormBreadth("");
    setFormDepth("");
    setFormDeduction("");
    setFormNotes("");
    setFormRemarks("");
  };

  // Handlers for Add Group
  const handleAddGroupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grpProjectId || !grpPartyId) {
      setErrorMessage("Please select both a Project and Contractor/Vendor.");
      return;
    }
    setActionLoading(true);
    setErrorMessage(null);
    try {
      const res = await fetch("/api/measurement-book/groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: grpProjectId,
          partyId: grpPartyId,
          siteId: grpSiteId || undefined,
          name: grpName || undefined,
          description: grpDescription || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error?.message || "Failed to create Main Group");
      }
      setStatusMessage("Measurement Main Group created successfully!");
      setShowAddGroupModal(false);
      setGrpName("");
      setGrpDescription("");
      loadData();
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to add Main Group.");
    } finally {
      setActionLoading(false);
    }
  };

  // Handlers for Add Subgroup
  const handleAddSubgroupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const gId = subgrpGroupId || targetGroupForSubgroup;
    if (!gId || !subgrpName.trim()) {
      setErrorMessage("Main Group and Subgroup Name are required.");
      return;
    }
    setActionLoading(true);
    setErrorMessage(null);
    try {
      const res = await fetch("/api/measurement-book/subgroups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          groupId: gId,
          name: subgrpName.trim(),
          type: subgrpType,
          description: subgrpDescription || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error?.message || "Failed to create Subgroup");
      }
      setStatusMessage(`Subgroup "${subgrpName}" created successfully!`);
      setShowAddSubgroupModal(false);
      setSubgrpName("");
      setSubgrpDescription("");
      loadData();
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to add Subgroup.");
    } finally {
      setActionLoading(false);
    }
  };

  // Open Add Measurement modal prefilled with group and subgroup
  const openAddMeasurementModal = (groupId?: string, subgroupId?: string) => {
    setErrorMessage(null);
    setStatusMessage(null);
    let targetG = groupId || formGroupId || (groups.length > 0 ? groups[0].id : "");
    if (!targetG && groups.length > 0) {
      targetG = groups[0].id;
    }
    setFormGroupId(targetG);

    const grp = groups.find((g) => g.id === targetG);
    if (grp) {
      setFormProjectId(grp.projectId);
      setFormPartyId(grp.partyId);
      const targetS = subgroupId || (grp.subgroups.length > 0 ? grp.subgroups[0].id : STANDARD_ROOMS[0]);
      setFormSubgroupId(targetS);
      setUseDirectSelection(false);
    } else {
      setUseDirectSelection(true);
      if (projects.length > 0) setFormProjectId(selectedProject !== "ALL" ? selectedProject : projects[0].id);
      if (parties.length > 0) setFormPartyId(selectedParty !== "ALL" ? selectedParty : parties[0].id);
      setFormSubgroupId(STANDARD_ROOMS[0]);
    }

    setIsCustomRoom(false);
    setFormCustomRoom("");
    resetFormSizes();
    setFormItemDesc("");
    setFormMeasurementType("WALL");
    setFormFormula("AREA");
    setFormUnit("SQFT");
    setFormRateRupees("");
    setFormDate(istDateKey());
    setShowAddEntryModal(true);
  };

  // Open Duplicate modal
  const openDuplicateMeasurementModal = (entry: MeasurementEntryItem) => {
    setErrorMessage(null);
    setStatusMessage(null);
    setFormGroupId(entry.groupId || "");
    setFormSubgroupId(entry.subgroupId || STANDARD_ROOMS[0]);
    if (entry.groupId) {
      const grp = groups.find((g) => g.id === entry.groupId);
      if (grp) {
        setFormProjectId(grp.projectId);
        setFormPartyId(grp.partyId);
        setUseDirectSelection(false);
      }
    } else {
      if (entry.projectId) setFormProjectId(entry.projectId);
      if (entry.partyId) setFormPartyId(entry.partyId);
      setUseDirectSelection(true);
    }
    setIsCustomRoom(false);
    setFormCustomRoom("");
    setFormRefNumber(entry.referenceNumber ? `${entry.referenceNumber}-COPY` : "");
    setFormEntryName(`${entry.entryName || "Entry"} (Copy)`);
    setIsNameEdited(true);
    setFormItemDesc(entry.itemDescription);
    setFormMeasurementType(entry.measurementType);
    setFormFormula(entry.formula);
    setFormUnit(entry.unit);
    setFormCount(entry.count);
    setFormLength(entry.length);
    setFormBreadth(entry.breadth !== null && entry.breadth !== undefined ? entry.breadth : "");
    setFormDepth(entry.depth !== null && entry.depth !== undefined ? entry.depth : "");
    setFormDeduction(entry.deduction);
    setFormRateRupees(entry.unitRate / 100);
    setFormDate(istDateKey());
    setFormNotes(entry.notes || "");
    setFormRemarks(entry.remarks || "");
    setShowAddEntryModal(true);
  };

  // Handle Add Measurement submit
  const handleAddMeasurementSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const addNext = submitter?.value === "next";

    let targetProjectId = formProjectId;
    let targetPartyId = formPartyId;
    let targetGroupId: string | undefined = undefined;

    if (!useDirectSelection && formGroupId && formGroupId !== "__DIRECT_PICK__") {
      const grp = groups.find((g) => g.id === formGroupId);
      if (grp) {
        targetProjectId = grp.projectId;
        targetPartyId = grp.partyId;
        targetGroupId = grp.id;
      }
    }

    if (!targetProjectId || !targetPartyId) {
      setErrorMessage("Please select both a Project and a Contractor/Vendor Party.");
      return;
    }
    if (!(Number(formLength) > 0) || !formRateRupees) {
      setErrorMessage("Please enter the size and the rate.");
      return;
    }

    // Resolve room / subgroup
    let targetSubgroupId: string | undefined = undefined;
    let targetSubgroupName: string | undefined = undefined;

    if (isCustomRoom || formSubgroupId === "__CUSTOM__") {
      targetSubgroupName = formCustomRoom.trim() || STANDARD_ROOMS[0];
    } else if (STANDARD_ROOMS.includes(formSubgroupId)) {
      const matchingSg = roomsInForm.find((sg) => sg.name.toLowerCase() === formSubgroupId.toLowerCase());
      if (matchingSg) {
        targetSubgroupId = matchingSg.id;
      } else {
        targetSubgroupName = formSubgroupId;
      }
    } else if (formSubgroupId) {
      targetSubgroupId = formSubgroupId;
    } else {
      targetSubgroupName = STANDARD_ROOMS[0];
    }

    setActionLoading(true);
    setErrorMessage(null);
    try {
      const res = await fetch("/api/measurement-book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE",
          projectId: targetProjectId,
          partyId: targetPartyId,
          groupId: targetGroupId,
          subgroupId: targetSubgroupId,
          subgroupName: targetSubgroupName,
          referenceNumber: formRefNumber || undefined,
          entryName: formValues.entryName.trim() || suggestedEntryName,
          itemDescription: describeWork(),
          measurementType: formMeasurementType,
          formula: formFormula,
          unit: formUnit,
          count: Number(formCount) || 1,
          length: Number(formLength) || 1,
          breadth: formBreadth !== "" ? Number(formBreadth) : null,
          depth: formDepth !== "" ? Number(formDepth) : null,
          deduction: Number(formDeduction) || 0,
          agreedRate: rupeesToPaise(Number(formRateRupees)),
          notes: formNotes || undefined,
          remarks: formRemarks || undefined,
          measurementDate: formDate,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error?.message || "Failed to create measurement entry");
      }

      if (addNext) {
        setStatusMessage(`Saved "${formValues.entryName}".`);
        resetFormSizes();
        document.getElementById("mb-length")?.focus();
      } else {
        setStatusMessage("Measurement saved.");
        setShowAddEntryModal(false);
      }
      loadData();
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to record measurement.");
    } finally {
      setActionLoading(false);
    }
  };

  // Open Edit Modal with Mandatory Reason
  const openEditModal = (entry: MeasurementEntryItem) => {
    setErrorMessage(null);
    setActiveEntry(entry);
    setMandatoryReason("");
    setFormEntryName(entry.entryName || "");
    setFormItemDesc(entry.itemDescription);
    setFormMeasurementType(entry.measurementType);
    setFormFormula(entry.formula);
    setFormUnit(entry.unit);
    setFormCount(entry.count);
    setFormLength(entry.length);
    setFormBreadth(entry.breadth !== null && entry.breadth !== undefined ? entry.breadth : "");
    setFormDepth(entry.depth !== null && entry.depth !== undefined ? entry.depth : "");
    setFormDeduction(entry.deduction);
    setFormRateRupees(entry.unitRate / 100);
    setFormDate(entry.measurementDate ? entry.measurementDate.split("T")[0] : istDateKey());
    setFormNotes(entry.notes || "");
    setFormRemarks(entry.remarks || "");
    setShowEditEntryModal(true);
  };

  // Submit Edit Measurement
  const handleEditMeasurementSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEntry) return;
    if (!mandatoryReason.trim()) {
      setErrorMessage("Please enter a brief reason explaining why you are updating this measurement.");
      return;
    }
    setActionLoading(true);
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/measurement-book/entries/${activeEntry.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason: mandatoryReason.trim(),
          entryName: formEntryName,
          itemDescription: describeWork(),
          measurementType: formMeasurementType,
          formula: formFormula,
          unit: formUnit,
          count: Number(formCount) || 1,
          length: Number(formLength) || 1,
          breadth: formBreadth !== "" ? Number(formBreadth) : null,
          depth: formDepth !== "" ? Number(formDepth) : null,
          deduction: Number(formDeduction) || 0,
          agreedRate: rupeesToPaise(Number(formRateRupees)),
          notes: formNotes,
          remarks: formRemarks,
          measurementDate: formDate,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error?.message || "Failed to update measurement.");
      }

      if (data.data?.changeRequestCreated) {
        setStatusMessage("Change Request submitted to Project Managers for approval.");
      } else {
        setStatusMessage("Measurement updated and version incremented successfully!");
      }
      setShowEditEntryModal(false);
      setActiveEntry(null);
      loadData();
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to update measurement.");
    } finally {
      setActionLoading(false);
    }
  };

  // Open Delete Modal
  const openDeleteModal = (entry: MeasurementEntryItem) => {
    setActiveEntry(entry);
    setMandatoryReason("");
    setShowDeleteEntryModal(true);
  };

  // Submit Delete Measurement
  const handleDeleteMeasurementSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEntry) return;
    if (!mandatoryReason.trim()) {
      setErrorMessage("Please enter a brief reason explaining why you are deleting this measurement.");
      return;
    }
    setActionLoading(true);
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/measurement-book/entries/${activeEntry.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason: mandatoryReason.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error?.message || "Failed to delete measurement.");
      }

      if (data.data?.changeRequestCreated) {
        setStatusMessage("Deletion Change Request submitted to Project Managers for review.");
      } else {
        setStatusMessage("Measurement removed and saved in Change History.");
        // Optimistically remove measurement from local state immediately so UI updates without refreshing
        setGroups((prevGroups) =>
          prevGroups.map((g) => ({
            ...g,
            subgroups: (g.subgroups || []).map((sg) => ({
              ...sg,
              entries: (sg.entries || []).filter((ent) => ent.id !== activeEntry.id),
            })),
          }))
        );
      }
      setShowDeleteEntryModal(false);
      setActiveEntry(null);
      loadData();
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to delete measurement.");
    } finally {
      setActionLoading(false);
    }
  };

  // Open Delete Group Modal
  const openDeleteGroupModal = (grp: MainGroupItem) => {
    setGroupToDelete(grp);
    setShowDeleteGroupModal(true);
  };

  // Submit Delete Group
  const handleDeleteGroupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupToDelete) return;
    setActionLoading(true);
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/measurement-book/groups/${groupToDelete.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error?.message || "Failed to delete Main Group.");
      }
      setStatusMessage(`Main Group "${groupToDelete.project?.name || "Project"} - ${groupToDelete.party?.name || "Party"}" deleted successfully.`);
      // Optimistically remove group from local state immediately so UI updates without refreshing
      setGroups((prevGroups) => prevGroups.filter((g) => g.id !== groupToDelete.id));
      setShowDeleteGroupModal(false);
      setGroupToDelete(null);
      loadData();
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to delete Main Group.");
    } finally {
      setActionLoading(false);
    }
  };

  // Open Delete Subgroup Modal
  const openDeleteSubgroupModal = (subgroup: SubgroupItem, group: MainGroupItem) => {
    setSubgroupToDelete({ subgroup, group });
    setShowDeleteSubgroupModal(true);
  };

  // Submit Delete Subgroup
  const handleDeleteSubgroupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subgroupToDelete) return;
    setActionLoading(true);
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/measurement-book/subgroups/${subgroupToDelete.subgroup.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error?.message || "Failed to delete Room / Subgroup.");
      }
      setStatusMessage(`Room / Subgroup "${subgroupToDelete.subgroup.name}" deleted successfully.`);
      // Optimistically remove subgroup from local state immediately so UI updates without refreshing
      setGroups((prevGroups) =>
        prevGroups.map((g) => ({
          ...g,
          subgroups: g.subgroups.filter((sg) => sg.id !== subgroupToDelete.subgroup.id),
        }))
      );
      setShowDeleteSubgroupModal(false);
      setSubgroupToDelete(null);
      loadData();
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to delete Room / Subgroup.");
    } finally {
      setActionLoading(false);
    }
  };

  // Evidence Images Modal Handler
  const openImagesModal = (entry: MeasurementEntryItem) => {
    setActiveEntry(entry);
    setUploadFile(null);
    setReplaceTargetAtt(null);
    setImageReason("");
    setImageModalTab("ACTIVE");
    setShowImagesModal(true);
  };

  const handleUploadOrReplaceImage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEntry || !uploadFile) {
      setErrorMessage("Please choose an image file to upload.");
      return;
    }

    if (replaceTargetAtt && !imageReason.trim()) {
      setErrorMessage("Please enter a brief reason explaining why you are replacing this photo.");
      return;
    }

    setActionLoading(true);
    setErrorMessage(null);

    try {
      // Step 1: Automatically compress image and upload to backend storage via /api/uploads
      const processedFile = uploadFile.type.startsWith("image/")
        ? await compressImageFile(uploadFile, { preset: "photo" })
        : uploadFile;
      const formData = new FormData();
      formData.append("file", processedFile, processedFile.name);
      formData.append("category", "MEASUREMENT_EVIDENCE");
      formData.append("entityType", "MEASUREMENT_BOOK");
      formData.append("entityId", activeEntry.id);
      formData.append("notes", imageReason || "Evidence image");

      const upRes = await fetch("/api/uploads", {
        method: "POST",
        body: formData,
      });

      const upData = await upRes.json();
      if (!upRes.ok || !upData.success) {
        throw new Error(upData.error?.message || "File upload failed.");
      }

      const fileUrl = upData.data.url;
      const fileName = upData.data.name;
      const fileSize = upData.data.sizeBytes;
      const mimeType = upData.data.mimeType;

      // Step 2: Register in MeasurementAttachments
      const isReplace = Boolean(replaceTargetAtt);
      const mbImgRes = await fetch(`/api/measurement-book/entries/${activeEntry.id}/images`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: isReplace ? "REPLACE" : "UPLOAD",
          fileUrl,
          fileName,
          fileSize,
          mimeType,
          attachmentId: replaceTargetAtt?.id,
          reason: isReplace ? imageReason.trim() : undefined,
        }),
      });

      const mbImgData = await mbImgRes.json();
      if (!mbImgRes.ok || !mbImgData.success) {
        throw new Error(mbImgData.error?.message || "Failed to record image evidence.");
      }

      setStatusMessage(isReplace ? "Image replaced successfully and past version retained!" : "Evidence photo uploaded successfully!");
      setUploadFile(null);
      setReplaceTargetAtt(null);
      setImageReason("");

      // Refresh entry data
      const refEntry = await fetch(`/api/measurement-book/entries/${activeEntry.id}`);
      const refData = await refEntry.json();
      if (refData.success) {
        setActiveEntry(refData.data);
      }
      loadData();
    } catch (err: any) {
      setErrorMessage(err.message || "Image operation failed.");
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteImage = (att: AttachmentItem) => {
    setDeleteAttReason("");
    setPendingDeleteAtt(att);
  };

  const confirmDeleteImage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingDeleteAtt || !activeEntry) return;
    if (!deleteAttReason.trim()) {
      setErrorMessage("Please enter a brief reason explaining why you are removing this photo.");
      return;
    }
    const targetAtt = pendingDeleteAtt;
    setActionLoading(true);
    try {
      const res = await fetch(`/api/measurement-book/entries/${activeEntry.id}/images`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          attachmentId: targetAtt.id,
          reason: deleteAttReason.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error?.message || "Failed to remove image.");
      }

      setPendingDeleteAtt(null);
      setDeleteAttReason("");
      setStatusMessage("Image removed from active evidence (metadata retained).");
      const refEntry = await fetch(`/api/measurement-book/entries/${activeEntry.id}`);
      const refData = await refEntry.json();
      if (refData.success) {
        setActiveEntry(refData.data);
      }
      loadData();
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to delete image.");
    } finally {
      setActionLoading(false);
    }
  };

  // Status transitions
  const handleStatusChange = async (entryId: string, newStatus: "VERIFIED" | "APPROVED" | "REJECTED") => {
    setActionLoading(true);
    setErrorMessage(null);
    try {
      const res = await fetch("/api/measurement-book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPDATE_STATUS",
          entryId,
          status: newStatus,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error?.message || `Failed to update status to ${newStatus}`);
      }

      setStatusMessage(`Status successfully updated to ${newStatus}`);
      loadData();
    } catch (err: any) {
      setErrorMessage(err.message || "Status change failed.");
    } finally {
      setActionLoading(false);
    }
  };

  // Convert to Bill
  const openConvertBillModal = (entry: MeasurementEntryItem) => {
    setBillTargetEntry(entry);
    setFormBillNumber(`MB-BILL-${entry.id.slice(0, 6).toUpperCase()}`);
    setShowBillModal(true);
  };

  const handleConvertBillSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!billTargetEntry || !formBillNumber.trim()) return;
    setActionLoading(true);
    setErrorMessage(null);
    try {
      const res = await fetch("/api/measurement-book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CONVERT_TO_BILL",
          entryId: billTargetEntry.id,
          billNumber: formBillNumber.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error?.message || "Failed to convert measurement to bill.");
      }

      setStatusMessage(`Measurement converted to Contractor Bill (${data.data?.bill?.billNumber || formBillNumber}) successfully!`);
      setShowBillModal(false);
      setBillTargetEntry(null);
      loadData();
    } catch (err: any) {
      setErrorMessage(err.message || "Conversion to bill failed.");
    } finally {
      setActionLoading(false);
    }
  };

  // Review Change Request
  const handleReviewChangeRequest = (requestId: string, action: "APPROVE" | "REJECT") => {
    setReviewComments("");
    setPendingReviewCr({ requestId, action });
  };

  const confirmReviewChangeRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingReviewCr) return;
    const { requestId, action } = pendingReviewCr;
    setActionLoading(true);
    try {
      const res = await fetch(`/api/measurement-book/change-requests/${requestId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          reviewerComments: reviewComments.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error?.message || `Failed to ${action} change request.`);
      }

      setPendingReviewCr(null);
      setReviewComments("");
      setStatusMessage(`Change request #${requestId.slice(0, 8)} ${action}D successfully.`);
      loadData();
    } catch (err: any) {
      setErrorMessage(err.message || "Review action failed.");
    } finally {
      setActionLoading(false);
    }
  };

  // Open Abstract Modal
  const openAbstractModal = async () => {
    setActionLoading(true);
    try {
      const res = await fetch("/api/measurement-book/abstract");
      const data = await res.json();
      if (data.success) {
        setAbstractData(data.data);
        setShowAbstractModal(true);
      }
    } catch (err: any) {
      setErrorMessage("Failed to load Abstract calculations.");
    } finally {
      setActionLoading(false);
    }
  };

  // Open History Modal
  const openHistoryModal = async (entryId?: string) => {
    setActionLoading(true);
    try {
      const url = entryId ? `/api/measurement-book/history?entryId=${entryId}` : "/api/measurement-book/history";
      const res = await fetch(url);
      const data = await res.json();
      if (data.success) {
        setHistoryList(data.data);
        setShowHistoryModal(true);
      }
    } catch (err: any) {
      setErrorMessage("Could not load change history. Please try again.");
    } finally {
      setActionLoading(false);
    }
  };

  // Export CSV
  const handleExportCSV = () => {
    const rows: string[][] = [
      [
        "Project",
        "Party",
        "Party Type",
        "Subgroup / Room",
        "Reference",
        "Wall / Item",
        "Measurement Type",
        "Formula",
        "N",
        "L",
        "B",
        "H/D",
        "Gross Qty",
        "Deduction",
        "Net Qty",
        "Unit",
        "Rate (Rs)",
        "Amount (Rs)",
        "Status",
        "Date",
      ],
    ];

    groups.forEach((g) => {
      g.subgroups.forEach((sg) => {
        (sg.entries || []).forEach((e) => {
          rows.push([
            `"${g.project?.name || ""}"`,
            `"${g.party?.name || ""}"`,
            `"${g.party?.partyType || ""}"`,
            `"${sg.name}"`,
            `"${e.referenceNumber || ""}"`,
            `"${e.entryName || ""}"`,
            `"${e.measurementType}"`,
            `"${e.formula}"`,
            String(e.count),
            String(e.length),
            String(e.breadth ?? ""),
            String(e.depth ?? ""),
            String(e.grossQuantity),
            String(e.deduction),
            String(e.quantity),
            `"${e.unit}"`,
            (e.unitRate / 100).toFixed(2),
            (e.totalAmount / 100).toFixed(2),
            `"${e.status}"`,
            `"${e.measurementDate.split("T")[0]}"`,
          ]);
        });
      });
    });

    const csvString = rows.map((r) => r.join(",")).join("\n");
    downloadCsv(`Measurement_Book_Hierarchical_${istDateKey()}.csv`, csvString);
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "SUBMITTED":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-300">
            <Clock className="w-3 h-3" /> Submitted
          </span>
        );
      case "VERIFIED":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800 border border-blue-300">
            <FileCheck className="w-3 h-3" /> Verified
          </span>
        );
      case "APPROVED":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-300">
            <CheckCircle2 className="w-3 h-3" /> Approved
          </span>
        );
      case "BILLED":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-100 text-purple-800 border border-purple-300">
            <Receipt className="w-3 h-3" /> Billed
          </span>
        );
      case "REJECTED":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-800 border border-rose-300">
            <XCircle className="w-3 h-3" /> Declined
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-800 border border-slate-300">
            {status}
          </span>
        );
    }
  };

  const clearFilters = () => {
    setSearch("");
    setSelectedProject("ALL");
    setSelectedParty("ALL");
    setSelectedPartyType("ALL");
    setSelectedStatus("ALL");
    setSelectedSite("ALL");
    setActiveSiteId("");
  };

  const activeFilterCount = [selectedProject, selectedParty, selectedSite, selectedPartyType].filter(
    (value) => value !== "ALL"
  ).length;
  const hasFilters = activeFilterCount > 0 || selectedStatus !== "ALL" || search.trim() !== "";

  // With a status chosen, leave out rooms that have nothing in that status
  const visibleGroups =
    selectedStatus === "ALL"
      ? groups
      : groups
          .map((g) => ({ ...g, subgroups: g.subgroups.filter((sg) => (sg.entries || []).length > 0) }))
          .filter((g) => g.subgroups.length > 0);
  const anyGroupOpen = visibleGroups.some((g) => expandedGroups[g.id]);

  const formErrorBanner = errorMessage && (
    <p role="alert" className="text-sm font-medium text-rose-900 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
      {errorMessage}
    </p>
  );

  const formTotalLine = (
    <div>
      <div className="text-xs text-slate-500">Total</div>
      <div className="text-xl font-extrabold text-slate-900 tabular-nums">
        {Number(formLength) > 0 && Number(formRateRupees) > 0
          ? `₹${calculatedFormTotalRupees.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`
          : "₹0.00"}
      </div>
    </div>
  );

  return (
    <Shell>
      <div className="p-4 md:p-6 max-w-[1600px] mx-auto space-y-6">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl sm:text-[26px] font-extrabold text-slate-900 tracking-tight">
              Measurement Book
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">Record work done on site, room by room.</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isSuperAdminOrAdmin && kpis.pendingChangeRequestsCount > 0 && (
              <button
                onClick={() => setShowChangeRequestsModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold transition"
              >
                <GitPullRequest className="w-4 h-4" />
                <span>Requests ({kpis.pendingChangeRequestsCount})</span>
              </button>
            )}

            <div
              className="relative"
              onKeyDown={(e) => {
                if (e.key === "Escape") setShowMoreMenu(false);
              }}
            >
              <button
                type="button"
                aria-expanded={showMoreMenu}
                onClick={() => setShowMoreMenu((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-sm font-semibold transition"
              >
                More options
                <ChevronDown className="w-4 h-4" />
              </button>
              {showMoreMenu && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setShowMoreMenu(false)} />
                  <div className="absolute left-0 sm:left-auto sm:right-0 mt-1.5 z-40 w-64 py-1.5 bg-white border border-slate-200 rounded-xl shadow-xl">
                    {[
                      ...(canManageMeasurements
                        ? [
                            {
                              label: "New project and contractor",
                              icon: FolderPlus,
                              run: () => {
                                setErrorMessage(null);
                                setShowAddGroupModal(true);
                              },
                            },
                          ]
                        : []),
                      { label: "Summary (MB Abstract)", icon: Calculator, run: openAbstractModal },
                      { label: "Change history", icon: History, run: () => openHistoryModal() },
                      { label: "Download for Excel", icon: Download, run: handleExportCSV },
                    ].map(({ label, icon: Icon, run }) => (
                      <button
                        key={label}
                        type="button"
                        onClick={() => {
                          setShowMoreMenu(false);
                          run();
                        }}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-left text-sm font-medium text-slate-700 hover:bg-slate-100 transition"
                      >
                        <Icon className="w-4 h-4 text-slate-500" />
                        {label}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            {canManageMeasurements && (
              <button
                onClick={() => openAddMeasurementModal()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-brand text-slate-950 font-bold text-sm shadow-glow hover:brightness-105 transition-all"
              >
                <Plus className="w-4 h-4" />
                <span>Add measurement</span>
              </button>
            )}
          </div>
        </div>

        {/* Feedback Messages */}
        {statusMessage && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-sm flex items-center justify-between shadow-sm">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <span className="font-medium">{statusMessage}</span>
            </div>
            <button onClick={() => setStatusMessage(null)} className="text-emerald-700 hover:text-emerald-900">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {errorMessage && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-sm flex items-center justify-between shadow-sm">
            <div className="flex items-center gap-2.5">
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
              <span className="font-medium">{errorMessage}</span>
            </div>
            <button onClick={() => setErrorMessage(null)} className="text-rose-700 hover:text-rose-900">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Totals for what is listed below */}
        <div className="bg-white px-4 py-3.5 rounded-2xl border border-slate-200 flex flex-wrap items-baseline gap-x-6 gap-y-1">
          <div className="flex items-baseline gap-2">
            <span className="text-sm text-slate-600">Total value</span>
            <span className="font-display text-2xl font-extrabold text-slate-900 tabular-nums">
              {formatCurrency(kpis.totalPaise)}
            </span>
          </div>
          <span className="text-sm text-slate-600">
            {kpis.totalEntries} {kpis.totalEntries === 1 ? "measurement" : "measurements"}
          </span>
          {Object.entries(kpis.unitQuantities).map(([unit, qty]) => (
            <span key={unit} className="text-sm text-slate-600 tabular-nums">
              {formatQuantity(qty)} {unit}
            </span>
          ))}
          {!isSuperAdminOrAdmin && kpis.pendingChangeRequestsCount > 0 && (
            <span className="text-sm font-semibold text-amber-800">
              {kpis.pendingChangeRequestsCount} {kpis.pendingChangeRequestsCount === 1 ? "change" : "changes"} waiting for approval
            </span>
          )}
        </div>

        {/* Search, status and filters */}
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                aria-label="Search measurements"
                placeholder="Search project, contractor, room or work"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2.5 text-sm bg-white border border-slate-300 rounded-xl"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                aria-expanded={showFilters}
                onClick={() => setShowFilters((prev) => !prev)}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-sm font-semibold text-slate-700 transition"
              >
                <Filter className="w-4 h-4" />
                Filters{activeFilterCount > 0 && ` (${activeFilterCount})`}
              </button>
              <button
                type="button"
                onClick={anyGroupOpen ? handleCollapseAll : handleExpandAll}
                className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-sm font-semibold text-slate-700 transition"
              >
                {anyGroupOpen ? "Close all" : "Open all"}
              </button>
            </div>
          </div>

          {showFilters && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-4 bg-white border border-slate-200 rounded-xl">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Project</label>
                <SearchableSelect
                  options={[
                    { value: "ALL", label: "All projects" },
                    ...projects.map((p) => ({ value: p.id, label: p.name, badge: p.code || undefined })),
                  ]}
                  value={selectedProject}
                  onChange={(value) => setSelectedProject(value || "ALL")}
                  placeholder="All projects"
                  searchPlaceholder="Search project..."
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Contractor / Vendor</label>
                <SearchableSelect
                  options={[
                    { value: "ALL", label: "All contractors and vendors" },
                    ...parties.map((p) => ({ value: p.id, label: p.name, badge: p.partyType || undefined })),
                  ]}
                  value={selectedParty}
                  onChange={(value) => setSelectedParty(value || "ALL")}
                  placeholder="All contractors and vendors"
                  searchPlaceholder="Search contractor or vendor..."
                />
              </div>
              <div>
                <label htmlFor="mb-filter-site" className="block text-xs font-semibold text-slate-700 mb-1">Site</label>
                <select
                  id="mb-filter-site"
                  value={selectedSite}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedSite(val);
                    setActiveSiteId(val === "ALL" ? "" : val);
                  }}
                  className={measurementInputClass}
                >
                  <option value="ALL">All sites</option>
                  {sites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="mb-filter-type" className="block text-xs font-semibold text-slate-700 mb-1">Party type</label>
                <select
                  id="mb-filter-type"
                  value={selectedPartyType}
                  onChange={(e) => setSelectedPartyType(e.target.value)}
                  className={measurementInputClass}
                >
                  <option value="ALL">All types</option>
                  <option value="CONTRACTOR">Contractor</option>
                  <option value="VENDOR">Vendor</option>
                  <option value="CLIENT">Client</option>
                </select>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by status">
            {STATUS_TABS.map((tab) => {
              const isActive = selectedStatus === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setSelectedStatus(tab.value)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                    isActive
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  {tab.label}
                  {selectedStatus === "ALL" && ` (${kpis.statusCounts[tab.value] || 0})`}
                </button>
              );
            })}
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="px-2 py-1.5 text-xs font-semibold text-amber-700 hover:underline"
              >
                Clear all
              </button>
            )}
          </div>
        </div>

        {/* 3-Level Hierarchical Grouped Table Container */}
        <div className="space-y-4">
          {loading ? (
            <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-slate-500">
              <RefreshCw className="w-8 h-8 animate-spin mx-auto text-amber-500 mb-2" />
              <p className="font-semibold text-slate-700">Loading measurements...</p>
            </div>
          ) : visibleGroups.length === 0 && hasFilters ? (
            <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
              <p className="text-base font-bold text-slate-800">No measurements match</p>
              <button
                type="button"
                onClick={clearFilters}
                className="mt-3 px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-700 transition"
              >
                Clear search and filters
              </button>
            </div>
          ) : groups.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-slate-500">
              <BookOpen className="w-12 h-12 mx-auto text-slate-300 mb-3" />
              <p className="text-lg font-bold text-slate-800">No measurements yet</p>
              <p className="text-sm text-slate-500 max-w-md mx-auto mt-1">
                Choose the project, contractor and room, then enter the size and rate.
              </p>
              {canManageMeasurements && (
                <button
                  onClick={() => openAddMeasurementModal()}
                  className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-sm shadow transition"
                >
                  <Plus className="w-4 h-4" />
                  Add measurement
                </button>
              )}
            </div>
          ) : (
            visibleGroups.map((grp) => {
              const isGrpExpanded = Boolean(expandedGroups[grp.id]);
              const roomsCount = grp.subgroupsCount || grp.subgroups.length;
              const entriesCount = grp.entriesCount || 0;

              return (
                <div
                  key={grp.id}
                  className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden transition-all duration-200"
                >
                  {/* LEVEL 1: MAIN GROUP HEADER */}
                  <div className="bg-slate-900 text-slate-100 px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-800">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => toggleGroup(grp.id)}
                        aria-expanded={isGrpExpanded}
                        aria-label={`${isGrpExpanded ? "Close" : "Open"} ${grp.project?.name || "project"}`}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition"
                      >
                        {isGrpExpanded ? <ChevronDown className="w-5 h-5 text-amber-400" /> : <ChevronRight className="w-5 h-5 text-slate-400" />}
                      </button>

                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-extrabold text-base md:text-lg text-white tracking-wide">
                            {grp.project?.name || "Project"}
                          </span>
                          <span className="text-slate-500 font-semibold">•</span>
                          <span className="font-bold text-amber-400 text-sm md:text-base">
                            {grp.party?.name || "Party"}
                          </span>
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          {grp.project?.site?.name && `${grp.project.site.name} · `}
                          {roomsCount} {roomsCount === 1 ? "room" : "rooms"} · {entriesCount}{" "}
                          {entriesCount === 1 ? "measurement" : "measurements"}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 justify-between sm:justify-end w-full md:w-auto mt-2 md:mt-0 pt-2 sm:pt-0 border-t border-slate-800/60 sm:border-t-0">
                      <div className="flex items-center justify-between sm:justify-start gap-2 flex-wrap">
                        {/* Group Unit Quantities */}
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {Object.entries(grp.quantitiesByUnit || {}).map(([unit, qty]) => (
                            <span key={unit} className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-xs font-bold font-mono">
                              {formatQuantity(qty)} {unit}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3">
                        {/* Group Total Amount */}
                        <div className="text-left sm:text-right shrink-0">
                          <div className="text-[10px] text-slate-400 font-semibold whitespace-nowrap">Total</div>
                          <div
                            className="text-sm md:text-base font-black text-emerald-400 tabular-nums whitespace-nowrap"
                            title={formatCurrency(grp.totalAmount || 0)}
                          >
                            {formatCompactINR(grp.totalAmount || 0)}
                          </div>
                        </div>

                        {canManageMeasurements && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              onClick={() => {
                                setTargetGroupForSubgroup(grp.id);
                                setSubgrpGroupId(grp.id);
                                setErrorMessage(null);
                                setShowAddSubgroupModal(true);
                              }}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-600 hover:bg-slate-800 text-white text-xs font-semibold transition"
                              title="Add a room or area"
                            >
                              + Room
                            </button>
                            {canWriteProjects && (
                              <button
                                onClick={() => openDeleteGroupModal(grp)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition"
                                title="Delete" aria-label={`Delete ${grp.project?.name || "project"} and ${grp.party?.name || "contractor"}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* LEVEL 2 & 3: EXPANDED SUBGROUPS */}
                  {isGrpExpanded && (
                    <div className="divide-y divide-slate-100 bg-slate-50/50">
                      {grp.subgroups.length === 0 ? (
                        <div className="p-6 text-center text-slate-400 text-sm">
                          No rooms yet. Press &quot;+ Room&quot; above to add one.
                        </div>
                      ) : (
                        grp.subgroups.map((sg) => {
                          const isSubExpanded = Boolean(expandedSubgroups[sg.id]);
                          const entries = sg.entries || [];

                          return (
                            <div key={sg.id} className="border-b border-slate-200/80 last:border-b-0">
                              {/* SUBGROUP ROW HEADER */}
                              <div className="bg-slate-100/90 hover:bg-slate-100 px-4 py-2.5 flex flex-col md:flex-row md:items-center justify-between gap-2 transition">
                                <div className="flex items-center gap-2.5 pl-3">
                                  <button
                                    type="button"
                                    onClick={() => toggleSubgroup(sg.id)}
                                    aria-expanded={isSubExpanded}
                                    aria-label={`${isSubExpanded ? "Close" : "Open"} ${sg.name}`}
                                    className="p-1 rounded bg-white border border-slate-300 text-slate-600 hover:bg-slate-50 transition"
                                  >
                                    {isSubExpanded ? <ChevronDown className="w-4 h-4 text-blue-600" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
                                  </button>

                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-bold text-slate-900 text-sm md:text-base">
                                      {sg.name}
                                    </span>
                                    <span className="text-xs text-slate-500">
                                      ({entries.length} {entries.length === 1 ? "item" : "items"})
                                    </span>
                                  </div>
                                </div>

                                <div className="flex items-center gap-3 flex-wrap justify-between md:justify-end pl-10 md:pl-0">
                                  {/* Subgroup Quantities */}
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    {Object.entries(sg.quantitiesByUnit || {}).map(([unit, qty]) => (
                                      <span key={unit} className="px-2 py-0.5 rounded bg-white border border-slate-300 text-slate-800 text-xs font-bold font-mono">
                                        {formatQuantity(qty)} {unit}
                                      </span>
                                    ))}
                                  </div>

                                  <div className="text-right shrink-0">
                                    <span
                                      className="text-xs font-bold text-slate-800 tabular-nums whitespace-nowrap"
                                      title={formatCurrency(sg.totalAmount || 0)}
                                    >
                                      {formatCompactINR(sg.totalAmount || 0)}
                                    </span>
                                  </div>

                                  {canManageMeasurements && (
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <button
                                        onClick={() => openAddMeasurementModal(grp.id, sg.id)}
                                        className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition"
                                      >
                                        + Add measurement
                                      </button>
                                      {canWriteProjects && (
                                        <button
                                          onClick={() => openDeleteSubgroupModal(sg, grp)}
                                          className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 border border-slate-200 transition"
                                          title="Delete room" aria-label={`Delete ${sg.name}`}
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>

                              {/* LEVEL 3: MEASUREMENT ENTRIES TABLE */}
                              {isSubExpanded && (
                                <div className="bg-white">
                                  <MeasurementSubgroupEntries
                                    entries={entries}
                                    subgroupName={sg.name}
                                    canManageMeasurements={canManageMeasurements}
                                    canWriteFinance={canWriteFinance}
                                    getStatusBadge={getStatusBadge}
                                    openImagesModal={openImagesModal}
                                    openEditModal={openEditModal}
                                    openDuplicateMeasurementModal={openDuplicateMeasurementModal}
                                    openHistoryModal={openHistoryModal}
                                    handleStatusChange={handleStatusChange}
                                    openConvertBillModal={openConvertBillModal}
                                    openDeleteModal={openDeleteModal}
                                  />
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* ================= MODALS ================= */}

        {/* 1. ADD MAIN GROUP MODAL */}
        {showAddGroupModal && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto">
            <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 my-8 max-h-[90dvh] overflow-y-auto">
              <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                <div className="flex items-center gap-2 text-slate-900 font-bold text-lg">
                  <FolderPlus className="w-5 h-5 text-amber-600" />
                  New project and contractor
                </div>
                <button onClick={() => setShowAddGroupModal(false)} className="text-slate-400 hover:text-slate-600">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleAddGroupSubmit} className="space-y-4 mt-4">
                {formErrorBanner}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Select Project <span className="text-rose-500">*</span>
                  </label>
                  <SearchableSelect
                    required
                    options={[
                      { value: "", label: "-- Choose Project --" },
                      ...projects.map((p) => ({
                        value: p.id,
                        label: p.name,
                        badge: p.code || undefined,
                      })),
                    ]}
                    value={grpProjectId}
                    onChange={setGrpProjectId}
                    placeholder="-- Choose Project --"
                    searchPlaceholder="Search project name or code..."
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Select Contractor / Vendor <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={grpPartyId}
                    onChange={(e) => setGrpPartyId(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500"
                  >
                    <option value="">-- Choose Party --</option>
                    {parties.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — [{p.partyType}]
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Site (optional)
                  </label>
                  <select
                    value={grpSiteId}
                    onChange={(e) => setGrpSiteId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500"
                  >
                    <option value="">-- Auto-detect from Project --</option>
                    {sites.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Name (optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Kohinoor Villa - Asian Paints Painting Works"
                    value={grpName}
                    onChange={(e) => setGrpName(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Description / Notes</label>
                  <textarea
                    rows={2}
                    value={grpDescription}
                    onChange={(e) => setGrpDescription(e.target.value)}
                    placeholder="Work scope, agreed schedule or contract reference..."
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowAddGroupModal(false)}
                    className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={actionLoading}
                    className="px-5 py-2 text-xs font-bold text-slate-950 bg-amber-500 hover:bg-amber-600 rounded-lg shadow"
                  >
                    {actionLoading ? "Saving..." : "Create"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* 2. ADD SUBGROUP MODAL */}
        {showAddSubgroupModal && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto">
            <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 my-8 max-h-[90dvh] overflow-y-auto">
              <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                <div className="flex items-center gap-2 text-slate-900 font-bold text-lg">
                  <Layers className="w-5 h-5 text-blue-600" />
                  Add room or area
                </div>
                <button onClick={() => setShowAddSubgroupModal(false)} className="text-slate-400 hover:text-slate-600">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleAddSubgroupSubmit} className="space-y-4 mt-4">
                {formErrorBanner}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Project and contractor <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={subgrpGroupId || targetGroupForSubgroup}
                    onChange={(e) => setSubgrpGroupId(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500"
                  >
                    <option value="">Select...</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.project?.name} + {g.party?.name} ({g.party?.partyType})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Room / Area name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Drawing Room, Bedroom 1, Ground Floor, Exterior Wall"
                    value={subgrpName}
                    onChange={(e) => setSubgrpName(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Type</label>
                  <select
                    value={subgrpType}
                    onChange={(e) => setSubgrpType(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500"
                  >
                    <option value="ROOM">Room (Drawing Room, Bedroom, Kitchen, etc.)</option>
                    <option value="FLOOR">Floor (Ground Floor, 1st Floor, Basement, Terrace)</option>
                    <option value="AREA">Area (Front Yard, Parking, Corridor, Lobby)</option>
                    <option value="LOCATION">Location (Tower A, Block 3, North Wing)</option>
                    <option value="WORK_SECTION">Work Section (Foundation, RCC Slab, Masonry)</option>
                    <option value="CUSTOM">Custom Section</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Description / Remarks</label>
                  <textarea
                    rows={2}
                    value={subgrpDescription}
                    onChange={(e) => setSubgrpDescription(e.target.value)}
                    placeholder="Optional notes regarding this area or drawings..."
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowAddSubgroupModal(false)}
                    className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={actionLoading}
                    className="px-5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow"
                  >
                    {actionLoading ? "Saving..." : "Add room"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* 3. ADD / DUPLICATE MEASUREMENT MODAL */}
        {showAddEntryModal && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-6 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-150">
            <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200/90 max-h-[92dvh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between px-5 sm:px-6 py-3.5 border-b border-slate-200 shrink-0">
                <h2 className="text-lg font-bold text-slate-900">Add measurement</h2>
                <button
                  type="button"
                  onClick={() => setShowAddEntryModal(false)}
                  className="w-9 h-9 rounded-full text-slate-500 hover:text-slate-800 hover:bg-slate-100 flex items-center justify-center transition"
                  aria-label="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleAddMeasurementSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
                <div className="p-4 sm:px-6 overflow-y-auto space-y-4 flex-1">
                  {formErrorBanner}
                  {!errorMessage && statusMessage && (
                    <p role="status" className="text-sm font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                      {statusMessage}
                    </p>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {groups.length > 0 && !useDirectSelection ? (
                      <div className="sm:col-span-2">
                        <label htmlFor="mb-group" className="block text-xs font-semibold text-slate-700 mb-1">
                          Project and contractor <span className="text-rose-600">*</span>
                        </label>
                        <select
                          id="mb-group"
                          value={formGroupId}
                          onChange={(e) => {
                            if (e.target.value === "__DIRECT_PICK__") {
                              setUseDirectSelection(true);
                              if (!formProjectId && projects.length > 0) setFormProjectId(projects[0].id);
                              if (!formPartyId && parties.length > 0) setFormPartyId(parties[0].id);
                              if (!isCustomRoom) setFormSubgroupId(STANDARD_ROOMS[0]);
                              return;
                            }
                            setFormGroupId(e.target.value);
                            const g = groups.find((grp) => grp.id === e.target.value);
                            if (g) {
                              setFormProjectId(g.projectId);
                              setFormPartyId(g.partyId);
                              if (!isCustomRoom) setFormSubgroupId(g.subgroups[0]?.id || STANDARD_ROOMS[0]);
                            }
                          }}
                          required
                          className={measurementInputClass}
                        >
                          <option value="">Select...</option>
                          {groups.map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.project?.name || "Project"} — {g.party?.name || "Party"}
                            </option>
                          ))}
                          <option value="__DIRECT_PICK__">+ Choose another project or contractor...</option>
                        </select>
                      </div>
                    ) : (
                      <>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Project <span className="text-rose-600">*</span>
                          </label>
                          <SearchableSelect
                            required
                            options={projects.map((p) => ({ value: p.id, label: p.name, badge: p.code || undefined }))}
                            value={formProjectId}
                            onChange={setFormProjectId}
                            placeholder="Select project"
                            searchPlaceholder="Search project name or code..."
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Contractor / Vendor <span className="text-rose-600">*</span>
                          </label>
                          <SearchableSelect
                            required
                            options={parties.map((p) => ({ value: p.id, label: p.name, badge: p.partyType || undefined }))}
                            value={formPartyId}
                            onChange={setFormPartyId}
                            placeholder="Select contractor"
                            searchPlaceholder="Search contractor or vendor..."
                          />
                          {groups.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                const g = groups.find((grp) => grp.id === formGroupId) || groups[0];
                                setUseDirectSelection(false);
                                setFormGroupId(g.id);
                                setFormProjectId(g.projectId);
                                setFormPartyId(g.partyId);
                                if (!isCustomRoom) setFormSubgroupId(g.subgroups[0]?.id || STANDARD_ROOMS[0]);
                              }}
                              className="mt-1 text-xs font-semibold text-amber-700 hover:underline"
                            >
                              Back to my list
                            </button>
                          )}
                        </div>
                      </>
                    )}

                    <div>
                      <label htmlFor="mb-room" className="block text-xs font-semibold text-slate-700 mb-1">
                        Room / Area <span className="text-rose-600">*</span>
                      </label>
                      {isCustomRoom ? (
                        <input
                          id="mb-room"
                          type="text"
                          autoFocus
                          placeholder="e.g. Store Room"
                          value={formCustomRoom}
                          onChange={(e) => setFormCustomRoom(e.target.value)}
                          required
                          className={measurementInputClass}
                        />
                      ) : (
                        <select
                          id="mb-room"
                          value={formSubgroupId}
                          onChange={(e) => {
                            if (e.target.value === "__CUSTOM__") setIsCustomRoom(true);
                            setFormSubgroupId(e.target.value);
                          }}
                          required
                          className={measurementInputClass}
                        >
                          {roomsInForm.length > 0 && (
                            <optgroup label="Already in this project">
                              {roomsInForm.map((sg) => (
                                <option key={sg.id} value={sg.id}>
                                  {sg.name}
                                </option>
                              ))}
                            </optgroup>
                          )}
                          <optgroup label="Common rooms">
                            {STANDARD_ROOMS.filter(
                              (room) => !roomsInForm.some((sg) => sg.name.toLowerCase() === room.toLowerCase())
                            ).map((room) => (
                              <option key={room} value={room}>
                                {room}
                              </option>
                            ))}
                          </optgroup>
                          <option value="__CUSTOM__">+ Type a new room...</option>
                        </select>
                      )}
                      {isCustomRoom && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsCustomRoom(false);
                            setFormSubgroupId(roomsInForm[0]?.id || STANDARD_ROOMS[0]);
                          }}
                          className="mt-1 text-xs font-semibold text-amber-700 hover:underline"
                        >
                          Choose from the list
                        </button>
                      )}
                    </div>
                    <div>
                      <label htmlFor="mb-date" className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
                      <input
                        id="mb-date"
                        type="date"
                        value={formDate}
                        onChange={(e) => setFormDate(e.target.value)}
                        className={measurementInputClass}
                      />
                    </div>
                  </div>

                  <MeasurementFormFields
                    values={formValues}
                    onChange={updateForm}
                    grossQuantity={calculatedFormGross}
                    netQuantity={calculatedFormNet}
                    setUnitFromType
                    showExtraFields
                    detailsOpen={Boolean(formRefNumber || formNotes)}
                  />
                </div>

                <div className="px-4 sm:px-6 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
                  {formTotalLine}
                  <div className="flex items-center gap-2 ml-auto">
                    <button
                      type="submit"
                      value="next"
                      disabled={actionLoading}
                      className="px-4 py-2.5 text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl transition disabled:opacity-60"
                    >
                      Save and add next
                    </button>
                    <button
                      type="submit"
                      disabled={actionLoading}
                      className="px-5 py-2.5 text-sm font-bold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-xl transition disabled:opacity-60"
                    >
                      {actionLoading ? "Saving..." : "Save"}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* 4. EDIT MEASUREMENT MODAL (WITH MANDATORY REASON) */}
        {showEditEntryModal && activeEntry && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-6 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-150">
            <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200/90 max-h-[92dvh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between px-5 sm:px-6 py-3.5 border-b border-slate-200 shrink-0">
                <h2 className="text-lg font-bold text-slate-900">Edit measurement</h2>
                <button
                  type="button"
                  onClick={() => setShowEditEntryModal(false)}
                  className="w-9 h-9 rounded-full text-slate-500 hover:text-slate-800 hover:bg-slate-100 flex items-center justify-center transition"
                  aria-label="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleEditMeasurementSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
                <div className="p-4 sm:px-6 overflow-y-auto space-y-4 flex-1">
                  {formErrorBanner}
                  {currentUser?.role === "SITE_SUPERVISOR" && (
                    <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                      If this measurement is already verified or approved, your change goes to an admin for approval first.
                    </p>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label htmlFor="mb-reason" className="block text-xs font-semibold text-slate-700 mb-1">
                        Why are you changing it? <span className="text-rose-600">*</span>
                      </label>
                      <input
                        id="mb-reason"
                        type="text"
                        required
                        placeholder="e.g. Wall height measured again"
                        value={mandatoryReason}
                        onChange={(e) => setMandatoryReason(e.target.value)}
                        className={measurementInputClass}
                      />
                    </div>
                    <div>
                      <label htmlFor="mb-edit-date" className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
                      <input
                        id="mb-edit-date"
                        type="date"
                        value={formDate}
                        onChange={(e) => setFormDate(e.target.value)}
                        className={measurementInputClass}
                      />
                    </div>
                  </div>

                  <MeasurementFormFields
                    values={{ ...formValues, entryName: formEntryName }}
                    onChange={updateForm}
                    grossQuantity={calculatedFormGross}
                    netQuantity={calculatedFormNet}
                  />
                </div>

                <div className="px-4 sm:px-6 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
                  {formTotalLine}
                  <div className="flex items-center gap-2 ml-auto">
                    <button
                      type="button"
                      onClick={() => setShowEditEntryModal(false)}
                      className="px-4 py-2.5 text-sm font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 rounded-xl transition"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={actionLoading}
                      className="px-5 py-2.5 text-sm font-bold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-xl transition disabled:opacity-60"
                    >
                      {actionLoading ? "Saving..." : "Save changes"}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* 5. DELETE MEASUREMENT MODAL (WITH MANDATORY REASON) */}
        {showDeleteEntryModal && activeEntry && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 my-8 max-h-[90dvh] overflow-y-auto">
              <div className="flex items-center gap-3 pb-3 border-b border-slate-100 text-rose-600">
                <Trash2 className="w-6 h-6 shrink-0" />
                <h3 className="text-lg font-bold text-slate-900">Delete Wall Measurement</h3>
              </div>

              <div className="mt-3 space-y-2 text-xs text-slate-600">
                <p>
                  You are deleting entry <strong className="text-slate-900">{activeEntry.entryName || activeEntry.itemDescription}</strong>.
                </p>
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded font-mono text-[11px]">
                  Net Qty: {formatQuantity(activeEntry.quantity)} {activeEntry.unit} • Amount: {formatCurrency(activeEntry.totalAmount)}
                </div>
              </div>

              <form onSubmit={handleDeleteMeasurementSubmit} className="mt-4 space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-900 mb-1">
                    Reason for Deleting (Required) <span className="text-rose-600">*</span>
                  </label>
                  <textarea
                    rows={2}
                    required
                    placeholder="e.g. Wall demolished, duplicate measurement entry, canceled work order..."
                    value={mandatoryReason}
                    onChange={(e) => setMandatoryReason(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-rose-500 font-medium"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowDeleteEntryModal(false)}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={actionLoading}
                    className="px-4 py-1.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg shadow"
                  >
                    {actionLoading ? "Archiving..." : "Confirm Deletion with Reason"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* 5B. DELETE MAIN GROUP MODAL */}
        {showDeleteGroupModal && groupToDelete && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 my-8 max-h-[90dvh] overflow-y-auto animate-in zoom-in-95 duration-150">
              <div className="flex items-center gap-3 pb-3 border-b border-slate-100 text-rose-600">
                <div className="p-2 bg-rose-50 rounded-xl text-rose-600">
                  <Trash2 className="w-6 h-6 shrink-0" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900">Delete Main Group</h3>
                  <p className="text-xs text-slate-500">Project & Contractor Linkage</p>
                </div>
              </div>

              <div className="mt-4 space-y-3 text-xs text-slate-600">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-medium">Project:</span>
                    <span className="font-bold text-slate-900">
                      {groupToDelete.project?.name || "Unknown Project"}
                      {groupToDelete.project?.code ? ` (${groupToDelete.project.code})` : ""}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-medium">Party / Contractor:</span>
                    <span className="font-bold text-slate-900">
                      {groupToDelete.party?.name || "Unknown Party"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-1 border-t border-slate-200">
                    <span className="text-slate-500 font-medium">Rooms / Subgroups:</span>
                    <span className="font-semibold text-slate-800">
                      {groupToDelete.subgroups?.length || 0}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-medium">Measurement Total:</span>
                    <span className="font-bold text-emerald-700">
                      {formatCurrency(groupToDelete.totalAmount)}
                    </span>
                  </div>
                </div>

                <div className="p-3 bg-rose-50/80 border border-rose-200 rounded-xl text-rose-900 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">Permanent Deletion:</span> This will remove the Main Group along with all rooms, measurement entries, photos, and change history inside it.
                    <span className="block mt-1 text-[11px] text-rose-700 font-medium">
                      If any measurement in this group has already been BILLED, deletion is prohibited.
                    </span>
                  </div>
                </div>
              </div>

              <form onSubmit={handleDeleteGroupSubmit} className="mt-5 flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setShowDeleteGroupModal(false);
                    setGroupToDelete(null);
                  }}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg shadow transition disabled:opacity-50"
                >
                  {actionLoading ? "Deleting..." : "Confirm & Delete Main Group"}
                </button>
              </form>
            </div>
          </div>
        )}

        {/* 5C. DELETE ROOM / SUBGROUP MODAL */}
        {showDeleteSubgroupModal && subgroupToDelete && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 my-8 max-h-[90dvh] overflow-y-auto animate-in zoom-in-95 duration-150">
              <div className="flex items-center gap-3 pb-3 border-b border-slate-100 text-rose-600">
                <div className="p-2 bg-rose-50 rounded-xl text-rose-600">
                  <Trash2 className="w-6 h-6 shrink-0" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900">Delete Room / Subgroup</h3>
                  <p className="text-xs text-slate-500">Work Section or Room</p>
                </div>
              </div>

              <div className="mt-4 space-y-3 text-xs text-slate-600">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-medium">Room / Subgroup:</span>
                    <span className="font-bold text-slate-900">
                      {subgroupToDelete.subgroup.name}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-medium">Group:</span>
                    <span className="font-semibold text-slate-800 text-right truncate max-w-[200px]">
                      {subgroupToDelete.group.project?.name} • {subgroupToDelete.group.party?.name}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-1 border-t border-slate-200">
                    <span className="text-slate-500 font-medium">Measurement Entries:</span>
                    <span className="font-semibold text-slate-800">
                      {subgroupToDelete.subgroup.entries?.length || 0} entries
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 font-medium">Subgroup Total:</span>
                    <span className="font-bold text-emerald-700">
                      {formatCurrency(subgroupToDelete.subgroup.totalAmount)}
                    </span>
                  </div>
                </div>

                <div className="p-3 bg-rose-50/80 border border-rose-200 rounded-xl text-rose-900 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">Permanent Deletion:</span> This will delete this room/subgroup and all associated wall measurements and photos.
                    <span className="block mt-1 text-[11px] text-rose-700 font-medium">
                      If any measurement in this room has already been BILLED, deletion is prohibited.
                    </span>
                  </div>
                </div>
              </div>

              <form onSubmit={handleDeleteSubgroupSubmit} className="mt-5 flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setShowDeleteSubgroupModal(false);
                    setSubgroupToDelete(null);
                  }}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg shadow transition disabled:opacity-50"
                >
                  {actionLoading ? "Deleting..." : "Confirm & Delete Room"}
                </button>
              </form>
            </div>
          </div>
        )}

        {/* 6. EVIDENCE IMAGES MANAGEMENT MODAL */}
        {showImagesModal && activeEntry && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-6 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-150">
            <div className="bg-white rounded-2xl max-w-3xl w-full shadow-2xl border border-slate-200 max-h-[92dvh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-100 shrink-0 bg-white">
                <div className="flex items-center gap-2.5 text-slate-900 font-bold text-base sm:text-lg">
                  <ImageIcon className="w-5 h-5 text-amber-600 shrink-0" />
                  <span>Evidence Photos — {activeEntry.entryName || "Wall"} ({activeEntry.itemDescription})</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowImagesModal(false)}
                  className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 sm:p-6 overflow-y-auto space-y-4 flex-1">
                {/* Tabs: Active Photos vs Archived Version History */}
                <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                <button
                  onClick={() => setImageModalTab("ACTIVE")}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg transition ${
                    imageModalTab === "ACTIVE" ? "bg-amber-500 text-slate-950" : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  Active Evidence Photos ({(activeEntry.attachments || []).filter((a) => !a.isDeleted).length})
                </button>
                <button
                  onClick={() => setImageModalTab("HISTORY")}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg transition ${
                    imageModalTab === "HISTORY" ? "bg-slate-800 text-white" : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  Past Versions & Audit ({(activeEntry.attachments || []).filter((a) => a.isDeleted).length})
                </button>
              </div>

              {imageModalTab === "ACTIVE" ? (
                <div className="mt-4 space-y-4">
                  {/* Active Photos Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {(activeEntry.attachments || [])
                      .filter((a) => !a.isDeleted)
                      .map((att) => (
                        <div key={att.id} className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50 shadow-xs flex flex-col">
                          <div className="relative aspect-4/3 bg-slate-100">
                            {att.mimeType?.includes("pdf") || att.fileName.toLowerCase().endsWith(".pdf") ? (
                              <div className="w-full h-full flex flex-col items-center justify-center bg-slate-800 text-white p-2 text-center">
                                <FileText className="w-8 h-8 text-amber-400 mb-1" />
                                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-200">PDF Document</span>
                              </div>
                            ) : att.mimeType?.startsWith("video/") || /\.(mp4|webm|mov|3gp|avi)($|\?)/i.test(att.fileUrl) || /\.(mp4|webm|mov|3gp|avi)$/i.test(att.fileName) ? (
                              <div className="relative w-full h-full bg-slate-950 flex items-center justify-center">
                                <video src={att.fileUrl} className="w-full h-full object-cover" muted preload="metadata" />
                                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                                  <div className="w-8 h-8 rounded-full bg-slate-950/70 border border-white/30 flex items-center justify-center text-white shadow-lg">
                                    <Play className="w-4 h-4 ml-0.5 fill-current" />
                                  </div>
                                </div>
                              </div>
                            ) : (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img
                                src={att.fileUrl}
                                alt={att.fileName}
                                className="w-full h-full object-cover"
                                onError={(e: any) => {
                                  e.target.src = "https://placehold.co/400x300?text=Evidence+Photo";
                                }}
                              />
                            )}
                            <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-slate-900/80 text-white text-[10px] font-mono font-bold">
                              v{att.version}
                            </span>
                          </div>

                          <div className="p-2.5 flex-1 flex flex-col justify-between text-xs">
                            <div className="truncate font-semibold text-slate-800" title={att.fileName}>
                              {att.fileName}
                            </div>
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              {att.uploadedByName || "Site User"} • {att.createdAt.split("T")[0]}
                            </div>

                            <div className="mt-2 pt-2 border-t border-slate-200 flex items-center justify-between gap-1">
                              <a
                                href={att.fileUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="p-1 rounded text-slate-600 hover:bg-slate-200"
                                title="Open full size"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                              <div className="flex items-center gap-1">
                                <button
                                  onClick={() => {
                                    setReplaceTargetAtt(att);
                                    setImageReason("");
                                  }}
                                  className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 font-semibold text-[11px]"
                                >
                                  Replace
                                </button>
                                <button
                                  onClick={() => handleDeleteImage(att)}
                                  className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 hover:bg-rose-100 font-semibold text-[11px]"
                                >
                                  Delete
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                  </div>

                  {/* Upload / Replace Box */}
                  <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70">
                    <div className="text-xs font-bold text-slate-900 mb-2 flex items-center gap-2">
                      <Upload className="w-4 h-4 text-amber-600" />
                      {replaceTargetAtt ? `Replace Evidence (v${replaceTargetAtt.version}: ${replaceTargetAtt.fileName})` : "Upload New Evidence Photo or Video"}
                    </div>

                    <form onSubmit={handleUploadOrReplaceImage} className="space-y-3">
                      <div className="space-y-2">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <label className="relative flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-xs font-bold cursor-pointer transition">
                            <ImageIcon className="w-4 h-4 text-amber-600" />
                            <span>Take Photo / Video (Camera)</span>
                            <input
                              type="file"
                              accept="image/*,video/*"
                              capture="environment"
                              onChange={(e) => setUploadFile(e.target.files ? e.target.files[0] : null)}
                              className="sr-only"
                            />
                          </label>
                          <label className="relative flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-bold cursor-pointer transition">
                            <Upload className="w-4 h-4 text-slate-600" />
                            <span>Choose Photo / Video / PDF</span>
                            <input
                              type="file"
                              accept="image/*,video/*,application/pdf"
                              onChange={(e) => setUploadFile(e.target.files ? e.target.files[0] : null)}
                              className="sr-only"
                            />
                          </label>
                        </div>
                        {uploadFile && (
                          <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-white border border-amber-200 text-xs">
                            <span className="truncate font-semibold text-slate-800">{uploadFile.name}</span>
                            <button
                              type="button"
                              onClick={() => setUploadFile(null)}
                              className="text-slate-400 hover:text-rose-600 shrink-0"
                              title="Clear selected file"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      {replaceTargetAtt && (
                        <div>
                          <label className="block text-[11px] font-bold text-amber-950 mb-1">
                            Reason for Replacing Photo (Required) <span className="text-rose-600">*</span>
                          </label>
                          <input
                            type="text"
                            required
                            placeholder="e.g. Previous photo was blurry and did not clearly show wall measurement..."
                            value={imageReason}
                            onChange={(e) => setImageReason(e.target.value)}
                            className="w-full px-3 py-1.5 text-xs bg-white border border-amber-300 rounded-lg focus:ring-2 focus:ring-amber-500 font-medium"
                          />
                        </div>
                      )}

                      <div className="flex items-center justify-end gap-2 pt-1">
                        {replaceTargetAtt && (
                          <button
                            type="button"
                            onClick={() => {
                              setReplaceTargetAtt(null);
                              setImageReason("");
                            }}
                            className="px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-200 rounded"
                          >
                            Cancel Replace
                          </button>
                        )}
                        <button
                          type="submit"
                          disabled={actionLoading}
                          className="px-4 py-1.5 text-xs font-bold text-slate-950 bg-amber-500 hover:bg-amber-600 rounded-lg shadow"
                        >
                          {actionLoading ? "Uploading..." : replaceTargetAtt ? "Confirm Image Replacement" : "Upload Evidence"}
                        </button>
                      </div>
                    </form>
                  </div>
                </div>
              ) : (
                /* Archived Past Versions */
                <div className="mt-4 space-y-3">
                  {(activeEntry.attachments || [])
                    .filter((a) => a.isDeleted)
                    .map((att) => (
                      <div key={att.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-3">
                          <span className="px-2 py-0.5 rounded bg-slate-300 text-slate-800 text-[10px] font-mono font-bold">
                            v{att.version} (Archived)
                          </span>
                          <div>
                            <div className="font-semibold text-slate-800">{att.fileName}</div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {att.replaceReason && <span>Replaced: &quot;{att.replaceReason}&quot;</span>}
                              {att.deleteReason && <span>Removed: &quot;{att.deleteReason}&quot;</span>}
                            </div>
                          </div>
                        </div>

                        <a
                          href={att.fileUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2.5 py-1 rounded bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 text-xs font-semibold"
                        >
                          View Archived File
                        </a>
                      </div>
                    ))}
                  {(activeEntry.attachments || []).filter((a) => a.isDeleted).length === 0 && (
                    <div className="p-6 text-center text-xs text-slate-400">
                      No archived or replaced past versions.
                    </div>
                  )}
                </div>
              )}
              </div>

              <div className="flex justify-end p-4 bg-slate-50 border-t border-slate-100 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowImagesModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 7. CHANGE REQUESTS REVIEW MODAL (FOR SUPER ADMIN / ORG ADMIN) */}
        {showChangeRequestsModal && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-6 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-150">
            <div className="bg-white rounded-2xl max-w-3xl w-full shadow-2xl border border-slate-200 max-h-[92dvh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-100 shrink-0 bg-white">
                <div className="flex items-center gap-2 text-slate-900 font-bold text-base sm:text-lg">
                  <GitPullRequest className="w-5 h-5 text-rose-600 shrink-0" />
                  <span>Supervisor Change Requests</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowChangeRequestsModal(false)}
                  className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 sm:p-6 overflow-y-auto space-y-3 flex-1">
                {changeRequests.filter((cr) => cr.status === "PENDING").length === 0 ? (
                  <div className="p-8 text-center text-slate-400 text-sm">
                    No pending change requests awaiting manager approval.
                  </div>
                ) : (
                  changeRequests
                    .filter((cr) => cr.status === "PENDING")
                    .map((cr) => (
                      <div key={cr.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              cr.requestType === "DELETE" ? "bg-rose-100 text-rose-800" : "bg-blue-100 text-blue-800"
                            }`}>
                              {cr.requestType} REQUEST
                            </span>
                            <span className="font-bold text-slate-900 text-sm">
                              {cr.entry?.entryName || "Entry"} — {cr.entry?.itemDescription}
                            </span>
                          </div>
                          <span className="text-xs text-slate-400">{cr.createdAt.split("T")[0]}</span>
                        </div>

                        <div className="text-xs text-slate-700 bg-white p-2.5 rounded border border-slate-200">
                          <strong className="text-slate-900">Supervisor Reason: </strong>
                          {cr.reason}
                        </div>

                        <div className="text-[11px] text-slate-500">
                          Requested by: <strong>{cr.requestedByName || cr.requestedBy}</strong> ({cr.requestedRole})
                        </div>

                        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                          <button
                            onClick={() => handleReviewChangeRequest(cr.id, "REJECT")}
                            className="px-3 py-1 rounded bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-bold border border-rose-200"
                          >
                            Decline Request
                          </button>
                          <button
                            onClick={() => handleReviewChangeRequest(cr.id, "APPROVE")}
                            className="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow"
                          >
                            Approve & Apply
                          </button>
                        </div>
                      </div>
                    ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* 8. MB ABSTRACT MODAL / PRINT VIEW */}
        {showAbstractModal && abstractData && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-6 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-150">
            <div className="bg-white rounded-2xl max-w-4xl w-full shadow-2xl border border-slate-200 max-h-[92dvh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-100 shrink-0 bg-white print:hidden">
                <div className="flex items-center gap-2 text-slate-900 font-bold text-base sm:text-lg">
                  <Calculator className="w-5 h-5 text-amber-600 shrink-0" />
                  <span>Measurement Book Abstract Summary</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition"
                  >
                    <Printer className="w-4 h-4" /> Print Abstract
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAbstractModal(false)}
                    className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div className="p-4 sm:p-6 overflow-y-auto space-y-6 flex-1">
                {/* Abstract Header */}
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900">Overall Abstract of Measurements</h3>
                    <p className="text-xs text-slate-500">Grouped and verified by Unit & Contractual Party</p>
                  </div>
                  <div className="text-right">
                    <span className="text-xs uppercase text-slate-400 font-semibold block">Total Abstract Value</span>
                    <span className="text-lg font-black text-emerald-700">
                      {formatCurrency(abstractData.totalOverallAmount)}
                    </span>
                  </div>
                </div>

                {/* Units Abstract Table */}
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
                    1. Summary by Unit of Measurement
                  </h4>
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full min-w-[460px] text-left text-xs">
                    <thead className="bg-slate-100 text-slate-700 uppercase font-bold text-[11px]">
                      <tr>
                        <th className="py-2 px-3">Unit</th>
                        <th className="py-2 px-3 text-right">Total Net Quantity</th>
                        <th className="py-2 px-3 text-right">Entries Count</th>
                        <th className="py-2 px-3 text-right">Total Amount (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {Object.entries(abstractData.unitTotals || {}).map(([unit, data]: any) => (
                        <tr key={unit} className="hover:bg-slate-50 font-mono">
                          <td className="py-2 px-3 font-bold text-slate-900">{unit}</td>
                          <td className="py-2 px-3 text-right font-black text-amber-700">{formatQuantity(data.quantity)}</td>
                          <td className="py-2 px-3 text-right text-slate-600">{data.count}</td>
                          <td className="py-2 px-3 text-right font-bold text-slate-900">{formatCurrency(data.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                </div>

                {/* Subcontractors Abstract Table */}
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
                    2. Summary by Contractor / Vendor
                  </h4>
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full min-w-[520px] text-left text-xs">
                    <thead className="bg-slate-100 text-slate-700 uppercase font-bold text-[11px]">
                      <tr>
                        <th className="py-2 px-3">Party Name</th>
                        <th className="py-2 px-3">Type</th>
                        <th className="py-2 px-3">Quantities by Unit</th>
                        <th className="py-2 px-3 text-right">Work Amount (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {Object.entries(abstractData.partiesSummary || {}).map(([id, p]: any) => (
                        <tr key={id} className="hover:bg-slate-50">
                          <td className="py-2 px-3 font-bold text-slate-900">{p.name}</td>
                          <td className="py-2 px-3">
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
                              {p.partyType}
                            </span>
                          </td>
                          <td className="py-2 px-3 font-mono text-[11px]">
                            {Object.entries(p.unitTotals || {}).map(([u, q]: any) => (
                              <span key={u} className="mr-2 font-bold text-slate-800">
                                {formatQuantity(q)} {u}
                              </span>
                            ))}
                          </td>
                          <td className="py-2 px-3 text-right font-bold text-emerald-800 font-mono">
                            {formatCurrency(p.totalAmount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 9. AUDIT TRAIL / HISTORY DRAWER */}
        {showHistoryModal && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-6 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-150">
            <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 max-h-[92dvh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-100 shrink-0 bg-white">
                <div className="flex items-center gap-2 text-slate-900 font-bold text-base sm:text-lg">
                  <History className="w-5 h-5 text-slate-700 shrink-0" />
                  <span>Complete Change History (Permanent Log)</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowHistoryModal(false)}
                  className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 sm:p-6 overflow-y-auto space-y-3 flex-1">
                {historyList.length === 0 ? (
                  <div className="p-8 text-center text-slate-400 text-sm">
                    No changes recorded yet.
                  </div>
                ) : (
                  historyList.map((hist) => (
                    <div key={hist.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50 text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-extrabold text-slate-900">
                          {hist.action}
                        </span>
                        <span className="text-[11px] text-slate-400 font-mono">
                          {hist.createdAt.replace("T", " ").slice(0, 19)}
                        </span>
                      </div>
                      <div className="text-slate-700">
                        <strong>Reason: </strong>{hist.reason || "N/A"}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Actor: {hist.actorName || hist.actorUserId} ({hist.actorRole})
                      </div>
                      {hist.diff && (
                        <pre className="mt-1 p-2 bg-slate-900 text-slate-200 rounded text-[10px] overflow-x-auto font-mono">
                          {(() => {
                            try {
                              return JSON.stringify(JSON.parse(hist.diff), null, 2);
                            } catch {
                              return hist.diff;
                            }
                          })()}
                        </pre>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* 10. CONVERT TO BILL MODAL */}
        {showBillModal && billTargetEntry && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-sm overflow-y-auto">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 my-8 max-h-[90dvh] overflow-y-auto">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2 text-slate-900 font-bold text-lg">
                  <Receipt className="w-5 h-5 text-purple-600" />
                  Convert to Contractor Bill
                </div>
                <button onClick={() => setShowBillModal(false)} className="text-slate-400 hover:text-slate-600">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleConvertBillSubmit} className="mt-4 space-y-4">
                <div className="p-3 bg-purple-50 rounded-xl border border-purple-200 text-xs text-purple-950 space-y-1">
                  <div><strong>Item:</strong> {billTargetEntry.entryName} — {billTargetEntry.itemDescription}</div>
                  <div><strong>Quantity:</strong> {formatQuantity(billTargetEntry.quantity)} {billTargetEntry.unit}</div>
                  <div><strong>Billable Amount:</strong> {formatCurrency(billTargetEntry.totalAmount)}</div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Bill / Invoice Reference Number <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formBillNumber}
                    onChange={(e) => setFormBillNumber(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono font-bold"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowBillModal(false)}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={actionLoading}
                    className="px-4 py-1.5 text-xs font-bold text-white bg-purple-600 hover:bg-purple-700 rounded-lg shadow"
                  >
                    {actionLoading ? "Converting..." : "Generate Bill"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
        {/* 11. REMOVE EVIDENCE IMAGE REASON MODAL */}
        {pendingDeleteAtt && (
          <div className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-sm">
            <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 max-h-[90dvh] overflow-y-auto space-y-3">
              <div className="font-bold text-slate-900 text-base">Remove Evidence Photo</div>
              <p className="text-xs text-slate-600">
                Enter a brief reason for removing <span className="font-semibold text-slate-900">{pendingDeleteAtt.fileName}</span> (e.g., wrong photo or duplicate). A record of removal stays in Change History.
              </p>
              <form onSubmit={confirmDeleteImage} className="space-y-3">
                <textarea
                  rows={2}
                  required
                  value={deleteAttReason}
                  onChange={(e) => setDeleteAttReason(e.target.value)}
                  placeholder="Enter reason for removing photo..."
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setPendingDeleteAtt(null)}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={actionLoading || !deleteAttReason.trim()}
                    className="px-4 py-1.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg disabled:opacity-50"
                  >
                    {actionLoading ? "Removing..." : "Remove Photo"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* 12. CHANGE REQUEST REVIEW COMMENTS MODAL */}
        {pendingReviewCr && (
          <div className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-sm">
            <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 max-h-[90dvh] overflow-y-auto space-y-3">
              <div className="font-bold text-slate-900 text-base">
                {pendingReviewCr.action === "APPROVE" ? "Approve Change Request" : "Decline Change Request"}
              </div>
              <p className="text-xs text-slate-600">
                Add an optional comment before {pendingReviewCr.action === "APPROVE" ? "approving" : "declining"} request #{pendingReviewCr.requestId.slice(0, 8)}.
              </p>
              <form onSubmit={confirmReviewChangeRequest} className="space-y-3">
                <textarea
                  rows={2}
                  value={reviewComments}
                  onChange={(e) => setReviewComments(e.target.value)}
                  placeholder="Optional reviewer comments..."
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setPendingReviewCr(null)}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={actionLoading}
                    className={`px-4 py-1.5 text-xs font-bold text-white rounded-lg disabled:opacity-50 ${
                      pendingReviewCr.action === "APPROVE" ? "bg-emerald-600 hover:bg-emerald-700" : "bg-rose-600 hover:bg-rose-700"
                    }`}
                  >
                    {actionLoading ? "Processing..." : pendingReviewCr.action === "APPROVE" ? "Approve Change" : "Decline Change"}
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
