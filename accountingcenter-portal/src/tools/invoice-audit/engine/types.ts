import type { Direction, LedgerFile, Period } from "@/tools/bang-ke/engine/types"

export type RiskSeverity = "high" | "medium" | "info"

export type RiskRule =
  | "mst-invalid"
  | "mst-missing"
  | "mst-conflict"
  | "duplicate"
  | "wrong-period"
  | "cash-threshold"
  | "outlier-amount"
  | "status-risk"
  | "math-mismatch"

export const RISK_RULE_LABELS: Record<RiskRule, string> = {
  "mst-invalid": "MST sai định dạng",
  "mst-missing": "Thiếu MST",
  "mst-conflict": "MST ↔ Tên lệch nhau",
  duplicate: "Nghi ngờ trùng hóa đơn",
  "wrong-period": "Ngày HĐ ngoài kỳ",
  "cash-threshold": "Ngưỡng thanh toán không dùng tiền mặt",
  "outlier-amount": "Giá trị lớn bất thường",
  "status-risk": "Trạng thái HĐ cần kiểm tra",
  "math-mismatch": "Lệch tiền hàng / thuế",
}

export interface RiskFinding {
  id: string
  severity: RiskSeverity
  rule: RiskRule
  direction: Direction
  kyHieu: string
  soHD: string | number
  ngay: string
  ngaySort: number
  partnerName: string
  mst: string
  amount: number
  title: string
  detail: string
}

export interface PartnerAuditRow {
  key: string
  mst: string
  displayName: string
  names: string[]
  directions: Direction[]
  invoiceCount: number
  totalPreTax: number
  totalTax: number
  totalPay: number
  mstStatus: "ok" | "missing" | "invalid" | "conflict"
  statusNote: string
}

export interface AuditReport {
  totalInvoices: number
  riskCountHigh: number
  riskCountMedium: number
  riskCountInfo: number
  partnerCount: number
  riskyPartnerCount: number
  findings: RiskFinding[]
  partners: PartnerAuditRow[]
}

export interface AuditCaseData {
  sales: LedgerFile | null
  purchase: LedgerFile | null
  checkPeriod: boolean
  period: Period
  cashThreshold: number
}
