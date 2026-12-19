"use client";

import Link from "next/link";
import {
  ArrowRight, BarChart3, Boxes, CheckSquare, ClipboardList, Clock,
  FileText, PackageMinus, PackagePlus, Receipt, Settings, ShieldCheck,
  Users, Wallet,
} from "lucide-react";
import { canUser } from "@/lib/permissions";

interface Props {
  user: { role?: string; permissions?: string[]; extraPermissions?: string[]; name?: string };
  siteName?: string;
  summary?: { projects: number; openTasks: number; sites: number };
  onRequestMaterial: () => void;
  onCreateTask: () => void;
  onShowDetails: () => void;
}

export default function SimpleOperationsDashboard({
  user, siteName, summary, onRequestMaterial, onCreateTask, onShowDetails,
}: Props) {
  const isAdmin = user.role === "SUPER_ADMIN" || user.role === "ORG_ADMIN";
  const canStock = canUser(user, "inventory:read");
  const canFinance = canUser(user, "finance:read");
  const canPayroll = canUser(user, "payroll:read");
  const canAttend = canUser(user, "attendance:read");
  const canTasks = canUser(user, "tasks:write");
  const actions = [
    ...(canAttend ? [{ label: "Attendance", href: "/attendance", icon: Clock }] : []),
    { label: "Daily reports", href: "/day-book", icon: FileText },
    ...(canUser(user, "inventory:receipt") ? [{ label: "Receive material", href: "/materials", icon: PackagePlus }] : []),
    ...(canUser(user, "inventory:issue") ? [{ label: "Issue material", href: "/material-storage", icon: PackageMinus }] : []),
    ...(canFinance ? [{ label: "Bills & payments", href: "/finance", icon: Wallet }] : []),
  ];
  const modules = [
    { label: "Projects & tasks", description: "Sites, progress and work", href: "/projects", icon: CheckSquare },
    ...(canStock ? [{ label: "Materials & stock", description: "Requests, receipts and issues", href: "/materials", icon: Boxes }] : []),
    ...(canFinance ? [{ label: "Finance", description: "Bills, payments and balances", href: "/finance", icon: Receipt }] : []),
    ...(canAttend ? [{ label: "People", description: "Attendance and workforce", href: "/attendance", icon: Users }] : []),
    ...(canPayroll ? [{ label: "Payroll", description: "Wages and payroll records", href: "/payroll", icon: Wallet }] : []),
    ...(canUser(user, "reports:read") ? [{ label: "Reports", description: "Site summaries and analytics", href: "/reports", icon: BarChart3 }] : []),
    ...(isAdmin ? [{ label: "Team & access", description: "Staff and permissions", href: "/team", icon: Settings }] : []),
  ];

  return (
    <section className="space-y-6" aria-label="Simple operations dashboard">
      <div className="rounded-2xl bg-slate-900 p-5 text-white sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-amber-300">Site operations</p>
            <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Today’s workspace</h1>
            <p className="mt-1 text-sm text-slate-300">{siteName || "All available sites"}</p>
          </div>
          <button type="button" onClick={onShowDetails} className="rounded-lg border border-white/30 px-3 py-2 text-sm font-semibold hover:bg-white/10">
            Detailed dashboard
          </button>
        </div>
      </div>

      <div>
        <h2 className="mb-3 text-lg font-bold text-slate-900">At a glance</h2>
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          {[
            { label: "Sites", value: summary?.sites, href: "/projects" },
            { label: "Projects", value: summary?.projects, href: "/projects" },
            { label: "Open tasks", value: summary?.openTasks, href: "/tasks" },
          ].map(({ label, value, href }) => (
            <Link key={label} href={href} className="rounded-xl border border-slate-200 bg-white p-3 hover:border-amber-400 sm:p-4">
              <span className="block text-xl font-bold text-slate-900 sm:text-2xl">{value ?? "—"}</span>
              <span className="block text-xs font-medium text-slate-600 sm:text-sm">{label}</span>
            </Link>
          ))}
        </div>
      </div>

      <div>
        <h2 className="mb-3 text-lg font-bold text-slate-900">Quick actions</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          <button type="button" onClick={onRequestMaterial} className="flex min-h-14 items-center gap-2 rounded-xl bg-amber-400 px-3 py-3 text-left text-sm font-bold text-slate-950 hover:bg-amber-300">
            <PackagePlus className="h-5 w-5 shrink-0" /> Request material
          </button>
          {canTasks && (
            <button type="button" onClick={onCreateTask} className="flex min-h-14 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-3 text-left text-sm font-semibold text-slate-800 hover:bg-slate-50">
              <ClipboardList className="h-5 w-5 shrink-0 text-amber-600" /> Create task
            </button>
          )}
          {actions.map(({ label, href, icon: Icon }) => (
            <Link key={label} href={href} className="flex min-h-14 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50">
              <Icon className="h-5 w-5 shrink-0 text-amber-600" /> {label}
            </Link>
          ))}
          <Link href="/approvals" className="flex min-h-14 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50">
            <ShieldCheck className="h-5 w-5 shrink-0 text-amber-600" /> Approvals
          </Link>
        </div>
      </div>

      <div>
        <h2 className="mb-3 text-lg font-bold text-slate-900">Work areas</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {modules.map(({ label, description, href, icon: Icon }) => (
            <Link key={label} href={href} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 hover:border-amber-400 hover:bg-amber-50/40">
              <span className="rounded-lg bg-amber-50 p-2.5 text-amber-700"><Icon className="h-5 w-5" /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-bold text-slate-900">{label}</span>
                <span className="block text-xs text-slate-600">{description}</span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
            </Link>
          ))}
        </div>
      </div>
      {user.role === "SITE_SUPERVISOR" && !canFinance && (
        <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">
          Your admin can enable finance access in Team &amp; Access.
        </p>
      )}
    </section>
  );
}
