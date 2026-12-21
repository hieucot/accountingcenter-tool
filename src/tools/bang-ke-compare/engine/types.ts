export type CompareDirection = "sales" | "purchase"

export type CompareMatchMode = "KY_HIEU_SO_HD" | "MST_SO_HD"

export type CompareStatus = "MATCH" | "DIFF_AMOUNT" | "DIFF_META" | "ONLY_USER" | "ONLY_TOOL"

export interface CompareLineItem {
  rowNum: number
  kyHieu: string
  soHD: string
  ngay: string // YYYY-MM-DD
  tenKH: string
  mst: string
  tenHang: string
  dvt: string
  sl: number
  donGia: number
  thanhTien: number
  thueSuat: string
  tienThue: number
  tongTT: number
  ghiChu: string
}

export interface ParsedLedgerSheet {
  sheetName: string
  hasKyHieu: boolean
  headerRow: number
  items: CompareLineItem[]
}

export interface ParsedUserWorkbook {
  fileName: string
  sheetNames: string[]
  salesSheetName: string | null
  purchaseSheetName: string | null
  sheets: Record<string, ParsedLedgerSheet>
}

export interface CompareInvoice {
  key: string
  kyHieu: string
  soHD: string
  soHDNorm: string
  ngay: string
  tenKH: string
  mst: string
  mstNorm: string
  thueSuats: string[]
  thanhTien: number
  tienThue: number
  tongTT: number
  items: CompareLineItem[]
}

export interface CompareInvoiceRow {
  id: string
  key: string
  status: CompareStatus
  warnings: string[]
  user: CompareInvoice | null
  tool: CompareInvoice | null
  diffTT: number
  diffTax: number
  diffPay: number
}

export interface CompareSideResult {
  direction: CompareDirection
  matchMode: CompareMatchMode
  userInvoiceCount: number
  toolInvoiceCount: number
  matchCount: number
  diffAmountCount: number
  diffMetaCount: number
  onlyUserCount: number
  onlyToolCount: number
  userTT: number
  userTax: number
  userPay: number
  toolTT: number
  toolTax: number
  toolPay: number
  diffTT: number
  diffTax: number
  diffPay: number
  rows: CompareInvoiceRow[]
}
