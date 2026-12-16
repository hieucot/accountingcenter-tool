import ExcelJS from "exceljs"

import { downloadBlob } from "@/tools/tax-xml/engine/utils"
import { TAX_OBLIGATION_LABELS, type ObligationReport } from "./types"

export async function exportObligationWorkbook(report: ObligationReport, yearLabel = "Tat_ca_nam") {
  const wb = new ExcelJS.Workbook()

  const hdrFill: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF18181B" } }
  const hdrFont = { name: "Arial", size: 9.5, bold: true, color: { argb: "FFFAFAFA" } }
  const titleFont = { name: "Arial", size: 13, bold: true, color: { argb: "FF09090B" } }
  const bodyFont = { name: "Arial", size: 9.5, color: { argb: "FF09090B" } }
  const totalFill: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF4F4F5" } }
  const totalFont = { name: "Arial", size: 9.5, bold: true, color: { argb: "FF09090B" } }
  const thin: Partial<ExcelJS.Border> = { style: "thin", color: { argb: "FFE4E4E7" } }
  const border: Partial<ExcelJS.Borders> = { top: thin, left: thin, bottom: thin, right: thin }

  // 1. Tổng hợp theo sắc thuế
  const wsSum = wb.addWorksheet("Tong_Hop_Sac_Thue")
  wsSum.getCell("A1").value = report.company.tenNNT || "BÁO CÁO TỔNG HỢP NGHĨA VỤ THUẾ"
  wsSum.getCell("A1").font = titleFont
  wsSum.getCell("A2").value = `MST: ${report.company.mst || "—"} | Phạm vi: ${yearLabel}`
  wsSum.getCell("A2").font = { name: "Arial", size: 9.5, color: { argb: "FF52525B" } }

  const sumHeaders = ["Sắc thuế", "Phải nộp (Tờ khai)", "Đã nộp (GNT)", "Còn phải nộp / (Nộp thừa)", "Số tờ khai HL", "Số dòng GNT"]
  const hdrRow1 = wsSum.getRow(4)
  sumHeaders.forEach((h, i) => {
    const c = hdrRow1.getCell(i + 1)
    c.value = h
    c.fill = hdrFill
    c.font = hdrFont
    c.border = border
    c.alignment = { vertical: "middle", horizontal: i >= 1 && i <= 3 ? "right" : "center" }
  })
  hdrRow1.height = 24

  report.byTaxType.forEach((r, idx) => {
    const row = wsSum.getRow(5 + idx)
    ;[r.label, r.payable, r.paid, r.remaining, r.declCount, r.gntCount].forEach((v, cIdx) => {
      const c = row.getCell(cIdx + 1)
      c.value = v
      c.font = bodyFont
      c.border = border
      if (cIdx >= 1 && cIdx <= 3) c.numFmt = "#,##0"
      if (cIdx >= 4) c.alignment = { horizontal: "center" }
    })
  })
  const totRow = wsSum.getRow(5 + report.byTaxType.length)
  ;["Tổng cộng", report.totals.payable, report.totals.paid, report.totals.remaining, report.totals.effectiveDeclCount, report.totals.gntCount].forEach((v, cIdx) => {
    const c = totRow.getCell(cIdx + 1)
    c.value = v
    c.fill = totalFill
    c.font = totalFont
    c.border = border
    if (cIdx >= 1 && cIdx <= 3) c.numFmt = "#,##0"
    if (cIdx >= 4) c.alignment = { horizontal: "center" }
  })
  ;[24, 22, 20, 26, 14, 14].forEach((w, i) => (wsSum.getColumn(i + 1).width = w))

  // 2. Chi tiết Tờ khai
  const wsDecl = wb.addWorksheet("Chi_Tiet_To_Khai")
  const declHeaders = ["Năm", "Kỳ", "Mẫu tờ khai", "Sắc thuế", "Trạng thái nộp", "Hiệu lực", "Ngày nộp", "Số thuế phải nộp", "Còn khấu trừ CK", "Ghi chú", "Tên file"]
  const hdrDecl = wsDecl.getRow(1)
  declHeaders.forEach((h, i) => {
    const c = hdrDecl.getCell(i + 1)
    c.value = h
    c.fill = hdrFill
    c.font = hdrFont
    c.border = border
    c.alignment = { vertical: "middle", horizontal: "center" }
  })
  hdrDecl.height = 24
  report.declarations.forEach((d, idx) => {
    const row = wsDecl.getRow(2 + idx)
    ;[
      d.year,
      d.period,
      d.formCode,
      TAX_OBLIGATION_LABELS[d.taxType],
      d.submitStatus,
      d.effective ? "Có" : "Bị thay thế",
      d.submitDate,
      d.payable,
      d.creditCarryForward,
      d.note,
      d.fileName,
    ].forEach((v, cIdx) => {
      const c = row.getCell(cIdx + 1)
      c.value = v
      c.font = bodyFont
      c.border = border
      if (cIdx === 7 || cIdx === 8) c.numFmt = "#,##0"
    })
  })
  ;[10, 10, 14, 16, 14, 12, 13, 18, 18, 38, 36].forEach((w, i) => (wsDecl.getColumn(i + 1).width = w))

  // 3. Chi tiết GNT
  const wsGnt = wb.addWorksheet("Chi_Tiet_GNT")
  const gntHeaders = ["Ngày nộp", "Năm", "Kỳ thuế", "Sắc thuế", "Mã NDKT", "Nội dung nộp", "Số tiền nộp", "Số chứng từ", "Tên file"]
  const hdrGnt = wsGnt.getRow(1)
  gntHeaders.forEach((h, i) => {
    const c = hdrGnt.getCell(i + 1)
    c.value = h
    c.fill = hdrFill
    c.font = hdrFont
    c.border = border
    c.alignment = { vertical: "middle", horizontal: "center" }
  })
  hdrGnt.height = 24
  report.gntRows.forEach((g, idx) => {
    const row = wsGnt.getRow(2 + idx)
    ;[g.submitDate, g.year, g.kyThue, TAX_OBLIGATION_LABELS[g.taxType], g.maNdkt, g.ndungNop, g.amount, g.soCtu, g.fileName].forEach((v, cIdx) => {
      const c = row.getCell(cIdx + 1)
      c.value = v
      c.font = bodyFont
      c.border = border
      if (cIdx === 6) c.numFmt = "#,##0"
    })
  })
  ;[13, 10, 12, 16, 12, 42, 18, 18, 36].forEach((w, i) => (wsGnt.getColumn(i + 1).width = w))

  const buf = (await wb.xlsx.writeBuffer()) as ArrayBuffer
  const outName = `Tong_hop_nghia_vu_thue_${new Date().toISOString().slice(0, 10)}.xlsx`
  downloadBlob(
    new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    outName
  )
  return outName
}
