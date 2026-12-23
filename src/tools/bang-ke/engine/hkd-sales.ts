import * as XLSX from "xlsx"

import type {
  Adjustment,
  Cell,
  Finding,
  HkdConfig,
  HkdDetailRow,
  HkdReconRow,
  HkdResult,
  LedgerFile,
  MaspData,
  ProductStat,
  RawRows,
} from "./types"
import { isValidDate, norm, parseSoHD, roundHalfUp, str, toUTCDate } from "./utils"

export const CAT_INFO: Record<string, { name: string; rate: number | null }> = {
  TM: { name: "Thương mại (phân phối, bán lẻ hàng hóa)", rate: 0.01 },
  SX: { name: "Sản xuất, chế biến, ăn uống tự làm", rate: 0.03 },
  DV: { name: "Dịch vụ", rate: 0.05 },
  BDS: { name: "Cho thuê mặt bằng / tài sản", rate: null },
}

export const DEFAULT_HKD_CONFIG: HkdConfig = {
  sxPrefixes: "BB,BK,CF,COM,PHT,SP",
  bdsKeywords: "cho thuê mặt bằng,cho thuê tài sản",
  defaultCat: "TM",
}

export const EMPTY_MASP: MaspData = { byCode: {}, byName: {}, rateMeta: {} }

export function parseMaspRows(rows: RawRows): MaspData {
  const out: MaspData = { byCode: {}, byName: {}, rateMeta: {} }
  if (rows.length < 2) return out
  const hdr = rows[0].map(norm)
  const find = (pred: (h: string) => boolean, fallback: number) => {
    const i = hdr.findIndex(pred)
    return i >= 0 ? i : fallback
  }
  const cMa = find((h) => h === "mã hàng", 2)
  const cBc = find((h) => h === "mã vạch", 3)
  const cTen = find((h) => h === "tên hàng", 4)
  const cTax = find((h) => h.includes("tỷ lệ") || h.includes("tỉ lệ") || h.includes("thuế"), 5)
  const cCodeCat = hdr.findIndex((h) => h.includes("mã ngành"))
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i]
    if (!r) continue
    const ma = str(r[cMa]), bc = str(r[cBc]), ten = str(r[cTen]), tax = str(r[cTax])
    let cat = cCodeCat >= 0 && r[cCodeCat] ? str(r[cCodeCat]).toUpperCase() : ""
    if (!cat) {
      if (tax.includes("1%")) { cat = "TM"; out.rateMeta.TM = 0.01 }
      else if (tax.includes("3%")) { cat = "SX"; out.rateMeta.SX = 0.03 }
      else if (tax.includes("5%")) { cat = "DV"; out.rateMeta.DV = 0.05 }
      else if (tax.includes("2%")) { cat = "KHAC2"; out.rateMeta.KHAC2 = 0.02 }
      else if (tax) cat = tax.toUpperCase()
    }
    if (!cat) continue
    if (ma) out.byCode[ma.toUpperCase()] = cat
    if (bc) out.byCode[bc.toUpperCase()] = cat
    if (ten) out.byName[ten.toUpperCase()] = cat
  }
  return out
}

export async function readMaspFile(file: File): Promise<MaspData> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" })
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: null }) as RawRows
  return parseMaspRows(rows)
}

interface HkdInv {
  invKey: string
  kyHieu: string
  maHD: string
  soHD: string | number
  ngay: Date | string
  tinhChat: string
  trangThaiCQT: string
  khachHang: string
  mst: string
  rawTotal: number
  items: { maHang: string; tenHang: string; dvt: string; sl: number; donGia: number; thanhTien: number; tiLeCK: number; tienCK: number }[]
}

export interface HkdOptions {
  masp: MaspData
  config: HkdConfig
  /** Ngành người dùng chọn: key = tên hàng IN HOA */
  catOverrides: Record<string, string>
}

export function processHkdSales(file: LedgerFile, opts: HkdOptions): HkdResult {
  const { masp, config, catOverrides } = opts
  const sxPrefixes = config.sxPrefixes.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean)
  const bdsKws = config.bdsKeywords.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean)

  const classify = (maHang: string, tenHang: string) => {
    const ma = maHang.trim().toUpperCase()
    const ten = tenHang.trim().toUpperCase()
    if (ten && catOverrides[ten]) return { maNganh: catOverrides[ten], source: "Người dùng chọn" }
    if (bdsKws.some((kw) => ten.includes(kw))) return { maNganh: "BDS", source: "Quy tắc BĐS" }
    if (ma && masp.byCode[ma]) return { maNganh: masp.byCode[ma], source: "MASP.xlsx (Mã hàng)" }
    if (ten && masp.byName[ten]) return { maNganh: masp.byName[ten], source: "MASP.xlsx (Tên hàng)" }
    if (ma === "BK038" || ten.includes("RON BIỂN")) return { maNganh: "TM", source: "Ngoài MASP (tự phân loại)" }
    if (sxPrefixes.some((p) => ma.startsWith(p))) return { maNganh: "SX", source: "Ngoài MASP (tự phân loại)" }
    return { maNganh: config.defaultCat, source: "Ngoài MASP (mặc định)" }
  }

  const { rawRows, headerRowIdx, mapping: m } = file
  const val = (r: Cell[], k: string): Cell | null => {
    const idx = m[k] ?? -1
    return idx >= 0 && r[idx] !== null && r[idx] !== undefined ? r[idx] : null
  }

  const invoices = new Map<string, HkdInv>()
  for (let i = headerRowIdx + 1; i < rawRows.length; i++) {
    const r = rawRows[i]
    if (!r) continue
    const kyHieu = str(val(r, "kyHieu"))
    const maHD = str(val(r, "maHD"))
    const soHDRaw = val(r, "soHD")
    if (!kyHieu && !maHD && (soHDRaw === null || soHDRaw === "")) continue
    const parsedSoHD = parseSoHD(soHDRaw)
    const soHD = parsedSoHD !== "" ? parsedSoHD : 0
    const invKey = soHD === 0 || soHD === "0" ? `${kyHieu}||${maHD || i}||0` : `${kyHieu}||${soHD}`
    const thanhTien = Number(val(r, "thanhTien")) || 0
    if (!invoices.has(invKey)) {
      invoices.set(invKey, {
        invKey, kyHieu, maHD, soHD: soHD as string | number, ngay: toUTCDate(val(r, "ngay")),
        tinhChat: str(val(r, "tinhChat")) || "Hóa đơn gốc",
        trangThaiCQT: str(val(r, "trangThaiCQT")),
        khachHang: str(val(r, "tenKH")) || str(val(r, "hoTen")),
        mst: str(val(r, "mst")), rawTotal: 0, items: [],
      })
    }
    const inv = invoices.get(invKey)!
    inv.rawTotal += thanhTien
    inv.items.push({
      maHang: str(val(r, "maHang")), tenHang: str(val(r, "tenHang")), dvt: str(val(r, "dvt")),
      sl: Number(val(r, "sl")) || 0, donGia: Number(val(r, "donGia")) || 0, thanhTien,
      tiLeCK: Number(val(r, "tiLeCK")) || 0, tienCK: Number(val(r, "tienCK")) || 0,
    })
  }

  const detailRows: HkdDetailRow[] = []
  const reconRows: HkdReconRow[] = []
  const findings: Finding[] = []
  const adjustments: Adjustment[] = []
  const productStats = new Map<string, ProductStat>()
  const counts = { replaced: 0, replacing: 0, draft: 0, ck: 0, mismatch: 0 }

  for (const inv of invoices.values()) {
    const notesBase: string[] = []
    const ngayOk = isValidDate(inv.ngay) ? inv.ngay : null
    if (inv.trangThaiCQT === "Đang phát hành" || inv.soHD === 0 || inv.soHD === "0") {
      notesBase.push("Đang phát hành")
      counts.draft++
      findings.push({
        id: `dr:${inv.invKey}`, kind: "draft", severity: "warn", needsDecision: false, direction: "sales",
        invKey: inv.invKey, kyHieu: inv.kyHieu, soHD: inv.soHD, ngay: ngayOk,
        title: "HĐ đang phát hành / chưa có số", detail: "Kiểm tra lại trạng thái trên cổng CQT trước khi kê khai.",
      })
    }
    if (inv.tinhChat === "Hóa đơn bị thay thế") {
      counts.replaced++
      detailRows.push({
        kyHieu: inv.kyHieu, soHD: inv.soHD, ngay: inv.ngay, khachHang: inv.khachHang, mst: inv.mst,
        tenHang: "", dvt: "", sl: 0, donGia: 0, thanhTien: 0, isFormulaDonGia: false, maNganh: "", useLookup: false,
        ghiChu: ["Hóa đơn đã bị thay thế", ...notesBase].join(" | "),
      })
      reconRows.push({
        kyHieu: inv.kyHieu, soHD: inv.soHD, ngay: inv.ngay, tinhChat: inv.tinhChat, rawTotal: inv.rawTotal,
        outTotal: 0, diff: -inv.rawTotal, status: inv.rawTotal === 0 ? "Đã thay thế (0đ - Khớp)" : "Đã thay thế -> 0đ",
      })
      continue
    }
    if (inv.tinhChat === "Hóa đơn thay thế") { notesBase.push("Hóa đơn thay thế"); counts.replacing++ }
    else if (inv.tinhChat === "Hóa đơn điều chỉnh") notesBase.push("Hóa đơn điều chỉnh")

    const ckItems = inv.items.filter((it) => it.maHang.toUpperCase() === "CK")
    const normalItems = inv.items.filter((it) => it.maHang.toUpperCase() !== "CK")
    const totalCK = ckItems.reduce((s, it) => s + it.thanhTien, 0)
    let allocations = normalItems.map(() => 0)
    if (totalCK !== 0 && normalItems.length > 0) {
      const sumTT = normalItems.reduce((s, it) => s + it.thanhTien, 0)
      if (sumTT !== 0) {
        allocations = normalItems.map((it) => roundHalfUp(totalCK * (it.thanhTien / sumTT)))
        const rem = totalCK - allocations.reduce((s, a) => s + a, 0)
        if (rem !== 0) {
          let maxIdx = 0
          for (let k = 1; k < normalItems.length; k++) {
            if (Math.abs(normalItems[k].thanhTien) > Math.abs(normalItems[maxIdx].thanhTien)) maxIdx = k
          }
          allocations[maxIdx] += rem
        }
        adjustments.push({
          invKey: inv.invKey, kyHieu: inv.kyHieu, soHD: inv.soHD, type: "Phân bổ chiết khấu",
          amount: totalCK, note: `Phân bổ ${totalCK.toLocaleString()}đ CK vào ${normalItems.length} dòng hàng`,
        })
      }
    }

    let invOutTotal = 0
    normalItems.forEach((it, idx) => {
      const alloc = allocations[idx]
      const finalTT = roundHalfUp(it.thanhTien + alloc)
      invOutTotal += finalTT
      const lineNotes = [...notesBase]
      let isFormula = false
      let donGiaVal = it.donGia
      if (it.tienCK !== 0 || it.tiLeCK !== 0 || alloc !== 0) {
        isFormula = true
        donGiaVal = it.sl !== 0 ? finalTT / it.sl : 0
        lineNotes.push("CK")
        counts.ck++
      }
      const cls = classify(it.maHang, it.tenHang)
      if (it.tenHang) {
        let ps = productStats.get(it.tenHang)
        if (!ps) {
          ps = { tenHang: it.tenHang, maHangRef: it.maHang, count: 0, revenue: 0, maNganh: cls.maNganh, source: cls.source }
          productStats.set(it.tenHang, ps)
        }
        ps.count++
        ps.revenue += finalTT
        if (it.maHang && !ps.maHangRef.includes(it.maHang)) ps.maHangRef += `, ${it.maHang}`
      }
      detailRows.push({
        kyHieu: inv.kyHieu, soHD: inv.soHD, ngay: inv.ngay, khachHang: inv.khachHang, mst: inv.mst,
        tenHang: it.tenHang, dvt: it.dvt, sl: it.sl, donGia: donGiaVal, thanhTien: finalTT,
        isFormulaDonGia: isFormula, maNganh: cls.maNganh, useLookup: Boolean(it.tenHang), ghiChu: lineNotes.join(" | "),
      })
    })
    const diff = invOutTotal - inv.rawTotal
    reconRows.push({
      kyHieu: inv.kyHieu, soHD: inv.soHD, ngay: inv.ngay, tinhChat: inv.tinhChat, rawTotal: inv.rawTotal,
      outTotal: invOutTotal, diff, status: diff === 0 ? "Khớp 100%" : "Lệch",
    })
  }

  const products = [...productStats.values()].sort((a, b) => b.revenue - a.revenue)
  counts.mismatch = reconRows.filter((r) => r.diff !== 0).length

  for (const p of products) {
    if (p.source.startsWith("Ngoài MASP")) {
      findings.push({
        id: `cat:${p.tenHang.toUpperCase()}`, kind: "category",
        severity: p.source.includes("mặc định") ? "warn" : "info",
        needsDecision: p.source.includes("mặc định"), direction: "sales",
        title: `Chưa có trong MASP: ${p.tenHang}`,
        detail: `${p.count} dòng, doanh thu ${p.revenue.toLocaleString()}đ — hiện gán ${p.maNganh} (${p.source})`,
        productKey: p.tenHang.toUpperCase(), category: p.maNganh,
      })
    }
  }
  for (const r of reconRows) {
    if (r.diff !== 0 && r.status === "Lệch") {
      findings.push({
        id: `mm:${r.kyHieu}:${r.soHD}`, kind: "mismatch", severity: "error", needsDecision: false, direction: "sales",
        kyHieu: r.kyHieu, soHD: r.soHD, ngay: isValidDate(r.ngay) ? r.ngay : null,
        title: "Tổng sau xử lý lệch so với gốc", detail: `Gốc ${r.rawTotal.toLocaleString()} → ${r.outTotal.toLocaleString()} (lệch ${r.diff.toLocaleString()})`,
      })
    }
  }

  return { detailRows, reconRows, products, counts, findings, adjustments, rateMeta: masp.rateMeta }
}
