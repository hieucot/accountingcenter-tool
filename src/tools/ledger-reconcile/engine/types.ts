import type { LedgerFile, Period } from "@/tools/bang-ke/engine/types"

export interface Xml01Option {
  id: string
  fileName: string
  mst: string
  tenNNT: string
  year: string
  period: string
  submitStatus: string
  soLan: number
  submitDate: string
  rawXml: string
}

export interface ReconcileRow {
  code: string
  label: string
  section: "purchase" | "sales" | "summary"
  ledgerVal: number
  xmlVal: number
  diff: number
  status: "match" | "rounding" | "mismatch" | "info"
  note: string
}

export interface RateBucketRow {
  direction: "sales" | "purchase"
  rateLabel: string
  rowCount: number
  preTax: number
  tax: number
}

export interface ReconcileInsight {
  id: string
  severity: "warn" | "info" | "ok"
  title: string
  detail: string
}

export interface ReconcileReport {
  periodLabel: string
  xmlInfo: {
    fileName: string
    year: string
    period: string
    submitStatus: string
    mst: string
    tenNNT: string
  }
  rows: ReconcileRow[]
  rateBreakdown: RateBucketRow[]
  insights: ReconcileInsight[]
  totals: {
    matchCount: number
    mismatchCount: number
    maxAbsDiff: number
    salesOrigPeriodTH: number
    purchOrigPeriodTH: number
  }
}

export interface ReconcileCaseData {
  sales: LedgerFile | null
  purchase: LedgerFile | null
  period: Period
  xmlOptions: Xml01Option[]
  selectedXmlId: string
}
