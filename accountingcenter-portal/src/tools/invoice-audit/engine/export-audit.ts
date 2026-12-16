import ExcelJS from "exceljs"

import { downloadBlob } from "@/tools/tax-xml/engine/utils"
import { RISK_RULE_LABELS, type AuditReport } from "./types"

const SEV_LABELS = { high: "Nghiêm trọng", medium: "Cần kiểm tra", info: "Lưu ý" }

export async function exportAuditWorkbook(report: AuditReport) {
  const wb = new ExcelJS.Workbook()

  const hdrFill: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF18181B" } }
  const hdrFont = { name: "Arial", size: 9.5, bold: true, color: { argb: "FFFAFAFA" } }
  const bodyFont = { name: "Arial", size: 9.5, color: { argb: "FF09090B" } }
  const thin: Partial<ExcelJS.Border> = { style: "thin", color: { argb: "FFE4E4E7" } }
  const border: Partial<ExcelJS.Borders> = { top: thin, left: thin, bottom: thin, right: thin }

  const wsRisk = wb.addWorksheet("Canh_Bao_Rui_Ro")
  const riskHeaders = ["Mức độ", "Loại cảnh báo", "Phân hệ", "Ký hiệu", "Số HĐ", "Ngày", "MST", "Đối tác", "Số tiền", "Tiêu đề", "Chi tiết"]
  const hr1 = wsRisk.getRow(1)
  riskHeaders.forEach((h, i) => {
    const c = hr1.getCell(i + 1)
    c.value = h
    c.fill = hdrFill
    c.font = hdrFont
    c.border = border
    c.alignment = { vertical: "middle", horizontal: "center" }
  })
  hr1.height = 24
  report.findings.forEach((f, idx) => {
    const row = wsRisk.getRow(2 + idx)
    ;[
      SEV_LABELS[f.severity],
      RISK_RULE_LABELS[f.rule],
      f.direction === "sales" ? "Bán ra" : "Mua vào",
      f.kyHieu,
      f.soHD,
      f.ngay,
      f.mst,
      f.partnerName,
      f.amount,
      f.title,
      f.detail,
    ].forEach((v, cIdx) => {
      const c = row.getCell(cIdx + 1)
      c.value = v
      c.font = bodyFont
      c.border = border
      if (cIdx === 8) c.numFmt = "#,##0"
    })
  })
  ;[14, 26, 10, 14, 12, 12, 16, 32, 16, 36, 48].forEach((w, i) => (wsRisk.getColumn(i + 1).width = w))

  const wsPartner = wb.addWorksheet("Doi_Tac_MST")
  const pHeaders = ["MST", "Tên đối tác", "Phân hệ", "Số HĐ", "Tiền hàng", "Tiền thuế", "Tổng thanh toán", "Trạng thái MST", "Ghi chú"]
  const hr2 = wsPartner.getRow(1)
  pHeaders.forEach((h, i) => {
    const c = hr2.getCell(i + 1)
    c.value = h
    c.fill = hdrFill
    c.font = hdrFont
    c.border = border
    c.alignment = { vertical: "middle", horizontal: "center" }
  })
  hr2.height = 24
  report.partners.forEach((p, idx) => {
    const row = wsPartner.getRow(2 + idx)
    ;[
      p.mst,
      p.displayName,
      p.directions.map((d) => (d === "sales" ? "Bán ra" : "Mua vào")).join(", "),
      p.invoiceCount,
      p.totalPreTax,
      p.totalTax,
      p.totalPay,
      p.mstStatus === "ok" ? "Hợp lệ" : "Cần kiểm tra",
      p.statusNote,
    ].forEach((v, cIdx) => {
      const c = row.getCell(cIdx + 1)
      c.value = v
      c.font = bodyFont
      c.border = border
      if (cIdx >= 4 && cIdx <= 6) c.numFmt = "#,##0"
    })
  })
  ;[16, 40, 16, 10, 18, 16, 18, 16, 30].forEach((w, i) => (wsPartner.getColumn(i + 1).width = w))

  const buf = (await wb.xlsx.writeBuffer()) as ArrayBuffer
  const outName = `Kiem_tra_rui_ro_hoa_don_${new Date().toISOString().slice(0, 10)}.xlsx`
  downloadBlob(
    new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    outName
  )
  return outName
}
