import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

describe("Global Table Horizontal Scroller Guards", () => {
  it("scopes scrollbar-width to browsers without ::-webkit-scrollbar and styles visible 12px table scrollbars in globals.css", () => {
    const css = fs.readFileSync(path.join(__dirname, "../app/globals.css"), "utf8");

    expect(css).toContain("overflow-x: clip;");
    expect(css).toContain("@supports not selector(::-webkit-scrollbar)");
    expect(css).toMatch(/\.overflow-x-auto:has\(table\)::-webkit-scrollbar[\s\S]*height:\s*12px/);
  });

  it("mounts StickyTableScroller in Shell and avoids overflow-hidden clipping inside ExcelTable", () => {
    const shell = fs.readFileSync(path.join(__dirname, "../components/layout/Shell.tsx"), "utf8");
    const excel = fs.readFileSync(path.join(__dirname, "../components/ui/ExcelTable.tsx"), "utf8");
    const scroller = fs.readFileSync(path.join(__dirname, "../components/ui/StickyTableScroller.tsx"), "utf8");
    const detailModal = fs.readFileSync(path.join(__dirname, "../components/dashboard/ApprovalDetailModal.tsx"), "utf8");

    expect(shell).toContain("StickyTableScroller");
    expect(shell).toContain("<StickyTableScroller />");
    expect(excel).toContain("overflow-x-clip");
    expect(scroller).toContain('role="scrollbar"');
    expect(scroller).toContain("handleWheel");
    expect(scroller).toContain('[role="dialog"]');
    expect(detailModal).toContain("overflow-x-auto compact-table");
    expect(detailModal).not.toMatch(/rounded-xl overflow-hidden">\s*<table/);
  });
});
