"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/error-reporter";

/**
 * Attaches global window error & unhandled rejection listeners so runtime
 * client failures outside React render boundaries are captured in logs.
 */
export function ClientErrorTracker() {
  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      reportClientError({
        message: event.message || event.error?.message || "Uncaught window error",
        name: event.error?.name,
        stack: event.error?.stack,
        source: "window-onerror",
      });
    };

    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      const message =
        reason instanceof Error
          ? reason.message
          : typeof reason === "string"
            ? reason
            : "Unhandled promise rejection";
      reportClientError({
        message,
        name: reason instanceof Error ? reason.name : "UnhandledRejection",
        stack: reason instanceof Error ? reason.stack : undefined,
        source: "unhandled-rejection",
      });
    };

    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onUnhandledRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onUnhandledRejection);
    };
  }, []);

  return null;
}
