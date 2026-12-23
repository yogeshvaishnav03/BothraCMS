"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { PushToggle } from "@/components/layout/PushToggle";
import { NotificationBanner } from "@/components/layout/NotificationBanner";
import { StickyTableScroller } from "@/components/ui/StickyTableScroller";
import { unsubscribeCurrentDevicePush } from "@/lib/push-client";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import {
  LayoutDashboard,
  FolderKanban,
  CheckSquare,
  Boxes,
  Users,
  DollarSign,
  FileText,
  ShieldCheck,
  LogOut,
  Menu,
  X,
  ChevronDown,
  Building2,
  Clock,
  ClipboardCheck,
  ArrowRightLeft,
  Receipt,
  PlusCircle,
  Bell,
  Settings,
  AlertTriangle,
  ShieldAlert,
  BookOpen,
  Calendar,
  CalendarDays,
  Globe,
  Check,
  MessageSquare,
  Zap,
  Search,
  UserCog,
  PackagePlus,
  PackageCheck,
  Layers,
  Wallet,
  Landmark,
  Warehouse,
  Tag,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { canUser } from "@/lib/permissions";
import InteractiveGuideModal from "@/components/ui/InteractiveGuideModal";
import QuickActionLauncher from "@/components/ui/QuickActionLauncher";
import OfflineBar from "@/components/layout/OfflineBar";
import { clearQueue, listQueued } from "@/lib/offline-queue";
import { useAppSession } from "@/components/providers/AppSessionProvider";
import { formatDateTime } from "@/lib/formatters";
import { istDateKey } from "@/lib/ist-date";

let hasClearedDevSwThisLoad = false;

function formatAlertDate(dateInput: Date | string | null | undefined): string {
  if (!dateInput) return "";
  const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (isNaN(d.getTime())) return "";

  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffMins = Math.floor(diffMs / 60000);

  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;

  const timeStr = d.toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });

  const todayKey = istDateKey(now);
  const notifKey = istDateKey(d);

  if (todayKey === notifKey) {
    return `Today, ${timeStr}`;
  }

  const yest = new Date(now.getTime() - 24 * 3600 * 1000);
  const yestKey = istDateKey(yest);
  if (yestKey === notifKey) {
    return `Yesterday, ${timeStr}`;
  }

  return formatDateTime(d);
}

function formatAlertTime(dateInput: Date | string | null | undefined): string {
  if (!dateInput) return "";
  const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (isNaN(d.getTime())) return "";

  return d.toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

function getDateGroupLabel(dateKey: string, sampleDate: Date, language: string): string {
  const now = new Date();
  const todayKey = istDateKey(now);
  const yest = new Date(now.getTime() - 24 * 3600 * 1000);
  const yestKey = istDateKey(yest);

  const formattedDate = sampleDate.toLocaleDateString(language === "hi" ? "hi-IN" : "en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  if (dateKey === todayKey) {
    return language === "hi" ? `आज • ${formattedDate}` : `Today • ${formattedDate}`;
  }
  if (dateKey === yestKey) {
    return language === "hi" ? `कल • ${formattedDate}` : `Yesterday • ${formattedDate}`;
  }

  const weekday = sampleDate.toLocaleDateString(language === "hi" ? "hi-IN" : "en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
  });

  return `${weekday}, ${formattedDate}`;
}

interface ShellProps {
  children: React.ReactNode;
}

const NAV_SECTIONS = [
  { key: "nav.group.home", label: "Home", paths: ["/", "/approvals", "/day-book"] },
  { key: "nav.group.projects", label: "Projects", paths: ["/projects", "/tasks", "/drawings", "/measurement-book"] },
  { key: "nav.group.materials", label: "Materials", paths: ["/material-requests", "/materials", "/material-storage", "/material-pricing"] },
  { key: "nav.group.finance", label: "Finance", paths: ["/finance", "/parties", "/exports"] },
  { key: "nav.group.people", label: "People", paths: ["/attendance", "/workforce", "/payroll", "/team"] },
  { key: "nav.group.more", label: "More", paths: ["/reports", "/chat", "/audit", "/settings", "/admin"] },
];

export default function Shell({ children }: ShellProps) {
  const pathname = usePathname();
  const isChatPage = pathname === "/chat" || pathname.startsWith("/chat/");
  const router = useRouter();
  const { language, setLanguage, t, languages } = useLanguage();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationDateFilter, setNotificationDateFilter] = useState<string>("");
  const [langDropdownOpen, setLangDropdownOpen] = useState(false);
  const [logoutConfirmCount, setLogoutConfirmCount] = useState<number | null>(null);
  const [menuSearch, setMenuSearch] = useState("");
  const [collapsedNavGroups, setCollapsedNavGroups] = useState<string[]>([
    "nav.group.projects", "nav.group.materials", "nav.group.finance", "nav.group.people", "nav.group.more",
  ]);

  useEffect(() => {
    const section = NAV_SECTIONS.find((group) =>
      group.paths.some((path) => pathname === path || (path !== "/" && pathname.startsWith(path + "/")))
    );
    if (section) setCollapsedNavGroups((prev) => prev.filter((key) => key !== section.key));
  }, [pathname]);

  useEffect(() => {
    if (!(mobileMenuOpen || notificationsOpen || langDropdownOpen || logoutConfirmCount !== null)) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [mobileMenuOpen, notificationsOpen, langDropdownOpen, logoutConfirmCount]);

  const {
    user,
    sites,
    activeSiteId,
    setActiveSiteId: setSharedActiveSiteId,
    notifications,
    unreadCount,
    unreadChatCount,
    chatToast,
    setChatToast,
    alertToast,
    setAlertToast,
    ensureSession,
    refreshNotifications,
    markNotificationRead,
    markAllNotificationsRead,
    clearSessionCache,
  } = useAppSession();

  const toggleNotificationsDrawer = () => {
    const next = !notificationsOpen;
    setNotificationsOpen(next);
    if (next) {
      void refreshNotifications();
    }
  };

  // Live date and clock for the top bar (India time, the company's timezone).
  const [now, setNow] = useState<Date>(() => new Date());
  useEffect(() => {
    const id = setInterval(() => {
      if (typeof document === "undefined" || !document.hidden) {
        setNow(new Date());
      }
    }, 30_000);
    return () => clearInterval(id);
  }, []);

  // Evict stale service worker caches on local dev environment once per page load
  useEffect(() => {
    if (hasClearedDevSwThisLoad) return;
    hasClearedDevSwThisLoad = true;
    if (typeof window !== "undefined" && (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")) {
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.getRegistrations().then((registrations) => {
          for (const reg of registrations) {
            reg.unregister();
          }
        });
      }
      if ("caches" in window) {
        caches.keys().then((keys) => {
          for (const k of keys) {
            caches.delete(k);
          }
        });
      }
    }
  }, []);
  const todayLabel = now.toLocaleDateString(language === "hi" ? "hi-IN" : "en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Asia/Kolkata",
  });
  const clock = now.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });

  const handleMarkAsRead = async (notifId: string, href?: string) => {
    if (href) setNotificationsOpen(false);
    await markNotificationRead(notifId, href);
  };

  const handleOpenNotification = async (n: {
    id: string;
    type?: string;
    entityType?: string;
    entityId?: string;
    href?: string;
  }) => {
    let targetHref = n.href;
    if (n.type === "APPROVAL_COMMENT" && n.entityId) {
      if (n.href?.includes("openPaymentComments=")) {
        targetHref = n.href;
        if (typeof window !== "undefined") {
          try {
            sessionStorage.setItem(
              "buildtrack_open_payment_comment",
              JSON.stringify({ paymentId: n.entityId, ts: Date.now() })
            );
          } catch {
            // ignore sessionStorage errors
          }
          window.dispatchEvent(
            new CustomEvent("openPaymentComments", {
              detail: { paymentId: n.entityId },
            })
          );
        }
      } else {
        targetHref = `/?openApprovalId=${encodeURIComponent(n.entityId)}&openApprovalType=${encodeURIComponent(n.entityType || "")}&focusComments=1`;
        if (typeof window !== "undefined") {
          try {
            sessionStorage.setItem(
              "buildtrack_open_approval_comment",
              JSON.stringify({
                entityId: n.entityId,
                entityType: n.entityType || "",
                focusComments: true,
                ts: Date.now(),
              })
            );
          } catch {
            // ignore sessionStorage errors
          }
          window.dispatchEvent(
            new CustomEvent("openApprovalComments", {
              detail: {
                entityId: n.entityId,
                entityType: n.entityType || "",
                focusComments: true,
              },
            })
          );
        }
      }
    }
    await handleMarkAsRead(n.id, targetHref);
  };

  const handleMarkAllAsRead = async () => {
    await markAllNotificationsRead();
  };

  const groupedNotifications = useMemo(() => {
    const list = notificationDateFilter
      ? notifications.filter((n) => {
          if (!n.createdAt) return false;
          const d = new Date(n.createdAt);
          if (isNaN(d.getTime())) return false;
          return istDateKey(d) === notificationDateFilter;
        })
      : notifications;

    const groupsMap = new Map<string, { label: string; date: Date; items: any[] }>();

    for (const notif of list) {
      let dateKey = "earlier";
      let dateObj = new Date(0);
      if (notif.createdAt) {
        const d = new Date(notif.createdAt);
        if (!isNaN(d.getTime())) {
          dateKey = istDateKey(d);
          dateObj = d;
        }
      }

      if (!groupsMap.has(dateKey)) {
        const label =
          dateKey === "earlier"
            ? language === "hi"
              ? "पहले की सूचनाएं"
              : "Earlier Alerts"
            : getDateGroupLabel(dateKey, dateObj, language);
        groupsMap.set(dateKey, { label, date: dateObj, items: [] });
      }

      groupsMap.get(dateKey)!.items.push(notif);
    }

    // Sort groups in descending chronological order (newest date first)
    return Array.from(groupsMap.entries())
      .map(([dateKey, group]) => ({
        dateKey,
        label: group.label,
        items: group.items,
        timestamp: group.date.getTime(),
      }))
      .sort((a, b) => b.timestamp - a.timestamp);
  }, [notifications, notificationDateFilter, language]);

  useEffect(() => {
    ensureSession();
  }, [ensureSession]);

  // Auto-dismiss chat toast after 6 seconds
  useEffect(() => {
    if (chatToast) {
      const timer = setTimeout(() => setChatToast(null), 6000);
      return () => clearTimeout(timer);
    }
  }, [chatToast, setChatToast]);

  // Clear toast if navigating to /chat
  useEffect(() => {
    if (pathname === "/chat") {
      setChatToast(null);
    }
  }, [pathname, setChatToast]);

  // Auto-dismiss in-app operational alert toast
  useEffect(() => {
    if (alertToast) {
      const timer = setTimeout(() => setAlertToast(null), 7000);
      return () => clearTimeout(timer);
    }
  }, [alertToast, setAlertToast]);

  const handleSiteChange = (siteId: string) => {
    setSharedActiveSiteId(siteId);
  };

  const performLogout = async () => {
    setLogoutConfirmCount(null);
    await unsubscribeCurrentDevicePush(false).catch(() => {});
    await clearQueue().catch(() => {});
    // Pages kept for offline use belong to this login.
    if ("caches" in window) await caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))).catch(() => {});
    clearSessionCache();
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  };

  const handleLogout = async () => {
    // Saved updates are sent as whoever is logged in, so they cannot wait for the next person.
    const waiting = await listQueued().catch(() => []);
    if (waiting.length > 0) {
      setLogoutConfirmCount(waiting.length);
      return;
    }
    await performLogout();
  };

  type NavItem = {
    key: string;
    defaultLabel: string;
    href: string;
    icon: typeof LayoutDashboard;
    keywords?: string[];
  };
  const rawNavGroups: { key: string; label: string; items: NavItem[] }[] = [
    {
      key: "nav.group.overview",
      label: "Overview",
      items: [
        {
          key: "nav.dashboard",
          defaultLabel: "Dashboard",
          href: "/",
          icon: LayoutDashboard,
          keywords: ["overview", "stats", "kpi", "summary", "home", "metrics"],
        },
        {
          key: "nav.dayBook",
          defaultLabel: "Day Book",
          href: "/day-book",
          icon: CalendarDays,
          keywords: ["daily", "journal", "diary", "log", "daily book", "activity", "activities", "today"],
        },
        {
          key: "nav.reports",
          defaultLabel: "Reports & Analytics",
          href: "/reports",
          icon: FileText,
          keywords: ["analytics", "charts", "summary", "graphs", "export", "pdf", "status report"],
        },
      ],
    },
    {
      key: "nav.group.people",
      label: "People",
      items: [
        {
          key: "nav.workforce",
          defaultLabel: "Workers",
          href: "/workforce",
          icon: Users,
          keywords: ["workforce", "labor", "labour", "labourers", "masons", "contractors", "staff", "manpower", "employee"],
        },
        {
          key: "nav.attendance",
          defaultLabel: "Attendance",
          href: "/attendance",
          icon: Clock,
          keywords: ["muster", "present", "absent", "daily attendance", "biometric", "check in", "haazri", "hazari", "attendance sheet"],
        },
        {
          key: "nav.chat",
          defaultLabel: "Messages",
          href: "/chat",
          icon: MessageSquare,
          keywords: ["chat", "discussion", "team chat", "conversations", "notices", "communication", "inbox"],
        },
      ],
    },
    {
      key: "nav.group.siteWork",
      label: "Site Work",
      items: [
        {
          key: "nav.projects",
          defaultLabel: "Projects",
          href: "/projects",
          icon: FolderKanban,
          keywords: ["sites", "directory", "locations", "building", "plots", "jobs", "site directory"],
        },
        {
          key: "nav.tasks",
          defaultLabel: "Tasks & Work",
          href: "/tasks",
          icon: CheckSquare,
          keywords: ["tasks", "checklist", "todo", "progress", "milestones", "work items", "punch list"],
        },
        {
          key: "nav.measurementBook",
          defaultLabel: "Measurement Book",
          href: "/measurement-book",
          icon: BookOpen,
          keywords: ["mb", "measurement", "civil", "boq", "quantity", "quantities", "dimensions", "measurements"],
        },
        {
          key: "nav.materialRequests",
          defaultLabel: "Material Requests",
          href: "/material-requests",
          icon: PackagePlus,
          keywords: ["requests", "materials", "requisitions", "indents", "orders", "procurement", "requested material"],
        },
        {
          key: "nav.materials",
          defaultLabel: "Materials & Stock",
          href: "/materials",
          icon: Boxes,
          keywords: ["inventory", "stock", "items", "supplies", "store", "goods", "cement", "steel", "sand", "materials"],
        },
        {
          key: "nav.materialStorage",
          defaultLabel: "Material Storage",
          href: "/material-storage",
          icon: Warehouse,
          keywords: ["godown", "warehouse", "storage", "bins", "shed", "stock location"],
        },
        {
          key: "nav.materialPricing",
          defaultLabel: "Material Pricing",
          href: "/material-pricing",
          icon: Tag,
          keywords: ["rates", "prices", "price list", "quotation", "rate card", "costs", "pricing"],
        },
        {
          key: "nav.drawings",
          defaultLabel: "Drawings",
          href: "/drawings",
          icon: Layers,
          keywords: ["blueprints", "plans", "architectural", "structural", "cad", "pdf", "drawings", "maps"],
        },
      ],
    },
    {
      key: "nav.group.money",
      label: "Money",
      items: [
        ...(canUser(user, "finance:read")
          ? [{
              key: "nav.finance",
              defaultLabel: "Payments & Bills",
              href: "/finance",
              icon: DollarSign,
              keywords: ["finance", "bills", "expenses", "vouchers", "invoices", "payments", "cash", "bank", "receipts", "billing"],
            }]
          : []),
        ...(user?.role !== "PROJECT_MANAGER"
          ? [
              {
                key: "nav.parties",
                defaultLabel: "Vendors & Contractors",
                href: "/parties",
                icon: Building2,
                keywords: ["parties", "suppliers", "subcontractors", "agencies", "vendors", "contractors", "dealers"],
              },
            ]
          : []),
        ...(canUser(user, "payroll:read")
          ? [{
              key: "nav.payroll",
              defaultLabel: "Payroll",
              href: "/payroll",
              icon: Wallet,
              keywords: ["salary", "wages", "payouts", "advances", "payslips", "salaries", "labor payment"],
            }]
          : []),
        ...(canUser(user, "finance:read")
          ? [{
              key: "nav.exports",
              defaultLabel: "Accounts Export",
              href: "/exports",
              icon: Landmark,
              keywords: ["tally", "excel export", "csv", "accounting", "ledger", "bookkeeping", "export"],
            }]
          : []),
      ],
    },
    {
      key: "nav.group.admin",
      label: "Admin",
      items: [
        ...(user?.role === "SUPER_ADMIN" || user?.role === "ORG_ADMIN" || canUser(user, "users:manage")
          ? [{
              key: "nav.team",
              defaultLabel: "Team & Access",
              href: "/team",
              icon: UserCog,
              keywords: ["users", "roles", "permissions", "staff", "employees", "members", "passwords", "access"],
            }]
          : []),
        ...(canUser(user, "audit:read")
          ? [{
              key: "nav.audit",
              defaultLabel: "Activity Log",
              href: "/audit",
              icon: ShieldCheck,
              keywords: ["audit", "history", "logs", "security", "changes", "events", "track"],
            }]
          : []),
        {
          key: "nav.settings",
          defaultLabel: "Settings",
          href: "/settings",
          icon: Settings,
          keywords: ["preferences", "profile", "configuration", "theme", "account", "setup"],
        },
        ...(user?.role === "SUPER_ADMIN"
          ? [{
              key: "nav.superAdmin",
              defaultLabel: "Super Admin",
              href: "/admin",
              icon: ShieldAlert,
              keywords: ["admin", "system", "tenants", "organizations", "database", "backup", "super"],
            }]
          : []),
      ],
    },
  ];

  const allNavItems: NavItem[] = [
    ...rawNavGroups.flatMap((group) => group.items),
    { key: "nav.approvals", defaultLabel: "Approvals", href: "/approvals", icon: ShieldCheck, keywords: ["pending", "review", "requests"] },
  ];
  const navGroups = NAV_SECTIONS.map(({ key, label, paths }) => ({
    key, label,
    items: paths.flatMap((href) => allNavItems.filter((item) => item.href === href)),
  }));
  const toggleNavGroup = (key: string) => {
    setCollapsedNavGroups((prev) => prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]);
  };
  const isNavGroupOpen = (group: { key: string; items: NavItem[] }) =>
    Boolean(menuSearch.trim()) || !collapsedNavGroups.includes(group.key);

  const isItAttendanceChatOnly =
    user?.email === "yogesh.vaishnav@bothracms.com" ||
    user?.email === "dushyant.prajapat@bothracms.com";

  const filteredNavGroups = useMemo(() => {
    const baseGroups = isItAttendanceChatOnly
      ? navGroups
          .map((g) => ({
            ...g,
            items: g.items.filter((it) => it.href === "/attendance" || it.href === "/chat"),
          }))
          .filter((g) => g.items.length > 0)
      : navGroups;
    const q = menuSearch.trim().toLowerCase();
    if (!q) return baseGroups;

    return baseGroups
      .map((group) => {
        const groupLabel = (t(group.key, group.label) || "").toLowerCase();
        const matchesGroupLabel = groupLabel.includes(q);
        const matchingItems = group.items.filter((item) => {
          const itemLabel = (t(item.key, item.defaultLabel) || "").toLowerCase();
          const defaultLabel = (item.defaultLabel || "").toLowerCase();
          const matchesKeyword = item.keywords?.some((k) => k.toLowerCase().includes(q));
          return matchesGroupLabel || itemLabel.includes(q) || defaultLabel.includes(q) || Boolean(matchesKeyword);
        });
        return {
          ...group,
          items: matchingItems,
        };
      })
      .filter((group) => group.items.length > 0);
  }, [navGroups, menuSearch, t, isItAttendanceChatOnly]);
  const navItemsDef = navGroups.flatMap((g) => g.items);
  // The longest matching link wins, so /attendance/muster lights up Site Master, not Attendance.
  const currentNav = navItemsDef
    .filter((i) => pathname === i.href || (i.href !== "/" && pathname.startsWith(i.href + "/")))
    .sort((a, b) => b.href.length - a.href.length)[0];
  const isActiveHref = (href: string) => currentNav?.href === href;
  const roleLabel = (user?.role || "").toLowerCase().replace(/_/g, " ");
  const userInitials =
    (user?.name || "U")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p: string) => p[0]?.toUpperCase())
      .join("") || "U";

  const languageToggle = (size: "sm" | "md") => (
    <div className="flex items-center rounded-lg p-0.5 bg-slate-100 ring-1 ring-slate-200">
      {(["en", "hi"] as const).map((code) => (
        <button
          key={code}
          type="button"
          onClick={() => setLanguage(code)}
          className={`${size === "sm" ? "px-1.5 text-[10px]" : "px-2 text-[11px]"} py-0.5 rounded-md font-bold transition ${
            language === code ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-900"
          }`}
          title={code === "en" ? "Switch to English" : "हिन्दी में बदलें"}
        >
          {code === "en" ? "EN" : "हिन्दी"}
        </button>
      ))}
    </div>
  );

  const renderNavLink = (item: NavItem, onNavigate?: () => void) => {
    const Icon = item.icon;
    const isActive = isActiveHref(item.href);
    const isMessages = item.href === "/chat";
    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={onNavigate}
        aria-current={isActive ? "page" : undefined}
        className={`group relative flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13px] font-medium transition-all ${
          isActive
            ? "bg-gradient-to-r from-amber-500/20 to-amber-500/5 text-white ring-1 ring-amber-400/25"
            : "text-slate-400 hover:bg-white/[0.06] hover:text-white"
        }`}
      >
        {isActive && (
          <span className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-[3px] rounded-r-full bg-gradient-to-b from-amber-300 to-orange-500" />
        )}
        <span className="flex items-center gap-3 min-w-0">
          <Icon
            className={`w-[18px] h-[18px] shrink-0 transition-colors ${
              isActive ? "text-amber-400" : "text-slate-500 group-hover:text-slate-300"
            }`}
          />
          <span className="truncate">{t(item.key, item.defaultLabel)}</span>
        </span>
        {isMessages && unreadChatCount > 0 && (
          <span className="px-1.5 min-w-[20px] h-5 rounded-full text-[10px] font-bold shrink-0 flex items-center justify-center bg-gradient-brand text-slate-950 shadow-glow">
            {unreadChatCount > 99 ? "99+" : unreadChatCount}
          </span>
        )}
      </Link>
    );
  };

  const siteSelect = (
    <select
      value={activeSiteId}
      onChange={(e) => handleSiteChange(e.target.value)}
      className="w-full bg-white/[0.06] text-slate-100 text-xs font-medium pl-2.5 pr-7 py-2 rounded-xl border border-white/10 hover:border-white/20 focus:outline-none focus:border-amber-400 transition-colors cursor-pointer"
      aria-label={t("nav.activeSite", "Active Site")}
    >
      <option value="" className="bg-slate-900 text-amber-400 font-bold">
        {t("nav.allSites", "All Sites")}
      </option>
      {sites.map((s) => (
        <option key={s.id} value={s.id} className="bg-slate-900 text-slate-100">
          {s.name} ({s.code})
        </option>
      ))}
    </select>
  );

  return (
    <div
      className={
        isChatPage
          ? "h-[100dvh] flex flex-col lg:flex-row overflow-hidden"
          : "min-h-screen flex flex-col lg:flex-row overflow-x-clip"
      }
    >
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[260px] bg-gradient-chrome text-slate-200 shrink-0 lg:sticky lg:top-0 lg:h-screen border-r border-white/5 print:hidden no-print">
        <Link
          href="/"
          className="px-5 pt-5 pb-4 flex items-center gap-3 min-w-0 group hover:opacity-95 transition cursor-pointer"
          title="Go to Dashboard"
        >
          <div className="w-10 h-10 rounded-xl bg-gradient-brand flex items-center justify-center font-display font-extrabold text-slate-950 text-xl shadow-glow shrink-0 group-hover:scale-105 transition-transform">
            B
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-display font-extrabold text-white tracking-tight text-[17px] leading-tight">
              Bothra <span className="text-gradient-brand">CMS</span>
            </div>
            <div
              className="text-[11px] text-slate-500 font-medium truncate group-hover:text-slate-400 transition-colors"
              title={user?.organizationName || "Bothra Infrastructure"}
            >
              {user?.organizationName || "Bothra Infrastructure"}
            </div>
          </div>
        </Link>

        <div className="px-4 pb-3">
          <div className="text-[10px] text-slate-500 uppercase tracking-[0.12em] font-semibold mb-1.5 flex items-center justify-between px-1">
            <span>{t("nav.activeSite", "Active Site")}</span>
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${activeSiteId ? "bg-emerald-400 animate-pulse-ring" : "bg-amber-400"}`}
              title={activeSiteId ? "Specific Site Selected" : "All Active Sites"}
            ></span>
          </div>
          {sites.length > 0 ? (
            siteSelect
          ) : (
            <div className="text-xs text-slate-400 bg-white/[0.06] px-2.5 py-2 rounded-xl border border-white/10">
              {t("nav.noSites", "No sites yet")}
            </div>
          )}
        </div>

        {/* Menu Search */}
        <div className="px-3 pb-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={menuSearch}
              onChange={(e) => setMenuSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setMenuSearch("");
              }}
              placeholder={language === "hi" ? "मेनू खोजें..." : "Search menu..."}
              className="w-full bg-white/[0.05] text-slate-100 text-xs pl-8 pr-7 py-2 rounded-xl border border-white/10 placeholder:text-slate-500 focus:outline-none focus:border-amber-400 focus:bg-white/[0.08] transition-all"
            />
            {menuSearch && (
              <button
                type="button"
                onClick={() => setMenuSearch("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1 rounded transition"
                title={language === "hi" ? "खोज हटाएं" : "Clear search"}
                aria-label="Clear menu search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <nav className="flex-1 px-3 pb-3 overflow-y-auto space-y-4 [scrollbar-color:rgb(255_255_255/0.15)_transparent]">
          {filteredNavGroups.length === 0 ? (
            <div className="px-3 py-6 text-center rounded-xl bg-white/[0.03] border border-white/5 my-2">
              <Search className="w-5 h-5 text-slate-500 mx-auto mb-2 opacity-60" />
              <p className="text-xs text-slate-300 font-medium">
                {language === "hi" ? "कोई मेनू आइटम नहीं मिला" : "No menu items found"}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5 truncate max-w-[180px] mx-auto">
                &ldquo;{menuSearch}&rdquo;
              </p>
              <button
                type="button"
                onClick={() => setMenuSearch("")}
                className="mt-2.5 inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 transition-colors border border-amber-500/30"
              >
                <X className="w-3 h-3" />
                <span>{language === "hi" ? "खोज हटाएं" : "Clear search"}</span>
              </button>
            </div>
          ) : (
            filteredNavGroups.map((group) => (
              <div key={group.key}>
                <button type="button" onClick={() => toggleNavGroup(group.key)} aria-expanded={isNavGroupOpen(group)}
                  className="flex w-full items-center justify-between px-3 mb-1 text-[11px] uppercase tracking-[0.14em] font-semibold text-slate-400 hover:text-white">
                  {t(group.key, group.label)}
                  <ChevronDown className={`h-3.5 w-3.5 transition-transform ${isNavGroupOpen(group) ? "" : "-rotate-90"}`} />
                </button>
                {isNavGroupOpen(group) && <div className="space-y-0.5">{group.items.map((item) => renderNavLink(item))}</div>}
              </div>
            ))
          )}
        </nav>

        <div className="m-3 p-3 rounded-2xl bg-white/[0.04] ring-1 ring-white/10 flex items-center justify-between gap-2">
          <Link href="/settings" className="flex items-center gap-2.5 min-w-0 group">
            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-amber-400 to-orange-600 text-slate-950 flex items-center justify-center font-bold text-xs shrink-0 ring-2 ring-white/10">
              {userInitials}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate group-hover:text-amber-300 transition-colors">
                {user?.name}
              </div>
              <div className="text-[11px] text-slate-500 truncate capitalize">{roleLabel}</div>
            </div>
          </Link>
          <button
            onClick={handleLogout}
            title={t("nav.logout", "Log Out")}
            aria-label={t("nav.logout", "Log Out")}
            className="p-2 text-slate-500 hover:text-rose-400 hover:bg-white/[0.06] rounded-lg transition-colors shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="lg:hidden glass-dark text-white px-4 py-3 mobile-header-safe flex items-center justify-between sticky top-0 z-40 shrink-0 border-b border-white/10 print:hidden no-print">
        <div className="flex items-center gap-2 min-w-0">
          {pathname !== "/" && (
            <button
              type="button"
              onClick={() => router.back()}
              className="p-2 -ml-1 rounded-lg bg-white/10 hover:bg-white/20 text-white transition shrink-0"
              title={language === "hi" ? "वापस जाएं" : "Back"}
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <Link
            href="/"
            className="flex items-center gap-2.5 min-w-0 hover:opacity-90 active:scale-98 transition cursor-pointer"
            title="Go to Dashboard"
          >
          <div className="w-8 h-8 rounded-lg bg-gradient-brand flex items-center justify-center font-display font-extrabold text-slate-950 text-base shadow-glow shrink-0">
            B
          </div>
          <div className="min-w-0">
            <div className="font-display font-extrabold text-white text-[15px] leading-tight">
              Bothra <span className="text-gradient-brand">CMS</span>
            </div>
            <div className="text-[10px] text-slate-400 truncate">{currentNav ? t(currentNav.key, currentNav.defaultLabel) : ""}</div>
          </div>
          </Link>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={toggleNotificationsDrawer}
            className="relative p-2 text-slate-300 hover:text-amber-400 hover:bg-white/10 rounded-xl transition"
            title={t("nav.alerts", "Alerts & Notices")}
            aria-label={t("nav.alerts", "Alerts & Notices")}
          >
            <Bell className="w-5 h-5" />
            {unreadCount > 0 && (
              <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center">
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </button>
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="p-2 text-slate-300 hover:bg-white/10 rounded-xl relative"
            aria-label={t("nav.menu", "Menu Navigation")}
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            {!mobileMenuOpen && unreadChatCount > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse" />
            )}
          </button>
        </div>
      </header>

      {/* Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 z-[60] bg-slate-950/70 backdrop-blur-sm flex flex-col justify-end animate-fade-in overflow-y-auto"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="bg-gradient-chrome rounded-t-3xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] border-t border-white/10 max-h-[85dvh] overflow-y-auto animate-fade-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/20" />
            <div className="flex items-center justify-between pb-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-full bg-gradient-to-br from-amber-400 to-orange-600 text-slate-950 flex items-center justify-center font-bold text-xs shrink-0">
                  {userInitials}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-white truncate">{user?.name}</div>
                  <div className="text-[11px] text-slate-400 capitalize">{roleLabel}</div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {languageToggle("md")}
                <button
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 text-slate-400 hover:text-white"
                  aria-label="Close menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            {sites.length > 0 && (
              <div className="py-2.5">
                <div className="text-[10px] text-slate-500 uppercase tracking-[0.12em] font-semibold mb-1.5">
                  {t("nav.activeSite", "Active Site")}
                </div>
                {siteSelect}
              </div>
            )}
            {/* Menu Search */}
            <div className="py-2">
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  value={menuSearch}
                  onChange={(e) => setMenuSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setMenuSearch("");
                  }}
                  placeholder={language === "hi" ? "मेनू खोजें..." : "Search menu..."}
                  className="w-full bg-white/[0.06] text-slate-100 text-xs pl-8 pr-7 py-2.5 rounded-xl border border-white/10 placeholder:text-slate-500 focus:outline-none focus:border-amber-400 focus:bg-white/[0.08] transition-all"
                />
                {menuSearch && (
                  <button
                    type="button"
                    onClick={() => setMenuSearch("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1 rounded transition"
                    title={language === "hi" ? "खोज हटाएं" : "Clear search"}
                    aria-label="Clear menu search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <nav className="py-3 space-y-4">
              {filteredNavGroups.length === 0 ? (
                <div className="px-3 py-6 text-center rounded-xl bg-white/[0.03] border border-white/5 my-2">
                  <Search className="w-5 h-5 text-slate-500 mx-auto mb-2 opacity-60" />
                  <p className="text-xs text-slate-300 font-medium">
                    {language === "hi" ? "कोई मेनू आइटम नहीं मिला" : "No menu items found"}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5 truncate max-w-[200px] mx-auto">
                    &ldquo;{menuSearch}&rdquo;
                  </p>
                  <button
                    type="button"
                    onClick={() => setMenuSearch("")}
                    className="mt-2.5 inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 transition-colors border border-amber-500/30"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>{language === "hi" ? "खोज हटाएं" : "Clear search"}</span>
                  </button>
                </div>
              ) : (
                filteredNavGroups.map((group) => (
                  <div key={group.key}>
                    <button type="button" onClick={() => toggleNavGroup(group.key)} aria-expanded={isNavGroupOpen(group)}
                      className="flex w-full items-center justify-between px-3 mb-1 text-[11px] uppercase tracking-[0.14em] font-semibold text-slate-400">
                      {t(group.key, group.label)}
                      <ChevronDown className={`h-4 w-4 transition-transform ${isNavGroupOpen(group) ? "" : "-rotate-90"}`} />
                    </button>
                    {isNavGroupOpen(group) && <div className="grid grid-cols-1 gap-0.5">
                      {group.items.map((item) =>
                        renderNavLink(item, () => {
                          setMobileMenuOpen(false);
                          setMenuSearch("");
                        })
                      )}
                    </div>}
                  </div>
                ))
              )}
            </nav>
            <div className="pt-3 border-t border-white/10 space-y-2">
              <button
                onClick={handleLogout}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-rose-500/10 text-rose-300 text-sm font-semibold hover:bg-rose-500/20"
              >
                <LogOut className="w-4 h-4" />
                <span>{t("nav.logout", "Log Out")}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main
        id="app-main-content"
        className={`app-main flex-1 min-w-0 ${
          isChatPage
            ? "flex flex-col min-h-0 overflow-hidden pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-6"
            : "pb-[calc(6rem+env(safe-area-inset-bottom,0px))] lg:pb-8"
        }`}
      >
        {/* Desktop top bar */}
        <div className="hidden lg:block shrink-0 sticky top-0 z-30 glass border-b border-slate-200/70 print:hidden no-print">
          <div className="max-w-7xl mx-auto px-8 py-3 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              {pathname !== "/" && (
                <button
                  type="button"
                  onClick={() => router.back()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white ring-1 ring-slate-200 hover:bg-slate-50 text-slate-700 font-semibold text-xs shadow-xs transition shrink-0 cursor-pointer"
                  title={language === "hi" ? "वापस जाएं" : "Go Back"}
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{language === "hi" ? "वापस" : "Back"}</span>
                </button>
              )}
              <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] text-slate-500">
                <span suppressHydrationWarning>{todayLabel}</span>
                <span className="text-slate-300">•</span>
                <span className="tabular-nums" suppressHydrationWarning>{clock}</span>
                <span className="text-slate-300">•</span>
                <span className="flex items-center gap-1.5 truncate">
                  <span className={`w-1.5 h-1.5 rounded-full ${activeSiteId ? "bg-emerald-500" : "bg-amber-500"}`} />
                  {sites.find((s) => s.id === activeSiteId)?.name ||
                    (language === "hi" ? "सभी सक्रिय साइट्स" : "All active sites")}
                </span>
              </div>
              <div className="font-display text-[17px] font-bold text-slate-900 truncate">
                {currentNav ? t(currentNav.key, currentNav.defaultLabel) : "Bothra CMS"}
              </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent("openQuickActionLauncher"))}
                className="hidden xl:flex items-center gap-2 w-64 px-3 py-2 rounded-xl bg-white ring-1 ring-slate-200 hover:ring-slate-300 text-slate-400 text-sm transition shadow-xs"
              >
                <Search className="w-4 h-4" />
                <span className="flex-1 text-left">{language === "hi" ? "त्वरित कार्य…" : "Quick actions…"}</span>
                <kbd className="text-[10px] font-semibold text-slate-500 bg-slate-100 rounded px-1.5 py-0.5">Alt Q</kbd>
              </button>
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent("openQuickActionLauncher"))}
                className="xl:hidden p-2 rounded-xl bg-white ring-1 ring-slate-200 hover:ring-slate-300 text-slate-600 shadow-xs"
                title={language === "hi" ? "त्वरित कार्य (Alt + Q)" : "Quick Actions (Alt + Q)"}
              >
                <Zap className="w-4 h-4" />
              </button>
              <InteractiveGuideModal />
              {languageToggle("md")}
              <Link
                href="/chat"
                className="relative p-2 rounded-xl bg-white ring-1 ring-slate-200 hover:ring-slate-300 text-slate-600 hover:text-slate-900 shadow-xs transition"
                title={t("nav.chat", "Messages")}
                aria-label={t("nav.chat", "Messages")}
              >
                <MessageSquare className="w-4 h-4" />
                {unreadChatCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-gradient-brand text-slate-950 text-[10px] font-bold flex items-center justify-center">
                    {unreadChatCount > 9 ? "9+" : unreadChatCount}
                  </span>
                )}
              </Link>
              <button
                onClick={toggleNotificationsDrawer}
                className="relative p-2 rounded-xl bg-white ring-1 ring-slate-200 hover:ring-slate-300 text-slate-600 hover:text-slate-900 shadow-xs transition"
                title={t("nav.alerts", "Alerts & Notices")}
                aria-label={t("nav.alerts", "Alerts & Notices")}
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>

        <div
          className={
            isChatPage
              ? "w-full max-w-7xl mx-auto flex-1 min-h-0 flex flex-col p-2.5 sm:p-5 lg:px-8 lg:py-6 gap-2.5 sm:gap-4"
              : "max-w-7xl mx-auto p-4 sm:p-6 lg:px-8 lg:py-6 space-y-4"
          }
        >
          {/* Mobile helper bar: site, guide, language */}
          {!isChatPage && (
            <div className="lg:hidden flex items-center justify-between gap-2 bg-white/80 ring-1 ring-slate-200 px-3 py-2 rounded-2xl shadow-xs print:hidden no-print">
              <span className="flex items-center gap-2 min-w-0 text-xs font-semibold text-slate-800">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${activeSiteId ? "bg-emerald-500" : "bg-amber-400"}`}
                />
                <span className="truncate">
                  {sites.find((s) => s.id === activeSiteId)?.name ||
                    (language === "hi" ? "सभी सक्रिय साइट्स" : "All active sites")}
                </span>
              </span>
              <div className="flex items-center gap-2 shrink-0">
                {languageToggle("sm")}
                <InteractiveGuideModal />
              </div>
            </div>
          )}

          <div className={isChatPage ? "print:hidden no-print shrink-0 [&:empty]:hidden" : "print:hidden no-print"}><OfflineBar /></div>
          <div className={isChatPage ? "page-enter flex-1 min-h-0 flex flex-col" : "page-enter"}>
            {children}
          </div>
        </div>
      </main>
      {/* Real-Time Operational Notifications Drawer */}
      {notificationsOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-start justify-end p-4 pt-[calc(4rem+env(safe-area-inset-top,0px))] lg:p-6 lg:pt-16 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] bg-slate-950/40 backdrop-blur-sm overflow-y-auto"
          onClick={() => setNotificationsOpen(false)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-2xl shadow-xl ring-1 ring-slate-200 overflow-hidden max-h-[calc(100dvh-5.5rem-env(safe-area-inset-top,0px))] flex flex-col animate-slide-in-right"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 bg-gradient-chrome text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-amber-400" />
                <span className="text-sm font-bold">{t("nav.alerts", "Alerts & Notices")}</span>
                {unreadCount > 0 && (
                  <span className="text-xs bg-gradient-brand text-slate-950 font-bold px-1.5 py-0.5 rounded-full">
                    {unreadCount}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllAsRead}
                    className="text-[11px] text-amber-400 hover:text-white underline font-semibold transition"
                  >
                    Mark all as read
                  </button>
                )}
                <button
                  onClick={() => setNotificationsOpen(false)}
                  className="text-slate-400 hover:text-white p-1 rounded-lg"
                  aria-label="Close alerts drawer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <PushToggle />

            {/* Optional date filter */}
            <div className="px-3 py-1.5 bg-slate-50 border-y border-slate-200/80 flex items-center justify-between text-xs shrink-0">
              <span className="text-[11px] font-semibold text-slate-600 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>{language === "hi" ? "तारीख से देखें:" : "Filter by date:"}</span>
              </span>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={notificationDateFilter}
                  onChange={(e) => setNotificationDateFilter(e.target.value)}
                  className="text-[11px] px-2 py-0.5 rounded-lg border border-slate-300 bg-white text-slate-800 focus:outline-none focus:ring-1 focus:ring-amber-500 font-sans"
                />
                {notificationDateFilter && (
                  <button
                    type="button"
                    onClick={() => setNotificationDateFilter("")}
                    className="text-[10px] font-bold text-amber-600 hover:text-amber-700 underline"
                  >
                    {language === "hi" ? "सभी तारीखें" : "Show all"}
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 min-h-0 max-h-[60dvh] overflow-y-auto p-2 space-y-3">
              {groupedNotifications.length === 0 ? (
                <div className="text-center py-8 px-4 text-slate-400 text-xs flex flex-col items-center gap-2">
                  <Calendar className="w-8 h-8 text-slate-300" />
                  {notifications.length === 0 ? (
                    <span>{t("nav.noAlerts", "No new alerts. Approvals, low-stock notices, and updates appear here.")}</span>
                  ) : (
                    <>
                      <span>No alerts found for this date.</span>
                      <button
                        type="button"
                        onClick={() => setNotificationDateFilter("")}
                        className="text-xs font-bold text-amber-600 hover:text-amber-700 underline"
                      >
                        Show All Alerts ({notifications.length})
                      </button>
                    </>
                  )}
                </div>
              ) : (
                groupedNotifications.map((group) => (
                  <div key={group.dateKey} className="space-y-1.5">
                    {/* Single heading of the date */}
                    <div className="sticky top-0 z-10 py-1 px-2.5 bg-slate-100/95 backdrop-blur-xs rounded-lg flex items-center justify-between border border-slate-200/80 shadow-2xs">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800">
                        <Calendar className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span>{group.label}</span>
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white text-slate-600 border border-slate-200 shadow-2xs font-mono">
                        {group.items.length} {group.items.length === 1 ? "alert" : "alerts"}
                      </span>
                    </div>

                    {/* All notifications of that date */}
                    <div className="space-y-1.5">
                      {group.items.map((n) => (
                        <div
                          key={n.id}
                          onClick={() => handleOpenNotification(n)}
                          className={`block p-3 rounded-xl transition cursor-pointer group ${
                            n.isRead
                              ? "bg-slate-50/50 opacity-70 hover:opacity-100 hover:bg-slate-50"
                              : "bg-white hover:bg-amber-50/40 ring-1 ring-amber-100/80 shadow-2xs"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                              {!n.isRead && (
                                <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0 animate-pulse" title="Unread" />
                              )}
                              <span
                                className={`text-[10px] font-black px-1.5 py-0.5 rounded uppercase shrink-0 ${
                                  n.type === "CHAT_MESSAGE"
                                    ? "bg-purple-100 text-purple-800 border border-purple-200"
                                    : n.severity === "CRITICAL"
                                    ? "bg-rose-100 text-rose-700 border border-rose-200"
                                    : n.severity === "WARNING"
                                    ? "bg-amber-100 text-amber-800 border border-amber-200"
                                    : "bg-blue-100 text-blue-700 border border-blue-200"
                                }`}
                              >
                                {n.type === "CHAT_MESSAGE" ? "MESSAGE" : n.type.replace(/_/g, " ")}
                              </span>
                              {n.createdAt && (
                                <span
                                  className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded shrink-0 font-mono"
                                  title={formatDateTime(n.createdAt)}
                                >
                                  <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                                  <span>{formatAlertTime(n.createdAt)}</span>
                                </span>
                              )}
                            </div>
                            <span className="text-[10px] text-amber-600 font-semibold group-hover:underline shrink-0 ml-1">
                              View &rarr;
                            </span>
                          </div>
                          <div className={`text-xs mt-1 ${n.isRead ? "font-medium text-slate-700" : "font-bold text-slate-900"}`}>{n.title}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">{n.message}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Supervisor Bottom Dock */}
      <div data-mobile-dock className="lg:hidden fixed bottom-0 left-0 right-0 glass-dark border-t border-white/10 px-2 pt-1 pb-[max(0.375rem,env(safe-area-inset-bottom))] flex items-center justify-around z-30 shadow-2xl print:hidden no-print">
        <Link
          href="/"
          className={`flex flex-col items-center justify-center min-h-[44px] min-w-[48px] py-0.5 gap-0.5 text-[11px] font-medium transition ${
            pathname === "/" ? "text-amber-400 font-bold" : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <LayoutDashboard className="w-5 h-5" />
          <span>{t("nav.home", "Home")}</span>
        </Link>
        <Link
          href="/day-book"
          className={`flex flex-col items-center justify-center min-h-[44px] min-w-[48px] py-0.5 gap-0.5 text-[11px] font-medium transition ${
            pathname.startsWith("/day-book") ? "text-amber-400 font-bold" : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <CalendarDays className="w-5 h-5" />
          <span>{t("nav.dayBook", "Day Book")}</span>
        </Link>

        {/* Center Elevated 1-Tap Quick Action Launcher Button */}
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent("openQuickActionLauncher"))}
          className="flex flex-col items-center -mt-5 relative z-10 focus:outline-none group cursor-pointer"
          title={language === "hi" ? "त्वरित कार्य (Alt + Q)" : "Quick Actions (Alt + Q)"}
        >
          <div className="w-12 h-12 rounded-2xl bg-gradient-brand text-slate-950 flex items-center justify-center shadow-glow ring-4 ring-slate-950/80 group-hover:scale-105 active:scale-95 transition-transform">
            <Zap className="w-6 h-6 fill-slate-950 stroke-slate-950" />
          </div>
          <span className="text-[10px] font-bold text-amber-400 mt-0.5">
            {language === "hi" ? "कार्य" : "Quick"}
          </span>
        </button>

        <Link
          href="/attendance"
          className={`flex flex-col items-center justify-center min-h-[44px] min-w-[48px] py-0.5 gap-0.5 text-[11px] font-medium transition ${
            pathname.startsWith("/attendance") ? "text-amber-400 font-bold" : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <Clock className="w-5 h-5" />
          <span>{t("nav.attendance", "Attendance")}</span>
        </Link>
        <Link
          href="/chat"
          className={`flex flex-col items-center justify-center min-h-[44px] min-w-[48px] py-0.5 gap-0.5 text-[11px] font-medium relative transition ${
            pathname.startsWith("/chat") ? "text-amber-400 font-bold" : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <div className="relative">
            <MessageSquare className="w-5 h-5" />
            {unreadChatCount > 0 && (
              <span className="absolute -top-1 -right-2 px-1 min-w-3.5 h-3.5 rounded-full bg-amber-500 text-slate-950 text-[9px] font-black flex items-center justify-center animate-pulse">
                {unreadChatCount > 9 ? "9+" : unreadChatCount}
              </span>
            )}
          </div>
          <span>{t("nav.chat", "Chat")}</span>
        </Link>
      </div>

      {/* 1-Click Interactive Language Switcher Modal */}
      {langDropdownOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-slate-950/60 backdrop-blur-sm overflow-y-auto animate-fade-in"
          onClick={() => setLangDropdownOpen(false)}
        >
          <div
            className="w-full max-w-xs bg-slate-900 border border-slate-700 text-white rounded-2xl shadow-2xl p-4 space-y-3 max-h-[90dvh] overflow-y-auto animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-amber-400" />
                <span className="text-sm font-bold">{t("nav.switchLanguage", "Switch Language")}</span>
              </div>
              <button
                type="button"
                onClick={() => setLangDropdownOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-400">
              {t("settings.quickSwitcherDesc", "Choose your display language:")}
            </p>
            <div className="space-y-1.5">
              {languages.map((l) => {
                const isSelected = language === l.code;
                return (
                  <button
                    key={l.code}
                    type="button"
                    onClick={() => {
                      setLanguage(l.code);
                      setLangDropdownOpen(false);
                    }}
                    className={`w-full px-3 py-2.5 rounded-xl text-left text-xs font-semibold flex items-center justify-between transition ${
                      isSelected
                        ? "bg-amber-500 text-slate-950 font-bold shadow-sm"
                        : "bg-slate-800/80 text-slate-200 hover:bg-slate-800 hover:text-white"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`w-6 h-6 rounded flex items-center justify-center text-[10px] font-black ${
                          isSelected ? "bg-slate-950 text-amber-400" : "bg-slate-700 text-slate-300"
                        }`}
                      >
                        {l.code.toUpperCase()}
                      </span>
                      <div>
                        <div className="text-xs">{l.nativeName}</div>
                        <div className={`text-[10px] ${isSelected ? "text-slate-900" : "text-slate-400"}`}>
                          {l.name}
                        </div>
                      </div>
                    </div>
                    {isSelected && <Check className="w-4 h-4 text-slate-950" />}
                  </button>
                );
              })}
            </div>
            <div className="pt-2 border-t border-slate-800 text-center">
              <Link
                href="/settings"
                onClick={() => setLangDropdownOpen(false)}
                className="text-[11px] text-amber-400 hover:underline font-medium"
              >
                {t("nav.settings", "Settings")} &rarr;
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Proactive Notification Permission & Auto-Sync Banner */}
      <NotificationBanner />

      {/* Real-Time Operational Alert Toast for Desktop & Mobile */}
      {alertToast && (
        <div className={`fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:bottom-20 right-4 lg:right-5 z-50 max-w-sm w-[calc(100%-2rem)] bg-slate-900 border ${
          alertToast.severity === "CRITICAL"
            ? "border-rose-500/80 shadow-rose-950/40"
            : alertToast.severity === "WARNING"
            ? "border-amber-500/80 shadow-amber-950/40"
            : "border-sky-500/60 shadow-sky-950/40"
        } text-white p-4 rounded-2xl shadow-2xl animate-fade-up`}>
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className={`w-9 h-9 rounded-xl ${
                alertToast.severity === "CRITICAL"
                  ? "bg-rose-500 text-white"
                  : alertToast.severity === "WARNING"
                  ? "bg-amber-500 text-slate-950"
                  : "bg-sky-500 text-slate-950"
              } font-black flex items-center justify-center shrink-0 shadow-sm`}>
                <Bell className="w-5 h-5 animate-pulse" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-white flex items-center justify-between gap-1.5">
                  <span className="truncate">{alertToast.title}</span>
                  {alertToast.createdAt && (
                    <span
                      className="text-[10px] font-normal text-amber-300 ml-auto shrink-0 flex items-center gap-1 bg-slate-800/80 px-1.5 py-0.5 rounded font-mono"
                      title={formatDateTime(alertToast.createdAt)}
                    >
                      <Clock className="w-2.5 h-2.5 text-amber-400" />
                      <span>{formatAlertDate(alertToast.createdAt)}</span>
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-300 mt-1 line-clamp-2 leading-relaxed">
                  {alertToast.message}
                </p>
              </div>
            </div>
            <button
              onClick={() => setAlertToast(null)}
              className="p-1 text-slate-400 hover:text-white rounded transition"
              aria-label="Dismiss alert toast"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="mt-3 flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
            <button
              onClick={() => {
                handleOpenNotification({
                  ...alertToast,
                  href: alertToast.href || "/",
                });
                setAlertToast(null);
              }}
              className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-xs transition flex items-center gap-1 shadow-sm"
            >
              <span>View Details &rarr;</span>
            </button>
          </div>
        </div>
      )}

      {/* Real-Time Floating Chat Message Notification Toast */}
      {chatToast && (
        <div className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:bottom-5 right-4 lg:right-5 z-50 max-w-sm w-[calc(100%-2rem)] bg-gradient-chrome ring-1 ring-amber-500/30 text-white p-4 rounded-2xl shadow-xl animate-fade-up">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-full bg-amber-500 text-slate-950 font-black flex items-center justify-center shrink-0 shadow-sm">
                <MessageSquare className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
                  <span>{t("chat.newMessageFrom", "New message from")}</span>
                  <span className="text-white truncate font-extrabold">{chatToast.senderName}</span>
                </div>
                <p className="text-xs text-slate-300 mt-1 line-clamp-2 leading-relaxed">
                  {chatToast.content}
                </p>
              </div>
            </div>
            <button
              onClick={() => setChatToast(null)}
              className="p-1 text-slate-400 hover:text-white rounded"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="mt-3 flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
            <button
              onClick={() => {
                setChatToast(null);
                router.push("/chat");
              }}
              className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-xs transition flex items-center gap-1 shadow-sm"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Open Chat</span>
            </button>
          </div>
        </div>
      )}

      {/* In-app Confirmation Modal when logging out with unsent offline queue */}
      {logoutConfirmCount !== null && (
        <div
          className="fixed inset-0 z-[105] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 pb-safe overflow-y-auto"
          onClick={() => setLogoutConfirmCount(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Confirm logout"
        >
          <div
            className="w-full max-w-sm bg-slate-900 border border-slate-700 text-white rounded-2xl p-5 shadow-2xl space-y-4 animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-white">Discard unsent updates?</h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              {logoutConfirmCount} saved update{logoutConfirmCount === 1 ? " has" : "s have"} not been sent yet. Logging out will discard {logoutConfirmCount === 1 ? "it" : "them"}.
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setLogoutConfirmCount(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
              >
                Stay Signed In
              </button>
              <button
                type="button"
                onClick={performLogout}
                className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-bold"
              >
                Log Out & Discard
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Global Interactive Quick Action Launcher (Speed Dial FAB & Keyboard Shortcut Alt+Q) */}
      <div className="print:hidden no-print">
        <StickyTableScroller />
        <QuickActionLauncher
          currentUser={user}
          activeSiteId={activeSiteId}
          activeSiteName={sites.find((s) => s.id === activeSiteId)?.name}
        />
      </div>
    </div>
  );
}
