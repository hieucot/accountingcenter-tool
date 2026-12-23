import type { LedgerFile, Period } from "@/tools/bang-ke/engine/types"

export interface ParsedXml01 {
  ct22: number
  ct23: number
  ct24: number
  ct25: number
  ct26: number
  ct27: number
  ct28: number
  ct29: number
  ct30: number
  ct31: number
  ct32: number
  ct32a: number
  ct33: number
  ct34: number
  ct35: number
  ct36: number
  ct37: number
  ct38: number
  ct40: number
  ct43: number
  /** False when parsed from Excel Tổng hợp Data sheet which only has [22]–[28], [34]–[43] */
  hasRateDetail?: boolean
}

export interface Xml01Option {
  id: string
  fileName: string
  source?: "xml" | "excel"
  mst: string
  tenNNT: string
  year: string
  period: string // "Q1".."Q4" or "T01".."T12"
  submitStatus: string
  soLan: number
  submitDate: string
  rawXml: string
  indicators?: ParsedXml01
}

export type InvoiceRateBucket = "KCT" | "0%" | "5%" | "8%" | "10%" | "OTHER"

export interface NormalizedInvoice {
  id: string
  /** Stable key identifying the grouped invoice for exclusion persistence */
  groupKey?: string
  direction: "sales" | "purchase"
  rowNum: number
  kyHieu: string
  soHD: string
  ngayIso: string // YYYY-MM-DD
  ngayVN: string // DD/MM/YYYY
  year: number | null
  month: number | null // 1..12
  quarter: number | null // 1..4
  tenKH: string
  mst: string
  tenHang: string
  thanhTien: number
  thueSuat: string
  rateBucket: InvoiceRateBucket
  tienThue: number
  tongTT: number
  ghiChu: string
}

export interface ExclusionEntry {
  reason: string
}

export interface InvoiceGroup {
  groupKey: string
  direction: "sales" | "purchase"
  rowNum: number
  kyHieu: string
  soHD: string
  ngayIso: string
  ngayVN: string
  tenKH: string
  mst: string
  tenHangSummary: string
  thanhTien: number
  tienThue: number
  tongTT: number
  thueSuatSummary: string
  ghiChu: string
  lines: NormalizedInvoice[]
  excluded: boolean
  exclusionReason: string
  suspectBadge?: "tier1" | "tier2" | null
  suspectNote?: string
}

export interface CombinationSuggestion {
  groups: InvoiceGroup[]
  sumPreTax: number
  sumTax: number
  residualPreTax: number
  residualTax: number
  matchesBoth: boolean
  score: number
}

export interface YearlyLedgerSource {
  fileName: string
  salesSheetName: string | null
  purchaseSheetName: string | null
  salesInvoices: NormalizedInvoice[]
  purchaseInvoices: NormalizedInvoice[]
  detectedYears: number[]
}

export type AnomalyType = "duplicate" | "out_of_period" | "status_flag" | "tax_mismatch"

export interface InvoiceAnomaly {
  invoice: NormalizedInvoice
  type: AnomalyType
  reason: string
}

export interface SuspectMatch {
  kind: "single" | "pair"
  field: "preTax" | "tax"
  scope: "current_period" | "adjacent_period"
  periodHint?: string
  invoices: NormalizedInvoice[]
  matchedAmount: number
  residual: number
  directionHint: "excess_in_ledger" | "missing_in_ledger"
  explanation: string
}

export interface DiscrepancyTrace {
  code: string
  label: string
  direction: "sales" | "purchase"
  field: "preTax" | "tax"
  diff: number
  tier1Matches: SuspectMatch[]
  tier2Anomalies: InvoiceAnomaly[]
  tier3Invoices: NormalizedInvoice[]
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
    source: "xml" | "excel"
    year: string
    period: string
    submitStatus: string
    mst: string
    tenNNT: string
  }
  xmlIndicators: ParsedXml01
  rows: ReconcileRow[]
  rateBreakdown: RateBucketRow[]
  insights: ReconcileInsight[]
  tracesByCode: Record<string, DiscrepancyTrace>
  salesGroups: InvoiceGroup[]
  purchaseGroups: InvoiceGroup[]
  excludedCount: number
  totals: {
    matchCount: number
    mismatchCount: number
    maxAbsDiff: number
    salesOrigPeriodTH: number
    purchOrigPeriodTH: number
  }
}

export type PeriodSummaryStatus = "match" | "rounding" | "mismatch" | "missing_return" | "missing_ledger"

export interface PeriodReconcileSummary {
  periodKey: string // "Q1".."Q4" or "T01".."T12"
  period: Period
  periodLabel: string
  availableXmls: Xml01Option[]
  selectedXml: Xml01Option | null
  salesCount: number
  purchaseCount: number
  excludedCount: number
  report: ReconcileReport | null
  ledgerPurchaseTH: number
  xmlPurchaseTH: number
  diffPurchaseTH: number
  ledgerPurchaseTax: number
  xmlPurchaseTax: number
  diffPurchaseTax: number
  ledgerSalesTH: number
  xmlSalesTH: number
  diffSalesTH: number
  ledgerSalesTax: number
  xmlSalesTax: number
  diffSalesTax: number
  status: PeriodSummaryStatus
  mismatchCount: number
  suspectCount: number
}

export interface YearlyReconcileReport {
  year: number
  periodType: Period["type"]
  periods: PeriodReconcileSummary[]
  unassignedInvoices: NormalizedInvoice[]
  totals: {
    ledgerPurchaseTH: number
    xmlPurchaseTH: number
    diffPurchaseTH: number
    ledgerPurchaseTax: number
    xmlPurchaseTax: number
    diffPurchaseTax: number
    ledgerSalesTH: number
    xmlSalesTH: number
    diffSalesTH: number
    ledgerSalesTax: number
    xmlSalesTax: number
    diffSalesTax: number
    matchedPeriods: number
    mismatchedPeriods: number
    missingReturnPeriods: number
    totalSuspects: number
    totalExcluded: number
  }
}

export type ReconcileMode = "yearly" | "single"

export interface ReconcileCaseData {
  mode?: ReconcileMode
  // Yearly mode (1 file Excel 2 sheet)
  yearlyLedger?: YearlyLedgerSource | null
  yearlyYear?: number
  yearlyPeriodType?: Period["type"]
  manualXmlByPeriod?: Record<string, string>
  // Single-period mode (2 files riêng / Case Bảng kê)
  sales: LedgerFile | null
  purchase: LedgerFile | null
  period: Period
  // Shared tax returns (XML 01/GTGT + Excel Tổng hợp 01/GTGT)
  xmlOptions: Xml01Option[]
  selectedXmlId: string
  // Excluded invoice groups keyed by InvoiceGroup.groupKey
  excludedInvoices?: Record<string, ExclusionEntry>
}
