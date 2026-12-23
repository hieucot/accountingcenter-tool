import ExcelJS from "exceljs"

import { detectGntTaxLabel } from "./parser"
import type { GntMeta, GntStatus, TaxRecord } from "./types"
import { formatDateVN, isoToUtcDate } from "./utils"

const hdrFill: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F4E78" } }
const hdrFont = { name: "Calibri", size: 11, bold: true, color: { argb: "FFFFFFFF" } }
const baseFont = { name: "Calibri", size: 11 }
const boldFont = { name: "Calibri", size: 11, bold: true }
const totalFill: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } }
const failFill: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEE2E2" } }
const grey = { style: "thin" as const, color: { argb: "FFD9D9D9" } }
const borderThin = { top: grey, left: grey, bottom: grey, right: grey }

const GNT_STATUS_LABELS: Record<GntStatus, string> = {
  THANH_CONG: "Thành công",
  KHONG_THANH_CONG: "Không thành công",
  CHUA_XAC_NHAN: "Chưa xác nhận",
}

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
    gntStatus: GntStatus
    gntStatusLabel: string
    gntStatusNote: string
    fileName: string
  }

  const lines: DetailLine[] = []
  for (const rec of gntRecords) {
    const m = (rec.meta || {}) as Partial<GntMeta>
    const submitDate = m.submitDate || ""
    const ym = submitDate.match(/^(\d{4})/)
    const year = ym ? ym[1] : "KhongRoNam"
    const gntStatus: GntStatus = m.gntStatus || "THANH_CONG"
    const gntStatusLabel = GNT_STATUS_LABELS[gntStatus]
    const gntStatusNote = m.gntStatusNote || ""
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
          gntStatus,
          gntStatusLabel,
          gntStatusNote,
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
        gntStatus,
        gntStatusLabel,
        gntStatusNote,
        fileName: rec.newName,
      })
    }
  }

  lines.sort((a, b) => a.submitDate.localeCompare(b.submitDate) || a.fileName.localeCompare(b.fileName))
  const successLines = lines.filter((l) => l.gntStatus === "THANH_CONG")
  const failedCount = gntRecords.filter((r) => (r.meta as Partial<GntMeta>)?.gntStatus === "KHONG_THANH_CONG").length
  const unconfirmedCount = gntRecords.filter((r) => (r.meta as Partial<GntMeta>)?.gntStatus === "CHUA_XAC_NHAN").length

  const firstMeta = (gntRecords[0].meta || {}) as Partial<GntMeta>
  const wb = new ExcelJS.Workbook()

  // Sheet 1: Tổng hợp theo Năm x Loại thuế (chỉ cộng GNT Thành công)
  const wsSum = wb.addWorksheet("Tổng hợp", { views: [{ state: "frozen", ySplit: 5 }] })
  wsSum.addRow(["BẢNG TỔNG HỢP GIẤY NỘP THUẾ (GNT)"]).font = { name: "Calibri", size: 14, bold: true }
  wsSum.addRow([
    firstMeta.tenNnop ? `Đơn vị: ${firstMeta.tenNnop}` : "",
    firstMeta.mst ? `MST: ${firstMeta.mst}` : "",
  ]).font = baseFont
  const noteParts: string[] = ["Chỉ cộng tổng số tiền các GNT có trạng thái Thành công."]
  if (failedCount > 0) noteParts.push(`Đã loại trừ ${failedCount} GNT không thành công.`)
  if (unconfirmedCount > 0) noteParts.push(`Có ${unconfirmedCount} GNT chưa có xác nhận NHTM.`)
  wsSum.addRow([noteParts.join(" ")]).font = { name: "Calibri", size: 10, italic: true, color: { argb: "FF52525B" } }
  const sumHeader = wsSum.addRow(["Năm", "Loại thuế", "Số khoản nộp", "Tổng số tiền (VNĐ)"])
  styleHeader(sumHeader)

  const groupMap = new Map<string, { year: string; taxTag: string; count: number; amount: number }>()
  for (const l of successLines) {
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
  const sumEndRow = Math.max(sumStartRow, sumStartRow + grouped.length - 1)
  const totalAmount = successLines.reduce((s, l) => s + l.tienPnop, 0)
  const totRow = wsSum.addRow([
    "TỔNG CỘNG",
    "",
    grouped.length ? { formula: `SUM(C${sumStartRow}:C${sumEndRow})`, result: successLines.length } : 0,
    grouped.length ? { formula: `SUM(D${sumStartRow}:D${sumEndRow})`, result: totalAmount } : 0,
  ])
  totRow.font = boldFont
  totRow.eachCell((c) => {
    c.border = borderThin
    c.fill = totalFill
  })
  totRow.getCell(3).numFmt = "#,##0"
  totRow.getCell(4).numFmt = "#,##0"
  wsSum.columns = [{ width: 14 }, { width: 20 }, { width: 16 }, { width: 24 }]

  // Sheet 2: Chi tiết GNT (đầy đủ tất cả trạng thái)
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
      "Trạng thái GNT",
      "Ghi chú trạng thái",
    ])
  )

  lines.forEach((l, idx) => {
    const dateCellVal = isoToUtcDate(l.submitDate) ?? formatDateVN(l.submitDate)
    const row = wsDet.addRow([
      idx + 1,
      l.year,
      dateCellVal,
      l.taxTag,
      l.kyThue,
      l.maChuong,
      l.maNdkt,
      l.ndungNop,
      l.tienPnop,
      l.soGnt,
      l.soCtu,
      l.fileName,
      l.gntStatusLabel,
      l.gntStatusNote,
    ])
    row.font = baseFont
    row.eachCell((c) => {
      c.border = borderThin
      if (l.gntStatus === "KHONG_THANH_CONG") c.fill = failFill
    })
    row.getCell(1).alignment = { horizontal: "center" }
    row.getCell(2).alignment = { horizontal: "center" }
    row.getCell(3).alignment = { horizontal: "center" }
    if (dateCellVal instanceof Date) row.getCell(3).numFmt = "dd/mm/yyyy"
    row.getCell(6).alignment = { horizontal: "center" }
    row.getCell(7).alignment = { horizontal: "center" }
    row.getCell(9).numFmt = "#,##0"
    row.getCell(13).alignment = { horizontal: "center" }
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
    `${gntRecords.length} giấy nộp thuế (${successLines.length}/${lines.length} dòng thành công)`,
    { formula: `SUMIF(M2:M${detLastRow},"Thành công",I2:I${detLastRow})`, result: totalAmount },
    "",
    "",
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

  wsDet.autoFilter = { from: "A1", to: `N${detLastRow}` }
  wsDet.columns = [8, 10, 14, 14, 14, 12, 12, 46, 18, 18, 18, 40, 18, 32].map((width) => ({ width }))

  return {
    buffer: (await wb.xlsx.writeBuffer()) as ArrayBuffer,
    gntCount: gntRecords.length,
    rowCount: lines.length,
    totalAmount,
  }
}
