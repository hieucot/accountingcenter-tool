import * as XLSX from "xlsx"

import type { Computed } from "@/tools/bang-ke/state"
import type { CompareLineItem, ParsedLedgerSheet, ParsedUserWorkbook } from "./types"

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
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
}

function toNum(v: unknown): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0
  if (v == null) return 0
  let s = String(v).trim()
  if (!s) return 0
  // Remove currency/spaces
  s = s.replace(/\s+/g, "")
  // Vietnamese/European style: 1.234.567,89 vs US style: 1,234,567.89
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

export function normalizeDateIso(v: unknown): string {
  if (v == null || v === "") return ""
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    const y = v.getFullYear()
    const m = String(v.getMonth() + 1).padStart(2, "0")
    const d = String(v.getDate()).padStart(2, "0")
    return `${y}-${m}-${d}`
  }
  if (typeof v === "number" && v > 20000 && v < 90000) {
    const parsed = XLSX.SSF.parse_date_code(v)
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${parsed.y}-${String(parsed.m).padStart(2, "0")}-${String(parsed.d).padStart(2, "0")}`
    }
  }
  const s = String(v).trim()
  const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/)
  if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`
  const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/)
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`
  return s
}

export function formatDateVN(iso: string): string {
  const s = String(iso || "").trim()
  if (!s) return ""
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (m) return `${m[3]}/${m[2]}/${m[1]}`
  return s
}

export function normalizeTaxRate(v: unknown): string {
  if (v == null || v === "") return ""
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return ""
    const pct = v > 0 && v < 1 ? Math.round(v * 1000) / 10 : Math.round(v * 10) / 10
    return `${pct}%`
  }
  const raw = String(v).trim()
  if (!raw) return ""
  const up = stripAccents(raw).toUpperCase().replace(/\s+/g, "")
  if (up.includes("KCT") || up.includes("KHONGCHIU")) return "KCT"
  if (up.includes("KKKNT") || up.includes("KHONGKEKHAI")) return "KKKNT"
  if (up === "KHAC") return "KHAC"
  const m = up.match(/^(\d+(?:[.,]\d+)?)%?$/)
  if (m) {
    const num = Number(m[1].replace(",", "."))
    if (Number.isFinite(num)) {
      const pct = num > 0 && num < 1 && !up.includes("%") ? Math.round(num * 1000) / 10 : Math.round(num * 10) / 10
      return `${pct}%`
    }
  }
  return raw
}

interface ColMap {
  stt: number
  kyHieu: number
  soHD: number
  ngay: number
  tenKH: number
  mst: number
  tenHang: number
  dvt: number
  sl: number
  donGia: number
  thanhTien: number
  thueSuat: number
  tienThue: number
  tongTT: number
  ghiChu: number
}

function detectColumns(row: unknown[]): ColMap | null {
  const map: ColMap = {
    stt: -1, kyHieu: -1, soHD: -1, ngay: -1, tenKH: -1, mst: -1,
    tenHang: -1, dvt: -1, sl: -1, donGia: -1, thanhTien: -1,
    thueSuat: -1, tienThue: -1, tongTT: -1, ghiChu: -1,
  }
  row.forEach((cell, idx) => {
    const h = normHeader(cell)
    if (!h) return
    if (map.stt < 0 && h === "stt") map.stt = idx
    else if (map.kyHieu < 0 && (h.includes("ky hieu") || h === "kh hd" || h === "khhd")) map.kyHieu = idx
    else if (map.soHD < 0 && (h.includes("so hoa don") || h === "so hd" || h === "sohd" || h === "shd")) map.soHD = idx
    else if (map.ngay < 0 && (h.includes("ngay hoa don") || h === "ngay hd" || h.includes("ngay lap") || h === "ngay")) map.ngay = idx
    else if (
      map.tenKH < 0 &&
      (h.includes("ten khach hang") || h.includes("ten nguoi ban") || h.includes("ten nguoi mua") || h.includes("nha cung cap") || h === "khach hang" || h === "ten don vi")
    ) map.tenKH = idx
    else if (map.mst < 0 && (h.includes("ma so thue") || h === "mst" || h.startsWith("mst "))) map.mst = idx
    else if (map.tenHang < 0 && (h.includes("ten hang") || h.includes("hang hoa") || h.includes("ten hhdv") || h === "dien giai")) map.tenHang = idx
    else if (map.dvt < 0 && (h.includes("don vi tinh") || h === "dvt")) map.dvt = idx
    else if (map.sl < 0 && (h.includes("so luong") || h === "sl")) map.sl = idx
    else if (map.donGia < 0 && h.includes("don gia")) map.donGia = idx
    else if (map.thanhTien < 0 && (h.includes("thanh tien") || h.includes("chua thue") || h.includes("doanh so"))) map.thanhTien = idx
    else if (map.thueSuat < 0 && (h.includes("thue suat") || h === "ts")) map.thueSuat = idx
    else if (map.tienThue < 0 && (h.includes("tien thue") || h.includes("thue gtgt"))) map.tienThue = idx
    else if (map.tongTT < 0 && (h.includes("tong tien") || h.includes("tong thanh toan") || h.includes("tong cong"))) map.tongTT = idx
    else if (map.ghiChu < 0 && h.includes("ghi chu")) map.ghiChu = idx
  })
  // Valid ledger header must have at least soHD and (thanhTien or tongTT)
  if (map.soHD >= 0 && (map.thanhTien >= 0 || map.tongTT >= 0)) return map
  return null
}

function isTotalOrFooterRow(row: unknown[], cols: ColMap): boolean {
  const firstCells = [row[0], row[1], row[2], cols.stt >= 0 ? row[cols.stt] : undefined]
    .filter((v) => v != null && String(v).trim() !== "")
    .map((v) => normHeader(v))
  const hasSummaryKeyword = firstCells.some(
    (t) => t === "tong cong" || t === "tong" || t === "cong" || t.startsWith("tong cong") || t === "nguoi ke"
  )
  const soHDVal = cols.soHD >= 0 ? String(row[cols.soHD] ?? "").trim() : ""
  if (hasSummaryKeyword && !soHDVal) return true
  return false
}

export function parseLedgerSheet(ws: XLSX.WorkSheet, sheetName: string): ParsedLedgerSheet | null {
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: null })
  let headerRow = -1
  let cols: ColMap | null = null
  const scanLimit = Math.min(aoa.length, 25)
  for (let r = 0; r < scanLimit; r++) {
    const found = detectColumns(aoa[r] || [])
    if (found) {
      headerRow = r
      cols = found
      break
    }
  }
  if (!cols || headerRow < 0) return null

  const items: CompareLineItem[] = []
  for (let r = headerRow + 1; r < aoa.length; r++) {
    const row = aoa[r] || []
    if (isTotalOrFooterRow(row, cols)) break

    const soHD = String(row[cols.soHD] ?? "").trim()
    const kyHieu = cols.kyHieu >= 0 ? String(row[cols.kyHieu] ?? "").trim() : ""
    const ngay = cols.ngay >= 0 ? normalizeDateIso(row[cols.ngay]) : ""
    const tenKH = cols.tenKH >= 0 ? String(row[cols.tenKH] ?? "").trim() : ""
    const mst = cols.mst >= 0 ? String(row[cols.mst] ?? "").trim() : ""
    const tenHang = cols.tenHang >= 0 ? String(row[cols.tenHang] ?? "").trim() : ""
    const dvt = cols.dvt >= 0 ? String(row[cols.dvt] ?? "").trim() : ""
    const sl = cols.sl >= 0 ? toNum(row[cols.sl]) : 0
    const donGia = cols.donGia >= 0 ? toNum(row[cols.donGia]) : 0
    const thanhTien = cols.thanhTien >= 0 ? toNum(row[cols.thanhTien]) : 0
    const thueSuat = cols.thueSuat >= 0 ? normalizeTaxRate(row[cols.thueSuat]) : ""
    const tienThue = cols.tienThue >= 0 ? toNum(row[cols.tienThue]) : 0
    const rawTong = cols.tongTT >= 0 ? toNum(row[cols.tongTT]) : 0
    const tongTT = cols.tongTT >= 0 && (rawTong !== 0 || (thanhTien === 0 && tienThue === 0)) ? rawTong : thanhTien + tienThue
    const ghiChu = cols.ghiChu >= 0 ? String(row[cols.ghiChu] ?? "").trim() : ""

    // Skip blank separator rows (no invoice number and no amounts)
    if (!soHD && thanhTien === 0 && tienThue === 0 && tongTT === 0) continue
    // Skip stray rows after data that have no invoice number (e.g. blank formula rows)
    if (!soHD) continue

    items.push({
      rowNum: r + 1,
      kyHieu,
      soHD,
      ngay,
      tenKH,
      mst,
      tenHang,
      dvt,
      sl,
      donGia,
      thanhTien,
      thueSuat,
      tienThue,
      tongTT,
      ghiChu,
    })
  }

  return {
    sheetName,
    hasKyHieu: cols.kyHieu >= 0 && items.some((it) => Boolean(it.kyHieu)),
    headerRow: headerRow + 1,
    items,
  }
}

function matchSheetRole(name: string): "sales" | "purchase" | "detail" | null {
  const n = normHeader(name)
  if (n.includes("ban ra") || n === "br" || n.includes("banra")) return "sales"
  if (n.includes("mua vao") || n === "mv" || n.includes("muavao")) return "purchase"
  if (n === "chi tiet") return "detail"
  return null
}

export function parseWorkbookForCompare(buf: ArrayBuffer | Uint8Array, fileName: string): ParsedUserWorkbook {
  const wb = XLSX.read(buf, { type: "array", cellDates: true })
  const sheets: Record<string, ParsedLedgerSheet> = {}
  let salesSheetName: string | null = null
  let purchaseSheetName: string | null = null
  let detailSheetName: string | null = null

  for (const name of wb.SheetNames) {
    const parsed = parseLedgerSheet(wb.Sheets[name], name)
    if (!parsed) continue
    sheets[name] = parsed
    const role = matchSheetRole(name)
    if (role === "sales" && !salesSheetName) salesSheetName = name
    else if (role === "purchase" && !purchaseSheetName) purchaseSheetName = name
    else if (role === "detail" && !detailSheetName) detailSheetName = name
  }

  // Fallback for single-direction file exported from tool bang-ke (sheet "Chi tiết")
  if (!salesSheetName && !purchaseSheetName && detailSheetName) {
    const fn = normHeader(fileName)
    if (fn.includes("mua vao") || fn.includes("muavao")) purchaseSheetName = detailSheetName
    else salesSheetName = detailSheetName
  }

  return {
    fileName,
    sheetNames: Object.keys(sheets),
    salesSheetName,
    purchaseSheetName,
    sheets,
  }
}

export function itemsFromBangKeComputed(computed: Computed): {
  sales: CompareLineItem[] | null
  purchase: CompareLineItem[] | null
} {
  let sales: CompareLineItem[] | null = null
  if (computed.salesVat) {
    sales = computed.salesVat.detailRows.map((d, idx) => ({
      rowNum: idx + 2,
      kyHieu: d.kyHieu || "",
      soHD: String(d.soHD ?? ""),
      ngay: normalizeDateIso(d.ngay),
      tenKH: d.tenKH || "",
      mst: d.mst || "",
      tenHang: d.tenHang || "",
      dvt: d.dvt || "",
      sl: Number(d.sl) || 0,
      donGia: Number(d.donGia) || 0,
      thanhTien: d.tt || 0,
      thueSuat: normalizeTaxRate(d.tsLabel),
      tienThue: d.tax || 0,
      tongTT: (d.tt || 0) + (d.tax || 0),
      ghiChu: d.ghiChu || "",
    }))
  } else if (computed.hkd) {
    sales = computed.hkd.detailRows.map((d, idx) => ({
      rowNum: idx + 2,
      kyHieu: d.kyHieu || "",
      soHD: String(d.soHD ?? ""),
      ngay: normalizeDateIso(d.ngay),
      tenKH: d.khachHang || "",
      mst: d.mst || "",
      tenHang: d.tenHang || "",
      dvt: d.dvt || "",
      sl: d.sl || 0,
      donGia: d.donGia || 0,
      thanhTien: d.thanhTien || 0,
      thueSuat: "",
      tienThue: 0,
      tongTT: d.thanhTien || 0,
      ghiChu: d.ghiChu || "",
    }))
  }

  let purchase: CompareLineItem[] | null = null
  if (computed.purchase) {
    purchase = computed.purchase.detailRows.map((d, idx) => ({
      rowNum: idx + 2,
      kyHieu: d.kyHieu || "",
      soHD: String(d.soHD ?? ""),
      ngay: normalizeDateIso(d.ngay),
      tenKH: d.tenKH || "",
      mst: d.mst || "",
      tenHang: d.tenHang || "",
      dvt: d.dvt || "",
      sl: Number(d.sl) || 0,
      donGia: Number(d.donGia) || 0,
      thanhTien: d.tt || 0,
      thueSuat: normalizeTaxRate(d.tsLabel),
      tienThue: d.tax || 0,
      tongTT: (d.tt || 0) + (d.tax || 0),
      ghiChu: d.ghiChu || "",
    }))
  }

  return { sales, purchase }
}
