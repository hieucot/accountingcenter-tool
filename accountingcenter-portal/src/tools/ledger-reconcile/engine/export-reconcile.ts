import ExcelJS from "exceljs"

import { downloadBlob } from "@/tools/tax-xml/engine/utils"
import type { ReconcileReport } from "./types"

const STATUS_LABEL = {
  match: "Khớp",
  rounding: "Lệch làm tròn",
  mismatch: "Lệch",
  info: "Lưu ý",
}

export async function exportReconcileWorkbook(report: ReconcileReport) {
  const wb = new ExcelJS.Workbook()

  const hdrFill: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF18181B" } }
  const hdrFont = { name: "Arial", size: 9.5, bold: true, color: { argb: "FFFAFAFA" } }
  const titleFont = { name: "Arial", size: 13, bold: true, color: { argb: "FF09090B" } }
  const bodyFont = { name: "Arial", size: 9.5, color: { argb: "FF09090B" } }
  const thin: Partial<ExcelJS.Border> = { style: "thin", color: { argb: "FFE4E4E7" } }
  const border: Partial<ExcelJS.Borders> = { top: thin, left: thin, bottom: thin, right: thin }

  const ws1 = wb.addWorksheet("Doi_Chieu_01GTGT")
  ws1.getCell("A1").value = `ĐỐI CHIẾU SỔ SÁCH — TỜ KHAI 01/GTGT (${report.periodLabel})`
  ws1.getCell("A1").font = titleFont
  ws1.getCell("A2").value = `${report.xmlInfo.tenNNT || ""} | MST: ${report.xmlInfo.mst || "—"} | Tờ khai: ${report.xmlInfo.fileName}`
  ws1.getCell("A2").font = { name: "Arial", size: 9.5, color: { argb: "FF52525B" } }

  const h1 = ["Chỉ tiêu", "Diễn giải", "Theo Bảng kê (Sổ sách)", "Theo Tờ khai XML", "Chênh lệch", "Trạng thái", "Ghi chú"]
  const hr1 = ws1.getRow(4)
  h1.forEach((h, i) => {
    const c = hr1.getCell(i + 1)
    c.value = h
    c.fill = hdrFill
    c.font = hdrFont
    c.border = border
    c.alignment = { vertical: "middle", horizontal: i >= 2 && i <= 4 ? "right" : "center" }
  })
  hr1.height = 24

  report.rows.forEach((r, idx) => {
    const row = ws1.getRow(5 + idx)
    ;[r.code, r.label, r.ledgerVal, r.xmlVal, r.diff, STATUS_LABEL[r.status], r.note].forEach((v, cIdx) => {
      const c = row.getCell(cIdx + 1)
      c.value = v
      c.font = bodyFont
      c.border = border
      if (cIdx >= 2 && cIdx <= 4) c.numFmt = "#,##0"
    })
  })
  ;[12, 42, 22, 22, 18, 16, 40].forEach((w, i) => (ws1.getColumn(i + 1).width = w))

  const ws2 = wb.addWorksheet("Phan_Tich_Thue_Suat")
  const h2 = ["Phân hệ", "Nhóm thuế suất", "Số dòng hàng", "Giá trị chưa thuế", "Tiền thuế GTGT"]
  const hr2 = ws2.getRow(1)
  h2.forEach((h, i) => {
    const c = hr2.getCell(i + 1)
    c.value = h
    c.fill = hdrFill
    c.font = hdrFont
    c.border = border
    c.alignment = { vertical: "middle", horizontal: i >= 2 ? "right" : "center" }
  })
  hr2.height = 24

  report.rateBreakdown.forEach((b, idx) => {
    const row = ws2.getRow(2 + idx)
    ;[b.direction === "sales" ? "Bán ra" : "Mua vào", b.rateLabel, b.rowCount, b.preTax, b.tax].forEach((v, cIdx) => {
      const c = row.getCell(cIdx + 1)
      c.value = v
      c.font = bodyFont
      c.border = border
      if (cIdx >= 2) c.numFmt = "#,##0"
    })
  })
  ;[14, 22, 14, 22, 20].forEach((w, i) => (ws2.getColumn(i + 1).width = w))

  const buf = (await wb.xlsx.writeBuffer()) as ArrayBuffer
  const outName = `Doi_chieu_so_sach_01GTGT_${new Date().toISOString().slice(0, 10)}.xlsx`
  downloadBlob(
    new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    outName
  )
  return outName
}
