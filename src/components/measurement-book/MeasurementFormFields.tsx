"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { formatQuantity } from "@/lib/formatters";
import {
  MEASUREMENT_TYPE_GROUPS,
  MEASUREMENT_UNIT_GROUPS,
  getUnitMetadata,
} from "@/lib/measurement-units";

export interface MeasurementFormValues {
  entryName: string;
  itemDesc: string;
  measurementType: string;
  formula: string;
  unit: string;
  count: number | string;
  length: number | string;
  breadth: number | string;
  depth: number | string;
  deduction: number | string;
  rateRupees: number | string;
  refNumber: string;
  notes: string;
}

const COMMON_UNITS = ["SQFT", "RFT", "CFT", "SQM", "RMT", "CUM", "NOS", "KG"];

const ALL_UNITS = MEASUREMENT_UNIT_GROUPS.flatMap((group) => group.units);

const ALL_TYPES = MEASUREMENT_TYPE_GROUPS.flatMap((group) => group.types);

/** Work laid flat is measured length × width; everything else is length × height. */
const FLAT_TYPES = ["SLAB", "STAIRCASE", "DPC", "FLOORING", "CEILING", "WATERPROOFING", "ROAD_PAVING"];

/** One line on what to type, for work where the right unit is not obvious. */
function getEntryHint(measurementType: string, formula: string, dimUnit: string) {
  if (measurementType === "PLUMBING") {
    return formula === "QUANTITY"
      ? "Type the number of taps, basins or fittings in Quantity."
      : "Pipes: type the total length. Taps, basins and fittings: tap NOS.";
  }
  if (measurementType === "ELECTRICAL") {
    return formula === "QUANTITY"
      ? "Type the number of points, switches or fans in Quantity."
      : "Wiring: type the total length. Points, switches and fans: tap NOS.";
  }
  if (measurementType === "STEEL_REBAR" && formula === "QUANTITY") return "Type the weight in Quantity.";
  if (formula === "VOLUME") {
    return dimUnit === "ft"
      ? "Type each size in feet. 9 inches = 0.75 ft, 6 inches = 0.5 ft."
      : `Type each size in ${dimUnit === "m" ? "metres" : dimUnit}.`;
  }
  return null;
}

export function getMeasurementType(code: string) {
  return ALL_TYPES.find((type) => type.code === code);
}

export const measurementInputClass =
  "w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900";

const labelClass = "block text-xs font-semibold text-slate-700 mb-1";

/** Second side of an area. Older entries may keep it in either column; height wins, as in the service. */
function getAreaSide(values: MeasurementFormValues) {
  return values.depth !== "" ? values.depth : values.breadth;
}

function placeAreaSide(side: number | string, measurementType: string) {
  return FLAT_TYPES.includes(measurementType) ? { breadth: side, depth: "" } : { breadth: "", depth: side };
}

/** Changes the formula and clears the sizes the new formula does not use, so no hidden value is saved. */
function withFormula(values: MeasurementFormValues, formula: string, measurementType = values.measurementType) {
  if (formula === "AREA") return { formula, ...placeAreaSide(getAreaSide(values), measurementType) };
  if (formula === "VOLUME") return { formula };
  return { formula, breadth: "", depth: "" };
}

function withUnit(values: MeasurementFormValues, unit: string, measurementType?: string) {
  // Site dimensions are never in brass, so the brass figure is typed in directly.
  const formula = unit === "BRASS" ? "QUANTITY" : getUnitMetadata(unit).formula;
  return { unit, ...withFormula(values, formula, measurementType) };
}

export default function MeasurementFormFields({
  values,
  onChange,
  grossQuantity,
  netQuantity,
  setUnitFromType = false,
  showExtraFields = false,
  detailsOpen = false,
}: {
  values: MeasurementFormValues;
  onChange: (patch: Partial<MeasurementFormValues>) => void;
  grossQuantity: number;
  netQuantity: number;
  /** Choosing a type of work also picks its usual unit and formula. */
  setUnitFromType?: boolean;
  /** Reference number and notes, which can only be set while adding. */
  showExtraFields?: boolean;
  detailsOpen?: boolean;
}) {
  const [showDetails, setShowDetails] = useState(detailsOpen);
  const unitMeta = getUnitMetadata(values.unit);
  const unitCode = values.unit.toUpperCase();
  const isCommonUnit = COMMON_UNITS.includes(unitCode);
  const isKnownUnit = ALL_UNITS.some((unit) => unit.code === unitCode);
  const { formula } = values;
  const entryHint = getEntryHint(values.measurementType, formula, unitMeta.dimUnit);
  const deduction = Number(values.deduction) || 0;
  const hasLength = Number(values.length) > 0;

  const sides: { key: string; label: string; value: number | string; set: (value: string) => void }[] = [];
  if (formula === "AREA") {
    sides.push({
      key: "side",
      label: FLAT_TYPES.includes(values.measurementType) ? "Width" : "Height / Width",
      value: getAreaSide(values),
      set: (value) => onChange(placeAreaSide(value, values.measurementType)),
    });
  } else if (formula === "VOLUME") {
    sides.push(
      { key: "breadth", label: "Width", value: values.breadth, set: (value) => onChange({ breadth: value }) },
      { key: "depth", label: "Height / Depth", value: values.depth, set: (value) => onChange({ depth: value }) }
    );
  }

  const factors = [Number(values.count) || 1, values.length, ...sides.map((side) => side.value)].filter(
    (factor) => factor !== ""
  );

  const handleTypeChange = (measurementType: string) => {
    const type = getMeasurementType(measurementType);
    if (setUnitFromType && type) {
      onChange({ measurementType, ...withUnit(values, type.defaultUnit, measurementType) });
    } else if (formula === "AREA") {
      onChange({ measurementType, ...placeAreaSide(getAreaSide(values), measurementType) });
    } else {
      onChange({ measurementType });
    }
  };

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor="mb-type" className={labelClass}>Type of work</label>
          <select
            id="mb-type"
            value={values.measurementType}
            onChange={(e) => handleTypeChange(e.target.value)}
            className={measurementInputClass}
          >
            {!getMeasurementType(values.measurementType) && (
              <option value={values.measurementType}>{values.measurementType.replace(/_/g, " ")}</option>
            )}
            {MEASUREMENT_TYPE_GROUPS.map((group) => (
              <optgroup key={group.category} label={group.category}>
                {group.types.map((type) => (
                  <option key={type.code} value={type.code}>
                    {type.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="mb-name" className={labelClass}>Name</label>
          <input
            id="mb-name"
            type="text"
            required
            placeholder="e.g. Wall 1, Beam B1"
            value={values.entryName}
            onChange={(e) => onChange({ entryName: e.target.value })}
            className={measurementInputClass}
          />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="mb-description" className={labelClass}>
            Work description <span className="font-normal text-slate-500">(optional)</span>
          </label>
          <input
            id="mb-description"
            type="text"
            minLength={2}
            placeholder={getMeasurementType(values.measurementType)?.label}
            value={values.itemDesc}
            onChange={(e) => onChange({ itemDesc: e.target.value })}
            className={measurementInputClass}
          />
        </div>
      </div>

      <div className="p-3 sm:p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
        <div>
          <div className={labelClass}>Unit</div>
          <div className="flex flex-wrap items-center gap-1.5">
            {COMMON_UNITS.map((code) => (
              <button
                key={code}
                type="button"
                aria-pressed={unitCode === code}
                title={getUnitMetadata(code).name}
                onClick={() => onChange(withUnit(values, code))}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                  unitCode === code
                    ? "bg-slate-900 text-white border-slate-900"
                    : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
                }`}
              >
                {code}
              </button>
            ))}
            <select
              aria-label="Other unit"
              value={isCommonUnit ? "" : unitCode}
              onChange={(e) => e.target.value && onChange(withUnit(values, e.target.value))}
              className={`w-28 px-2 py-1.5 rounded-lg text-xs font-semibold border ${
                isCommonUnit ? "bg-white text-slate-700 border-slate-300" : "bg-slate-900 text-white border-slate-900"
              }`}
            >
              <option value="">Other unit</option>
              {!isKnownUnit && <option value={unitCode}>{unitCode}</option>}
              {ALL_UNITS.filter((unit) => !COMMON_UNITS.includes(unit.code)).map((unit) => (
                <option key={unit.code} value={unit.code}>
                  {unit.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {entryHint && <p className="text-xs text-slate-600">{entryHint}</p>}

        <div className="grid grid-cols-2 sm:flex items-end gap-3">
          <div className="sm:flex-1">
            <label htmlFor="mb-count" className={labelClass}>How many</label>
            <input
              id="mb-count"
              type="number"
              inputMode="numeric"
              min="1"
              step="1"
              value={values.count}
              onChange={(e) => onChange({ count: e.target.value })}
              className={measurementInputClass}
            />
          </div>
          <div className="sm:flex-1">
            <label htmlFor="mb-length" className={labelClass}>
              {formula === "QUANTITY" ? "Quantity" : "Length"} ({unitMeta.dimUnit}){" "}
              <span className="text-rose-600">*</span>
            </label>
            <input
              id="mb-length"
              type="number"
              inputMode="decimal"
              required
              min="0.001"
              step="0.001"
              value={values.length}
              onChange={(e) => onChange({ length: e.target.value })}
              className={measurementInputClass}
            />
          </div>
          {sides.map((side) => (
            <div key={side.key} className="sm:flex-1">
              <label htmlFor={`mb-${side.key}`} className={labelClass}>
                {side.label} ({unitMeta.dimUnit})
              </label>
              <input
                id={`mb-${side.key}`}
                type="number"
                inputMode="decimal"
                min="0.001"
                step="0.001"
                value={side.value}
                onChange={(e) => side.set(e.target.value)}
                className={measurementInputClass}
              />
            </div>
          ))}
          <div className="sm:flex-1">
            <label htmlFor="mb-deduction" className={labelClass}>Less openings ({unitCode})</label>
            <input
              id="mb-deduction"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.001"
              placeholder="0"
              value={Number(values.deduction) === 0 ? "" : values.deduction}
              onChange={(e) => onChange({ deduction: e.target.value })}
              className={measurementInputClass}
            />
          </div>
        </div>

        <p className="text-sm text-slate-600 tabular-nums" aria-live="polite">
          {hasLength ? (
            <>
              {factors.join(" × ")}
              {deduction > 0 && ` = ${formatQuantity(grossQuantity)} − ${formatQuantity(deduction)}`} ={" "}
              <strong className="text-slate-900">
                {formatQuantity(netQuantity)} {unitCode}
              </strong>
            </>
          ) : (
            `Enter the ${formula === "QUANTITY" ? "quantity" : "length"} and the total is worked out for you.`
          )}
        </p>
      </div>

      <div className="sm:w-1/2 sm:pr-1.5">
        <label htmlFor="mb-rate" className={labelClass}>
          Rate (₹ per {unitCode}) <span className="text-rose-600">*</span>
        </label>
        <input
          id="mb-rate"
          type="number"
          inputMode="decimal"
          required
          min="0.01"
          step="0.01"
          placeholder="0.00"
          value={values.rateRupees}
          onChange={(e) => onChange({ rateRupees: e.target.value })}
          className={measurementInputClass}
        />
      </div>

      <div className="border-t border-slate-200 pt-3">
        <button
          type="button"
          aria-expanded={showDetails}
          onClick={() => setShowDetails((prev) => !prev)}
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-slate-950"
        >
          {showDetails ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          {showExtraFields ? "More details (reference, notes, calculation)" : "Change how it is calculated"}
        </button>
        {showDetails && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
            <div>
              <label htmlFor="mb-formula" className={labelClass}>How it is calculated</label>
              <select
                id="mb-formula"
                value={formula}
                onChange={(e) => onChange(withFormula(values, e.target.value))}
                className={measurementInputClass}
              >
                <option value="AREA">Area: length × height or width</option>
                <option value="VOLUME">Volume: length × width × height</option>
                <option value="LENGTH">Length only</option>
                <option value="QUANTITY">Quantity only</option>
              </select>
            </div>
            {showExtraFields && (
              <>
                <div>
                  <label htmlFor="mb-reference" className={labelClass}>Reference number</label>
                  <input
                    id="mb-reference"
                    type="text"
                    placeholder="e.g. MB-04-W1"
                    value={values.refNumber}
                    onChange={(e) => onChange({ refNumber: e.target.value })}
                    className={measurementInputClass}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="mb-notes" className={labelClass}>Notes</label>
                  <textarea
                    id="mb-notes"
                    rows={2}
                    placeholder="e.g. 1st floor, outside wall"
                    value={values.notes}
                    onChange={(e) => onChange({ notes: e.target.value })}
                    className={`${measurementInputClass} resize-none`}
                  />
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </>
  );
}
