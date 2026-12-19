"use client";

import Shell from "@/components/layout/Shell";
import ApprovalsWidget from "@/components/dashboard/ApprovalsWidget";

export default function ApprovalsPage() {
  return (
    <Shell>
      <div className="mx-auto max-w-6xl space-y-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Approvals</h1>
          <p className="mt-1 text-sm text-slate-600">Review pending requests and track decisions in one place.</p>
        </div>
        <ApprovalsWidget />
      </div>
    </Shell>
  );
}
