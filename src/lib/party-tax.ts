export function parsePartyGst(notes: string | null | undefined): {
  gstRate: string;
  cgstRate: string;
  sgstRate: string;
} {
  if (!notes) return { gstRate: "18", cgstRate: "9", sgstRate: "9" };
  try {
    const parsed = JSON.parse(notes);
    if (typeof parsed === "object" && parsed !== null) {
      const g = parsed.gstRate !== undefined ? String(parsed.gstRate) : "18";
      const c = parsed.cgstRate !== undefined ? String(parsed.cgstRate) : String((parseFloat(g) || 0) / 2 || 9);
      const s = parsed.sgstRate !== undefined ? String(parsed.sgstRate) : String((parseFloat(g) || 0) / 2 || 9);
      return { gstRate: g, cgstRate: c, sgstRate: s };
    }
  } catch {
    const gMatch = notes.match(/GST:\s*(\d+(?:\.\d+)?)%/i);
    const cMatch = notes.match(/CGST:\s*(\d+(?:\.\d+)?)%/i);
    const sMatch = notes.match(/SGST:\s*(\d+(?:\.\d+)?)%/i);
    if (gMatch || cMatch || sMatch) {
      const g = gMatch ? gMatch[1] : "18";
      const c = cMatch ? cMatch[1] : String((parseFloat(g) || 0) / 2 || 9);
      const s = sMatch ? sMatch[1] : String((parseFloat(g) || 0) / 2 || 9);
      return { gstRate: g, cgstRate: c, sgstRate: s };
    }
  }
  return { gstRate: "18", cgstRate: "9", sgstRate: "9" };
}

export function parsePartyTax(
  notes: string | null | undefined,
  partyType?: string,
  partyTdsSection?: string | null
): {
  gstRate: string;
  cgstRate: string;
  sgstRate: string;
  tdsRate: string;
  tdsSection: string;
} {
  const gst = parsePartyGst(notes);
  let tdsRate = "1";
  let tdsSection = partyTdsSection || (partyType === "CONTRACTOR" ? "194C" : "NONE");

  if (notes) {
    try {
      const parsed = JSON.parse(notes);
      if (typeof parsed === "object" && parsed !== null) {
        if (parsed.tdsRate !== undefined) tdsRate = String(parsed.tdsRate);
        if (parsed.tdsSection !== undefined) tdsSection = String(parsed.tdsSection);
      }
    } catch {
      const tMatch = notes.match(/TDS:\s*(\d+(?:\.\d+)?)%/i);
      if (tMatch) tdsRate = tMatch[1];
    }
  }

  if (partyTdsSection) {
    tdsSection = partyTdsSection;
  }

  if (!tdsRate || tdsRate === "0") {
    if (tdsSection === "194J_PROF" || tdsSection === "194I_LB") tdsRate = "10";
    else if (tdsSection === "194J_TECH" || tdsSection === "194I_PM") tdsRate = "2";
    else if (tdsSection === "194C") tdsRate = "1";
    else if (tdsSection === "NONE") tdsRate = "0";
  }

  return {
    ...gst,
    tdsRate,
    tdsSection,
  };
}
