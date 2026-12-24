export type Cell = string | number | boolean | null
export type RawRows = Cell[][]
export type Mode = "hkd" | "company"
export type Direction = "sales" | "purchase"

export interface FieldDef {
  key: string
  label: string
  required: boolean
  partial?: boolean
  aliases: string[]
}

export type Mapping = Record<string, number>

/** Một file bảng kê đã nạp (dữ liệu thô + ánh xạ cột). Serializable để lưu vào Case. */
export interface LedgerFile {
  fileName: string
  rawRows: RawRows
  headerRowIdx: number
  hdr: string[]
  mapping: Mapping
}

export interface Period {
  type: "quarter" | "month"
  num: number
  year: number
}

export interface PeriodOverride {
  relation: "same" | "diff"
  targetPeriodLabel: string
}

export type FindingKind =
  | "replace-period"
  | "mismatch"
  | "round-adjust"
  | "tax-rate"
  | "category"
  | "draft"

export interface Finding {
  id: string
  kind: FindingKind
  severity: "error" | "warn" | "info"
  /** true = cần người dùng xác nhận/quyết định */
  needsDecision: boolean
  direction: Direction
  invKey?: string
  kyHieu?: string
  soHD?: string | number
  ngay?: Date | null
  title: string
  detail: string
  // replace-period
  relation?: "same" | "diff" | "unknown"
  targetPeriodLabel?: string
  // category
  productKey?: string
  category?: string
}

/** Các thay đổi số liệu tool đã tự cân chỉnh (để báo lại + ghi Nhật ký). */
export interface Adjustment {
  invKey: string
  kyHieu: string
  soHD: string | number
  type: string
  amount: number
  note: string
}

export interface DetailRow {
  invKey?: string
  kyHieu: string
  soHD: string | number
  ngay: Date | string
  tenKH: string
  mst: string
  tenHang: string
  dvt: string
  sl: number | ""
  donGia: number | ""
  tt: number
  tsLabel: string | number
  tax: number
  ghiChu: string
  origPeriod?: string
}

export interface ReconRow {
  invKey?: string
  kyHieu: string
  soHD: string | number
  ngay: Date | string
  tenDoiTac: string
  trangThai: string
  outTH: number
  hdTH: number
  diffTH: number
  outTax: number
  hdTax: number
  diffTax: number
  outPay: number
  hdPay: number
  diffPay: number
}

export interface VatSums {
  rawTH: number
  rawTax: number
  outTH: number
  outTax: number
  origTH: number
  origTax: number
  hdTH: number
  hdTax: number
  hdPay: number
}

export interface DiningCandidate {
  invKey: string
  kyHieu: string
  soHD: string | number
  ngay: Date | string
  tenDoiTac: string
  mstDoiTac: string
  lineCount: number
  totalTH: number
  totalTax: number
  sampleItems: string[]
  matchedKeywords: string[]
  suggested: boolean
}

export interface VatResult {
  direction: Direction
  isCompany: boolean
  periodLabel: string
  detailRows: DetailRow[]
  origPeriodRows: DetailRow[]
  reconRows: ReconRow[]
  processedRawRows: Cell[][]
  sums: VatSums
  counts: { replaced: number; replacing: number; outOfPeriod: number; unknownRel: number; mismatch: number }
  findings: Finding[]
  adjustments: Adjustment[]
  diningCandidates?: DiningCandidate[]
}

// ---- HKD ----
export interface MaspData {
  byCode: Record<string, string>
  byName: Record<string, string>
  rateMeta: Record<string, number>
}

export interface HkdConfig {
  sxPrefixes: string
  bdsKeywords: string
  defaultCat: string
}

export interface HkdDetailRow {
  kyHieu: string
  soHD: string | number
  ngay: Date | string
  khachHang: string
  mst: string
  tenHang: string
  dvt: string
  sl: number
  donGia: number
  thanhTien: number
  isFormulaDonGia: boolean
  maNganh: string
  useLookup: boolean
  ghiChu: string
}

export interface HkdReconRow {
  kyHieu: string
  soHD: string | number
  ngay: Date | string
  tinhChat: string
  rawTotal: number
  outTotal: number
  diff: number
  status: string
}

export interface ProductStat {
  tenHang: string
  maHangRef: string
  count: number
  revenue: number
  maNganh: string
  source: string
}

export interface HkdResult {
  detailRows: HkdDetailRow[]
  reconRows: HkdReconRow[]
  products: ProductStat[]
  counts: { replaced: number; replacing: number; draft: number; ck: number; mismatch: number }
  findings: Finding[]
  adjustments: Adjustment[]
  rateMeta: Record<string, number>
}

export interface LogRow {
  group: string
  ref: string
  content: string
  value: string
}
