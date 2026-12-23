import * as XLSX from "xlsx"

import {
  formatDateVN,
  normalizeDateIso,
  parseWorkbookForCompare,
} from "@/tools/bang-ke-compare/engine/parse"
import type { CompareLineItem } from "@/tools/bang-ke-compare/engine/types"
import type { Period } from "@/tools/bang-ke/engine/types"
import { roundHalfUp } from "@/tools/bang-ke/engine/utils"
import type {
  InvoiceRateBucket,
  NormalizedInvoice,
  ParsedXml01,
  Xml01Option,
  YearlyLedgerSource,
} from "./types"

function stripAccents(s: string): string {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
}

function normHeader(s: unknown): string {
  return stripAccents(String(s ?? ""))
    .toLowerCase()
    .replace(/[^a-z0-9[\]]+/g, " ")
    .trim()
}

function toNum(v: unknown): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0
  if (v == null) return 0
  let s = String(v).trim().replace(/\s+/g, "")
  if (!s) return 0
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) {
    s = s.replace(/\./g, "").replace(",", ".")
  } else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) {
    s = s.replace(/,/g, "")
  } else if (/^-?\d+,\d+$/.test(s)) {
    s = s.replace(",", ".")
  }
  const n = Number(s)
  return Number.isFinite(n) ? n : 0
}

export function classifyInvoiceRateBucket(tsLabel: string | number): InvoiceRateBucket {
  if (typeof tsLabel === "number") {
    const pct = tsLabel > 0 && tsLabel < 1 ? Math.round(tsLabel * 100) : Math.round(tsLabel)
    if (pct === 0) return "0%"
    if (pct === 5) return "5%"
    if (pct === 8) return "8%"
    if (pct === 10) return "10%"
    return "OTHER"
  }
  const s = stripAccents(String(tsLabel || "")).trim().toUpperCase().replace(/\s+/g, "")
  if (!s || s === "KCT" || s === "KKKNT" || s.includes("KHONGCHIU") || s.includes("KHONGKEKHAI")) return "KCT"
  if (s === "0%" || s === "0") return "0%"
  if (s === "5%" || s === "5") return "5%"
  if (s === "8%" || s === "8") return "8%"
  if (s === "10%" || s === "10") return "10%"
  return "OTHER"
}

function parseIsoParts(ngayIso: string): { year: number | null; month: number | null; quarter: number | null } {
  const m = ngayIso.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return { year: null, month: null, quarter: null }
  const year = Number(m[1])
  const month = Number(m[2])
  if (month < 1 || month > 12) return { year, month: null, quarter: null }
  return { year, month, quarter: Math.floor((month - 1) / 3) + 1 }
}

function mapCompareItem(item: CompareLineItem, direction: "sales" | "purchase", idx: number): NormalizedInvoice {
  const ngayIso = item.ngay || ""
  const parts = parseIsoParts(ngayIso)
  const thanhTien = roundHalfUp(item.thanhTien)
  const tienThue = roundHalfUp(item.tienThue)
  const tongTT = roundHalfUp(item.tongTT || thanhTien + tienThue)

  // Infer rateBucket if thueSuat is blank but tienThue & thanhTien are known
  let rateBucket = classifyInvoiceRateBucket(item.thueSuat)
  let thueSuat = item.thueSuat
  if (!thueSuat && thanhTien !== 0 && tienThue !== 0) {
    const ratio = Math.round((Math.abs(tienThue) / Math.abs(thanhTien)) * 100)
    if (ratio === 5 || ratio === 8 || ratio === 10) {
      thueSuat = `${ratio}%`
      rateBucket = `${ratio}%` as InvoiceRateBucket
    }
  }

  return {
    id: `${direction}-${item.rowNum}-${idx}`,
    direction,
    rowNum: item.rowNum,
    kyHieu: item.kyHieu,
    soHD: item.soHD,
    ngayIso,
    ngayVN: formatDateVN(ngayIso),
    year: parts.year,
    month: parts.month,
    quarter: parts.quarter,
    tenKH: item.tenKH,
    mst: item.mst,
    tenHang: item.tenHang,
    thanhTien,
    thueSuat: thueSuat || (rateBucket === "KCT" ? "KCT" : ""),
    rateBucket,
    tienThue,
    tongTT,
    ghiChu: item.ghiChu,
  }
}

export function parseYearlyLedgerWorkbook(
  buf: ArrayBuffer | Uint8Array,
  fileName: string
): YearlyLedgerSource {
  const parsed = parseWorkbookForCompare(buf, fileName)
  const salesSheet = parsed.salesSheetName ? parsed.sheets[parsed.salesSheetName] : null
  const purchaseSheet = parsed.purchaseSheetName ? parsed.sheets[parsed.purchaseSheetName] : null

  const salesInvoices = (salesSheet?.items ?? []).map((it, idx) => mapCompareItem(it, "sales", idx))
  const purchaseInvoices = (purchaseSheet?.items ?? []).map((it, idx) => mapCompareItem(it, "purchase", idx))

  const yearFreq = new Map<number, number>()
  for (const inv of [...salesInvoices, ...purchaseInvoices]) {
    if (inv.year && inv.year >= 2000 && inv.year <= 2100) {
      yearFreq.set(inv.year, (yearFreq.get(inv.year) ?? 0) + 1)
    }
  }
  const detectedYears = Array.from(yearFreq.entries())
    .sort((a, b) => b[1] - a[1] || b[0] - a[0])
    .map(([y]) => y)

  return {
    fileName,
    salesSheetName: parsed.salesSheetName,
    purchaseSheetName: parsed.purchaseSheetName,
    salesInvoices,
    purchaseInvoices,
    detectedYears,
  }
}

function normalizePeriodCode(raw: unknown): string {
  const s = stripAccents(String(raw ?? "")).trim().toUpperCase()
  if (!s) return ""
  const qMatch = s.match(/^(?:Q|QUY)\s*0?([1-4])$/)
  if (qMatch) return `Q${qMatch[1]}`
  const tMatch = s.match(/^(?:T|THANG|M)\s*0?(\d{1,2})$/)
  if (tMatch) {
    const num = Number(tMatch[1])
    if (num >= 1 && num <= 12) return `T${String(num).padStart(2, "0")}`
  }
  return s
}

function extractBannerCompanyInfo(aoa: unknown[][]): { mst: string; tenNNT: string } {
  let mst = ""
  let tenNNT = ""
  for (let r = 0; r < Math.min(aoa.length, 6); r++) {
    for (const cell of aoa[r] || []) {
      const s = String(cell ?? "").trim()
      if (!s) continue
      const mstMatch = s.match(/MST\s*[:：]?\s*([0-9-]{10,14})/i)
      if (mstMatch && !mst) mst = mstMatch[1]
      if (
        !tenNNT &&
        !s.toUpperCase().startsWith("MST") &&
        !s.toUpperCase().includes("DỮ LIỆU PHẲNG") &&
        !s.toUpperCase().includes("TỔNG HỢP") &&
        s.length >= 4 &&
        s.length <= 160
      ) {
        tenNNT = s
      }
    }
  }
  return { mst, tenNNT }
}

/**
 * Đọc file Excel Tổng hợp Tờ khai 01/GTGT (.xlsm / .xlsx) xuất từ tool tax-xml (sheet "Data").
 */
export function parseTongHopExcel01(
  buf: ArrayBuffer | Uint8Array,
  fileName: string
): Xml01Option[] {
  const wb = XLSX.read(buf, { type: "array", cellDates: true })
  // Prefer sheet named "Data" (case-insensitive), otherwise scan all sheets
  const candidateNames = [
    ...wb.SheetNames.filter((n) => normHeader(n) === "data"),
    ...wb.SheetNames.filter((n) => normHeader(n) !== "data"),
  ]

  for (const sheetName of candidateNames) {
    const ws = wb.Sheets[sheetName]
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: null })
    let headerIdx = -1
    const col: Record<string, number> = {}

    for (let r = 0; r < Math.min(aoa.length, 15); r++) {
      const row = aoa[r] || []
      const map: Record<string, number> = {}
      row.forEach((cell, idx) => {
        const h = normHeader(cell)
        if (!h) return
        if (map.year == null && h === "nam") map.year = idx
        else if (map.period == null && (h === "ky" || h === "ky ke khai")) map.period = idx
        else if (map.submitStatus == null && h.includes("trang thai")) map.submitStatus = idx
        else if (map.soLan == null && (h.includes("so lan") || h === "lan bs")) map.soLan = idx
        else if (map.submitDate == null && h.includes("ngay nop")) map.submitDate = idx
        else if (map.fileName == null && h.includes("ten file")) map.fileName = idx
        else if (h.includes("[22]")) map.ct22 = idx
        else if (h.includes("[23]")) map.ct23 = idx
        else if (h.includes("[24]")) map.ct24 = idx
        else if (h.includes("[25]")) map.ct25 = idx
        else if (h.includes("[26]")) map.ct26 = idx
        else if (h.includes("[27]")) map.ct27 = idx
        else if (h.includes("[28]")) map.ct28 = idx
        else if (h.includes("[29]")) map.ct29 = idx
        else if (h.includes("[30]")) map.ct30 = idx
        else if (h.includes("[31]")) map.ct31 = idx
        else if (h.includes("[32a]")) map.ct32a = idx
        else if (h.includes("[32]")) map.ct32 = idx
        else if (h.includes("[33]")) map.ct33 = idx
        else if (h.includes("[34]")) map.ct34 = idx
        else if (h.includes("[35]")) map.ct35 = idx
        else if (h.includes("[36]")) map.ct36 = idx
        else if (h.includes("[37]")) map.ct37 = idx
        else if (h.includes("[38]")) map.ct38 = idx
        else if (h.includes("[40]")) map.ct40 = idx
        else if (h.includes("[43]")) map.ct43 = idx
      })

      if (map.year != null && map.period != null && (map.ct23 != null || map.ct27 != null || map.ct34 != null)) {
        headerIdx = r
        Object.assign(col, map)
        break
      }
    }

    if (headerIdx < 0) continue

    const banner = extractBannerCompanyInfo(aoa)
    const hasRateDetail = col.ct29 != null || col.ct30 != null || col.ct32 != null
    const options: Xml01Option[] = []

    for (let r = headerIdx + 1; r < aoa.length; r++) {
      const row = aoa[r] || []
      const rawYear = String(row[col.year] ?? "").trim()
      const period = normalizePeriodCode(row[col.period])
      if (!rawYear || !/^\d{4}$/.test(rawYear) || !period) continue

      const rowFileName = col.fileName != null ? String(row[col.fileName] ?? "").trim() : ""
      if (rowFileName === "Nhap_Lieu_Thu_Cong") {
        // Only include manual row if at least one indicator is non-zero
        const anyVal = [col.ct23, col.ct24, col.ct25, col.ct26, col.ct27, col.ct28].some(
          (ci) => ci != null && toNum(row[ci]) !== 0
        )
        if (!anyVal) continue
      }

      const submitStatus =
        col.submitStatus != null ? String(row[col.submitStatus] ?? "").trim() || "ChinhThuc" : "ChinhThuc"
      let soLan = col.soLan != null ? Math.round(toNum(row[col.soLan])) : 0
      if (soLan === 0 && /BS\d+/i.test(submitStatus)) {
        const m = submitStatus.match(/BS(\d+)/i)
        if (m) soLan = Number(m[1]) || 0
      }

      const rawDate = col.submitDate != null ? row[col.submitDate] : ""
      const submitDateIso = normalizeDateIso(rawDate)

      const val = (k: string) => (col[k] != null ? roundHalfUp(toNum(row[col[k]])) : 0)
      const ct22 = val("ct22")
      const ct23 = val("ct23")
      const ct24 = val("ct24")
      const ct25 = val("ct25")
      const ct26 = val("ct26")
      const ct29 = val("ct29")
      const ct30 = val("ct30")
      const ct31 = val("ct31")
      const ct32 = val("ct32")
      const ct32a = val("ct32a")
      const ct33 = val("ct33")
      const ct27 = val("ct27") || ct29 + ct30 + ct32 + ct32a
      const ct28 = val("ct28") || ct31 + ct33
      const ct34 = val("ct34") || ct26 + ct27
      const ct35 = val("ct35") || ct28
      const ct36 = col.ct36 != null && row[col.ct36] != null && row[col.ct36] !== "" ? val("ct36") : ct35 - ct25
      const ct37 = val("ct37")
      const ct38 = val("ct38")
      const ct40 = val("ct40")
      const ct43 = val("ct43")

      const indicators: ParsedXml01 = {
        ct22,
        ct23,
        ct24,
        ct25,
        ct26,
        ct27,
        ct28,
        ct29,
        ct30,
        ct31,
        ct32,
        ct32a,
        ct33,
        ct34,
        ct35,
        ct36,
        ct37,
        ct38,
        ct40,
        ct43,
        hasRateDetail,
      }

      options.push({
        id: `excel-${fileName}-${rawYear}-${period}-${submitStatus}-${soLan}-${r}`,
        fileName: rowFileName || `${fileName} (${period}/${rawYear})`,
        source: "excel",
        mst: banner.mst,
        tenNNT: banner.tenNNT,
        year: rawYear,
        period,
        submitStatus,
        soLan,
        submitDate: submitDateIso,
        rawXml: "",
        indicators,
      })
    }

    if (options.length > 0) return options
  }

  return []
}

/**
 * Sắp xếp danh sách tờ khai ưu tiên bản Bổ sung mới nhất (4A):
 * 1. Số lần bổ sung (soLan) cao nhất
 * 2. Ngày nộp (submitDate) mới nhất
 * 3. Ưu tiên nguồn XML (đủ chỉ tiêu thuế suất [29]–[33]) nếu trùng hoàn toàn
 */
export function sortXml01LatestFirst(options: Xml01Option[]): Xml01Option[] {
  return [...options].sort((a, b) => {
    if (b.soLan !== a.soLan) return b.soLan - a.soLan
    const dateCmp = String(b.submitDate || "").localeCompare(String(a.submitDate || ""))
    if (dateCmp !== 0) return dateCmp
    const srcA = a.source === "excel" ? 0 : 1
    const srcB = b.source === "excel" ? 0 : 1
    return srcB - srcA
  })
}

export function pickLatestXmlForPeriod(
  options: Xml01Option[],
  year: number | string,
  periodKey: string
): Xml01Option | null {
  const y = String(year)
  const matched = options.filter((o) => o.year === y && o.period === periodKey)
  if (!matched.length) return null
  return sortXml01LatestFirst(matched)[0]
}

export function detectPeriodTypeFromXmls(options: Xml01Option[]): Period["type"] | null {
  let qCount = 0
  let mCount = 0
  for (const o of options) {
    if (/^Q[1-4]$/.test(o.period)) qCount++
    else if (/^T(0[1-9]|1[0-2])$/.test(o.period)) mCount++
  }
  if (qCount === 0 && mCount === 0) return null
  return mCount > qCount ? "month" : "quarter"
}

export function formatSubmitDateVN(dateStr: string): string {
  const iso = normalizeDateIso(dateStr)
  return formatDateVN(iso)
}
