import { prisma } from "@/lib/db";
import { contractorPan, fyStartOf, partySection, paymentSection, sectionsOf, tdsDueDate, TDS_ACTS, TDS_SECTIONS, workTds, type TdsAct, type TdsMode, type TdsResult } from "@/lib/contractor-tds";
import { istDateKey, istDayBounds } from "@/lib/ist-date";
import { fyMonths } from "@/lib/income-tax";
import { challanProblems, returnDueDate, tdsChallans } from "@/services/tds-challans";
import { assertPermission, Permission, Role } from "@/lib/permissions";
import { roundPaise } from "@/lib/financial-math";
import { companyProfile, gstStateCode } from "@/lib/company";

export interface BillLineInput {
  description: string;
  materialId?: string;
  quantity?: number;
  unitRate?: number; // paise
  lineTotal: number; // paise, before GST
  gstRate?: number | null; // % for this line, when it differs from the bill's rate
}

export interface UpdateBillInput {
  organizationId: string;
  billId: string;
  partyId?: string;
  projectId?: string | null;
  billNumber?: string;
  billDate?: Date;
  dueDate?: Date | null;
  totalAmount?: number; // paise
  lines?: BillLineInput[];
  notes?: string | null;
  costHead?: string | null;
  gst?: { rate?: number | null; interState?: boolean | null; itcEligible?: boolean; reverseCharge?: boolean } | null;
  reason: string;
  userId: string;
  role: Role;
  permissions?: Permission[];
}

export interface UpdatePaymentInput {
  organizationId: string;
  paymentId: string;
  partyId?: string | null;
  projectId?: string | null;
  recipientType?: string | null;
  recipientName?: string | null;
  payingAccount?: string | null;
  paymentDate?: Date;
  amount?: number; // paise
  currency?: string;
  method?: string;
  referenceNumber?: string;
  costHead?: string | null;
  notes?: string | null;
  approvalQuery?: string | null;
  reason: string;
  userId: string;
  role: Role;
  permissions?: Permission[];
}

export interface CreateBillInput {
  organizationId: string;
  partyId: string;
  projectId?: string;
  billNumber: string;
  billDate: Date;
  dueDate?: Date;
  lines: BillLineInput[];
  notes?: string;
  costHead?: string | null;
  status?: string;
  totalAmount?: number;
  /**
   * GST on top of the lines. Supplier in another state → IGST, else CGST + SGST.
   * `rate` applies to lines without their own rate. Under reverse charge the
   * supplier is paid the lines only and we pay the GST to the government.
   */
  gst?: { rate?: number | null; interState?: boolean | null; itcEligible?: boolean; reverseCharge?: boolean } | null;
  userId: string;
  role: Role;
  permissions?: Permission[];
}

export interface GenerateBillFromChallanInput {
  organizationId: string;
  billId: string;
  billNumber?: string;
  billDate?: Date;
  dueDate?: Date;
  costHead?: string | null;
  notes?: string;
  totalAmount?: number;
  gst?: {
    rate?: number | null;
    interState?: boolean | null;
    itcEligible?: boolean;
    reverseCharge?: boolean;
  } | null;
  lines: Array<{
    description: string;
    materialId?: string | null;
    quantity: number;
    unitRate: number; // in paise
    lineTotal: number; // in paise
    gstRate?: number | null;
  }>;
  userId: string;
  role: Role;
  permissions?: Permission[];
}

export const BILL_GST_RATES = [0, 5, 12, 18, 28];

/**
 * Splits GST on a bill. When interState is not given it is worked out from
 * the first two digits of the supplier's and the company's GSTIN.
 */
export function billGst(taxable: number, rate: number, interState: boolean) {
  const tax = roundPaise((taxable * rate) / 100);
  if (interState) return { cgst: 0, sgst: 0, igst: tax, tax };
  const cgst = Math.floor(tax / 2);
  return { cgst, sgst: tax - cgst, igst: 0, tax };
}

export interface PaymentAllocationInput {
  billId: string;
  amount: number; // paise
}

export interface RecordPaymentInput {
  organizationId: string;
  partyId?: string;
  recipientType?: string; // VENDOR, CONTRACTOR, EMPLOYEE
  recipientName?: string;
  payingAccount?: string; // Source bank/cash account
  approvalQuery?: string; // Reason or query submitted for Super Admin approval
  projectId?: string;
  paymentDate: Date;
  amount: number; // paise
  currency?: string;
  method: string; // BANK_TRANSFER, UPI, CASH, CHEQUE, NEFT_RTGS
  referenceNumber: string;
  idempotencyKey: string;
  allocations?: PaymentAllocationInput[];
  notes?: string;
  costHead?: string | null;
  userId: string;
  role: Role;
  permissions?: Permission[];
  autoApprove?: boolean;
  status?: string;
  /** TDS on a contractor payment: worked out (AUTO, the default), none with a reason, or typed in. */
  tds?: { mode: TdsMode; amount?: number; reason?: string | null } | null;
}

export interface ReversePaymentInput {
  organizationId: string;
  paymentId: string;
  reason: string;
  userId: string;
  role: Role;
  permissions?: Permission[];
}

const TDS_PARTY = "Income Tax Department (TDS)";
const OLD_TDS_PARTY = "Income Tax Department (TDS on contractors)"; // name used before 194J and 194I
const ACT_TEXT: Record<TdsAct, string> = {
  "194C": "TDS on contractor payments (section 194C)",
  "194J": "TDS on professional and technical fees (section 194J)",
  "194I": "TDS on rent (section 194I)",
  "194Q": "TDS on purchase of goods (section 194Q)",
};

/**
 * Keeps each month's "TDS owed" bills (one per section: 194C, 194J, 194I, 194Q)
 * equal to the TDS held back from posted payments that month, so it shows
 * as owed in Finance until it is deposited.
 */
export async function syncTdsBills(tx: any, organizationId: string, month: string, userId: string) {
  const { start } = istDayBounds(`${month}-01`);
  const [y, m] = month.split("-").map(Number);
  const end = istDayBounds(new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)).end;
  let party = await tx.party.findFirst({ where: { organizationId, name: { in: [TDS_PARTY, OLD_TDS_PARTY] } } });
  for (const act of TDS_ACTS) {
    const held = await tx.payment.aggregate({
      where: { organizationId, status: "POSTED", reversedAt: null, tdsAmount: { gt: 0 }, tdsSection: { in: sectionsOf(act) }, paymentDate: { gte: start, lte: end } },
      _sum: { tdsAmount: true },
    });
    const total = Math.round(held._sum.tdsAmount || 0);
    const billNumber = `TDS${act}-${month}`;
    const bill = party ? await tx.bill.findFirst({ where: { organizationId, partyId: party.id, billNumber }, include: { allocations: { where: { reversedAt: null } } } }) : null;
    const what = `${ACT_TEXT[act]}, ${month}`;
    if (bill) {
      const paid = bill.allocations.reduce((s: number, a: any) => s + a.amount, 0);
      // Never below what has already been deposited against it.
      const amount = Math.max(total, paid);
      if (amount === bill.totalAmount && (amount > 0) === (bill.status === "POSTED")) continue;
      await tx.billLine.deleteMany({ where: { billId: bill.id } });
      await tx.bill.update({
        where: { id: bill.id },
        data: { totalAmount: amount, status: amount > 0 ? "POSTED" : "VOIDED", lines: { create: [{ description: what, lineTotal: amount }] } },
      });
      continue;
    }
    if (total <= 0) continue;
    if (!party) party = await tx.party.create({ data: { organizationId, partyType: "OTHER", name: TDS_PARTY } });
    await tx.bill.create({
      data: {
        organizationId,
        partyId: party.id,
        billNumber,
        billDate: end,
        dueDate: new Date(`${tdsDueDate(month)}T12:00:00+05:30`),
        totalAmount: total,
        costHead: "OTHER",
        statutory: `TDS_${act}`,
        status: "POSTED",
        notes: `${what}. Kept up to date from the payments.`,
        createdBy: userId,
        lines: { create: [{ description: what, lineTotal: total }] },
      },
    });
  }
}

/** @deprecated the name from Phase 10; keeps every section's bill now. */
export const syncContractorTdsBill = syncTdsBills;

export class FinanceService {
  /**
   * The quarterly TDS return on payments other than salary (Form 26Q):
   * contractors (194C), professional and technical fees (194J) and rent
   * (194I). A challan a month for each section with TDS, and one row for
   * each payment with TDS held back (or none, with the reason), laid out for
   * the NSDL return utility.
   */
  static async contractorTdsReturn(organizationId: string, fy: string, quarter: 1 | 2 | 3 | 4) {
    const months = fyMonths(fy).slice((quarter - 1) * 3, quarter * 3);
    const { start } = istDayBounds(`${months[0]}-01`);
    const [ly, lm] = months[2].split("-").map(Number);
    const end = istDayBounds(new Date(Date.UTC(ly, lm, 0)).toISOString().slice(0, 10)).end;
    const [company, payments] = await Promise.all([
      companyProfile(organizationId),
      prisma.payment.findMany({
        where: { organizationId, status: "POSTED", reversedAt: null, tdsSection: { in: [...Object.keys(TDS_SECTIONS), "NONE"] }, paymentDate: { gte: start, lte: end } },
        include: { party: { select: { id: true, name: true, panNumber: true, taxIdentifier: true, partyType: true, tdsSection: true } } },
        orderBy: { paymentDate: "asc" },
      }),
    ]);
    const deductees = payments.map((p) => {
      const pan = p.party ? contractorPan(p.party) : null;
      const date = istDateKey(p.paymentDate);
      // A payment let off TDS is reported under the party's own section.
      const sec = paymentSection(p.tdsSection) || (p.party ? partySection(p.party, company) : null) || TDS_SECTIONS["194C"];
      return {
        paymentId: p.id,
        month: date.slice(0, 7),
        partyId: p.party?.id || null,
        name: p.party?.name || p.recipientName || "",
        pan,
        section: sec.act,
        sectionCode: sec.code,
        sectionLabel: sec.label,
        paidOn: date,
        amountPaid: Math.round(p.tdsBase + p.tdsCatchUp),
        rate: p.tdsRate,
        tds: p.tdsAmount,
        deductedOn: p.tdsAmount > 0 ? date : null,
        // Remark codes the return uses: C higher rate (no PAN), A lower deduction (certificate),
        // T transporter (194C), Y below the limit.
        remark: p.tdsSection === "NONE" ? (sec.act === "194C" ? "T" : "Y") : !pan ? "C" : p.tdsNote && /typed|197|certificate/i.test(p.tdsNote) ? "A" : "",
        note: p.tdsNote,
        reference: p.referenceNumber,
      };
    });
    // A challan table for every section with TDS this quarter (contractors at least).
    const acts = TDS_ACTS.filter((act) => act === "194C" || deductees.some((d) => d.section === act));
    const challans = [];
    for (const act of acts) {
      const mine = deductees.filter((d) => d.section === act);
      const tdsOf = (m: string) => mine.filter((d) => d.month === m).reduce((s, d) => s + d.tds, 0);
      const firstOf = (m: string) => mine.find((d) => d.month === m && d.tds > 0)?.paidOn || `${m}-01`;
      const rows = await tdsChallans({ organizationId, months, billNumber: (m) => `TDS${act}-${m}`, tdsOf, deductedOn: firstOf });
      challans.push(...rows.map((r) => ({ ...r, section: act })));
    }
    const problems: string[] = [];
    if (!company.tan) problems.push("Add the company TAN in Settings. The return cannot be filed without it.");
    const noPan = Array.from(new Set(deductees.filter((d) => !d.pan).map((d) => d.name)));
    if (noPan.length) problems.push(`No PAN for ${noPan.join(", ")}. Add it on the Vendors & Contractors page; until then TDS is 20% (5% for 194Q).`);
    problems.push(...challanProblems(acts.length > 1 ? challans : challans.map(({ section: _s, ...c }) => c), "Nothing recorded"));
    return {
      fy,
      quarter,
      months,
      filingDue: returnDueDate(fy, quarter),
      company: { name: company.name, tan: company.tan, gstin: company.gstin },
      sections: acts,
      challans,
      deductees,
      totals: {
        paid: deductees.reduce((s, d) => s + d.amountPaid, 0),
        tds: deductees.reduce((s, d) => s + d.tds, 0),
        deposited: challans.reduce((s, c) => s + c.deposited, 0),
      },
      problems,
    };
  }

  /**
   * TDS to hold back on a payment: 194C for contractors, or the section set
   * on the party (194J fees, 194I rent). Null when the party's payments are
   * not taxed (suppliers of goods).
   */
  static async paymentTds(input: {
    organizationId: string;
    partyId?: string | null;
    amount: number;
    paymentDate: Date;
    allocations?: PaymentAllocationInput[];
    tds?: RecordPaymentInput["tds"];
    excludePaymentId?: string;
  }): Promise<(TdsResult & { pan: string | null; sectionKey: string; label: string }) | null> {
    if (!input.partyId) return null;
    const party = await prisma.party.findFirst({ where: { id: input.partyId, organizationId: input.organizationId } });
    const section = party ? partySection(party, await companyProfile(input.organizationId)) : null;
    if (!party || !section) return null;
    // The part of the payment that is GST is not taxed.
    let base = input.amount;
    const allocs = input.allocations || [];
    if (allocs.length) {
      const bills = await prisma.bill.findMany({
        where: { id: { in: allocs.map((a) => a.billId) }, organizationId: input.organizationId },
        select: { id: true, totalAmount: true, taxableAmount: true, reverseCharge: true },
      });
      const byId = new Map(bills.map((b) => [b.id, b]));
      const allocated = allocs.reduce((s, a) => s + a.amount, 0);
      base = Math.max(0, input.amount - allocated);
      for (const a of allocs) {
        const b = byId.get(a.billId);
        const share = b && b.taxableAmount != null && b.totalAmount > 0 && !b.reverseCharge ? b.taxableAmount / b.totalAmount : 1;
        base += a.amount * share;
      }
    }
    // The limit counts the financial year's payments, or the month's for rent.
    const day = istDateKey(input.paymentDate);
    const from = section.period === "MONTH" ? `${day.slice(0, 7)}-01` : fyStartOf(day);
    const earlier = await prisma.payment.findMany({
      where: {
        organizationId: input.organizationId,
        partyId: party.id,
        status: { in: ["POSTED", "PENDING_APPROVAL"] },
        reversedAt: null,
        paymentDate: { gte: istDayBounds(from).start, lte: istDayBounds(day).end },
        ...(input.excludePaymentId ? { id: { not: input.excludePaymentId } } : {}),
      },
      select: { amount: true, tdsBase: true, tdsSection: true, tdsCatchUp: true },
    });
    const own = (p: { amount: number; tdsBase: number }) => (p.tdsBase > 0 ? p.tdsBase : p.amount);
    const periodBase = earlier.reduce((s, p) => s + own(p), 0);
    const untaxed = earlier.filter((p) => !p.tdsSection).reduce((s, p) => s + own(p), 0);
    const caughtUp = earlier.reduce((s, p) => s + p.tdsCatchUp, 0);
    const pan = contractorPan(party);
    const result = workTds({
      section,
      pan,
      base,
      before: { base: periodBase, untaxedBase: Math.max(0, untaxed - caughtUp) },
      mode: input.tds?.mode,
      manualAmount: input.tds?.amount,
      reason: input.tds?.reason,
    });
    if (result.amount > input.amount) throw new Error("TDS cannot be more than the payment.");
    return { ...result, pan, sectionKey: section.key, label: section.label };
  }

  /** @deprecated Phase 10 name; every section now. */
  static contractorTds(input: Parameters<typeof FinanceService.paymentTds>[0]) {
    return FinanceService.paymentTds(input);
  }

  /**
   * Create a posted Bill with lines
   */
  static async createBill(input: CreateBillInput) {
    assertPermission({ role: input.role, permissions: input.permissions }, "finance:write");

    if (!input.lines || input.lines.length === 0) {
      throw new Error("Bill must contain at least one line item");
    }

    const party = await prisma.party.findFirst({
      where: { id: input.partyId, organizationId: input.organizationId },
    });
    if (!party) {
      throw new Error("NotFound: Vendor/Contractor not found");
    }

    if (input.projectId) {
      const project = await prisma.project.findFirst({
        where: { id: input.projectId, organizationId: input.organizationId },
      });
      if (!project) {
        throw new Error("NotFound: Project not found or outside organization scope");
      }
    }

    // Verify materials belong to organization
    for (const line of input.lines) {
      if (line.materialId) {
        const material = await prisma.material.findFirst({
          where: { id: line.materialId, organizationId: input.organizationId },
        });
        if (!material) {
          throw new Error(`NotFound: Material ${line.materialId} not found or outside organization scope`);
        }
      }
    }

    // Check duplicate bill number for party
    const existingBill = await prisma.bill.findUnique({
      where: {
        organizationId_partyId_billNumber: {
          organizationId: input.organizationId,
          partyId: input.partyId,
          billNumber: input.billNumber,
        },
      },
    });
    if (existingBill) {
      throw new Error(`Bill #${input.billNumber} already exists for this vendor`);
    }

    const linesTotal = roundPaise(input.lines.reduce((sum: number, line: any) => sum + (line.lineTotal || 0), 0));
    let gstFields: Record<string, unknown> = {};
    let calculatedTotal = linesTotal > 0 ? linesTotal : (input.totalAmount ? roundPaise(input.totalAmount) : 0);
    let lineTax: { gstRate: number | null; taxAmount: number }[] = input.lines.map(() => ({ gstRate: null, taxAmount: 0 }));
    if (input.gst) {
      const rates = input.lines.map((l) => l.gstRate ?? input.gst!.rate ?? null);
      if (rates.some((r) => r === null)) throw new Error("Give a GST rate for the bill or for every line");
      if (rates.some((r) => !BILL_GST_RATES.includes(r as number))) throw new Error("GST rate must be 0, 5, 12, 18 or 28%");
      let interState = input.gst.interState;
      if (interState === undefined || interState === null) {
        const ours = gstStateCode((await companyProfile(input.organizationId)).gstin);
        const theirs = gstStateCode(party.taxIdentifier);
        interState = !!ours && !!theirs && ours !== theirs;
      }
      // Tax is worked out line by line, so a bill can mix 5% sand with 18% steel.
      const split = { cgst: 0, sgst: 0, igst: 0, tax: 0 };
      lineTax = input.lines.map((l, i) => {
        const t = billGst(l.lineTotal || 0, rates[i] as number, interState as boolean);
        split.cgst += t.cgst;
        split.sgst += t.sgst;
        split.igst += t.igst;
        split.tax += t.tax;
        return { gstRate: rates[i], taxAmount: t.tax };
      });
      const reverseCharge = !!input.gst.reverseCharge;
      calculatedTotal = reverseCharge ? linesTotal : roundPaise(linesTotal + split.tax);
      gstFields = {
        gstRate: Math.max(...(rates as number[])),
        taxableAmount: linesTotal,
        cgst: split.cgst,
        sgst: split.sgst,
        igst: split.igst,
        itcEligible: input.gst.itcEligible ?? true,
        reverseCharge,
      };
    }

    return await prisma.$transaction(async (tx: any) => {
      const bill = await tx.bill.create({
        data: {
          organizationId: input.organizationId,
          partyId: input.partyId,
          projectId: input.projectId ?? null,
          billNumber: input.billNumber,
          billDate: input.billDate,
          dueDate: input.dueDate ?? null,
          totalAmount: calculatedTotal,
          ...gstFields,
          costHead: input.costHead ?? null,
          status: input.status || "POSTED",
          notes: input.notes ?? null,
          createdBy: input.userId,
          lines: {
            create: input.lines.map((l, i) => ({
              description: l.description,
              materialId: l.materialId ?? null,
              quantity: l.quantity ?? null,
              unitRate: l.unitRate ?? null,
              lineTotal: l.lineTotal > 0 ? l.lineTotal : (input.lines.length === 1 && input.totalAmount ? roundPaise(input.totalAmount) : l.lineTotal),
              ...lineTax[i],
            })),
          },
        },
        include: { lines: true, party: true },
      });

      await tx.auditEvent.create({
        data: {
          organizationId: input.organizationId,
          actorUserId: input.userId,
          action: input.status === "CHALLAN" ? "DELIVERY_CHALLAN_CREATED" : "BILL_CREATED",
          entityType: "BILL",
          entityId: bill.id,
          afterJson: JSON.stringify({
            billNumber: bill.billNumber,
            totalAmount: bill.totalAmount,
            gstRate: bill.gstRate,
            partyId: bill.partyId,
            status: bill.status,
          }),
        },
      });

      return bill;
    });
  }

  /**
   * Convert an existing Delivery Challan record into an official posted Bill by setting rates & taxes.
   */
  static async generateBillFromChallan(input: GenerateBillFromChallanInput) {
    assertPermission({ role: input.role, permissions: input.permissions }, "finance:write");

    if (!input.lines || input.lines.length === 0) {
      throw new Error("Bill must contain at least one line item");
    }

    const existingBill = await prisma.bill.findFirst({
      where: { id: input.billId, organizationId: input.organizationId },
      include: {
        party: true,
        lines: true,
      },
    });

    if (!existingBill) {
      throw new Error("NotFound: Challan not found or outside organization scope");
    }

    if (existingBill.status !== "CHALLAN") {
      throw new Error(`This record is already an active bill (status: ${existingBill.status})`);
    }

    // Check duplicate bill number for party if changed
    const targetBillNumber = input.billNumber ? input.billNumber.trim() : existingBill.billNumber;
    if (targetBillNumber !== existingBill.billNumber) {
      const existingWithSameNumber = await prisma.bill.findUnique({
        where: {
          organizationId_partyId_billNumber: {
            organizationId: input.organizationId,
            partyId: existingBill.partyId,
            billNumber: targetBillNumber,
          },
        },
      });
      if (existingWithSameNumber) {
        throw new Error(`Bill #${targetBillNumber} already exists for this vendor`);
      }
    }

    // Verify materials belong to organization
    for (const line of input.lines) {
      if (line.materialId) {
        const material = await prisma.material.findFirst({
          where: { id: line.materialId, organizationId: input.organizationId },
        });
        if (!material) {
          throw new Error(`NotFound: Material ${line.materialId} not found or outside organization scope`);
        }
      }
    }

    const linesTotal = roundPaise(input.lines.reduce((sum: number, line: any) => sum + (line.lineTotal || 0), 0));
    let gstFields: Record<string, unknown> = {};
    let calculatedTotal = linesTotal > 0 ? linesTotal : (input.totalAmount ? roundPaise(input.totalAmount) : 0);
    let lineTax: { gstRate: number | null; taxAmount: number }[] = input.lines.map(() => ({ gstRate: null, taxAmount: 0 }));

    if (input.gst) {
      const rates = input.lines.map((l) => l.gstRate ?? input.gst!.rate ?? null);
      if (rates.some((r) => r === null)) throw new Error("Give a GST rate for the bill or for every line");
      if (rates.some((r) => !BILL_GST_RATES.includes(r as number))) throw new Error("GST rate must be 0, 5, 12, 18 or 28%");
      let interState = input.gst.interState;
      if (interState === undefined || interState === null) {
        const ours = gstStateCode((await companyProfile(input.organizationId)).gstin);
        const theirs = gstStateCode(existingBill.party.taxIdentifier);
        interState = !!ours && !!theirs && ours !== theirs;
      }
      const split = { cgst: 0, sgst: 0, igst: 0, tax: 0 };
      lineTax = input.lines.map((l, i) => {
        const t = billGst(l.lineTotal || 0, rates[i] as number, interState as boolean);
        split.cgst += t.cgst;
        split.sgst += t.sgst;
        split.igst += t.igst;
        split.tax += t.tax;
        return { gstRate: rates[i], taxAmount: t.tax };
      });
      const reverseCharge = !!input.gst.reverseCharge;
      calculatedTotal = reverseCharge ? linesTotal : roundPaise(linesTotal + split.tax);
      gstFields = {
        gstRate: Math.max(...(rates as number[])),
        taxableAmount: linesTotal,
        cgst: split.cgst,
        sgst: split.sgst,
        igst: split.igst,
        itcEligible: input.gst.itcEligible ?? true,
        reverseCharge,
      };
    }

    return await prisma.$transaction(async (tx: any) => {
      await tx.billLine.deleteMany({ where: { billId: existingBill.id } });

      const conversionStamp = `[Converted from Challan #${existingBill.billNumber} on ${new Date().toLocaleDateString("en-IN")}]`;
      const combinedNotes = [existingBill.notes, input.notes, conversionStamp].filter(Boolean).join(" ");

      const updatedBill = await tx.bill.update({
        where: { id: existingBill.id },
        data: {
          billNumber: targetBillNumber,
          billDate: input.billDate || existingBill.billDate,
          dueDate: input.dueDate !== undefined ? input.dueDate : existingBill.dueDate,
          totalAmount: calculatedTotal,
          ...gstFields,
          costHead: input.costHead !== undefined ? input.costHead : existingBill.costHead,
          status: "POSTED",
          notes: combinedNotes,
          postedAt: new Date(),
          lines: {
            create: input.lines.map((l, i) => ({
              description: l.description,
              materialId: l.materialId ?? null,
              quantity: l.quantity,
              unitRate: l.unitRate,
              lineTotal: l.lineTotal,
              ...lineTax[i],
            })),
          },
        },
        include: { lines: true, party: true, project: true },
      });

      await tx.auditEvent.create({
        data: {
          organizationId: input.organizationId,
          actorUserId: input.userId,
          action: "CHALLAN_GENERATED_BILL",
          entityType: "BILL",
          entityId: updatedBill.id,
          reason: `Generated bill #${updatedBill.billNumber} from delivery challan #${existingBill.billNumber}`,
          beforeJson: JSON.stringify({
            billNumber: existingBill.billNumber,
            status: existingBill.status,
            totalAmount: existingBill.totalAmount,
          }),
          afterJson: JSON.stringify({
            billNumber: updatedBill.billNumber,
            status: updatedBill.status,
            totalAmount: updatedBill.totalAmount,
          }),
        },
      });

      return updatedBill;
    });
  }

  /**
   * Record a payment with idempotency protection, paying account, and approval query support
   */
  /**
   * Edit a bill with mandatory audit justification, lines recalculation,
   * payment disbursement guard, and immutable audit event.
   */
  static async updateBill(input: UpdateBillInput) {
    assertPermission({ role: input.role, permissions: input.permissions }, "finance:write");

    if (!input.reason || input.reason.trim().length < 5) {
      throw new Error("A justification reason of at least 5 characters is mandatory for modifying an official bill record");
    }

    const existingBill = await prisma.bill.findFirst({
      where: { id: input.billId, organizationId: input.organizationId },
      include: {
        lines: true,
        party: true,
        allocations: { where: { reversedAt: null } },
      },
    });

    if (!existingBill) {
      throw new Error("NotFound: Bill not found or outside organization scope");
    }

    const alreadyDisbursed = existingBill.allocations.reduce(
      (sum: number, a: any) => sum + (a.amount || 0),
      0
    );

    let calculatedTotal = existingBill.totalAmount;
    let gstFields: Record<string, unknown> = {};
    let lineTax: { gstRate: number | null; taxAmount: number }[] = [];
    let linesTotal = 0;

    if (input.totalAmount !== undefined && (!input.lines || input.lines.length === 0)) {
      calculatedTotal = roundPaise(input.totalAmount);
    }

    if (input.lines && input.lines.length > 0) {
      linesTotal = roundPaise(
        input.lines.reduce((sum: number, line: any) => sum + (line.lineTotal || 0), 0)
      );
      calculatedTotal = linesTotal;
      lineTax = input.lines.map(() => ({ gstRate: null, taxAmount: 0 }));

      if (input.gst) {
        const rates = input.lines.map((l) => l.gstRate ?? input.gst!.rate ?? null);
        const hasGst = rates.some((r) => r !== null && r !== undefined);
        if (hasGst) {
          const isInter = input.gst.interState ?? false;
          let cgst = 0, sgst = 0, igst = 0;
          input.lines.forEach((l, idx) => {
            const r = rates[idx];
            if (r && r > 0) {
              const tax = roundPaise((l.lineTotal * r) / 100);
              lineTax[idx] = { gstRate: r, taxAmount: tax };
              if (isInter) igst = roundPaise(igst + tax);
              else {
                const half = roundPaise(tax / 2);
                cgst = roundPaise(cgst + half);
                sgst = roundPaise(sgst + half);
              }
            }
          });
          const totalTax = isInter ? igst : roundPaise(cgst + sgst);
          gstFields = {
            gstRate: input.gst.rate ?? null,
            taxableAmount: linesTotal,
            cgst,
            sgst,
            igst,
            itcEligible: input.gst.itcEligible ?? true,
            reverseCharge: input.gst.reverseCharge ?? false,
          };
          if (!input.gst.reverseCharge) calculatedTotal = roundPaise(linesTotal + totalTax);
        }
      }
    }

    if (calculatedTotal < alreadyDisbursed) {
      throw new Error(
        `Bill total (₹${(calculatedTotal / 100).toFixed(2)}) cannot be reduced below the amount already disbursed (₹${(alreadyDisbursed / 100).toFixed(2)}).`
      );
    }

    return await prisma.$transaction(async (tx: any) => {
      if (input.lines && input.lines.length > 0) {
        await tx.billLine.deleteMany({ where: { billId: existingBill.id } });
      }

      const updateData: any = {
        totalAmount: calculatedTotal,
        ...gstFields,
      };

      if (input.billNumber) updateData.billNumber = input.billNumber;
      if (input.partyId) updateData.partyId = input.partyId;
      if (input.projectId !== undefined) updateData.projectId = input.projectId;
      if (input.billDate) updateData.billDate = input.billDate;
      if (input.dueDate !== undefined) updateData.dueDate = input.dueDate;
      if (input.costHead !== undefined) updateData.costHead = input.costHead;
      if (input.notes !== undefined) updateData.notes = input.notes;

      if (input.lines && input.lines.length > 0) {
        updateData.lines = {
          create: input.lines.map((l: any, i: number) => ({
            description: l.description,
            materialId: l.materialId ?? null,
            quantity: l.quantity ?? null,
            unitRate: l.unitRate ?? null,
            lineTotal: l.lineTotal,
            ...lineTax[i],
          })),
        };
      }

      const updatedBill = await tx.bill.update({
        where: { id: existingBill.id },
        data: updateData,
        include: { lines: true, party: true, project: true },
      });

      await tx.auditEvent.create({
        data: {
          organizationId: input.organizationId,
          actorUserId: input.userId,
          action: "BILL_UPDATED",
          entityType: "BILL",
          entityId: updatedBill.id,
          reason: input.reason.trim(),
          beforeJson: JSON.stringify({
            totalAmount: existingBill.totalAmount,
            billNumber: existingBill.billNumber,
          }),
          afterJson: JSON.stringify({
            totalAmount: calculatedTotal,
            billNumber: updatedBill.billNumber,
            reason: input.reason.trim(),
          }),
        },
      });

      return {
        ...updatedBill,
        subtotal: linesTotal || (updatedBill.taxableAmount ?? updatedBill.totalAmount),
        taxAmount: ((gstFields.cgst as number) || 0) + ((gstFields.sgst as number) || 0) + ((gstFields.igst as number) || 0),
      };
    });
  }

  static async recordPayment(input: RecordPaymentInput) {
    const APPROVAL_THRESHOLD_PAISE = 20000 * 100;
    const isUnderThreshold = input.amount < APPROVAL_THRESHOLD_PAISE;
    const canPostDirectly = input.role === "SUPER_ADMIN" || input.role === "ORG_ADMIN";

    const isStaffRole =
      input.role === "SITE_SUPERVISOR" ||
      input.role === "PROJECT_MANAGER" ||
      (input.role as string) === "SITE_ENGINEER" ||
      input.role === "STOREKEEPER";

    // Staff can submit payments under ₹20,000 (auto-approved) or submit review queries.
    // If amount >= ₹20,000 and autoApprove is requested, caller must have finance:write.
    const isStaffQuerySubmission =
      isStaffRole &&
      (isUnderThreshold || input.autoApprove === false || Boolean(input.approvalQuery));

    if (!isStaffQuerySubmission) {
      assertPermission({ role: input.role, permissions: input.permissions }, "finance:write");
    }

    if (input.amount <= 0) {
      throw new Error("Payment amount must be strictly greater than zero");
    }

    const payingAccount = (input.payingAccount || "Company Primary Operating A/C").trim();
    if (!payingAccount) {
      throw new Error("Paying account is mandatory for disbursement");
    }

    const approvalQuery = input.approvalQuery?.trim() || input.notes?.trim() || "Payment disbursement";

    let recipientType = input.recipientType || "VENDOR";
    let recipientName = input.recipientName?.trim();
    let party: any = null;

    if (input.partyId) {
      party = await prisma.party.findFirst({
        where: { id: input.partyId, organizationId: input.organizationId },
      });
      if (!party) {
        throw new Error("NotFound: Vendor/Contractor not found");
      }
      recipientName = recipientName || party.name;
      recipientType = input.recipientType || party.type || "VENDOR";
    } else {
      if (!recipientName) {
        throw new Error("Recipient name or valid Party is required");
      }
    }

    // Idempotency Check
    const existingPayment = await prisma.payment.findUnique({
      where: {
        organizationId_idempotencyKey: {
          organizationId: input.organizationId,
          idempotencyKey: input.idempotencyKey,
        },
      },
      include: { allocations: true, party: true },
    });

    if (existingPayment) {
      // Validate that the replayed request matches the original payload parameters
      const requestedPaise = input.amount;
      const isConflictingPayload =
        existingPayment.amount !== requestedPaise ||
        (input.partyId && existingPayment.partyId && existingPayment.partyId !== input.partyId);

      if (isConflictingPayload) {
        throw new Error("Conflict: Idempotency key reuse with conflicting transaction parameters (amount or recipient differs)");
      }

      // Safe idempotent return of already processed payment
      return {
        payment: existingPayment,
        idempotentReplay: true,
      };
    }

    if (input.projectId) {
      const project = await prisma.project.findFirst({
        where: { id: input.projectId, organizationId: input.organizationId },
      });
      if (!project) {
        throw new Error("NotFound: Project not found or outside organization scope");
      }
    }

    // Determine status & approval.
    // Approval threshold: ₹20,000 (2,000,000 paise).
    // Payments under ₹20,000 are auto-approved for all roles without requiring admin review.
    // Payments of ₹20,000 or above require Super Admin / Org Admin approval.
    let status: string;
    let approvedBy: string | null = null;
    let approvedAt: Date | null = null;

    if (input.status === "PENDING_APPROVAL") {
      status = "PENDING_APPROVAL";
    } else if (input.autoApprove === false) {
      status = "PENDING_APPROVAL";
    } else if (isUnderThreshold) {
      status = "POSTED";
      approvedBy = input.autoApprove === true
        ? `${input.role} (Auto-Approved)`
        : `${input.role} (Auto-Approved < ₹20,000)`;
      approvedAt = new Date();
    } else if (canPostDirectly && (input.autoApprove === true || input.status === "POSTED")) {
      status = "POSTED";
      approvedBy = `${input.role} (Direct)`;
      approvedAt = new Date();
    } else {
      status = "PENDING_APPROVAL";
    }

    // Validate allocations if provided
    let totalAllocated = 0;
    if (input.allocations && input.allocations.length > 0) {
      totalAllocated = roundPaise(input.allocations.reduce((sum: number, a: any) => sum + (a.amount || 0), 0));
      if (totalAllocated > input.amount) {
        throw new Error(
          `Total allocated (${totalAllocated} paise) cannot exceed payment amount (${input.amount} paise)`
        );
      }
    }

    if (input.tds?.mode === "NONE" && !input.tds.reason?.trim()) {
      throw new Error("Say why no TDS is held back, for example the transporter's declaration.");
    }
    const tds = await FinanceService.paymentTds({
      organizationId: input.organizationId,
      partyId: party?.id,
      amount: input.amount,
      paymentDate: input.paymentDate,
      allocations: input.allocations,
      tds: input.tds,
    });

    try {
      return await prisma.$transaction(async (tx: any) => {
      // Check each bill's current outstanding balance (aggregating duplicate billIds in input.allocations)
      if (input.allocations && input.allocations.length > 0) {
        const allocatedByBill = new Map<string, number>();
        for (const alloc of input.allocations) {
          allocatedByBill.set(alloc.billId, roundPaise((allocatedByBill.get(alloc.billId) || 0) + alloc.amount));
        }
        for (const [billId, totalRequestedForBill] of allocatedByBill.entries()) {
          const bill = await tx.bill.findUnique({
            where: { id: billId },
            include: {
              allocations: {
                where: { reversedAt: null, payment: { status: "POSTED" } },
              },
            },
          });

          if (!bill || bill.organizationId !== input.organizationId) {
            throw new Error(`NotFound: Bill ${billId} not found`);
          }

          if (input.partyId && bill.partyId !== input.partyId) {
            throw new Error(`InvalidAllocation: Bill #${bill.billNumber} belongs to a different party`);
          }

          const currentPaidOnBill = roundPaise(
            bill.allocations.reduce((s: number, a: any) => s + (a.amount || 0), 0)
          );
          const currentOutstanding = roundPaise(bill.totalAmount - currentPaidOnBill);

          if (totalRequestedForBill > currentOutstanding) {
            throw new Error(
              `Allocation of ${totalRequestedForBill} paise exceeds outstanding balance of ${currentOutstanding} paise on Bill #${bill.billNumber}`
            );
          }
        }
      }

      // 1. Create Payment
      const payment = await tx.payment.create({
        data: {
          organizationId: input.organizationId,
          partyId: input.partyId ?? null,
          recipientType,
          recipientName,
          payingAccount,
          approvalQuery,
          projectId: input.projectId ?? null,
          paymentDate: input.paymentDate,
          amount: input.amount,
          currency: input.currency ?? "INR",
          method: input.method,
          costHead: input.costHead ?? null,
          referenceNumber: input.referenceNumber || `PAY-${Date.now().toString().slice(-6)}`,
          status,
          approvedBy,
          approvedAt,
          idempotencyKey: input.idempotencyKey,
          ...(tds
            ? {
                tdsSection: tds.section ?? (input.tds?.mode === "NONE" ? "NONE" : null),
                tdsRate: tds.rate,
                tdsBase: Math.round(tds.base),
                tdsCatchUp: Math.round(tds.catchUpBase),
                tdsAmount: tds.amount,
                tdsNote: tds.note,
              }
            : {}),
          notes: input.notes ?? null,
          createdBy: input.userId,
          allocations: input.allocations
            ? {
                create: input.allocations.map((a) => ({
                  billId: a.billId,
                  amount: a.amount,
                })),
              }
            : undefined,
        },
        include: { allocations: true, party: true },
      });

      // 2. Log Audit Event
      await tx.auditEvent.create({
        data: {
          organizationId: input.organizationId,
          actorUserId: input.userId,
          action: status === "POSTED" ? "PAYMENT_POSTED" : "PAYMENT_APPROVAL_REQUESTED",
          entityType: "PAYMENT",
          entityId: payment.id,
          afterJson: JSON.stringify({
            partyName: recipientName,
            recipientType,
            payingAccount,
            approvalQuery,
            amount: payment.amount,
            method: payment.method,
            referenceNumber: payment.referenceNumber,
            status,
            allocationsCount: payment.allocations.length,
            ...(payment.tdsAmount
              ? {
                  tdsSection: payment.tdsSection,
                  tdsAmount: payment.tdsAmount,
                  bankPaid: payment.amount - payment.tdsAmount,
                  tdsAudit: tds ? tds.auditMetadata : null,
                }
              : {}),
          }),
          reason: status === "POSTED"
            ? `Payment of ₹${(payment.amount / 100).toFixed(2)} posted directly to ${recipientName} from account ${payingAccount}`
            : `Payment approval query of ₹${(payment.amount / 100).toFixed(2)} raised to Super Admin for ${recipientName} from account ${payingAccount}. Reason: ${approvalQuery}`,
        },
      });

      if (status === "POSTED" && payment.tdsAmount > 0) {
        await syncTdsBills(tx, input.organizationId, istDateKey(payment.paymentDate).slice(0, 7), input.userId);
      }

      return {
        payment,
        idempotentReplay: false,
      };
    });
    } catch (txErr: any) {
      if (
        txErr?.code === "P2002" ||
        txErr?.message?.includes("idempotencyKey") ||
        txErr?.message?.includes("unique constraint") ||
        txErr?.message?.includes("23505")
      ) {
        const replayed = await prisma.payment.findUnique({
          where: {
            organizationId_idempotencyKey: {
              organizationId: input.organizationId,
              idempotencyKey: input.idempotencyKey,
            },
          },
          include: { allocations: true, party: true },
        });
        if (replayed) {
          const requestedPaise = input.amount;
          if (replayed.amount !== requestedPaise || (input.partyId && replayed.partyId && replayed.partyId !== input.partyId)) {
            throw new Error("Conflict: Idempotency key collision under concurrent execution with conflicting transaction parameters.");
          }
          return {
            payment: replayed,
            idempotentReplay: true,
          };
        }
      }
      throw txErr;
    }
  }

  /**
   * Super Admin confirms and approves a pending payment disbursement
   */
  static async approvePayment(input: {
    organizationId?: string;
    paymentId: string;
    userId: string;
    role: Role;
    approverName: string;
    notes?: string;
  }) {
    if (input.role !== "SUPER_ADMIN" && input.role !== "ORG_ADMIN") {
      throw new Error("Super Admin or Organization Admin credentials required to approve payments");
    }

    const where: any = { id: input.paymentId };
    if (input.role !== "SUPER_ADMIN" && input.organizationId) {
      where.organizationId = input.organizationId;
    }

    const payment = await prisma.payment.findFirst({
      where,
      include: { allocations: { include: { bill: true } }, party: true },
    });

    if (!payment) {
      throw new Error("NotFound: Payment not found");
    }

    if (payment.status === "POSTED") {
      return payment; // Idempotent approval
    }

    if (payment.status !== "PENDING_APPROVAL") {
      throw new Error(`Cannot approve payment in '${payment.status}' status`);
    }

    return await prisma.$transaction(async (tx: any) => {
      // Validate allocations outstanding balances
      if (payment.allocations && payment.allocations.length > 0) {
        for (const alloc of payment.allocations) {
          const bill = await tx.bill.findUnique({
            where: { id: alloc.billId },
            include: {
              allocations: {
                where: { reversedAt: null, payment: { status: "POSTED" } },
              },
            },
          });
          if (bill) {
            const alreadyPaid = roundPaise(
              bill.allocations.reduce((s: number, a: any) => s + (a.amount || 0), 0)
            );
            const outstanding = roundPaise(bill.totalAmount - alreadyPaid);
            if (alloc.amount > outstanding) {
              throw new Error(
                `Allocation of ${alloc.amount} paise exceeds current outstanding balance of ${outstanding} paise on Bill #${bill.billNumber}`
              );
            }
          }
        }
      }

      const now = new Date();
      const approverStr = `${input.approverName} (${input.role})`;

      const updatedPayment = await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: "POSTED",
          approvedBy: approverStr,
          approvedAt: now,
          notes: input.notes
            ? `${payment.notes ? payment.notes + "\n" : ""}[Approved by ${approverStr}]: ${input.notes}`
            : payment.notes,
        },
        include: { allocations: { include: { bill: true } }, party: true, creator: true },
      });

      await tx.auditEvent.create({
        data: {
          organizationId: payment.organizationId,
          actorUserId: input.userId,
          action: "PAYMENT_APPROVED",
          entityType: "PAYMENT",
          entityId: payment.id,
          beforeJson: JSON.stringify({ status: "PENDING_APPROVAL" }),
          afterJson: JSON.stringify({
            status: "POSTED",
            approvedBy: updatedPayment.approvedBy,
            approvedAt: updatedPayment.approvedAt,
            amount: updatedPayment.amount,
            payingAccount: updatedPayment.payingAccount,
            recipientName: updatedPayment.recipientName,
          }),
          reason: `Payment disbursement of ₹${(payment.amount / 100).toFixed(2)} to ${payment.recipientName || payment.party?.name || "payee"} confirmed and approved by ${approverStr} from account ${payment.payingAccount || "Primary Account"}`,
        },
      });

      if (payment.tdsAmount > 0) {
        await syncTdsBills(tx, payment.organizationId, istDateKey(payment.paymentDate).slice(0, 7), input.userId);
      }

      return updatedPayment;
    });
  }

  /**
   * Super Admin rejects a pending payment query
   */
  static async rejectPayment(input: {
    organizationId?: string;
    paymentId: string;
    userId: string;
    role: Role;
    rejectorName: string;
    reason: string;
  }) {
    if (input.role !== "SUPER_ADMIN" && input.role !== "ORG_ADMIN") {
      throw new Error("Super Admin or Organization Admin credentials required to reject payments");
    }

    if (!input.reason || input.reason.trim().length < 3) {
      throw new Error("A clear rejection reason is mandatory");
    }

    const where: any = { id: input.paymentId };
    if (input.role !== "SUPER_ADMIN" && input.organizationId) {
      where.organizationId = input.organizationId;
    }

    const payment = await prisma.payment.findFirst({
      where,
      include: { allocations: true, party: true },
    });

    if (!payment) {
      throw new Error("NotFound: Payment not found");
    }

    if (payment.status !== "PENDING_APPROVAL") {
      throw new Error(`Cannot reject payment in '${payment.status}' status`);
    }

    return await prisma.$transaction(async (tx: any) => {
      // Remove any allocations so bill balances are untouched
      await tx.paymentAllocation.deleteMany({
        where: { paymentId: payment.id },
      });

      const now = new Date();
      const rejectorStr = `${input.rejectorName} (${input.role})`;

      const updatedPayment = await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: "REJECTED",
          rejectionReason: input.reason.trim(),
          approvedBy: rejectorStr,
          approvedAt: now,
        },
        include: { party: true, creator: true },
      });

      await tx.auditEvent.create({
        data: {
          organizationId: payment.organizationId,
          actorUserId: input.userId,
          action: "PAYMENT_REJECTED",
          entityType: "PAYMENT",
          entityId: payment.id,
          beforeJson: JSON.stringify({ status: "PENDING_APPROVAL" }),
          afterJson: JSON.stringify({
            status: "REJECTED",
            rejectionReason: input.reason,
            approvedBy: rejectorStr,
          }),
          reason: `Payment disbursement query of ₹${(payment.amount / 100).toFixed(2)} to ${payment.recipientName || payment.party?.name || "payee"} rejected by ${rejectorStr}: ${input.reason}`,
        },
      });

      return updatedPayment;
    });
  }

  /**
   * Reverse a posted payment, restoring the bill balances
   */
  static async reversePayment(input: ReversePaymentInput) {
    assertPermission({ role: input.role, permissions: input.permissions }, "finance:reverse");

    if (!input.reason || input.reason.trim().length < 5) {
      throw new Error("A detailed reason is mandatory for payment reversal");
    }

    const payment = await prisma.payment.findFirst({
      where: { id: input.paymentId, organizationId: input.organizationId },
      include: { allocations: true, party: true },
    });

    if (!payment) {
      throw new Error("NotFound: Payment not found");
    }

    if (payment.status === "REVERSED") {
      throw new Error("Payment has already been reversed");
    }

    return await prisma.$transaction(async (tx: any) => {
      const now = new Date();

      // 1. Mark allocations reversed
      await tx.paymentAllocation.updateMany({
        where: { paymentId: payment.id },
        data: { reversedAt: now },
      });

      // 2. Mark payment reversed
      const updatedPayment = await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: "REVERSED",
          reversedAt: now,
          reversalReason: input.reason,
        },
      });

      // 3. Log Audit Event
      await tx.auditEvent.create({
        data: {
          organizationId: input.organizationId,
          actorUserId: input.userId,
          action: "PAYMENT_REVERSED",
          entityType: "PAYMENT",
          entityId: payment.id,
          reason: input.reason,
          beforeJson: JSON.stringify({ status: "POSTED", amount: payment.amount }),
          afterJson: JSON.stringify({ status: "REVERSED", reversedAt: now }),
        },
      });

      if (payment.tdsAmount > 0) {
        await syncTdsBills(tx, input.organizationId, istDateKey(payment.paymentDate).slice(0, 7), input.userId);
      }

      return updatedPayment;
    });
  }

  /**
   * Modifies an existing payment record with justification tracking and immutable audit log.
   */
  static async updatePayment(input: UpdatePaymentInput) {
    assertPermission({ role: input.role, permissions: input.permissions }, "finance:write");

    if (!input.reason || input.reason.trim().length < 5) {
      throw new Error("A justification reason of at least 5 characters is mandatory for modifying an official payment record");
    }

    const existingPayment = await prisma.payment.findFirst({
      where: { id: input.paymentId, organizationId: input.organizationId },
      include: {
        allocations: { where: { reversedAt: null } },
        party: true,
      },
    });

    if (!existingPayment) {
      throw new Error("NotFound: Payment not found or outside organization scope");
    }

    if (existingPayment.status === "REVERSED") {
      throw new Error("Cannot edit a reversed payment record");
    }

    // Check if new amount is lower than allocated amount
    const alreadyAllocated = existingPayment.allocations.reduce(
      (sum: number, a: any) => sum + (a.amount || 0),
      0
    );

    if (input.amount !== undefined) {
      const newAmountPaise = roundPaise(input.amount);
      if (newAmountPaise < alreadyAllocated) {
        throw new Error(
          `Payment amount (₹${(newAmountPaise / 100).toFixed(2)}) cannot be reduced below the amount already allocated to bills (₹${(alreadyAllocated / 100).toFixed(2)}).`
        );
      }
    }

    return await prisma.$transaction(async (tx: any) => {
      const updateData: any = {};
      if (input.paymentDate) updateData.paymentDate = input.paymentDate;
      if (input.amount !== undefined) updateData.amount = roundPaise(input.amount);
      if (input.currency) updateData.currency = input.currency;
      if (input.method) updateData.method = input.method;
      if (input.payingAccount !== undefined) updateData.payingAccount = input.payingAccount;
      if (input.referenceNumber !== undefined) updateData.referenceNumber = input.referenceNumber;
      if (input.costHead !== undefined) updateData.costHead = input.costHead;
      if (input.notes !== undefined) updateData.notes = input.notes;
      if (input.approvalQuery !== undefined) updateData.approvalQuery = input.approvalQuery;
      if (input.recipientName !== undefined) updateData.recipientName = input.recipientName;
      if (input.recipientType !== undefined) updateData.recipientType = input.recipientType;
      if (input.partyId !== undefined) updateData.partyId = input.partyId;
      if (input.projectId !== undefined) updateData.projectId = input.projectId;

      const updatedPayment = await tx.payment.update({
        where: { id: existingPayment.id },
        data: updateData,
        include: { allocations: true, party: true, project: true },
      });

      await tx.auditEvent.create({
        data: {
          organizationId: input.organizationId,
          actorUserId: input.userId,
          action: "PAYMENT_UPDATED",
          entityType: "PAYMENT",
          entityId: updatedPayment.id,
          reason: input.reason.trim(),
          beforeJson: JSON.stringify({
            amount: existingPayment.amount,
            method: existingPayment.method,
            payingAccount: existingPayment.payingAccount,
            referenceNumber: existingPayment.referenceNumber,
            paymentDate: existingPayment.paymentDate,
            notes: existingPayment.notes,
            costHead: existingPayment.costHead,
            partyId: existingPayment.partyId,
          }),
          afterJson: JSON.stringify({
            amount: updatedPayment.amount,
            method: updatedPayment.method,
            payingAccount: updatedPayment.payingAccount,
            referenceNumber: updatedPayment.referenceNumber,
            paymentDate: updatedPayment.paymentDate,
            notes: updatedPayment.notes,
            costHead: updatedPayment.costHead,
            partyId: updatedPayment.partyId,
            reason: input.reason.trim(),
          }),
        },
      });

      return updatedPayment;
    });
  }

  /**
   * Retrieves single-source-of-truth party statement
   */
  static async getPartyStatement(organizationId: string, partyId: string) {
    const party = await prisma.party.findFirst({
      where: { id: partyId, organizationId },
    });
    if (!party) {
      throw new Error("NotFound: Party not found");
    }

    // 1. Fetch bills
    const bills = await prisma.bill.findMany({
      where: { partyId, organizationId, status: "POSTED" },
      include: {
        allocations: {
          where: { reversedAt: null, payment: { status: "POSTED" } },
        },
        lines: true,
      },
      orderBy: [{ billDate: "desc" }, { createdAt: "desc" }],
    });

    // 2. Fetch payments
    const payments = await prisma.payment.findMany({
      where: { partyId, organizationId },
      include: {
        allocations: {
          include: { bill: true },
        },
      },
      orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
    });

    let totalBilled = 0;
    let totalPaid = 0;

    const billsWithBalances = bills.map((b: any) => {
      const paidOnBill = roundPaise(b.allocations.reduce((sum: number, a: any) => sum + (a.amount || 0), 0));
      const outstandingOnBill = roundPaise(b.totalAmount - paidOnBill);
      totalBilled = roundPaise(totalBilled + b.totalAmount);
      return {
        ...b,
        paidAmount: paidOnBill,
        outstandingAmount: outstandingOnBill,
      };
    });

    payments.forEach((p: any) => {
      if (p.status === "POSTED") {
        totalPaid = roundPaise(totalPaid + p.amount);
      }
    });

    // 3. Fetch Liquidated Damages deductions
    let liquidatedDamages: any[] = [];
    let totalDamagesDeducted = 0;
    try {
      if ((prisma as any).liquidatedDamage?.findMany) {
        liquidatedDamages = await (prisma as any).liquidatedDamage.findMany({
          where: { partyId, organizationId },
          include: {
            project: { select: { id: true, name: true, code: true } },
            creator: { select: { id: true, name: true, role: true } },
          },
          orderBy: [{ deductionDate: "desc" }, { createdAt: "desc" }],
        });
      } else {
        const rows = (await prisma.$queryRawUnsafe(
          `SELECT ld.*, p.name as "projectName", p.code as "projectCode", u.name as "creatorName"
           FROM "LiquidatedDamage" ld
           LEFT JOIN "Project" p ON ld."projectId" = p."id"
           LEFT JOIN "User" u ON ld."createdById" = u."id"
           WHERE ld."organizationId" = ? AND ld."partyId" = ?
           ORDER BY ld."deductionDate" DESC, ld."createdAt" DESC`,
          organizationId,
          partyId
        ).catch(() => [])) as any[];
        liquidatedDamages = (rows || []).map((d: any) => ({
          ...d,
          project: d.projectName ? { id: d.projectId, name: d.projectName, code: d.projectCode } : null,
          creator: d.creatorName ? { id: d.createdById, name: d.creatorName } : null,
        }));
      }
      totalDamagesDeducted = roundPaise(
        liquidatedDamages
          .filter((d: any) => d.status === "APPLIED")
          .reduce((sum: number, d: any) => sum + (Number(d.amount) || 0), 0)
      );
    } catch {
      liquidatedDamages = [];
      totalDamagesDeducted = 0;
    }

    const outstandingBalance = roundPaise(totalBilled - totalPaid - totalDamagesDeducted);

    return {
      party,
      totalBilled,
      totalPaid,
      totalDamagesDeducted,
      outstandingBalance,
      bills: billsWithBalances,
      payments,
      liquidatedDamages,
    };
  }
}

export const updateBill = FinanceService.updateBill;
export const updatePayment = FinanceService.updatePayment;
