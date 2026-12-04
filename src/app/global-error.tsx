"use client";

import React, { useEffect } from "react";
import { reportClientError } from "@/lib/error-reporter";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    reportClientError({
      message: error.message || "Critical application error",
      name: error.name,
      stack: error.stack,
      digest: error.digest,
      source: "global-error",
    });
  }, [error]);

  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 flex items-center justify-center p-4 font-sans">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-6 shadow-sm text-center space-y-4">
          <h1 className="text-lg font-bold text-slate-900">Application Recovery</h1>
          <p className="text-sm text-slate-600">
            Bothra CMS hit a root rendering error. Reloading or retrying will restore your session safely.
          </p>
          {error.digest && (
            <p className="text-xs font-mono text-slate-400">Reference ID: {error.digest}</p>
          )}
          <div className="flex items-center justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => reset()}
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => {
                if (typeof window !== "undefined") window.location.href = "/";
              }}
              className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
            >
              Reload App
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
