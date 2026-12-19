import ExcelJS from "exceljs"

import { detectGntTaxLabel } from "./parser"
import type { GntMeta, TaxRecord } from "./types"

const hdrFill: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F4E78" } }
const hdrFont = { name: "Calibri", size: 11, bold: true, color: { argb: "FFFFFFFF" } }
const baseFont = { name: "Calibri", size: 11 }
const boldFont = { name: "Calibri", size: 11, bold: true }
const totalFill: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } }
const grey = { style: "thin" as const, color: { argb: "FFD9D9D9" } }
const borderThin = { top: grey, left: grey, bottom: grey, right: grey }

function styleHeader(row: ExcelJS.Row) {
  row.height = 24
  row.eachCell((c) => {
    c.fill = hdrFill
    c.font = hdrFont
    c.alignment = { vertical: "middle", horizontal: "center", wrapText: true }
    c.border = borderThin
  })
}

export async function buildGntSummaryWorkbookBuffer(
  records: TaxRecord[]
): Promise<{ buffer: ArrayBuffer; gntCount: number; rowCount: number; totalAmount: number }> {
  const gntRecords = records.filter((r) => r.category === "GNT")
  if (!gntRecords.length) throw new Error("Không có Giấy nộp thuế (GNT) nào để tổng hợp.")

  interface DetailLine {
    year: string
    submitDate: string
    taxTag: string
    kyThue: string
    maChuong: string
    maNdkt: string
    ndungNop: string
    tienPnop: number
    soGnt: string
    soCtu: string
    fileName: string
  }

  const lines: DetailLine[] = []
  for (const rec of gntRecords) {
    const m = (rec.meta || {}) as Partial<GntMeta>
    const submitDate = m.submitDate || ""
    const ym = submitDate.match(/^(\d{4})/)
    const year = ym ? ym[1] : "KhongRoNam"
    const rows = m.rows && m.rows.length > 0 ? m.rows : null
    if (rows) {
      for (const r of rows) {
        lines.push({
          year,
          submitDate,
          taxTag: detectGntTaxLabel(r.maNdkt, r.ndungNop, r.ghiChu),
          kyThue: r.kyThue || "",
          maChuong: r.maChuong || "",
          maNdkt: r.maNdkt || "",
          ndungNop: r.ndungNop || r.ghiChu || "",
          tienPnop: Number(r.tienPnop) || 0,
          soGnt: m.soGnt || "",
          soCtu: m.soCtu || m.maHieuCtu || "",
          fileName: rec.newName,
        })
      }
    } else {
      lines.push({
        year,
        submitDate,
        taxTag: m.taxTag || "THUE",
        kyThue: "",
        maChuong: "",
        maNdkt: "",
        ndungNop: rec.summary || "",
        tienPnop: Number(m.tongTien) || 0,
        soGnt: m.soGnt || "",
        soCtu: m.soCtu || m.maHieuCtu || "",
        fileName: rec.newName,
      })
    }
  }

  lines.sort((a, b) => a.submitDate.localeCompare(b.submitDate) || a.fileName.localeCompare(b.fileName))

  const firstMeta = (gntRecords[0].meta || {}) as Partial<GntMeta>
  const wb = new ExcelJS.Workbook()

  // Sheet 1: Tổng hợp theo Năm x Loại thuế
  const wsSum = wb.addWorksheet("Tổng hợp", { views: [{ state: "frozen", ySplit: 5 }] })
  wsSum.addRow(["BẢNG TỔNG HỢP GIẤY NỘP THUẾ (GNT)"]).font = { name: "Calibri", size: 14, bold: true }
  wsSum.addRow([
    firstMeta.tenNnop ? `Đơn vị: ${firstMeta.tenNnop}` : "",
    firstMeta.mst ? `MST: ${firstMeta.mst}` : "",
  ]).font = baseFont
  wsSum.addRow([])
  const sumHeader = wsSum.addRow(["Năm", "Loại thuế", "Số khoản nộp", "Tổng số tiền (VNĐ)"])
  styleHeader(sumHeader)

  const groupMap = new Map<string, { year: string; taxTag: string; count: number; amount: number }>()
  for (const l of lines) {
    const k = `${l.year}::${l.taxTag}`
    const cur = groupMap.get(k) ?? { year: l.year, taxTag: l.taxTag, count: 0, amount: 0 }
    cur.count++
    cur.amount += l.tienPnop
    groupMap.set(k, cur)
  }
  const grouped = [...groupMap.values()].sort(
    (a, b) => a.year.localeCompare(b.year) || a.taxTag.localeCompare(b.taxTag)
  )

  const sumStartRow = 5
  for (const g of grouped) {
    const row = wsSum.addRow([g.year, g.taxTag, g.count, g.amount])
    row.font = baseFont
    row.eachCell((c) => (c.border = borderThin))
    row.getCell(1).alignment = { horizontal: "center" }
    row.getCell(3).numFmt = "#,##0"
    row.getCell(4).numFmt = "#,##0"
  }
  const sumEndRow = sumStartRow + grouped.length - 1
  const totalAmount = lines.reduce((s, l) => s + l.tienPnop, 0)
  const totRow = wsSum.addRow([
    "TỔNG CỘNG",
    "",
    { formula: `SUM(C${sumStartRow}:C${sumEndRow})`, result: lines.length },
    { formula: `SUM(D${sumStartRow}:D${sumEndRow})`, result: totalAmount },
  ])
  totRow.font = boldFont
  totRow.eachCell((c) => {
    c.border = borderThin
    c.fill = totalFill
  })
  totRow.getCell(3).numFmt = "#,##0"
  totRow.getCell(4).numFmt = "#,##0"
  wsSum.columns = [{ width: 14 }, { width: 20 }, { width: 16 }, { width: 24 }]

  // Sheet 2: Chi tiết GNT
  const wsDet = wb.addWorksheet("Chi tiết GNT", { views: [{ state: "frozen", ySplit: 1 }] })
  styleHeader(
    wsDet.addRow([
      "STT",
      "Năm",
      "Ngày nộp",
      "Loại thuế",
      "Kỳ thuế",
      "Mã chương",
      "Mã NDKT",
      "Nội dung khoản nộp",
      "Số tiền (VNĐ)",
      "Số GNT",
      "Số chứng từ",
      "Tên file đã đổi tên",
    ])
  )

  lines.forEach((l, idx) => {
    const row = wsDet.addRow([
      idx + 1,
      l.year,
      l.submitDate,
      l.taxTag,
      l.kyThue,
      l.maChuong,
      l.maNdkt,
      l.ndungNop,
      l.tienPnop,
      l.soGnt,
      l.soCtu,
      l.fileName,
    ])
    row.font = baseFont
    row.eachCell((c) => (c.border = borderThin))
    row.getCell(1).alignment = { horizontal: "center" }
    row.getCell(2).alignment = { horizontal: "center" }
    row.getCell(3).alignment = { horizontal: "center" }
    row.getCell(6).alignment = { horizontal: "center" }
    row.getCell(7).alignment = { horizontal: "center" }
    row.getCell(9).numFmt = "#,##0"
  })

  const detLastRow = 1 + lines.length
  const detTot = wsDet.addRow([
    "",
    "TỔNG",
    "",
    "",
    "",
    "",
    "",
    `${gntRecords.length} giấy nộp thuế (${lines.length} dòng)`,
    { formula: `SUM(I2:I${detLastRow})`, result: totalAmount },
    "",
    "",
    "",
  ])
  detTot.font = boldFont
  detTot.eachCell((c) => {
    c.border = borderThin
    c.fill = totalFill
  })
  detTot.getCell(9).numFmt = "#,##0"

  wsDet.autoFilter = { from: "A1", to: `L${detLastRow}` }
  wsDet.columns = [8, 10, 14, 14, 14, 12, 12, 46, 18, 18, 18, 40].map((width) => ({ width }))

  return {
    buffer: (await wb.xlsx.writeBuffer()) as ArrayBuffer,
    gntCount: gntRecords.length,
    rowCount: lines.length,
    totalAmount,
  }
}
