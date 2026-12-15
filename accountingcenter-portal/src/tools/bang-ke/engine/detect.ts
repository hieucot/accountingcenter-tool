import * as XLSX from "xlsx"

import type { FieldDef, LedgerFile, Mapping, RawRows } from "./types"
import { isValidDate, norm, toUTCDate } from "./utils"
import type { Period } from "./types"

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
