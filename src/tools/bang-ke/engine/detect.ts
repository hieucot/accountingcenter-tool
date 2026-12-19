import * as XLSX from "xlsx"

import type { Direction, FieldDef, LedgerFile, Mapping, Period, RawRows } from "./types"
import { isValidDate, norm, toUTCDate } from "./utils"

export function detectHeaderAndMap(rawRows: RawRows, schema: FieldDef[]) {
  let headerRowIdx = 0
  let bestScore = -1
  const allAliases = schema.flatMap((f) => f.aliases.map(norm))
  for (let i = 0; i < Math.min(15, rawRows.length); i++) {
    const r = (rawRows[i] || []).map(norm)
    const score = r.filter((c) => c && allAliases.includes(c)).length
    if (score > bestScore) {
      bestScore = score
      headerRowIdx = i
    }
  }
  const hdr = (rawRows[headerRowIdx] || []).map((v) =>
    String(v ?? "").replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim()
  )
  const hdrNorm = hdr.map(norm)
  const mapping: Mapping = {}
  for (const field of schema) {
    let found = -1
    for (const al of field.aliases) {
      const idx = hdrNorm.indexOf(norm(al))
      if (idx >= 0) {
        found = idx
        break
      }
    }
    if (found < 0 && field.partial) {
      found = hdrNorm.findIndex((h) => field.aliases.some((al) => h.includes(norm(al))))
    }
    mapping[field.key] = found
  }
  return { headerRowIdx, hdr, mapping }
}

export function missingRequired(schema: FieldDef[], mapping: Mapping) {
  return schema.filter((f) => f.required && (mapping[f.key] ?? -1) < 0)
}

/** Bung các ô merge (đặc biệt merge dọc theo hóa đơn) bằng giá trị ô góc trên-trái. */
export function expandSheetMerges(sheet: XLSX.WorkSheet, rawRows: RawRows): RawRows {
  const merges = sheet["!merges"]
  if (!merges?.length) return rawRows
  for (const { s, e } of merges) {
    const topVal = rawRows[s.r]?.[s.c]
    if (topVal === null || topVal === undefined || topVal === "") continue
    for (let r = s.r; r <= e.r; r++) {
      const row = rawRows[r]
      if (!row) continue
      for (let c = s.c; c <= e.c; c++) {
        if (row[c] === null || row[c] === undefined || row[c] === "") {
          row[c] = topVal
        }
      }
    }
  }
  return rawRows
}

/** Đọc sheet đầu tiên của file xlsx thành mảng dòng thô (đã bung merge). */
export async function readWorkbookRows(file: File): Promise<RawRows> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" })
  const sheet = wb.Sheets[wb.SheetNames[0]]
  const rawRows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null }) as RawRows
  return expandSheetMerges(sheet, rawRows)
}

export function buildLedgerFile(fileName: string, rawRows: RawRows, schema: FieldDef[]): LedgerFile {
  return { fileName, rawRows, ...detectHeaderAndMap(rawRows, schema) }
}

export function remapLedgerFile(f: LedgerFile, schema: FieldDef[]): LedgerFile {
  return { ...f, ...detectHeaderAndMap(f.rawRows, schema) }
}

/** Gợi ý kỳ từ tên file (ddMMyyyy-ddMMyyyy) hoặc từ ngày hóa đơn xuất hiện nhiều nhất. */
export function suggestPeriod(
  file: LedgerFile,
  prefer: Period["type"]
): { period: Period; hint: string } | null {
  const fm = file.fileName.match(/(\d{2})(\d{2})(\d{4})\s*[-_]\s*(\d{2})(\d{2})(\d{4})/)
  if (fm) {
    const m1 = Number(fm[2]), y1 = Number(fm[3]), m2 = Number(fm[5]), y2 = Number(fm[6])
    if (y1 === y2 && m1 >= 1 && m2 <= 12) {
      if (m2 - m1 === 2 && (m1 - 1) % 3 === 0) {
        const q = Math.floor((m1 - 1) / 3) + 1
        return { period: { type: "quarter", num: q, year: y1 }, hint: `Tự nhận diện từ tên file: Quý ${q}/${y1}` }
      }
      if (m1 === m2) {
        return { period: { type: "month", num: m1, year: y1 }, hint: `Tự nhận diện từ tên file: Tháng ${m1}/${y1}` }
      }
    }
  }
  const ngayIdx = file.mapping.ngay ?? -1
  if (ngayIdx < 0) return null
  const counts = new Map<string, number>()
  for (let i = file.headerRowIdx + 1; i < file.rawRows.length; i++) {
    const r = file.rawRows[i]
    if (!r || r[ngayIdx] === null || r[ngayIdx] === undefined) continue
    const d = toUTCDate(r[ngayIdx])
    if (isValidDate(d)) {
      const key = `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}`
      counts.set(key, (counts.get(key) || 0) + 1)
    }
  }
  if (!counts.size) return null
  let bestKey = ""
  let bestCnt = -1
  for (const [k, c] of counts) if (c > bestCnt) { bestCnt = c; bestKey = k }
  const [y, m] = bestKey.split("-").map(Number)
  if (prefer === "quarter") {
    const q = Math.floor((m - 1) / 3) + 1
    return { period: { type: "quarter", num: q, year: y }, hint: `Gợi ý theo dữ liệu hóa đơn: Quý ${q}/${y}` }
  }
  return { period: { type: "month", num: m, year: y }, hint: `Gợi ý theo dữ liệu hóa đơn: Tháng ${m}/${y}` }
}

const BUYER_NAME_COL_ALIASES = [
  "Tên người mua hàng",
  "Tên người mua",
  "Tên đơn vị mua",
  "Tên đơn vị mua hàng",
  "Tên khách hàng",
  "Họ tên người mua",
  "Đơn vị mua hàng",
]

const SELLER_NAME_COL_ALIASES = [
  "Tên người bán",
  "Tên người bán hàng",
  "Tên đơn vị bán",
  "Tên đơn vị bán hàng",
  "Đơn vị bán hàng",
  "Người bán",
]

const JUNK_CUSTOMER_VALUES = new Set([
  "tong cong",
  "tong",
  "cong",
  "khach le",
  "khach hang le",
  "nguoi mua khong lay hoa don",
  "khong cung cap",
])

function cleanCustomerName(raw: unknown): string {
  if (raw === null || raw === undefined) return ""
  let s = String(raw).replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim()
  if (!s) return ""
  // Bỏ phần MST dính cuối dòng nếu có (VD: "CÔNG TY TNHH ABC - MST: 0101234567")
  s = s.replace(/\s*(?:[-–—|,(]\s*)?(?:mã số thuế|ma so thue|mst)\s*[:.]?\s*[0-9-]{10,14}\)?\s*$/i, "").trim()
  s = s.replace(/^[-–—:.\s]+|[-–—:.\s]+$/g, "").trim()
  if (s.length < 2) return ""
  if (/^\d[\d\s.,/-]*$/.test(s)) return ""
  if (JUNK_CUSTOMER_VALUES.has(norm(s))) return ""
  return s
}

function findColumnByAliases(hdr: string[], aliases: string[]): number {
  const hdrNorm = hdr.map(norm)
  for (const al of aliases) {
    const idx = hdrNorm.indexOf(norm(al))
    if (idx >= 0) return idx
  }
  return hdrNorm.findIndex((h) => aliases.some((al) => h.includes(norm(al))))
}

function extractCustomerFromPreamble(rawRows: RawRows, headerRowIdx: number): string {
  const limit = Math.min(headerRowIdx, rawRows.length)
  const labelRe =
    /(?:tên\s*(?:đơn\s*vị|người\s*nộp\s*thuế|công\s*ty|doanh\s*nghiệp|người\s*bán|hộ\s*kinh\s*doanh)|đơn\s*vị(?:\s*bán(?:\s*hàng)?)?|người\s*nộp\s*thuế|người\s*bán|công\s*ty|hộ\s*kinh\s*doanh)\s*[:：]\s*(.+)/i
  const entityRe = /^(?:công\s*ty\b|hộ\s*kinh\s*doanh\b|doanh\s*nghiệp\s*tư\s*nhân\b|dntn\b|chi\s*nhánh\b|hợp\s*tác\s*xã\b|htx\b).+/i

  for (let r = 0; r < limit; r++) {
    const row = rawRows[r]
    if (!row) continue
    for (let c = 0; c < row.length; c++) {
      const cell = String(row[c] ?? "").replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim()
      if (!cell) continue
      const lm = cell.match(labelRe)
      if (lm) {
        const candidate = cleanCustomerName(lm[1])
        if (candidate) return candidate
      }
      // Nhãn ở ô hiện tại, giá trị ở ô kế tiếp (VD: ["Đơn vị:", "CÔNG TY TNHH ABC"])
      if (/^(?:tên\s*)?(?:đơn\s*vị|người\s*nộp\s*thuế|người\s*bán|công\s*ty|hộ\s*kinh\s*doanh)\s*[:：]?$/i.test(cell)) {
        for (let k = c + 1; k < Math.min(row.length, c + 4); k++) {
          const candidate = cleanCustomerName(row[k])
          if (candidate) return candidate
        }
      }
      if (entityRe.test(cell)) {
        const candidate = cleanCustomerName(cell)
        if (candidate) return candidate
      }
    }
  }
  return ""
}

/**
 * Tự động nhận diện tên Công ty / HKD của chính đơn vị lập bảng kê:
 * - Mua vào: lấy giá trị xuất hiện nhiều nhất ở cột Tên người mua hàng.
 * - Bán ra: lấy giá trị xuất hiện nhiều nhất ở cột Tên người bán.
 * - Dự phòng (khi file Bán ra không có cột Tên người bán): quét vùng tiêu đề phía trên bảng.
 * - Không tìm thấy thì trả null (không lấy nhầm tên đối tác và không lấy từ tên file).
 */
export function suggestCustomer(
  file: LedgerFile,
  direction: Direction
): { customer: string; hint: string } | null {
  const aliases = direction === "purchase" ? BUYER_NAME_COL_ALIASES : SELLER_NAME_COL_ALIASES
  const colIdx = findColumnByAliases(file.hdr, aliases)
  if (colIdx >= 0) {
    const counts = new Map<string, { display: string; count: number }>()
    for (let i = file.headerRowIdx + 1; i < file.rawRows.length; i++) {
      const r = file.rawRows[i]
      if (!r) continue
      const name = cleanCustomerName(r[colIdx])
      if (!name) continue
      const key = norm(name)
      const prev = counts.get(key)
      if (prev) {
        prev.count++
      } else {
        counts.set(key, { display: name, count: 1 })
      }
    }
    let best: { display: string; count: number } | null = null
    for (const v of counts.values()) {
      if (!best || v.count > best.count) best = v
    }
    if (best) {
      const colLabel = file.hdr[colIdx] || (direction === "purchase" ? "Tên người mua" : "Tên người bán")
      const dirLabel = direction === "purchase" ? "Mua vào" : "Bán ra"
      return {
        customer: best.display,
        hint: `Tự nhận diện từ cột "${colLabel}" (${dirLabel})`,
      }
    }
  }

  const fromPreamble = extractCustomerFromPreamble(file.rawRows, file.headerRowIdx)
  if (fromPreamble) {
    const dirLabel = direction === "purchase" ? "Mua vào" : "Bán ra"
    return {
      customer: fromPreamble,
      hint: `Tự nhận diện từ tiêu đề đầu file (${dirLabel})`,
    }
  }

  return null
}
