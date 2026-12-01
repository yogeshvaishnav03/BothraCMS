"use client";

import React, { useState } from "react";
import { Plus, X, Check, Loader2 } from "lucide-react";
import { useCustomCategories } from "@/hooks/useCustomCategories";

const ADD_CUSTOM_SENTINEL = "__ADD_CUSTOM_CATEGORY__";

interface CategorySelectWithCustomProps {
  value: string;
  onChange: (nextValue: string) => void;
  required?: boolean;
  includeEmptyOption?: boolean;
  emptyOptionLabel?: string;
  className?: string;
  disabled?: boolean;
}

export function CategorySelectWithCustom({
  value,
  onChange,
  required = false,
  includeEmptyOption = false,
  emptyOptionLabel = "-- Select Category --",
  className = "w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-amber-500",
  disabled = false,
}: CategorySelectWithCustomProps) {
  const { categoryGroups, addCustomCategory } = useCustomCategories();
  const [isAdding, setIsAdding] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Ensure an existing custom/legacy value remains selectable even before reload
  const valueExistsInGroups =
    !value ||
    categoryGroups.some((g) => g.options.some((opt) => opt.value === value));

  const handleSaveCustom = async () => {
    const trimmed = newLabel.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const created = await addCustomCategory(trimmed);
      if (created?.value) {
        onChange(created.value);
      }
      setNewLabel("");
      setIsAdding(false);
    } catch (err: any) {
      setErrorMsg(err?.message || "Could not add category");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        <select
          value={value}
          onChange={(e) => {
            if (e.target.value === ADD_CUSTOM_SENTINEL) {
              setIsAdding(true);
              setErrorMsg(null);
            } else {
              onChange(e.target.value);
            }
          }}
          required={required}
          disabled={disabled}
          className={className}
        >
          {includeEmptyOption && <option value="">{emptyOptionLabel}</option>}
          {!valueExistsInGroups && (
            <option value={value}>{value}</option>
          )}
          {categoryGroups.map((group) => (
            <optgroup key={group.group} label={group.group}>
              {group.options.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </optgroup>
          ))}
          <option value={ADD_CUSTOM_SENTINEL}>+ Add Custom Category...</option>
        </select>

        {!isAdding && !disabled && (
          <button
            type="button"
            onClick={() => {
              setIsAdding(true);
              setErrorMsg(null);
            }}
            className="shrink-0 px-2.5 py-2.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold inline-flex items-center gap-1 transition cursor-pointer"
            title="Add a custom category"
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Custom</span>
          </button>
        )}
      </div>

      {isAdding && (
        <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-1.5">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleSaveCustom();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setIsAdding(false);
                  setNewLabel("");
                  setErrorMsg(null);
                }
              }}
              placeholder="e.g. Plywood & Veneer, Waterproofing Tape..."
              maxLength={60}
              disabled={saving}
              autoFocus
              className="flex-1 min-w-0 bg-white border border-amber-300 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            <button
              type="button"
              onClick={() => void handleSaveCustom()}
              disabled={saving || newLabel.trim().length < 2}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-bold transition cursor-pointer shrink-0"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              <span>Add</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsAdding(false);
                setNewLabel("");
                setErrorMsg(null);
              }}
              disabled={saving}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-700 hover:bg-amber-100 transition cursor-pointer shrink-0"
              aria-label="Cancel adding custom category"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {errorMsg && (
            <p className="text-[11px] font-medium text-rose-600">{errorMsg}</p>
          )}
        </div>
      )}
    </div>
  );
}

export default CategorySelectWithCustom;
