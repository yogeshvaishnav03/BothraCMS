"use client";

import { Alert } from "@/components/ui/Alert";
import { PageHeader } from "@/components/ui/PageHeader";
import React, { useEffect, useState, useRef, useMemo } from "react";
import { useExcelTable, ExcelColumnHeader, ExcelTableToolbar, TablePagination, ExcelColumn } from "@/components/ui/ExcelTable";
import Link from "next/link";
import Shell from "@/components/layout/Shell";
import PlaceOrderModal from "@/components/materials/PlaceOrderModal";
import SearchableSelect from "@/components/ui/SearchableSelect";
import { useActiveSite } from "@/hooks/useActiveSite";
import { useAppSession } from "@/components/providers/AppSessionProvider";
import { formatCurrency, formatQuantity } from "@/lib/formatters";
import { compressImageFile } from "@/lib/image-compression";
import {
  Boxes,
  Plus,
  PackagePlus,
  PackageMinus,
  Search,
  AlertTriangle,
  ArrowRight,
  ArrowRightLeft,
  X,
  CheckCircle2,
  Trash2,
  ShoppingCart,
  ChevronDown,
  ChevronRight,
  Check,
  Sparkles,
  Filter,
  Building2,
  Camera,
  Paperclip,
  FileText,
  Upload,
  Loader2,
  Pencil,
  Receipt,
  Package,
} from "lucide-react";
import { canUser } from "@/lib/permissions";
import { parseBillText, matchMaterial, matchVendor } from "@/lib/bill-ocr";
import { getMaterialStoreQty, pickBestDispatchStoreId } from "@/lib/dispatch-store";

interface StandardMaterialPreset {
  name: string;
  unit: string;
  sku: string;
  min: number;
  reorder: number;
  unitPrice?: number;
}

interface StandardMaterialCategory {
  category: string;
  items: StandardMaterialPreset[];
}

const STANDARD_CONSTRUCTION_MATERIALS: StandardMaterialCategory[] = [
  {
    category: "Cement & Binders",
    items: [
      { name: "UltraTech Super Cement OPC 53 Grade", unit: "BAG", sku: "CEM-OPC-53", min: 50, reorder: 200, unitPrice: 390 },
      { name: "UltraTech Cement PPC (50kg)", unit: "BAG", sku: "CEM-PPC-50", min: 100, reorder: 250, unitPrice: 375 },
      { name: "Ambuja Cement PPC (50kg)", unit: "BAG", sku: "CEM-AMB-50", min: 50, reorder: 200, unitPrice: 380 },
      { name: "ACC Gold Water Shield Cement", unit: "BAG", sku: "CEM-ACC-50", min: 50, reorder: 200, unitPrice: 420 },
      { name: "Shree Cement OPC 43 Grade", unit: "BAG", sku: "CEM-SHR-43", min: 50, reorder: 200, unitPrice: 360 },
      { name: "Birla White Portland Cement (50kg)", unit: "BAG", sku: "CEM-WHT-50", min: 20, reorder: 50, unitPrice: 950 },
      { name: "JK Super Cement PPC (50kg)", unit: "BAG", sku: "CEM-JKS-50", min: 50, reorder: 200, unitPrice: 370 },
    ],
  },
  {
    category: "Aggregates, Sand & Concrete",
    items: [
      { name: "Coarse Washed River Sand", unit: "TONNE", sku: "AGG-SND-CRS", min: 20, reorder: 50, unitPrice: 1600 },
      { name: "M-Sand (Manufactured Sand)", unit: "TONNE", sku: "AGG-MSAND", min: 25, reorder: 60, unitPrice: 1200 },
      { name: "Crushed Stone Aggregate 10mm (Gitti)", unit: "TONNE", sku: "AGG-10MM", min: 15, reorder: 40, unitPrice: 950 },
      { name: "Crushed Stone Aggregate 20mm (Gitti)", unit: "TONNE", sku: "AGG-20MM", min: 20, reorder: 50, unitPrice: 850 },
      { name: "Crushed Stone Aggregate 40mm", unit: "TONNE", sku: "AGG-40MM", min: 15, reorder: 30, unitPrice: 800 },
      { name: "Quarry Dust / Stone Dust", unit: "TONNE", sku: "AGG-DUST", min: 10, reorder: 30, unitPrice: 650 },
      { name: "Ready Mix Concrete (RMC) M25", unit: "TONNE", sku: "RMC-M25", min: 10, reorder: 25, unitPrice: 4200 },
      { name: "Ready Mix Concrete (RMC) M30", unit: "TONNE", sku: "RMC-M30", min: 10, reorder: 25, unitPrice: 4600 },
    ],
  },
  {
    category: "Steel & Structural Metal",
    items: [
      { name: "Tata Tiscon Fe550D TMT Rebar 8mm", unit: "TONNE", sku: "STL-TMT-8", min: 5, reorder: 15, unitPrice: 68000 },
      { name: "Tata Tiscon Fe550D TMT Rebar 10mm", unit: "TONNE", sku: "STL-TMT-10", min: 8, reorder: 20, unitPrice: 66000 },
      { name: "Tata Tiscon Fe550D TMT Rebar 12mm", unit: "TONNE", sku: "STL-TMT-12", min: 10, reorder: 25, unitPrice: 65000 },
      { name: "Tata Tiscon Fe550D TMT Rebar 16mm", unit: "TONNE", sku: "STL-TMT-16", min: 10, reorder: 25, unitPrice: 65000 },
      { name: "Tata Tiscon Fe550D TMT Rebar 20mm", unit: "TONNE", sku: "STL-TMT-20", min: 8, reorder: 20, unitPrice: 65000 },
      { name: "Tata Tiscon Fe550D TMT Rebar 25mm", unit: "TONNE", sku: "STL-TMT-25", min: 5, reorder: 15, unitPrice: 65000 },
      { name: "Jindal Panther Fe550D TMT Rebar 12mm", unit: "TONNE", sku: "STL-JND-12", min: 10, reorder: 25, unitPrice: 63000 },
      { name: "Binding Wire (18 Gauge Galvanized)", unit: "KG", sku: "STL-BND-18", min: 50, reorder: 100, unitPrice: 85 },
      { name: "MS Structural Angle 50x50x6mm", unit: "KG", sku: "STL-ANG-50", min: 100, reorder: 300, unitPrice: 72 },
      { name: "MS Channel 100x50mm", unit: "KG", sku: "STL-CHN-100", min: 100, reorder: 300, unitPrice: 74 },
    ],
  },
  {
    category: "Bricks, Blocks & Masonry",
    items: [
      { name: "Red Clay Kiln Bricks (Standard 9x4x3)", unit: "PIECE", sku: "BRK-RED-STD", min: 2000, reorder: 5000, unitPrice: 9 },
      { name: "Fly Ash Bricks Class 1", unit: "PIECE", sku: "BRK-FLY-ASH", min: 1500, reorder: 4000, unitPrice: 6.5 },
      { name: "AAC Lightweight Blocks (600x200x150mm)", unit: "PIECE", sku: "BLK-AAC-150", min: 300, reorder: 800, unitPrice: 55 },
      { name: "AAC Lightweight Blocks (600x200x200mm)", unit: "PIECE", sku: "BLK-AAC-200", min: 300, reorder: 800, unitPrice: 68 },
      { name: "Block Jointing Chemical Mortar (40kg)", unit: "BAG", sku: "MOR-AAC-40", min: 25, reorder: 60, unitPrice: 420 },
    ],
  },
  {
    category: "Paints, Putty & Waterproofing",
    items: [
      { name: "Asian Paints Apex Ultima White (20L)", unit: "LITRE", sku: "PNT-APX-WHT", min: 20, reorder: 50, unitPrice: 5600 },
      { name: "Asian Paints Tractor Emulsion (20L)", unit: "LITRE", sku: "PNT-TRC-20L", min: 15, reorder: 40, unitPrice: 2800 },
      { name: "Dr. Fixit 101 LW+ Waterproofing (20L)", unit: "LITRE", sku: "CHM-DFX-101", min: 10, reorder: 30, unitPrice: 2200 },
      { name: "Dr. Fixit Fastflex 2K Waterproofing (12kg)", unit: "KG", sku: "CHM-DFX-FFX", min: 10, reorder: 25, unitPrice: 3100 },
      { name: "Birla White Wall Care Putty (40kg)", unit: "BAG", sku: "PTY-WCR-40", min: 30, reorder: 75, unitPrice: 920 },
      { name: "Exterior Acrylic Wall Primer (20L)", unit: "LITRE", sku: "PRM-EXT-20L", min: 15, reorder: 30, unitPrice: 2400 },
    ],
  },
  {
    category: "Plumbing & Drainage",
    items: [
      { name: "Astral CPVC Pro Pipe 1 inch (3m SDR 11)", unit: "PIECE", sku: "PLB-CPVC-1IN", min: 30, reorder: 80, unitPrice: 420 },
      { name: "Astral CPVC Pro Pipe 3/4 inch (3m SDR 11)", unit: "PIECE", sku: "PLB-CPVC-34IN", min: 40, reorder: 100, unitPrice: 290 },
      { name: "Supreme PVC SWR Drainage Pipe 110mm (4 inch)", unit: "PIECE", sku: "PLB-SWR-110", min: 20, reorder: 50, unitPrice: 650 },
      { name: "CPVC Heavy Duty Solvent Cement (500ml)", unit: "PIECE", sku: "PLB-SLV-500", min: 10, reorder: 25, unitPrice: 350 },
    ],
  },
  {
    category: "Electrical & Wiring",
    items: [
      { name: "Finolex 1.5 sq mm FR Wire (90m coil)", unit: "BOX", sku: "ELC-FNL-15", min: 10, reorder: 25, unitPrice: 1650 },
      { name: "Finolex 2.5 sq mm FR Wire (90m coil)", unit: "BOX", sku: "ELC-FNL-25", min: 15, reorder: 35, unitPrice: 2450 },
      { name: "Finolex 4.0 sq mm FR Wire (90m coil)", unit: "BOX", sku: "ELC-FNL-40", min: 10, reorder: 20, unitPrice: 3800 },
      { name: "PVC Electrical Conduit Pipe 25mm (3m)", unit: "PIECE", sku: "ELC-CND-25", min: 50, reorder: 150, unitPrice: 85 },
    ],
  },
  {
    category: "Tiles, Granite & Adhesive",
    items: [
      { name: "Vitrified Floor Tiles 600x600mm Double Charged", unit: "BOX", sku: "TLS-VIT-600", min: 40, reorder: 100, unitPrice: 850 },
      { name: "Granite Slab Black Galaxy (18mm)", unit: "PIECE", sku: "STN-GRN-BLK", min: 10, reorder: 25, unitPrice: 2200 },
      { name: "Polymer Modified Tile Adhesive (20kg)", unit: "BAG", sku: "ADH-TLS-20K", min: 20, reorder: 50, unitPrice: 480 },
    ],
  },
];

export default function MaterialsPage() {
  const { activeSiteId } = useActiveSite();
  const { refreshUser } = useAppSession();
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [materials, setMaterials] = useState<any[]>([]);
  const [stores, setStores] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Role & Permission Checks
  const canAddMaterial = canUser(currentUser, "inventory:adjust");
  const canEditMaterial = canUser(currentUser, "inventory:adjust");
  const canReceiveGoods = canUser(currentUser, "inventory:receipt");
  const canIssueStock = canUser(currentUser, "inventory:issue");
  const canTransferStock = canUser(currentUser, "inventory:transfer");
  const canDeleteMaterial = canUser(currentUser, "inventory:adjust");
  const canPlaceOrder =
    canUser(currentUser, "inventory:receipt") ||
    canUser(currentUser, "inventory:adjust") ||
    canUser(currentUser, "projects:write") ||
    (currentUser?.role &&
      ["SUPER_ADMIN", "ORG_ADMIN", "PROJECT_MANAGER", "SITE_SUPERVISOR", "STOREKEEPER"].includes(
        currentUser.role
      ));

  // Place Order Modal state
  const [showPlaceOrderModal, setShowPlaceOrderModal] = useState(false);
  const [orderModalMaterial, setOrderModalMaterial] = useState<any | null>(null);

  // Create Material Modal state
  const [showCreateMaterialModal, setShowCreateMaterialModal] = useState(false);
  const [newMatName, setNewMatName] = useState("");
  const [newMatSku, setNewMatSku] = useState("");
  const [newMatUnit, setNewMatUnit] = useState("BAG");
  const [newMatMinStock, setNewMatMinStock] = useState("");
  const [newMatReorder, setNewMatReorder] = useState("");
  const [newMatUnitPrice, setNewMatUnitPrice] = useState("");
  const [newMatVendorId, setNewMatVendorId] = useState("");
  const [selectedMaterialPreset, setSelectedMaterialPreset] = useState("");
  const [isCustomMaterialName, setIsCustomMaterialName] = useState(false);
  const [isMaterialDropdownOpen, setIsMaterialDropdownOpen] = useState(false);
  const materialDropdownRef = useRef<HTMLDivElement>(null);

  // Edit Material Modal state
  const [showEditMaterialModal, setShowEditMaterialModal] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<any | null>(null);
  const [editMatName, setEditMatName] = useState("");
  const [editMatSku, setEditMatSku] = useState("");
  const [editMatUnit, setEditMatUnit] = useState("BAG");
  const [editMatMinStock, setEditMatMinStock] = useState("");
  const [editMatReorder, setEditMatReorder] = useState("");
  const [editMatUnitPrice, setEditMatUnitPrice] = useState("");
  const [editMatVendorId, setEditMatVendorId] = useState("");
  const [editMatActive, setEditMatActive] = useState(true);

  const generateAutoSku = (name?: string) => {
    const clean = (name || "")
      .toUpperCase()
      .replace(/[^A-Z0-9\s]/g, "")
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .join("-");
    const rand = Math.floor(100 + Math.random() * 900);
    return clean ? `MAT-${clean}-${rand}` : `MAT-${Math.floor(1000 + Math.random() * 9000)}`;
  };

  // Table row site breakdown expandable rows (Accordion)
  const [expandedMaterialIds, setExpandedMaterialIds] = useState<Set<string>>(new Set());

  const toggleExpand = (id: string) => {
    setExpandedMaterialIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  // Close dropdown on outside click or touch tap
  useEffect(() => {
    const handleClickOutside = (event: Event) => {
      if (
        materialDropdownRef.current &&
        !materialDropdownRef.current.contains(event.target as Node)
      ) {
        setIsMaterialDropdownOpen(false);
      }
    };
    document.addEventListener("pointerdown", handleClickOutside);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("pointerdown", handleClickOutside);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const handleSelectPreset = (preset: StandardMaterialPreset) => {
    setNewMatName(preset.name);
    setNewMatUnit(preset.unit);
    setNewMatMinStock(preset.min ? String(preset.min) : "");
    setNewMatReorder(preset.reorder ? String(preset.reorder) : "");
    setNewMatUnitPrice(preset.unitPrice !== undefined ? String(preset.unitPrice) : "");
    setNewMatSku(`${preset.sku}-${Math.floor(100 + Math.random() * 900)}`);
    setSelectedMaterialPreset(preset.name);
    setIsCustomMaterialName(false);
    setIsMaterialDropdownOpen(false);
  };

  const handleSelectCustomName = (nameToUse: string) => {
    const trimmed = nameToUse.trim();
    if (!trimmed) return;
    setNewMatName(trimmed);
    setSelectedMaterialPreset("__CUSTOM__");
    setIsCustomMaterialName(true);
    const cleaned = trimmed
      .toUpperCase()
      .replace(/[^A-Z0-9\s]/g, "")
      .trim()
      .split(/\s+/)
      .slice(0, 3)
      .join("-");
    if (cleaned) {
      setNewMatSku(`MAT-${cleaned}-${Math.floor(100 + Math.random() * 900)}`);
    }
    setIsMaterialDropdownOpen(false);
  };

  const handleSearchInputChange = (val: string) => {
    setNewMatName(val);
    setIsMaterialDropdownOpen(true);

    // Look for exact catalog match
    let found: StandardMaterialPreset | null = null;
    for (const group of STANDARD_CONSTRUCTION_MATERIALS) {
      const match = group.items.find(
        (i) => i.name.toLowerCase() === val.trim().toLowerCase()
      );
      if (match) {
        found = match;
        break;
      }
    }

    if (found) {
      setNewMatUnit(found.unit);
      setNewMatMinStock(found.min ? String(found.min) : "");
      setNewMatReorder(found.reorder ? String(found.reorder) : "");
      setNewMatUnitPrice(found.unitPrice !== undefined ? String(found.unitPrice) : "");
      setNewMatSku(`${found.sku}-${Math.floor(100 + Math.random() * 900)}`);
      setSelectedMaterialPreset(found.name);
      setIsCustomMaterialName(false);
    } else {
      setSelectedMaterialPreset("__CUSTOM__");
      setIsCustomMaterialName(true);
      const cleaned = val
        .toUpperCase()
        .replace(/[^A-Z0-9\s]/g, "")
        .trim()
        .split(/\s+/)
        .slice(0, 3)
        .join("-");
      if (cleaned) {
        setNewMatSku(`MAT-${cleaned}-${Math.floor(100 + Math.random() * 900)}`);
      }
    }
  };

  const filteredMaterialGroups = STANDARD_CONSTRUCTION_MATERIALS.map((group) => {
    const q = newMatName.trim().toLowerCase();
    if (!q) return group;
    const matchingItems = group.items.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        group.category.toLowerCase().includes(q)
    );
    return {
      ...group,
      items: matchingItems,
    };
  }).filter((group) => group.items.length > 0);

  const totalMatchingMaterials = filteredMaterialGroups.reduce(
    (acc, g) => acc + g.items.length,
    0
  );

  // Modal states
  const [showReceiveModal, setShowReceiveModal] = useState(false);
  const [showIssueModal, setShowIssueModal] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [parties, setParties] = useState<any[]>([]);
  const [projects, setProjects] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [pendingDeleteMaterial, setPendingDeleteMaterial] = useState<{ id: string; name?: string } | null>(null);

  // Form states
  const [selectedMaterialId, setSelectedMaterialId] = useState("");
  const [selectedStoreId, setSelectedStoreId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [unitRate, setUnitRate] = useState("");
  const [vendorPartyId, setVendorPartyId] = useState("");
  const [referenceDoc, setReferenceDoc] = useState("");
  const [projectId, setProjectId] = useState("");
  const [taskId, setTaskId] = useState("");
  const [contractorName, setContractorName] = useState("");
  const [contractorPartyId, setContractorPartyId] = useState("");
  const [notes, setNotes] = useState("");

  const contractorOptions = useMemo(() => {
    const contractors = parties.filter(
      (p) => p.partyType === "CONTRACTOR" || p.partyType === "BOTH"
    );
    const others = parties.filter(
      (p) => p.partyType !== "CONTRACTOR" && p.partyType !== "BOTH"
    );
    const sorted = [...contractors, ...others];
    return sorted.map((p) => ({
      value: p.name,
      label: p.name,
      badge: p.partyType || "Contractor",
      subLabel: p.phone ? `Phone: ${p.phone}${p.city ? ` • ${p.city}` : ""}` : (p.category || undefined),
    }));
  }, [parties]);

  // Goods Receipt File Upload states
  type ReceiveAttachmentKind = "RECEIPT" | "MATERIAL";
  interface GoodsReceiptFile {
    file: File;
    previewUrl: string;
    name: string;
    size: number;
    isImage: boolean;
    kind: ReceiveAttachmentKind;
  }
  const [receiveFiles, setReceiveFiles] = useState<GoodsReceiptFile[]>([]);
  const receiveFileInputRef = useRef<HTMLInputElement>(null);
  const receiveCameraInputRef = useRef<HTMLInputElement>(null);
  const materialFileInputRef = useRef<HTMLInputElement>(null);
  const materialCameraInputRef = useRef<HTMLInputElement>(null);
  const billScanInputRef = useRef<HTMLInputElement>(null);

  // Bill Auto-Fetch / OCR Scanning states
  const [isScanningBill, setIsScanningBill] = useState(false);
  const [scanStatus, setScanStatus] = useState<string | null>(null);
  const [scanProgress, setScanProgress] = useState<number | null>(null);
  const [scanSuccessBanner, setScanSuccessBanner] = useState<{ message: string; details: any } | null>(null);
  const [autoFetchOnUpload, setAutoFetchOnUpload] = useState(true);

  const processBillImage = async (file: File) => {
    if (!file) return;
    setIsScanningBill(true);
    setScanStatus("Analyzing bill with AI...");
    setScanProgress(25);
    setScanSuccessBanner(null);

    try {
      let extracted: any = null;

      // 1. Try server-side Gemini Vision
      try {
        const formData = new FormData();
        formData.append("file", file);
        const res = await fetch("/api/inventory/scan-bill", {
          method: "POST",
          body: formData,
        });
        const json = await res.json();
        if (res.ok && json.success && json.data && !json.useClientOcr) {
          extracted = json.data;
        }
      } catch (srvErr) {
        console.warn("Server AI scan attempt failed, using client fallback:", srvErr);
      }

      // 2. Client-side OCR fallback via Tesseract.js WebAssembly
      if (!extracted || (!extracted.challanNumber && !extracted.quantity && !extracted.materialId)) {
        setScanStatus("Reading bill text via OCR engine...");
        setScanProgress(45);

        const loadTesseract = async (): Promise<any> => {
          if ((window as any).Tesseract) return (window as any).Tesseract;
          return new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
            script.async = true;
            script.onload = () => resolve((window as any).Tesseract);
            script.onerror = () => reject(new Error("Could not load OCR engine."));
            document.head.appendChild(script);
          });
        };

        const Tesseract = await loadTesseract();
        setScanProgress(70);
        setScanStatus("Extracting challan details & numbers...");

        const worker = await Tesseract.createWorker("eng");
        const ret = await worker.recognize(file);
        await worker.terminate();

        const ocrText = ret?.data?.text || "";
        if (ocrText.trim()) {
          extracted = parseBillText(ocrText, materials, parties);
        }
      }

      setScanProgress(100);

      // 3. Apply extracted values
      if (extracted) {
        const filled: string[] = [];

        if (extracted.challanNumber) {
          setReferenceDoc(extracted.challanNumber);
          filled.push(`Challan #${extracted.challanNumber}`);
        }
        if (extracted.quantity) {
          setQuantity(String(extracted.quantity));
          filled.push(`Qty: ${extracted.quantity}`);
        }
        if (extracted.unitRate) {
          setUnitRate(String(extracted.unitRate));
          filled.push(`Rate: ₹${extracted.unitRate}`);
        }
        if (extracted.materialId) {
          setSelectedMaterialId(extracted.materialId);
          const foundM = materials.find((m) => m.id === extracted.materialId);
          if (foundM) filled.push(`Material: ${foundM.name}`);
        } else if (extracted.materialName) {
          const matched = matchMaterial(extracted.materialName, materials);
          if (matched) {
            setSelectedMaterialId(matched.id);
            filled.push(`Material: ${matched.name}`);
          }
        }

        if (extracted.vendorId) {
          setVendorPartyId(extracted.vendorId);
          const foundV = parties.find((p) => p.id === extracted.vendorId);
          if (foundV) filled.push(`Vendor: ${foundV.name}`);
        } else if (extracted.vendorName) {
          const matchedV = matchVendor(extracted.vendorName, parties);
          if (matchedV) {
            setVendorPartyId(matchedV.id);
            filled.push(`Vendor: ${matchedV.name}`);
          }
        }

        if (extracted.notes) {
          setNotes((prev) => (prev ? `${prev} | ${extracted.notes}` : extracted.notes));
        }

        if (filled.length > 0) {
          setScanSuccessBanner({
            message: `Auto-filled: ${filled.join(" • ")}`,
            details: extracted,
          });
        } else {
          setScanSuccessBanner({
            message: "Bill processed! Please review and fill any additional fields.",
            details: extracted,
          });
        }
      }
    } catch (err: any) {
      console.warn("Scan processing warning:", err);
      setScanSuccessBanner({
        message: "Could not auto-extract all fields. You can enter them manually.",
        details: null,
      });
    } finally {
      setIsScanningBill(false);
      setScanStatus(null);
      setScanProgress(null);
    }
  };

  const handleReceiveFilesSelected = (
    files: FileList | null,
    kind: ReceiveAttachmentKind = "RECEIPT"
  ) => {
    if (!files || files.length === 0) return;
    const newItems: GoodsReceiptFile[] = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const isImg = f.type.startsWith("image/");
      newItems.push({
        file: f,
        previewUrl: isImg ? URL.createObjectURL(f) : "",
        name: f.name,
        size: f.size,
        isImage: isImg,
        kind,
      });
    }
    setReceiveFiles((prev) =>
      [...prev, ...newItems]
        .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "RECEIPT" ? -1 : 1))
        .slice(0, 5)
    );

    // Auto-fetch if enabled and a receipt/bill/challan image was added
    if (autoFetchOnUpload && kind === "RECEIPT" && newItems.length > 0) {
      const firstImage = newItems.find((item) => item.isImage)?.file;
      if (firstImage) {
        processBillImage(firstImage);
      }
    }
  };

  const handleRemoveReceiveFile = (index: number) => {
    setReceiveFiles((prev) => {
      const target = prev[index];
      if (target?.previewUrl) {
        try { URL.revokeObjectURL(target.previewUrl); } catch {}
      }
      return prev.filter((_, i) => i !== index);
    });
  };

  // Transfer Form states
  const [transferSourceStoreId, setTransferSourceStoreId] = useState("");
  const [transferTargetStoreId, setTransferTargetStoreId] = useState("");
  const [transferMaterialId, setTransferMaterialId] = useState("");
  const [transferQty, setTransferQty] = useState("");
  const [transferRefDoc, setTransferRefDoc] = useState("");
  const [transferNotes, setTransferNotes] = useState("");

  const loadMaterials = (siteIdFilter?: string) => {
    setLoading(true);
    const targetSiteId = siteIdFilter !== undefined ? siteIdFilter : activeSiteId;
    const base = targetSiteId ? `/api/materials?siteId=${encodeURIComponent(targetSiteId)}` : "/api/materials";
    const url = `${base}${base.includes("?") ? "&" : "?"}_t=${Date.now()}`;
    fetch(url, {
      cache: "no-store",
      headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
    })
      .then((r) => r.json())
      .then((res) => {
        if (res.success) {
          setMaterials(res.data || []);
        }
      })
      .catch((err) => {
        console.error("Authoritative materials load failed:", err);
      })
      .finally(() => setLoading(false));
  };

  const loadStores = (siteIdFilter?: string) => {
    const targetSiteId = siteIdFilter !== undefined ? siteIdFilter : activeSiteId;
    const base = targetSiteId ? `/api/stores?siteId=${encodeURIComponent(targetSiteId)}` : "/api/stores";
    const url = `${base}${base.includes("?") ? "&" : "?"}_t=${Date.now()}`;
    fetch(url, {
      cache: "no-store",
      headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
    })
      .then((r) => r.json())
      .then((res) => {
        if (res.success && Array.isArray(res.data) && res.data.length > 0) {
          setStores(res.data);
          setSelectedStoreId((prev) => (prev && res.data.some((s: any) => s.id === prev) ? prev : res.data[0].id));
          setTransferSourceStoreId((prev) => (prev && res.data.some((s: any) => s.id === prev) ? prev : res.data[0].id));
          if (res.data.length > 1) {
            setTransferTargetStoreId((prev) =>
              prev && res.data.some((s: any) => s.id === prev && s.id !== res.data[0].id) ? prev : res.data[1].id
            );
          } else {
            setTransferTargetStoreId(res.data[0].id);
          }
        } else if (res.success && Array.isArray(res.data) && res.data.length === 0) {
          setStores([]);
          setSelectedStoreId("");
          setTransferSourceStoreId("");
          setTransferTargetStoreId("");
        }
      })
      .catch((err) => {
        console.error("Authoritative stores load failed:", err);
      });
  };

  useEffect(() => {
    loadMaterials(activeSiteId);
    loadStores(activeSiteId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSiteId]);

  useEffect(() => {
    refreshUser().then((u) => {
      if (u) setCurrentUser(u);
    });
    fetch("/api/parties")
      .then((r) => r.json())
      .then((res) => {
        if (res.success) setParties(res.data || []);
      });
    fetch("/api/projects")
      .then((r) => r.json())
      .then((res) => {
        if (res.success) setProjects(res.data || []);
      });
    fetch("/api/tasks")
      .then((r) => r.json())
      .then((res) => {
        if (res.success) setTasks(res.data || []);
      });
  }, [refreshUser]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowReceiveModal(false);
        setShowIssueModal(false);
        setShowTransferModal(false);
        setShowCreateMaterialModal(false);
        setShowEditMaterialModal(false);
        setShowPlaceOrderModal(false);
        setPendingDeleteMaterial(null);
      }
    };
    if (showReceiveModal || showIssueModal || showTransferModal || showCreateMaterialModal || showEditMaterialModal || showPlaceOrderModal || pendingDeleteMaterial) {
      document.body.style.overflow = "hidden";
      window.addEventListener("keydown", handleKeyDown);
      return () => {
        document.body.style.overflow = "";
        window.removeEventListener("keydown", handleKeyDown);
      };
    }
  }, [showReceiveModal, showIssueModal, showTransferModal, showCreateMaterialModal, showEditMaterialModal, showPlaceOrderModal, pendingDeleteMaterial]);

  useEffect(() => {
    if (stores.length > 0) {
      if (!selectedStoreId || !stores.some((s) => s.id === selectedStoreId)) {
        setSelectedStoreId(stores[0].id);
      }
      if (!transferSourceStoreId || !stores.some((s) => s.id === transferSourceStoreId)) {
        setTransferSourceStoreId(stores[0].id);
      }
      if (!transferTargetStoreId || !stores.some((s) => s.id === transferTargetStoreId)) {
        setTransferTargetStoreId(stores.length > 1 ? stores[1].id : stores[0].id);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stores]);

  const handleCreateMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionLoading(true);
    setErrorMessage(null);

    try {
      const res = await fetch("/api/materials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sku: (newMatSku.trim() || generateAutoSku(newMatName)).toUpperCase(),
          name: newMatName.trim(),
          unitCode: newMatUnit,
          unitPrice: newMatUnitPrice ? parseFloat(newMatUnitPrice) : 0,
          minStockQty: newMatMinStock ? parseFloat(newMatMinStock) : 0,
          reorderQty: newMatReorder ? parseFloat(newMatReorder) : 0,
          vendorPartyId: newMatVendorId || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMessage(data.error?.message || "Could not add material. Please check the name and unit.");
      } else {
        setStatusMessage(`Material "${data.data.name}" added to master inventory!`);
        setShowCreateMaterialModal(false);
        setNewMatName("");
        setNewMatSku("");
        setNewMatUnitPrice("");
        setNewMatMinStock("");
        setNewMatReorder("");
        setNewMatVendorId("");
        setSelectedMaterialPreset("");
        setIsCustomMaterialName(false);
        setIsMaterialDropdownOpen(false);
        if (data.data) {
          setMaterials((prev) => [data.data, ...prev.filter((m) => m.id !== data.data.id)]);
        }
        loadMaterials(activeSiteId);
      }
    } catch {
      setErrorMessage("Network error while adding material. Check your connection and try again.");
    } finally {
      setActionLoading(false);
    }
  };

  const openEditMaterialModal = (m: any) => {
    setEditingMaterial(m);
    setEditMatName(m.name || "");
    setEditMatSku(m.sku || m.code || "");
    setEditMatUnit(m.unitCode || "BAG");
    setEditMatUnitPrice(m.unitPrice !== undefined && m.unitPrice !== null ? String(m.unitPrice) : "");
    setEditMatMinStock(m.minStockQty !== undefined && m.minStockQty !== null ? String(m.minStockQty) : "");
    setEditMatReorder(m.reorderQty !== undefined && m.reorderQty !== null ? String(m.reorderQty) : "");
    setEditMatVendorId(m.preferredVendorId || "");
    setEditMatActive(m.active !== false);
    setShowEditMaterialModal(true);
  };

  const handleEditMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMaterial) return;

    setActionLoading(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const res = await fetch(`/api/materials/${editingMaterial.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editMatName.trim(),
          sku: (editMatSku.trim() || generateAutoSku(editMatName)).toUpperCase(),
          unitCode: editMatUnit,
          unitPrice: editMatUnitPrice ? parseFloat(editMatUnitPrice) : 0,
          minStockQty: editMatMinStock ? parseFloat(editMatMinStock) : 0,
          reorderQty: editMatReorder ? parseFloat(editMatReorder) : 0,
          vendorPartyId: editMatVendorId || null,
          active: editMatActive,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMessage(data.error?.message || "Could not update material. Please check the values.");
      } else {
        setStatusMessage(`Material "${editMatName.trim()}" updated successfully!`);
        setShowEditMaterialModal(false);
        setEditingMaterial(null);
        loadMaterials(activeSiteId);
      }
    } catch {
      setErrorMessage("Network error while updating material. Check your connection and try again.");
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteMaterial = (id: string) => {
    const mat = materials.find((m) => m.id === id);
    setPendingDeleteMaterial({ id, name: mat?.name });
  };

  const executeDeleteMaterial = async () => {
    if (!pendingDeleteMaterial) return;
    const { id } = pendingDeleteMaterial;
    setActionLoading(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/materials?id=${id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMessage(data.error?.message || "Could not delete material. It may have existing stock entries.");
        setPendingDeleteMaterial(null);
        return;
      }
      setStatusMessage("Material removed successfully.");
      setMaterials((prev) => prev.filter((m) => m.id !== id));
      setPendingDeleteMaterial(null);
      loadMaterials();
    } catch (err: any) {
      setErrorMessage(`Network error while deleting material. Check your connection and try again.${err.message ? ` (${err.message})` : ""}`);
      setPendingDeleteMaterial(null);
    } finally {
      setActionLoading(false);
    }
  };

  const handleReceiveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionLoading(true);
    setErrorMessage(null);
    setStatusMessage(null);

    const storeToUse = selectedStoreId || (stores.length > 0 ? stores[0].id : "");
    if (!storeToUse) {
      setErrorMessage("Please select a store to receive goods.");
      setActionLoading(false);
      return;
    }

    try {
      // 1. Upload Receipt/Bill/Challan (1st) and Material photos (2nd) to /api/attachments
      const attachmentIds: string[] = [];
      const orderedReceiveFiles = [...receiveFiles].sort((a, b) =>
        a.kind === b.kind ? 0 : a.kind === "RECEIPT" ? -1 : 1
      );
      if (orderedReceiveFiles.length > 0) {
        for (const item of orderedReceiveFiles) {
          try {
            const isMaterialPhoto = item.kind === "MATERIAL";
            const processedFile = item.isImage
              ? await compressImageFile(item.file, {
                  preset: isMaterialPhoto ? "photo" : "receipt",
                })
              : item.file;
            const formData = new FormData();
            formData.append("file", processedFile, processedFile.name);
            formData.append(
              "category",
              isMaterialPhoto ? "MATERIAL_PHOTO" : "DELIVERY_CHALLAN"
            );
            formData.append("entityType", "STOCK_MOVEMENT");
            if (projectId) formData.append("projectId", projectId);
            formData.append(
              "notes",
              isMaterialPhoto
                ? `Material photo: ${referenceDoc || item.name}`
                : `Receipt / Bill / Challan: ${referenceDoc || item.name}`
            );

            const upRes = await fetch("/api/attachments", {
              method: "POST",
              body: formData,
            });
            const upJson = await upRes.json();
            if (upRes.ok && upJson?.data?.id) {
              attachmentIds.push(upJson.data.id);
            }
          } catch (uploadErr) {
            console.warn("Failed to upload attached photo:", uploadErr);
          }
        }
      }

      const res = await fetch("/api/inventory/receipts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId: storeToUse,
          vendorPartyId: vendorPartyId || undefined,
          projectId: projectId || undefined,
          referenceDoc: referenceDoc || undefined,
          notes: notes || undefined,
          attachmentIds: attachmentIds.length > 0 ? attachmentIds : undefined,
          items: [
            {
              materialId: selectedMaterialId,
              quantity: parseFloat(quantity),
              unitRate: unitRate ? parseFloat(unitRate) * 100 : undefined, // store paise
            },
          ],
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMessage(data.error?.message || "Could not record stock receipt. Please check the quantity and store.");
      } else {
        setStatusMessage(
          attachmentIds.length > 0
            ? `Stock received with ${attachmentIds.length} attached photo${attachmentIds.length > 1 ? "s" : ""} and added to store balance!`
            : "Stock received and added to store balance!"
        );
        setShowReceiveModal(false);
        setQuantity("");
        setUnitRate("");
        setReferenceDoc("");
        setNotes("");
        receiveFiles.forEach((f) => {
          if (f.previewUrl) try { URL.revokeObjectURL(f.previewUrl); } catch {}
        });
        setReceiveFiles([]);
        loadMaterials();
      }
    } catch {
      setErrorMessage("Network error while saving stock receipt. Check your connection and try again.");
    } finally {
      setActionLoading(false);
    }
  };

  const handleIssueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionLoading(true);
    setErrorMessage(null);
    setStatusMessage(null);

    const storeToUse = selectedStoreId || (stores.length > 0 ? stores[0].id : "");
    if (!storeToUse) {
      setErrorMessage("Please select a store to provide goods from.");
      setActionLoading(false);
      return;
    }

    try {
      const res = await fetch("/api/inventory/issues", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId: storeToUse,
          materialId: selectedMaterialId,
          quantity: parseFloat(quantity),
          projectId: projectId || undefined,
          contractorName: contractorName.trim() || undefined,
          issuedToName: contractorName.trim() || undefined,
          vendorPartyId: contractorPartyId || undefined,
          notes: notes || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMessage(data.error?.message || "Could not provide material to contractor. Please check available store stock.");
      } else {
        setStatusMessage("Material provided to contractor and project consumption logged successfully!");
        setShowIssueModal(false);
        setQuantity("");
        setContractorName("");
        setContractorPartyId("");
        setNotes("");
        loadMaterials();
      }
    } catch {
      setErrorMessage("Network error while providing material. Check your connection and try again.");
    } finally {
      setActionLoading(false);
    }
  };

  const handleTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (transferSourceStoreId === transferTargetStoreId) {
      setErrorMessage("Source store and destination store cannot be the same");
      return;
    }
    const qtyNum = parseFloat(transferQty);
    if (isNaN(qtyNum) || qtyNum <= 0) {
      setErrorMessage("Transfer quantity must be greater than zero");
      return;
    }

    setActionLoading(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const res = await fetch("/api/inventory/transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceStoreId: transferSourceStoreId,
          targetStoreId: transferTargetStoreId,
          materialId: transferMaterialId || (materials.length > 0 ? materials[0].id : ""),
          quantity: qtyNum,
          referenceDoc: transferRefDoc || undefined,
          notes: transferNotes || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMessage(data.error?.message || "Could not transfer material between stores. Check stock balance.");
      } else {
        setStatusMessage("Material transferred successfully across stores!");
        setShowTransferModal(false);
        setTransferQty("");
        setTransferRefDoc("");
        setTransferNotes("");
        loadMaterials();
      }
    } catch {
      setErrorMessage("Network error while transferring stock. Check your connection and try again.");
    } finally {
      setActionLoading(false);
    }
  };

  const materialColumns: ExcelColumn<any>[] = useMemo(
    () => [
      {
        key: "name",
        label: "Material & Item Code (SKU)",
        accessor: (m) => `${m.name} ${m.sku}`,
        type: "text",
      },
      {
        key: "category",
        label: "Category",
        accessor: (m) => m.category?.name || "General",
        type: "text",
      },
      {
        key: "unitCode",
        label: "Unit",
        accessor: (m) => m.unitCode,
        type: "text",
      },
      {
        key: "unitPrice",
        label: "Unit Price",
        accessor: (m) => Number(m.unitPrice) || 0,
        type: "currency",
        align: "right",
      },
      {
        key: "totalStock",
        label: "Current Stock",
        accessor: (m) => Number(m.totalStock) || 0,
        type: "number",
        align: "right",
      },
      {
        key: "minStockQty",
        label: "Min Threshold",
        accessor: (m) => Number(m.minStockQty) || 0,
        type: "number",
        align: "right",
      },
      {
        key: "status",
        label: "Status",
        accessor: (m) => (m.isZeroStock ? "Out of Stock" : m.isLowStock ? "Low Stock" : "Adequate"),
        type: "text",
        align: "center",
      },
    ],
    []
  );

  const excelMaterials = useExcelTable({
    data: materials,
    columns: materialColumns,
  });

  return (
    <Shell>
      <div className="space-y-6">
        {/* Header */}
        <PageHeader icon={Boxes} title="Materials & Stock" subtitle="Track available stock by site and store. Click any item to view its movement history.">

          <div className="w-full sm:w-auto grid grid-cols-2 sm:flex sm:items-center gap-2 sm:flex-wrap">
            {canPlaceOrder && (
              <button
                onClick={() => {
                  setOrderModalMaterial(null);
                  setShowPlaceOrderModal(true);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs whitespace-nowrap shadow-sm transition-all cursor-pointer"
              >
                <ShoppingCart className="w-4 h-4 shrink-0" />
                <span>Place Order</span>
              </button>
            )}
            {canAddMaterial && (
              <button
                onClick={() => {
                  setNewMatName("");
                  setNewMatSku(generateAutoSku());
                  setNewMatUnitPrice("");
                  setNewMatMinStock("");
                  setNewMatReorder("");
                  setNewMatVendorId("");
                  setSelectedMaterialPreset("");
                  setIsCustomMaterialName(false);
                  setIsMaterialDropdownOpen(false);
                  setShowCreateMaterialModal(true);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs whitespace-nowrap shadow-sm transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Add Material</span>
              </button>
            )}
            {canReceiveGoods && (
              <button
                onClick={() => {
                  loadStores();
                  if (materials.length > 0) {
                    const firstMat = materials[0];
                    setSelectedMaterialId(firstMat.id);
                    if (firstMat.unitPrice && Number(firstMat.unitPrice) > 0) {
                      setUnitRate(String(firstMat.unitPrice));
                    }
                    if ((firstMat as any)?.preferredVendorId) {
                      setVendorPartyId((firstMat as any).preferredVendorId);
                    }
                  }
                  setShowReceiveModal(true);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs whitespace-nowrap shadow-sm transition-all cursor-pointer"
              >
                <PackagePlus className="w-4 h-4 shrink-0" />
                <span>Receive Stock</span>
              </button>
            )}
            {canIssueStock && (
              <button
                onClick={() => {
                  loadStores();
                  if (materials.length > 0) {
                    const firstMat = materials[0];
                    setSelectedMaterialId(firstMat.id);
                    const autoStoreId = pickBestDispatchStoreId(firstMat, stores, activeSiteId);
                    if (autoStoreId) setSelectedStoreId(autoStoreId);
                  }
                  setShowIssueModal(true);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs whitespace-nowrap shadow-sm transition-all cursor-pointer"
              >
                <PackageMinus className="w-4 h-4 shrink-0" />
                <span>Provide to Contractor</span>
              </button>
            )}
            {canTransferStock && (
              <button
                onClick={() => {
                  loadStores();
                  if (materials.length > 0) setTransferMaterialId(materials[0].id);
                  if (stores.length > 0) setTransferSourceStoreId(stores[0].id);
                  if (stores.length > 1) setTransferTargetStoreId(stores[1].id);
                  setShowTransferModal(true);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs whitespace-nowrap shadow-sm transition-all cursor-pointer"
              >
                <ArrowRightLeft className="w-4 h-4 shrink-0" />
                <span>Transfer Stock</span>
              </button>
            )}
          </div>
        </PageHeader>

        {/* Feedback alerts */}
        {statusMessage && <Alert tone="success">{statusMessage}</Alert>}
        {errorMessage && <Alert tone="error">{errorMessage}</Alert>}

        {/* Materials Table & Cards */}
        {loading ? (
          <div className="space-y-3">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="h-16 bg-slate-200/60 rounded-xl animate-pulse" />
            ))}
          </div>
        ) : materials.length === 0 ? (
          <div className="text-center py-12 bg-white rounded-xl border border-slate-200">
            <Boxes className="w-10 h-10 text-slate-300 mx-auto mb-2" />
            <div className="text-sm font-bold text-slate-700">No materials found</div>
            <div className="text-xs text-slate-400 mt-1">Add your first material to begin tracking site inventory.</div>
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
            <ExcelTableToolbar
              table={excelMaterials}
              columns={materialColumns}
              tableName="materials"
              showSearch={true}
              showExport={true}
            />
            {/* Desktop & Wide Screen Table (hidden on mobile & tabs) */}
            <div className="hidden lg:block overflow-x-auto min-h-[400px]">
              <table className="w-full text-left text-sm min-w-[700px]">
                <thead className="bg-slate-900 text-slate-200 text-xs uppercase tracking-wider font-semibold">
                  <tr>
                    {materialColumns.map((col) => (
                      <ExcelColumnHeader
                        key={col.key}
                        column={col}
                        table={excelMaterials}
                        theme="darkHeader"
                      />
                    ))}
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {excelMaterials.filteredData.length === 0 ? (
                    <tr>
                      <td colSpan={materialColumns.length + 1} className="py-12 text-center text-slate-400">
                        <div className="flex flex-col items-center justify-center gap-2">
                          <Filter className="w-8 h-8 text-slate-300" />
                          <p className="font-semibold text-slate-700">No materials match selected filters</p>
                          <p className="text-xs text-slate-400">Try clearing or adjusting column filters.</p>
                          <button
                            type="button"
                            onClick={excelMaterials.clearAllFilters}
                            className="mt-2 px-3 py-1 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded-lg text-xs"
                          >
                            Reset Filters
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    excelMaterials.paginatedData.map((m) => {
                      const isExpanded = expandedMaterialIds.has(m.id);
                      const isZero = m.isZeroStock || (Number(m.totalStock) || 0) <= 0;
                      const isLow = !isZero && (m.isLowStock || (Number(m.totalStock) || 0) <= (Number(m.minStockQty) || 0));
                      const isHealthy = !isZero && !isLow && (Number(m.totalStock) || 0) > (Number(m.reorderQty || m.minStockQty || 0) * 1.5);

                      const rowBg = isZero
                        ? "bg-rose-50/75 dark:bg-rose-950/25 hover:bg-rose-100/70"
                        : isLow
                        ? "bg-amber-50/60 dark:bg-amber-950/20 hover:bg-amber-100/60"
                        : isHealthy
                        ? "bg-emerald-50/30 dark:bg-emerald-950/15 hover:bg-emerald-100/40"
                        : "hover:bg-slate-50/80";

                      return (
                        <React.Fragment key={m.id}>
                          <tr
                            className={`${rowBg} transition-colors group cursor-pointer ${
                              isExpanded ? "ring-1 ring-amber-400/30" : ""
                            }`}
                            onClick={() => toggleExpand(m.id)}
                          >
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleExpand(m.id);
                                  }}
                                  className={`p-1 -ml-1 rounded-md text-slate-400 hover:text-amber-600 hover:bg-amber-100 transition cursor-pointer shrink-0 ${
                                    isExpanded ? "text-amber-600 bg-amber-100/60" : ""
                                  }`}
                                  title={isExpanded ? "Click to collapse site breakdown" : "Click to view stock by site"}
                                >
                                  <ChevronRight
                                    className={`w-4 h-4 transition-transform duration-200 ${
                                      isExpanded ? "rotate-90 text-amber-600" : ""
                                    }`}
                                  />
                                </button>
                                <div className="min-w-0 flex-1">
                                  <Link
                                    href={`/materials/${m.id}`}
                                    onClick={(e) => e.stopPropagation()}
                                    className="font-bold text-slate-900 hover:text-amber-600 transition-colors block truncate"
                                    title={m.name}
                                  >
                                    {m.name}
                                  </Link>
                                  <div className="text-xs text-slate-400 font-mono">{m.sku}</div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-slate-600">
                              {m.category?.name || "General"}
                            </td>
                            <td className="py-3.5 px-4">
                              <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                                {m.unitCode}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-right font-medium text-slate-800 tabular-nums">
                              {m.unitPrice ? `₹${Number(m.unitPrice).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "—"}
                            </td>
                            <td className="py-3.5 px-4 text-right font-black text-slate-900 tabular-nums">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleExpand(m.id);
                                }}
                                className="inline-flex items-center gap-1 font-black text-slate-900 hover:text-amber-600 transition cursor-pointer justify-end"
                                title="Click to view site-by-site breakdown"
                              >
                                <span>{formatQuantity(m.totalStock, m.unitCode)}</span>
                                <ChevronRight
                                  className={`w-3.5 h-3.5 text-slate-400 group-hover:text-amber-500 transition-transform duration-200 ${
                                    isExpanded ? "rotate-90 text-amber-600" : ""
                                  }`}
                                />
                              </button>
                            </td>
                            <td className="py-3.5 px-4 text-right text-slate-500 tabular-nums">
                              {formatQuantity(m.minStockQty, m.unitCode)}
                            </td>
                            <td className="py-3.5 px-4 text-center">
                              {m.isZeroStock ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded bg-rose-100 text-rose-800" title={m.alertReason}>
                                  <AlertTriangle className="w-3 h-3 text-rose-600" /> Out of Stock
                                </span>
                              ) : m.isLowStock ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800" title={m.alertReason}>
                                  <AlertTriangle className="w-3 h-3 text-amber-600" /> Low Stock
                                </span>
                              ) : (
                                <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800" title={m.alertReason}>
                                  Adequate
                                </span>
                              )}
                              {m.alertReason && m.isLowStock && (
                                <div className="text-[10px] text-slate-500 mt-0.5 break-words whitespace-normal mx-auto font-medium" title={m.alertReason}>
                                  {m.alertReason}
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <div className="flex items-center justify-end gap-2.5">
                                {canPlaceOrder && (
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setOrderModalMaterial({
                                        id: m.id,
                                        name: m.name,
                                        sku: m.sku,
                                        unitCode: m.unitCode,
                                        unitPrice: m.unitPrice,
                                        minStockQty: m.minStockQty,
                                        reorderQty: m.reorderQty,
                                        currentStock: m.totalStock,
                                      });
                                      setShowPlaceOrderModal(true);
                                    }}
                                    className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg transition cursor-pointer ${
                                      m.isLowStock
                                        ? "bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-xs"
                                        : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                                    }`}
                                    title="Place Order to Vendor"
                                  >
                                    <ShoppingCart className="w-3.5 h-3.5" />
                                    <span>Order</span>
                                  </button>
                                )}
                                <Link
                                  href={`/materials/${m.id}`}
                                  onClick={(e) => e.stopPropagation()}
                                  className="inline-flex items-center gap-1 text-xs font-bold text-amber-600 hover:text-amber-700 hover:underline"
                                >
                                  <span>Stock History</span>
                                  <ArrowRight className="w-3.5 h-3.5" />
                                </Link>
                                {canEditMaterial && (
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openEditMaterialModal(m);
                                    }}
                                    className="p-1 text-slate-400 hover:text-amber-600 transition cursor-pointer"
                                    title="Edit Material"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                {canDeleteMaterial && (
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDeleteMaterial(m.id);
                                    }}
                                    className="p-1 text-slate-400 hover:text-rose-600 transition cursor-pointer"
                                    title="Delete Material"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>

                          {/* Accordion Sub-row: Site-by-Site Stock Breakdown */}
                          {isExpanded && (
                            <tr className="bg-slate-50/80 border-y border-amber-200/60">
                              <td colSpan={materialColumns.length + 1} className="p-0">
                                <div className="px-5 py-4 pl-11 border-l-4 border-amber-500 bg-gradient-to-r from-amber-50/40 via-white/80 to-transparent">
                                  {/* Sub-row Header */}
                                  <div className="flex items-center justify-between gap-4 mb-3 flex-wrap">
                                    <div className="flex items-center gap-2">
                                      <Building2 className="w-4 h-4 text-amber-600" />
                                      <span className="font-bold text-slate-900 text-xs uppercase tracking-wider">
                                        Site-by-Site Stock for: <span className="text-amber-900 font-black">{m.name}</span>
                                      </span>
                                      <span className="text-xs text-slate-400 font-mono">({m.sku})</span>
                                    </div>
                                    <div className="flex items-center gap-3 text-xs">
                                      <span className="text-slate-600">
                                        Company Total Stock:{" "}
                                        <strong className="font-mono text-slate-900 font-black">
                                          {formatQuantity(m.totalStockCompany ?? m.totalStock, m.unitCode)}
                                        </strong>
                                      </span>
                                      <Link
                                        href={`/materials/${m.id}`}
                                        className="inline-flex items-center gap-1 text-xs font-bold text-amber-600 hover:text-amber-700 hover:underline"
                                      >
                                        <span>Full Stock History</span>
                                        <ArrowRight className="w-3.5 h-3.5" />
                                      </Link>
                                    </div>
                                  </div>

                                  {/* Sites Cards Grid */}
                                  {(!m.siteBreakdown || m.siteBreakdown.length === 0) ? (
                                    <div className="text-center py-4 text-slate-400 text-xs italic bg-white rounded-lg border border-slate-200">
                                      No site stock records found.
                                    </div>
                                  ) : (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
                                      {m.siteBreakdown.map((sb: any) => {
                                        const isCurrentActive = activeSiteId && sb.siteId === activeSiteId;
                                        const hasStock = Number(sb.stock) > 0;
                                        const hasOrdered = Number(sb.ordered) > 0;

                                        return (
                                          <div
                                            key={sb.siteId}
                                            className={`p-3 rounded-lg border transition-all ${
                                              isCurrentActive
                                                ? "bg-amber-50/90 border-amber-300 ring-1 ring-amber-300 shadow-xs"
                                                : hasStock
                                                ? "bg-white border-slate-200 shadow-2xs"
                                                : "bg-white/60 border-slate-200/60 text-slate-400"
                                            }`}
                                          >
                                            <div className="flex items-center justify-between gap-2">
                                              <div className="flex items-center gap-1.5 min-w-0">
                                                <span
                                                  className={`w-2 h-2 rounded-full shrink-0 ${
                                                    hasStock
                                                      ? "bg-emerald-500 ring-2 ring-emerald-200"
                                                      : hasOrdered
                                                      ? "bg-amber-400 ring-2 ring-amber-200"
                                                      : "bg-slate-300"
                                                  }`}
                                                />
                                                <span className="font-bold text-slate-900 text-xs truncate" title={sb.siteName}>
                                                  {sb.siteName}
                                                </span>
                                              </div>
                                              <span
                                                className={`font-black font-mono text-xs shrink-0 ${
                                                  hasStock ? "text-slate-900" : "text-slate-400"
                                                }`}
                                              >
                                                {formatQuantity(sb.stock, m.unitCode)}
                                              </span>
                                            </div>

                                            {sb.siteCode && (
                                              <div className="text-[10px] text-slate-400 font-mono mt-0.5 pl-3.5">
                                                Site Code: {sb.siteCode}
                                              </div>
                                            )}

                                            {/* Ordered / In-Transit Badge */}
                                            {hasOrdered && (
                                              <div className="mt-1.5 flex items-center justify-between text-[11px] text-amber-800 bg-amber-100/70 px-2 py-0.5 rounded font-medium">
                                                <span className="inline-flex items-center gap-1">
                                                  <ShoppingCart className="w-3 h-3 text-amber-600" />
                                                  <span>In-Transit / PO:</span>
                                                </span>
                                                <span className="font-black font-mono">
                                                  +{formatQuantity(sb.ordered, m.unitCode)}
                                                </span>
                                              </div>
                                            )}

                                            {/* Stores at this site */}
                                            {sb.stores && sb.stores.length > 0 && (
                                              <div className="mt-2 pt-1.5 border-t border-slate-100 space-y-0.5 text-[11px] text-slate-600">
                                                {sb.stores.map((st: any) => (
                                                  <div key={st.storeId} className="flex items-center justify-between pl-3.5">
                                                    <span className="truncate text-slate-500">{st.storeName}:</span>
                                                    <span className="font-mono font-semibold text-slate-800 ml-2">
                                                      {formatQuantity(st.stock, m.unitCode)}
                                                    </span>
                                                  </div>
                                                ))}
                                              </div>
                                            )}

                                            {isCurrentActive && (
                                              <div className="mt-2 text-[10px] font-black text-amber-800 uppercase tracking-wide flex items-center gap-1">
                                                <span>✓</span> Active Selected Site
                                              </div>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile & Tablet Card View (< lg screens: No horizontal scroll, secondary fields hidden) */}
            <div className="lg:hidden p-3 bg-slate-50/60 space-y-3 min-h-[300px]">
              {excelMaterials.filteredData.length === 0 ? (
                <div className="py-12 text-center text-slate-400 bg-white rounded-xl border border-slate-200">
                  <Filter className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  <p className="font-semibold text-slate-700">No materials match selected filters</p>
                  <p className="text-xs text-slate-400">Try clearing or adjusting column filters.</p>
                  <button
                    type="button"
                    onClick={excelMaterials.clearAllFilters}
                    className="mt-2 px-3 py-1 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded-lg text-xs"
                  >
                    Reset Filters
                  </button>
                </div>
              ) : (
                excelMaterials.paginatedData.map((m) => {
                  const isExpanded = expandedMaterialIds.has(m.id);
                  const isZero = m.isZeroStock || (Number(m.totalStock) || 0) <= 0;
                  const isLow = !isZero && (m.isLowStock || (Number(m.totalStock) || 0) <= (Number(m.minStockQty) || 0));
                  const isHealthy = !isZero && !isLow && (Number(m.totalStock) || 0) > (Number(m.reorderQty || m.minStockQty || 0) * 1.5);

                  const cardBg = isZero
                    ? "bg-rose-50/70 dark:bg-rose-950/25 border-rose-300 dark:border-rose-900"
                    : isLow
                    ? "bg-amber-50/60 dark:bg-amber-950/25 border-amber-300 dark:border-amber-900"
                    : isHealthy
                    ? "bg-emerald-50/30 dark:bg-emerald-950/20 border-emerald-300 dark:border-emerald-900"
                    : "bg-white dark:bg-slate-900 border-slate-200/90 hover:border-slate-300";

                  return (
                    <div
                      key={`card-${m.id}`}
                      className={`p-4 rounded-xl border transition-all shadow-xs ${cardBg} ${
                        isExpanded ? "ring-2 ring-amber-400/30 shadow-sm" : ""
                      }`}
                    >
                      {/* Top Row: Material Name, SKU & Status Badge */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <Link
                            href={`/materials/${m.id}`}
                            className="font-bold text-slate-900 hover:text-amber-600 transition-colors text-sm block"
                          >
                            {m.name}
                          </Link>
                          <div className="text-xs text-slate-400 font-mono mt-0.5 flex items-center gap-2">
                            <span>{m.sku}</span>
                            {m.category?.name && (
                              <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 font-sans font-medium">
                                {m.category.name}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Status Badge */}
                        <div className="shrink-0">
                          {m.isZeroStock ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-rose-100 text-rose-800">
                              <AlertTriangle className="w-3 h-3 text-rose-600" /> Out of Stock
                            </span>
                          ) : m.isLowStock ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                              <AlertTriangle className="w-3 h-3 text-amber-600" /> Low Stock
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                              Adequate
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Middle: Current Stock and Sites Breakdown Toggle */}
                      {/* Notice: Unit Price and Min Threshold are hidden from mobile cards as requested */}
                      <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between">
                        <div>
                          <div className="text-[11px] text-slate-400 font-medium">Current Stock</div>
                          <div className="text-base font-black text-slate-900 tabular-nums">
                            {formatQuantity(m.totalStock, m.unitCode)}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => toggleExpand(m.id)}
                          className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg border transition cursor-pointer ${
                            isExpanded
                              ? "bg-amber-100 border-amber-300 text-amber-900"
                              : "bg-slate-50 hover:bg-amber-50 border-slate-200 text-slate-700 hover:text-amber-800"
                          }`}
                        >
                          <Building2 className="w-3.5 h-3.5 text-amber-600" />
                          <span>Sites Stock</span>
                          <ChevronRight
                            className={`w-3.5 h-3.5 transition-transform duration-200 ${
                              isExpanded ? "rotate-90 text-amber-700" : "text-slate-400"
                            }`}
                          />
                        </button>
                      </div>

                      {/* Mobile Accordion: Site-by-site breakdown */}
                      {isExpanded && (
                        <div className="mt-3 p-3 bg-amber-50/50 rounded-xl border border-amber-200/70 space-y-2 animate-fade-in">
                          <div className="text-[11px] font-bold text-slate-700 uppercase tracking-wide flex items-center justify-between">
                            <span>Site Breakdown:</span>
                            <span className="text-slate-500 font-normal">
                              Total: <strong>{formatQuantity(m.totalStockCompany ?? m.totalStock, m.unitCode)}</strong>
                            </span>
                          </div>

                          {(!m.siteBreakdown || m.siteBreakdown.length === 0) ? (
                            <div className="text-center py-2 text-slate-400 text-xs italic bg-white rounded border border-slate-200">
                              No site stock records found.
                            </div>
                          ) : (
                            <div className="space-y-1.5">
                              {m.siteBreakdown.map((sb: any) => {
                                const isCurrentActive = activeSiteId && sb.siteId === activeSiteId;
                                const hasStock = Number(sb.stock) > 0;
                                const hasOrdered = Number(sb.ordered) > 0;
                                return (
                                  <div
                                    key={`m-card-sb-${sb.siteId}`}
                                    className={`p-2 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                                      isCurrentActive
                                        ? "bg-white border-amber-400 ring-1 ring-amber-400 shadow-2xs"
                                        : "bg-white/80 border-slate-200"
                                    }`}
                                  >
                                    <div className="min-w-0">
                                      <div className="font-bold text-slate-900 truncate flex items-center gap-1.5">
                                        <span
                                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                            hasStock ? "bg-emerald-500" : hasOrdered ? "bg-amber-400" : "bg-slate-300"
                                          }`}
                                        />
                                        <span>{sb.siteName}</span>
                                      </div>
                                      {isCurrentActive && (
                                        <span className="text-[9px] font-bold text-amber-700 uppercase">
                                          ✓ Active Filter Site
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-right shrink-0 font-mono font-bold text-slate-900">
                                      {formatQuantity(sb.stock, m.unitCode)}
                                      {hasOrdered && (
                                        <div className="text-[10px] text-amber-700 font-medium">
                                          +{formatQuantity(sb.ordered, m.unitCode)} PO
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Card Footer Actions */}
                      <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                        <Link
                          href={`/materials/${m.id}`}
                          className="inline-flex items-center gap-1 text-xs font-bold text-amber-600 hover:text-amber-700 hover:underline"
                        >
                          <span>Full Stock History</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>

                        <div className="flex items-center gap-2">
                          {canPlaceOrder && (
                            <button
                              onClick={() => {
                                setOrderModalMaterial({
                                  id: m.id,
                                  name: m.name,
                                  sku: m.sku,
                                  unitCode: m.unitCode,
                                  unitPrice: m.unitPrice,
                                  minStockQty: m.minStockQty,
                                  reorderQty: m.reorderQty,
                                  currentStock: m.totalStock,
                                });
                                setShowPlaceOrderModal(true);
                              }}
                              className={`inline-flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-lg transition cursor-pointer ${
                                m.isLowStock
                                  ? "bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-xs"
                                  : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                              }`}
                            >
                              <ShoppingCart className="w-3.5 h-3.5" />
                              <span>Order</span>
                            </button>
                          )}
                          {canEditMaterial && (
                            <button
                              onClick={() => openEditMaterialModal(m)}
                              className="p-1.5 text-slate-400 hover:text-amber-600 transition cursor-pointer"
                              title="Edit Material"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDeleteMaterial && (
                            <button
                              onClick={() => handleDeleteMaterial(m.id)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 transition cursor-pointer"
                              title="Delete Material"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
            <TablePagination
              currentPage={excelMaterials.currentPage}
              totalPages={excelMaterials.totalPages}
              totalItems={excelMaterials.filteredCount}
              totalUnfiltered={excelMaterials.totalRecords}
              pageSize={excelMaterials.pageSize}
              startItem={excelMaterials.startItem}
              endItem={excelMaterials.endItem}
              onPageChange={excelMaterials.setCurrentPage}
              itemLabel="materials"
            />
          </div>
        )}

        {/* Modal: Goods Receipt */}
        {showReceiveModal && canReceiveGoods && (
          <div className="fixed inset-0 z-[70] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in">
            <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 max-h-[90dvh] flex flex-col overflow-hidden animate-scale-in">
              <div className="p-5 pb-3 border-b border-slate-100 shrink-0 bg-white flex items-center justify-between">
                <div className="font-bold text-slate-900 text-lg flex items-center gap-2">
                  <PackagePlus className="w-5 h-5 text-emerald-600" />
                  <span>Receive Goods into Site Store</span>
                </div>
                <button
                  onClick={() => {
                    setShowReceiveModal(false);
                    receiveFiles.forEach((f) => {
                      if (f.previewUrl) try { URL.revokeObjectURL(f.previewUrl); } catch {}
                    });
                    setReceiveFiles([]);
                  }}
                  className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form id="receive-goods-modal-form" onSubmit={handleReceiveSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
                {/* Hidden dedicated scan input */}
                <input
                  ref={billScanInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      handleReceiveFilesSelected(e.target.files);
                    }
                    if (e.target) e.target.value = "";
                  }}
                />

                {/* ── Auto-Fill from Bill / Challan Scan Card ── */}
                <div className="p-3.5 bg-gradient-to-r from-emerald-50 via-teal-50 to-amber-50/70 rounded-xl border border-emerald-200/90 shadow-2xs space-y-2.5">
                  <div className="flex items-center justify-between gap-2.5 flex-wrap">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shadow-xs shrink-0">
                        <Sparkles className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                          <span>Auto-Fill from Bill / Challan</span>
                          <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300">
                            Auto Fetch
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600 truncate">
                          Upload bill photo to automatically fetch Challan #, Material, Qty, Rate & Vendor
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isScanningBill}
                      onClick={() => billScanInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold rounded-lg shadow-xs transition cursor-pointer shrink-0"
                    >
                      {isScanningBill ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Scanning...</span>
                        </>
                      ) : (
                        <>
                          <Camera className="w-3.5 h-3.5" />
                          <span>Scan Bill Photo</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Scanning progress animation / text */}
                  {isScanningBill && (
                    <div className="bg-white/95 p-2.5 rounded-lg border border-emerald-200 space-y-1.5 animate-pulse">
                      <div className="flex items-center justify-between text-xs font-semibold text-emerald-800">
                        <span className="flex items-center gap-1.5">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                          <span>{scanStatus || "Analyzing bill image with AI..."}</span>
                        </span>
                        {scanProgress !== null && <span className="font-mono">{scanProgress}%</span>}
                      </div>
                      <div className="w-full bg-emerald-100 rounded-full h-1.5 overflow-hidden">
                        <div
                          className="bg-emerald-600 h-1.5 rounded-full transition-all duration-300"
                          style={{ width: `${scanProgress !== null ? scanProgress : 70}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Scan success banner */}
                  {scanSuccessBanner && !isScanningBill && (
                    <div className="bg-emerald-100/95 border border-emerald-300 text-emerald-950 px-3 py-2 rounded-lg text-xs flex items-center justify-between gap-2 animate-in fade-in">
                      <div className="flex items-center gap-2 min-w-0">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span className="font-medium text-[11px] leading-tight break-words">{scanSuccessBanner.message}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setScanSuccessBanner(null)}
                        className="text-emerald-700 hover:text-emerald-900 p-0.5 rounded cursor-pointer shrink-0"
                        title="Dismiss"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                    Select Material
                  </label>
                  <SearchableSelect
                    options={materials.map((m) => ({
                      value: m.id,
                      label: m.name,
                      badge: m.sku,
                      subLabel: `Unit: ${m.unitCode}${m.totalStock !== undefined ? ` • Current Stock: ${m.totalStock} ${m.unitCode}` : ""}`,
                    }))}
                    value={selectedMaterialId}
                    onChange={(val) => {
                      setSelectedMaterialId(val);
                      const foundMat = materials.find((m) => m.id === val);
                      if (foundMat?.unitPrice && Number(foundMat.unitPrice) > 0) {
                        setUnitRate(String(foundMat.unitPrice));
                      }
                      if ((foundMat as any)?.preferredVendorId) {
                        setVendorPartyId((foundMat as any).preferredVendorId);
                      }
                    }}
                    placeholder="Search and select material..."
                    searchPlaceholder="Type to search (e.g. Cement, Steel, MAT-102)..."
                    required
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700 uppercase">
                      Receiving Store / Yard
                    </label>
                    {stores.length === 0 && (
                      <span className="text-[11px] text-amber-600 font-semibold animate-pulse">Loading stores...</span>
                    )}
                  </div>
                  <SearchableSelect
                    options={stores.map((s) => ({
                      value: s.id,
                      label: s.name,
                      subLabel: s.site?.name || "General Yard",
                      badge: s.code || undefined,
                    }))}
                    value={selectedStoreId}
                    onChange={(val) => setSelectedStoreId(val)}
                    placeholder={stores.length === 0 ? "Loading stores..." : "Select store or yard..."}
                    searchPlaceholder="Search store or yard by name..."
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                      Received Quantity
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0.01"
                      required
                      placeholder="e.g. 50"
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                      Unit Rate (₹ per unit)
                    </label>
                    <input
                      type="number"
                      step="any"
                      placeholder="e.g. 380"
                      value={unitRate}
                      onChange={(e) => setUnitRate(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                      Vendor / Supplier
                    </label>
                    <SearchableSelect
                      options={parties.map((p) => ({
                        value: p.id,
                        label: p.name,
                        subLabel: p.phone ? `Phone: ${p.phone}` : undefined,
                      }))}
                      value={vendorPartyId}
                      onChange={(val) => setVendorPartyId(val)}
                      placeholder="Select vendor (optional)..."
                      searchPlaceholder="Type vendor name or phone..."
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                      Delivery Challan #
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. DC-9901"
                      value={referenceDoc}
                      onChange={(e) => setReferenceDoc(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                    Allocated Project
                  </label>
                  <SearchableSelect
                    options={[
                      { value: "", label: "Other / General Central Store (Not allocated to specific project)" },
                      ...projects.map((p) => ({
                        value: p.id,
                        label: p.name,
                        badge: p.code || undefined,
                        subLabel: p.site?.name || undefined,
                      })),
                    ]}
                    value={projectId}
                    onChange={setProjectId}
                    placeholder="Other / General Central Store..."
                    searchPlaceholder="Search project name, code, or site..."
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                    Notes
                  </label>
                  <input
                    type="text"
                    placeholder="Batch inspection passed, gate entry verified"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm"
                  />
                </div>

                {/* Upload 1st: Receipt/Bill/Challan & 2nd: Material Photo */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-semibold text-slate-700 uppercase flex items-center gap-1.5">
                      <Camera className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Receipt / Bill / Challan &amp; Material Photos</span>
                    </label>
                    <span className="text-[11px] text-slate-400 font-medium">
                      {receiveFiles.length > 0 ? `${receiveFiles.length} file${receiveFiles.length > 1 ? "s" : ""} selected` : "Optional • Max 5"}
                    </span>
                  </div>

                  {/* Hidden file inputs */}
                  <input
                    ref={receiveFileInputRef}
                    type="file"
                    multiple
                    accept="image/*,application/pdf"
                    className="hidden"
                    onChange={(e) => {
                      handleReceiveFilesSelected(e.target.files, "RECEIPT");
                      if (e.target) e.target.value = "";
                    }}
                  />
                  <input
                    ref={receiveCameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => {
                      handleReceiveFilesSelected(e.target.files, "RECEIPT");
                      if (e.target) e.target.value = "";
                    }}
                  />
                  <input
                    ref={materialFileInputRef}
                    type="file"
                    multiple
                    accept="image/*,application/pdf"
                    className="hidden"
                    onChange={(e) => {
                      handleReceiveFilesSelected(e.target.files, "MATERIAL");
                      if (e.target) e.target.value = "";
                    }}
                  />
                  <input
                    ref={materialCameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => {
                      handleReceiveFilesSelected(e.target.files, "MATERIAL");
                      if (e.target) e.target.value = "";
                    }}
                  />

                  {/* 1st Slot: Receipt / Bill / Challan */}
                  <div className="p-2.5 rounded-xl border border-emerald-200/80 bg-emerald-50/40 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-900">
                        <Receipt className="w-3.5 h-3.5 text-emerald-600" />
                        <span>1. Receipt / Bill / Challan</span>
                      </span>
                      <span className="text-[10px] font-semibold text-emerald-700">
                        {receiveFiles.filter((f) => f.kind === "RECEIPT").length > 0 ? "Added" : "Optional"}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => receiveCameraInputRef.current?.click()}
                        className="flex items-center justify-center gap-2 py-2 px-3 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-xl border border-emerald-200 text-xs font-bold transition shadow-2xs active:scale-[0.98] cursor-pointer"
                      >
                        <Camera className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>Take Photo</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => receiveFileInputRef.current?.click()}
                        className="flex items-center justify-center gap-2 py-2 px-3 bg-white hover:bg-slate-50 text-slate-700 rounded-xl border border-slate-200 text-xs font-bold transition shadow-2xs active:scale-[0.98] cursor-pointer"
                      >
                        <Paperclip className="w-4 h-4 text-slate-500 shrink-0" />
                        <span>Upload File / PDF</span>
                      </button>
                    </div>
                  </div>

                  {/* 2nd Slot: Material Photo */}
                  <div className="p-2.5 rounded-xl border border-amber-200/80 bg-amber-50/40 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-950">
                        <Package className="w-3.5 h-3.5 text-amber-600" />
                        <span>2. Material Photo (Goods)</span>
                      </span>
                      <span className="text-[10px] font-semibold text-amber-700">
                        {receiveFiles.filter((f) => f.kind === "MATERIAL").length > 0 ? "Added" : "Optional"}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => materialCameraInputRef.current?.click()}
                        className="flex items-center justify-center gap-2 py-2 px-3 bg-amber-50 hover:bg-amber-100 text-amber-800 rounded-xl border border-amber-200 text-xs font-bold transition shadow-2xs active:scale-[0.98] cursor-pointer"
                      >
                        <Camera className="w-4 h-4 text-amber-600 shrink-0" />
                        <span>Take Photo</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => materialFileInputRef.current?.click()}
                        className="flex items-center justify-center gap-2 py-2 px-3 bg-white hover:bg-slate-50 text-slate-700 rounded-xl border border-slate-200 text-xs font-bold transition shadow-2xs active:scale-[0.98] cursor-pointer"
                      >
                        <Paperclip className="w-4 h-4 text-slate-500 shrink-0" />
                        <span>Upload Photo</span>
                      </button>
                    </div>
                  </div>

                  {/* Auto-fetch on upload toggle */}
                  <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
                    <label className="flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={autoFetchOnUpload}
                        onChange={(e) => setAutoFetchOnUpload(e.target.checked)}
                        className="rounded text-emerald-600 focus:ring-emerald-500 w-3.5 h-3.5"
                      />
                      <span className="font-medium text-slate-700">Auto-fetch details from uploaded bill / challan</span>
                    </label>
                  </div>

                  {/* Previews */}
                  {receiveFiles.length > 0 && (
                    <div className="mt-2.5 space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {receiveFiles.map((item, idx) => (
                          <div
                            key={idx}
                            className="flex items-center gap-2 p-2 bg-slate-50 border border-slate-200 rounded-xl relative group"
                          >
                            {item.isImage && item.previewUrl ? (
                              <img
                                src={item.previewUrl}
                                alt={item.name}
                                className="w-10 h-10 object-cover rounded-lg border border-slate-200 shrink-0"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                                <FileText className="w-5 h-5 text-amber-600" />
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <span
                                className={`inline-block text-[9px] font-bold px-1.5 py-0.2 rounded mb-0.5 ${
                                  item.kind === "MATERIAL"
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-emerald-100 text-emerald-800"
                                }`}
                              >
                                {item.kind === "MATERIAL" ? "2. Material" : "1. Receipt / Bill"}
                              </span>
                              <p className="text-xs font-semibold text-slate-800 truncate" title={item.name}>
                                {item.name}
                              </p>
                              <p className="text-[10px] text-slate-400">
                                {(item.size / 1024).toFixed(0)} KB &bull; {item.isImage ? "Photo" : "Document"}
                              </p>
                            </div>
                            {item.isImage && item.kind === "RECEIPT" && (
                              <button
                                type="button"
                                disabled={isScanningBill}
                                onClick={() => processBillImage(item.file)}
                                className="px-2 py-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition shrink-0 cursor-pointer flex items-center gap-1 shadow-2xs"
                                title="Re-scan this bill photo"
                              >
                                <Sparkles className="w-3 h-3 text-emerald-600" />
                                <span>Scan</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleRemoveReceiveFile(idx)}
                              className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition shrink-0 cursor-pointer"
                              title="Remove"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

              </form>

              <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setShowReceiveModal(false);
                    receiveFiles.forEach((f) => {
                      if (f.previewUrl) try { URL.revokeObjectURL(f.previewUrl); } catch {}
                    });
                    setReceiveFiles([]);
                  }}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-200/70 rounded-lg transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="receive-goods-modal-form"
                  disabled={actionLoading}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-lg shadow-sm disabled:opacity-50 transition"
                >
                  {actionLoading ? (receiveFiles.length > 0 ? "Uploading & Receiving..." : "Receiving...") : "Confirm Goods Receipt"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal: Issue Material */}
        {showIssueModal && canIssueStock && (
          <div className="fixed inset-0 z-[70] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in">
            <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 max-h-[90dvh] flex flex-col overflow-hidden animate-scale-in">
              <div className="p-5 pb-3 border-b border-slate-100 shrink-0 bg-white flex items-center justify-between">
                <div className="font-bold text-slate-900 text-lg flex items-center gap-2">
                  <PackageMinus className="w-5 h-5 text-amber-500" />
                  <span>Provide Material to Contractor / Project</span>
                </div>
                <button
                  onClick={() => {
                    setShowIssueModal(false);
                    setContractorName("");
                    setContractorPartyId("");
                  }}
                  className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form id="issue-material-modal-form" onSubmit={handleIssueSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                    Select Material to Provide
                  </label>
                  <SearchableSelect
                    options={materials.map((m) => ({
                      value: m.id,
                      label: m.name,
                      badge: m.sku,
                      subLabel: `Available: ${m.totalStock} ${m.unitCode}`,
                    }))}
                    placeholder="Search material to provide..."
                    searchPlaceholder="Type to search material name or code..."
                    required
                    value={selectedMaterialId}
                    onChange={(val) => {
                      setSelectedMaterialId(val);
                      const foundMat = materials.find((m) => m.id === val);
                      const autoStoreId = val ? pickBestDispatchStoreId(foundMat, stores, activeSiteId) : "";
                      if (autoStoreId) setSelectedStoreId(autoStoreId);
                    }}
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700 uppercase">
                      Dispatch Store / Yard
                    </label>
                    {stores.length === 0 && (
                      <span className="text-[11px] text-amber-600 font-semibold animate-pulse">Loading stores...</span>
                    )}
                  </div>
                  <SearchableSelect
                    options={(() => {
                      const foundMat = materials.find((m) => m.id === selectedMaterialId);
                      return stores.map((s) => {
                        const storeQty = getMaterialStoreQty(foundMat, s.id);
                        return {
                          value: s.id,
                          label: s.name,
                          subLabel: s.site?.name || "General Yard",
                          badge:
                            foundMat && storeQty !== null
                              ? `Stock: ${storeQty} ${foundMat.unitCode}`
                              : s.code || undefined,
                        };
                      });
                    })()}
                    value={selectedStoreId}
                    onChange={(val) => setSelectedStoreId(val)}
                    placeholder={stores.length === 0 ? "Loading stores..." : "Select store or yard..."}
                    searchPlaceholder="Search store or yard by name..."
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                    Quantity to Provide to Contractor
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    required
                    placeholder="e.g. 10"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm font-mono"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                      Target Project
                    </label>
                    <SearchableSelect
                      options={[
                        { value: "", label: "Select Project (Optional)" },
                        ...projects.map((p) => ({
                          value: p.id,
                          label: p.name,
                          badge: p.code || undefined,
                        })),
                      ]}
                      value={projectId}
                      onChange={setProjectId}
                      placeholder="Select Project (Optional)"
                      searchPlaceholder="Search project name or code..."
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                      Provide to Contractor Name
                    </label>
                    <SearchableSelect
                      options={[
                        { value: "", label: "General Site Issue / Direct Execution" },
                        ...contractorOptions,
                      ]}
                      value={contractorName}
                      onChange={(val) => {
                        setContractorName(val);
                        const matched = parties.find(
                          (p) => p.name.toLowerCase() === val.toLowerCase() || p.id === val
                        );
                        if (matched) {
                          setContractorPartyId(matched.id);
                          setContractorName(matched.name);
                        } else {
                          setContractorPartyId("");
                        }
                      }}
                      allowCustom={true}
                      placeholder="Select or enter contractor name..."
                      searchPlaceholder="Search contractor or type custom name..."
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                    Purpose / Notes
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Provided to contractor for 5th floor casting"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm"
                  />
                </div>

              </form>

              <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setShowIssueModal(false);
                    setContractorName("");
                    setContractorPartyId("");
                  }}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-200/70 rounded-lg transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="issue-material-modal-form"
                  disabled={actionLoading}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-lg shadow-sm disabled:opacity-50 transition"
                >
                  {actionLoading ? "Providing..." : "Confirm & Provide to Contractor"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal: Transfer Material */}
        {showTransferModal && canTransferStock && (
          <div className="fixed inset-0 z-[70] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in">
            <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 max-h-[90dvh] flex flex-col overflow-hidden animate-scale-in">
              <div className="p-5 pb-3 border-b border-slate-100 shrink-0 bg-white flex items-center justify-between">
                <div className="font-bold text-slate-900 text-lg flex items-center gap-2">
                  <ArrowRightLeft className="w-5 h-5 text-sky-600" />
                  <span>Transfer Stock Across Stores</span>
                </div>
                <button
                  onClick={() => setShowTransferModal(false)}
                  className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form id="transfer-material-modal-form" onSubmit={handleTransferSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-slate-700 uppercase">
                        Source Store (From)
                      </label>
                      {stores.length === 0 && (
                        <span className="text-[11px] text-amber-600 font-semibold animate-pulse">Loading...</span>
                      )}
                    </div>
                    <SearchableSelect
                      options={stores.map((s) => ({
                        value: s.id,
                        label: s.name,
                        subLabel: s.site?.name || "General Yard",
                        badge: s.code || undefined,
                      }))}
                      value={transferSourceStoreId}
                      onChange={(val) => setTransferSourceStoreId(val)}
                      placeholder={stores.length === 0 ? "Loading..." : "Select source store..."}
                      searchPlaceholder="Search source store..."
                      required
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-slate-700 uppercase">
                        Target Store (To)
                      </label>
                      {stores.length === 0 && (
                        <span className="text-[11px] text-amber-600 font-semibold animate-pulse">Loading...</span>
                      )}
                    </div>
                    <SearchableSelect
                      options={stores.map((s) => ({
                        value: s.id,
                        label: s.name,
                        subLabel: s.site?.name || "General Yard",
                        badge: s.code || undefined,
                      }))}
                      value={transferTargetStoreId}
                      onChange={(val) => setTransferTargetStoreId(val)}
                      placeholder={stores.length === 0 ? "Loading..." : "Select target store..."}
                      searchPlaceholder="Search target store..."
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                    Select Material
                  </label>
                  <SearchableSelect
                    options={materials.map((m) => ({
                      value: m.id,
                      label: m.name,
                      badge: m.sku,
                      subLabel: `Available: ${m.totalStock} ${m.unitCode}`,
                    }))}
                    value={transferMaterialId}
                    onChange={(val) => setTransferMaterialId(val)}
                    placeholder="Search material to transfer..."
                    searchPlaceholder="Type to search material name or code..."
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                      Transfer Quantity
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0.01"
                      required
                      placeholder="e.g. 20"
                      value={transferQty}
                      onChange={(e) => setTransferQty(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                      Gate Pass / Challan #
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. TR-2026-001"
                      value={transferRefDoc}
                      onChange={(e) => setTransferRefDoc(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                    Transfer Notes
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Inter-site surplus redistribution"
                    value={transferNotes}
                    onChange={(e) => setTransferNotes(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm"
                  />
                </div>

              </form>

              <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowTransferModal(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-200/70 rounded-lg transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="transfer-material-modal-form"
                  disabled={actionLoading}
                  className="px-4 py-2 bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs rounded-lg shadow-sm disabled:opacity-50 transition"
                >
                  {actionLoading ? "Transferring..." : "Confirm Stock Transfer"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal: Create Material */}
        {showCreateMaterialModal && canAddMaterial && (
          <div className="fixed inset-0 z-[70] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in">
            <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 max-h-[90dvh] flex flex-col overflow-hidden animate-scale-in">
              <div className="p-5 pb-3 border-b border-slate-100 shrink-0 bg-white flex items-center justify-between">
                <div className="font-bold text-slate-900 text-lg flex items-center gap-2">
                  <Boxes className="w-5 h-5 text-amber-500" />
                  <span>Add Master Material</span>
                </div>
                <button
                  onClick={() => setShowCreateMaterialModal(false)}
                  className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form id="create-material-modal-form" onSubmit={handleCreateMaterial} className="flex-1 overflow-y-auto p-5 space-y-4">
                <div className="relative" ref={materialDropdownRef}>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-slate-700 uppercase">
                      Material Name *
                    </label>
                    {newMatName.trim() && (
                      <span className="text-[11px] text-slate-500">
                        {selectedMaterialPreset && selectedMaterialPreset !== "__CUSTOM__" ? (
                          <span className="text-emerald-700 font-bold inline-flex items-center gap-1 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200/60">
                            <Check className="w-3 h-3 text-emerald-600" /> Catalog Preset Selected
                          </span>
                        ) : (
                          <span className="text-amber-700 font-bold inline-flex items-center gap-1 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200/60">
                            <Sparkles className="w-3 h-3 text-amber-600" /> Custom Material
                          </span>
                        )}
                      </span>
                    )}
                  </div>

                  {/* Search Combobox Input */}
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                    <input
                      type="text"
                      required
                      placeholder="Type to search material (e.g. Cement, 12mm TMT, Sand, Paint)..."
                      value={newMatName}
                      onChange={(e) => handleSearchInputChange(e.target.value)}
                      onFocus={() => setIsMaterialDropdownOpen(true)}
                      className="w-full pl-9 pr-16 bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                    />
                    <div className="absolute right-2 top-2 flex items-center gap-0.5">
                      {newMatName && (
                        <button
                          type="button"
                          onClick={() => {
                            setNewMatName("");
                            setSelectedMaterialPreset("");
                            setIsCustomMaterialName(false);
                            setIsMaterialDropdownOpen(true);
                          }}
                          className="p-1 text-slate-400 hover:text-slate-600 rounded cursor-pointer"
                          title="Clear input"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setIsMaterialDropdownOpen((prev) => !prev)}
                        className="p-1 text-slate-400 hover:text-slate-600 rounded cursor-pointer"
                        title="Toggle materials list"
                      >
                        <ChevronDown
                          className={`w-4 h-4 transition-transform duration-200 ${
                            isMaterialDropdownOpen ? "rotate-180" : ""
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  {/* Search Autocomplete Dropdown List */}
                  {isMaterialDropdownOpen && (
                    <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white rounded-xl shadow-2xl border border-slate-200 max-h-64 overflow-y-auto divide-y divide-slate-100">
                      {/* Option to use typed text as custom material */}
                      {newMatName.trim() && (
                        <div
                          onClick={() => handleSelectCustomName(newMatName)}
                          className="p-2.5 bg-amber-50/70 hover:bg-amber-100/90 cursor-pointer flex items-center justify-between transition-colors border-b border-amber-100"
                        >
                          <div className="flex items-center gap-2">
                            <Plus className="w-4 h-4 text-amber-600 shrink-0" />
                            <div className="text-xs text-amber-900 font-medium">
                              Use <strong className="font-bold text-amber-950">&quot;{newMatName.trim()}&quot;</strong> as custom material name
                            </div>
                          </div>
                          <span className="text-[10px] font-bold uppercase bg-amber-200/80 text-amber-900 px-2 py-0.5 rounded-full shrink-0">
                            Custom
                          </span>
                        </div>
                      )}

                      {/* Header summary */}
                      <div className="px-3 py-1.5 bg-slate-50 flex items-center justify-between text-[11px] font-semibold text-slate-500">
                        <span>
                          {newMatName.trim()
                            ? `Found ${totalMatchingMaterials} matching standard material${
                                totalMatchingMaterials === 1 ? "" : "s"
                              }`
                            : "Standard Construction Catalog (Click to select)"}
                        </span>
                        <span className="text-[10px] text-slate-400">Auto-fills unit &amp; thresholds</span>
                      </div>

                      {/* Filtered items */}
                      {filteredMaterialGroups.length > 0 ? (
                        filteredMaterialGroups.map((group) => (
                          <div key={group.category} className="py-1">
                            <div className="px-3 py-1 bg-slate-50/80 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                              {group.category}
                            </div>
                            {group.items.map((item) => {
                              const isSelected = newMatName === item.name;
                              return (
                                <div
                                  key={item.name}
                                  onClick={() => handleSelectPreset(item)}
                                  className={`px-3 py-2 text-xs cursor-pointer flex items-center justify-between transition-colors ${
                                    isSelected
                                      ? "bg-amber-50 font-bold text-amber-900"
                                      : "hover:bg-slate-50 text-slate-800"
                                  }`}
                                >
                                  <div className="flex items-center gap-2">
                                    {isSelected ? (
                                      <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                    ) : (
                                      <div className="w-3.5 h-3.5 shrink-0" />
                                    )}
                                    <div>
                                      <div className="text-xs font-semibold text-slate-800">
                                        {item.name}
                                      </div>
                                      <div className="text-[10px] text-slate-400">
                                        SKU: {item.sku} {item.unitPrice ? `• Rate: ₹${item.unitPrice.toLocaleString("en-IN")}` : ""} • Min: {item.min} • Reorder: {item.reorder} {item.unit}
                                      </div>
                                    </div>
                                  </div>
                                  <span className="text-[10px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full shrink-0">
                                    {item.unit}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        ))
                      ) : (
                        <div className="p-4 text-center">
                          <p className="text-xs text-slate-500">
                            No catalog materials matching &quot;{newMatName}&quot;
                          </p>
                          <button
                            type="button"
                            onClick={() => handleSelectCustomName(newMatName)}
                            className="mt-2 text-xs font-bold text-amber-600 hover:text-amber-700 underline inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Use &quot;{newMatName}&quot; as custom material
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  <p className="mt-1 text-[11px] text-slate-500">
                    Type to quickly search materials (e.g. &quot;Cement&quot;, &quot;12mm&quot;, &quot;Sand&quot;, &quot;Paint&quot;) or enter any custom name.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-slate-700 uppercase">
                        SKU / Code *
                      </label>
                      <button
                        type="button"
                        onClick={() => setNewMatSku(generateAutoSku(newMatName))}
                        className="text-[10px] text-amber-700 font-bold hover:text-amber-800 flex items-center gap-1 cursor-pointer bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200"
                        title="Click to regenerate automatic SKU code"
                      >
                        <Sparkles className="w-2.5 h-2.5 text-amber-600" />
                        <span>Auto</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      required
                      placeholder="e.g. MAT-CEM-53"
                      value={newMatSku}
                      onChange={(e) => setNewMatSku(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm font-mono uppercase"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                      Unit of Measure *
                    </label>
                    <select
                      value={newMatUnit}
                      onChange={(e) => setNewMatUnit(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm font-medium"
                    >
                      <optgroup label="Weight & Bulk">
                        <option value="BAG">BAG (Bags — 50kg Cement, Putty, Adhesives)</option>
                        <option value="TON">TON / MT (Metric Tonnes — TMT Steel, Rebar, Bulk)</option>
                        <option value="KG">KG (Kilograms — Binding Wire, Nails, Hardware)</option>
                        <option value="QUINTAL">QUINTAL (100 kg — Steel, Scaffolding)</option>
                      </optgroup>
                      <optgroup label="Volume & Bulk Loads">
                        <option value="CFT">CFT (Cubic Feet — Sand, Aggregate, Stone, Timber)</option>
                        <option value="CUM">CUM / M³ (Cubic Meters — RMC Concrete, Earthwork)</option>
                        <option value="BRASS">BRASS (100 CFT — Quarry Sand, Rubble, Murrum)</option>
                        <option value="TRUCK">TRUCK / DUMPER (Full Dumper Loads — Soil, Gravel)</option>
                        <option value="TROLLEY">TROLLEY (Tractor Trolley Loads — Bricks, Rubble)</option>
                      </optgroup>
                      <optgroup label="Area & Flooring">
                        <option value="SQFT">SQFT (Square Feet — Tiles, Granite, Marble, Glass)</option>
                        <option value="SQM">SQM (Square Meters — Flooring, Plaster, Paint)</option>
                      </optgroup>
                      <optgroup label="Length & Linear">
                        <option value="RFT">RFT (Running Feet — Pipes, Railings, Beading)</option>
                        <option value="METER">METER / RMT (Running Meters — Cables, Conduits)</option>
                      </optgroup>
                      <optgroup label="Counts & Packages">
                        <option value="NOS">NOS / PCS (Pieces — Bricks, AAC Blocks, Doors)</option>
                        <option value="BOX">BOX / PKT (Boxes / Packets — Screws, Spacers, Fittings)</option>
                        <option value="BUNDLE">BUNDLE (Bundles — Plywood, Rebar Bundles)</option>
                      </optgroup>
                      <optgroup label="Liquids & Chemicals">
                        <option value="LTR">LTR (Litres — Paint, Primer, Admixtures, Fuel)</option>
                        <option value="BARREL">BARREL / DRUM (Drums — Bitumen, Waterproofing Liquid)</option>
                      </optgroup>
                    </select>
                  </div>
                </div>

                {/* Vendor / Supplier Dropdown Search from Vendors & Contractors */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                    Vendor / Supplier (from Vendors &amp; Contractors)
                  </label>
                  <SearchableSelect
                    options={parties.map((p) => ({
                      value: p.id,
                      label: p.name,
                      badge: p.partyType || "VENDOR",
                      subLabel: p.phone ? `Phone: ${p.phone}${p.city ? ` • ${p.city}` : ""}` : (p.category || undefined),
                    }))}
                    value={newMatVendorId}
                    onChange={(val) => setNewMatVendorId(val)}
                    placeholder="Search and select vendor from directory (optional)..."
                    searchPlaceholder="Type vendor name, phone, trade..."
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Links this material with a registered supplier from Vendors &amp; Contractors.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                      Unit Price (₹)
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-2.5 text-slate-400 font-bold text-sm pointer-events-none">₹</span>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        placeholder="0.00"
                        value={newMatUnitPrice}
                        onChange={(e) => setNewMatUnitPrice(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 pl-7 text-sm font-mono font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                      Min Stock Threshold
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      placeholder="e.g. 50"
                      value={newMatMinStock}
                      onChange={(e) => setNewMatMinStock(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                      Reorder Quantity
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      placeholder="e.g. 200"
                      value={newMatReorder}
                      onChange={(e) => setNewMatReorder(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm font-mono"
                    />
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200/80 text-emerald-900 text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span><strong>Note:</strong> Unit price is added one time and auto-reflects whenever new stock is ordered or received.</span>
                </div>

              </form>

              <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowCreateMaterialModal(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-200/70 rounded-lg transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="create-material-modal-form"
                  disabled={actionLoading}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-lg shadow-sm disabled:opacity-50 transition"
                >
                  {actionLoading ? "Saving..." : "Add to Inventory"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal: Edit Material */}
        {showEditMaterialModal && canEditMaterial && editingMaterial && (
          <div className="fixed inset-0 z-[70] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in">
            <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 max-h-[90dvh] flex flex-col overflow-hidden animate-scale-in">
              <div className="p-5 pb-3 border-b border-slate-100 shrink-0 bg-white flex items-center justify-between">
                <div className="font-bold text-slate-900 text-lg flex items-center gap-2">
                  <Pencil className="w-5 h-5 text-amber-500" />
                  <span>Edit Material: {editingMaterial.name}</span>
                </div>
                <button
                  onClick={() => setShowEditMaterialModal(false)}
                  className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form id="edit-material-modal-form" onSubmit={handleEditMaterial} className="flex-1 overflow-y-auto p-5 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase mb-1.5">
                    Material Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 12mm TMT Fe550D Rebar"
                    value={editMatName}
                    onChange={(e) => setEditMatName(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-slate-700 uppercase">
                        SKU / Code *
                      </label>
                      <button
                        type="button"
                        onClick={() => setEditMatSku(generateAutoSku(editMatName))}
                        className="text-[10px] text-amber-700 font-bold hover:text-amber-800 flex items-center gap-1 cursor-pointer bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200"
                        title="Click to regenerate automatic SKU code"
                      >
                        <Sparkles className="w-2.5 h-2.5 text-amber-600" />
                        <span>Auto</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      required
                      placeholder="e.g. MAT-CEM-53"
                      value={editMatSku}
                      onChange={(e) => setEditMatSku(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm font-mono uppercase"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                      Unit of Measure *
                    </label>
                    <select
                      value={editMatUnit}
                      onChange={(e) => setEditMatUnit(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm font-medium"
                    >
                      <optgroup label="Weight & Bulk">
                        <option value="BAG">BAG (Bags — 50kg Cement, Putty, Adhesives)</option>
                        <option value="TON">TON / MT (Metric Tonnes — TMT Steel, Rebar, Bulk)</option>
                        <option value="KG">KG (Kilograms — Binding Wire, Nails, Hardware)</option>
                        <option value="QUINTAL">QUINTAL (100 kg — Steel, Scaffolding)</option>
                      </optgroup>
                      <optgroup label="Volume & Bulk Loads">
                        <option value="CFT">CFT (Cubic Feet — Sand, Aggregate, Stone, Timber)</option>
                        <option value="CUM">CUM / M³ (Cubic Meters — RMC Concrete, Earthwork)</option>
                        <option value="BRASS">BRASS (100 CFT — Quarry Sand, Rubble, Murrum)</option>
                        <option value="TRUCK">TRUCK / DUMPER (Full Dumper Loads — Soil, Gravel)</option>
                        <option value="TROLLEY">TROLLEY (Tractor Trolley Loads — Bricks, Rubble)</option>
                      </optgroup>
                      <optgroup label="Area & Flooring">
                        <option value="SQFT">SQFT (Square Feet — Tiles, Granite, Marble, Glass)</option>
                        <option value="SQM">SQM (Square Meters — Flooring, Plaster, Paint)</option>
                      </optgroup>
                      <optgroup label="Length & Linear">
                        <option value="RFT">RFT (Running Feet — Pipes, Railings, Beading)</option>
                        <option value="METER">METER / RMT (Running Meters — Cables, Conduits)</option>
                      </optgroup>
                      <optgroup label="Counts & Packages">
                        <option value="NOS">NOS / PCS (Pieces — Bricks, AAC Blocks, Doors)</option>
                        <option value="BOX">BOX / PKT (Boxes / Packets — Screws, Spacers, Fittings)</option>
                        <option value="BUNDLE">BUNDLE (Bundles — Plywood, Rebar Bundles)</option>
                      </optgroup>
                      <optgroup label="Liquids & Chemicals">
                        <option value="LTR">LTR (Litres — Paint, Primer, Admixtures, Fuel)</option>
                        <option value="BARREL">BARREL / DRUM (Drums — Bitumen, Waterproofing Liquid)</option>
                      </optgroup>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                    Preferred Vendor / Supplier (from Vendors &amp; Contractors)
                  </label>
                  <SearchableSelect
                    options={parties.map((p) => ({
                      value: p.id,
                      label: p.name,
                      badge: p.partyType || "VENDOR",
                      subLabel: p.phone ? `Phone: ${p.phone}${p.city ? ` • ${p.city}` : ""}` : (p.category || undefined),
                    }))}
                    value={editMatVendorId}
                    onChange={(val) => setEditMatVendorId(val)}
                    placeholder="Search and select vendor from directory (optional)..."
                    searchPlaceholder="Type vendor name, phone, trade..."
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Links this material with a registered supplier from Vendors &amp; Contractors.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                      Unit Price (₹)
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-2.5 text-slate-400 font-bold text-sm pointer-events-none">₹</span>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        placeholder="0.00"
                        value={editMatUnitPrice}
                        onChange={(e) => setEditMatUnitPrice(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 pl-7 text-sm font-mono font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                      Min Stock Threshold
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      placeholder="e.g. 50"
                      value={editMatMinStock}
                      onChange={(e) => setEditMatMinStock(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                      Reorder Quantity
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      placeholder="e.g. 200"
                      value={editMatReorder}
                      onChange={(e) => setEditMatReorder(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm font-mono"
                    />
                  </div>
                </div>

                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold text-slate-800">Status</div>
                    <div className="text-[11px] text-slate-500">Active materials are visible for store receipts and issues.</div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editMatActive}
                      onChange={(e) => setEditMatActive(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-500"></div>
                  </label>
                </div>
              </form>

              <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowEditMaterialModal(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-200/70 rounded-lg transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="edit-material-modal-form"
                  disabled={actionLoading}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-lg shadow-sm disabled:opacity-50 transition cursor-pointer"
                >
                  {actionLoading ? "Updating..." : "Save Changes"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Confirm Delete Material Modal */}
      {pendingDeleteMaterial && (
        <div
          className="fixed inset-0 z-[80] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-fade-in"
          onClick={() => setPendingDeleteMaterial(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-slate-200 max-h-[90dvh] overflow-y-auto space-y-3 animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="font-bold text-slate-900 text-base">Remove Material?</div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Are you sure you want to remove{" "}
              <strong className="text-slate-900">{pendingDeleteMaterial.name || "this material"}</strong> from inventory?
            </p>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setPendingDeleteMaterial(null)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionLoading}
                onClick={executeDeleteMaterial}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-lg disabled:opacity-50"
              >
                {actionLoading ? "Removing..." : "Remove Material"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Place Order to Vendor Modal */}
      <PlaceOrderModal
        isOpen={showPlaceOrderModal && canPlaceOrder}
        onClose={() => setShowPlaceOrderModal(false)}
        onOrderPlaced={() => loadMaterials()}
        initialMaterial={orderModalMaterial}
      />
    </Shell>
  );
}
