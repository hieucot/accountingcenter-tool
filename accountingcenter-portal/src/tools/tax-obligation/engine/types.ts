import type { SerializedTaxRecord } from "@/tools/tax-xml/engine/types"

export type TaxObligationType =
  | "GTGT"
  | "TNDN"
  | "TNCN"
  | "MONBAI"
  | "CHAMNOP"
  | "PHAT"
  | "KHAC"

export const TAX_OBLIGATION_LABELS: Record<TaxObligationType, string> = {
  GTGT: "Thuế GTGT",
  TNDN: "Thuế TNDN",
  TNCN: "Thuế TNCN",
  MONBAI: "Lệ phí Môn bài",
  CHAMNOP: "Tiền chậm nộp",
  PHAT: "Tiền phạt VPHC",
  KHAC: "Thuế & phí khác",
}

export interface DeclarationObligationRow {
  id: string
  fileName: string
  year: string
  period: string
  formCode: string
  taxType: TaxObligationType
  submitStatus: string
  soLan: number
  submitDate: string
  hasSig: boolean
  effective: boolean
  mst: string
  tenNNT: string
  payable: number
  creditCarryForward: number
  interimPaid: number
  annualWithheldRef: number
  note: string
}

export interface GntObligationRow {
  id: string
  fileName: string
  submitDate: string
  year: string
  kyThue: string
  taxType: TaxObligationType
  maNdkt: string
  ndungNop: string
  soTkTbQd: string
  amount: number
  mst: string
  soCtu: string
}

export interface TaxTypeSummaryRow {
  taxType: TaxObligationType
  label: string
  payable: number
  paid: number
  remaining: number
  declCount: number
  gntCount: number
}

export interface YearSummaryRow {
  year: string
  gtgtPayable: number
  gtgtPaid: number
  tndnPayable: number
  tndnPaid: number
  tncnPayable: number
  tncnPaid: number
  otherPayable: number
  otherPaid: number
  totalPayable: number
  totalPaid: number
  remaining: number
}

export interface ObligationWarning {
  id: string
  severity: "error" | "warn" | "info"
  title: string
  detail: string
}

export interface ObligationReport {
  company: { mst: string; tenNNT: string; dchiNNT: string }
  years: string[]
  declarations: DeclarationObligationRow[]
  gntRows: GntObligationRow[]
  byTaxType: TaxTypeSummaryRow[]
  byYear: YearSummaryRow[]
  warnings: ObligationWarning[]
  totals: {
    payable: number
    paid: number
    remaining: number
    gtgtCarryForward: number
    effectiveDeclCount: number
    gntCount: number
    errorXmlCount: number
  }
}

export interface TaxObligationCaseData {
  sourceLabel: string
  yearFilter: string
  records: SerializedTaxRecord[]
}
