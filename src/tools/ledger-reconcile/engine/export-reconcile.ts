import ExcelJS from "exceljs"

import { downloadBlob } from "@/tools/tax-xml/engine/utils"
import type {
  InvoiceGroup,
  NormalizedInvoice,
  PeriodSummaryStatus,
  ReconcileReport,
  YearlyReconcileReport,
} from "./types"

const STATUS_LABEL = {
  match: "Khớp",
  rounding: "Lệch làm tròn",
  mismatch: "Lệch",
  info: "Lưu ý",
}

const PERIOD_STATUS_LABEL: Record<PeriodSummaryStatus, string> = {
  match: "Khớp",
  rounding: "Lệch làm tròn",
  mismatch: "Lệch",
  missing_return: "Thiếu tờ khai",
  missing_ledger: "Thiếu bảng kê",
}

const HDR_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF18181B" } }
const TOTAL_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF4F4F5" } }
const HDR_FONT = { name: "Arial", size: 9.5, bold: true, color: { argb: "FFFAFAFA" } }
const TITLE_FONT = { name: "Arial", size: 13, bold: true, color: { argb: "FF09090B" } }
const BODY_FONT = { name: "Arial", size: 9.5, color: { argb: "FF09090B" } }
const BOLD_FONT = { name: "Arial", size: 9.5, bold: true, color: { argb: "FF09090B" } }
const THIN: Partial<ExcelJS.Border> = { style: "thin", color: { argb: "FFE4E4E7" } }
const BORDER: Partial<ExcelJS.Borders> = { top: THIN, left: THIN, bottom: THIN, right: THIN }

interface SuspectExportRow {
  periodLabel: string
  indicator: string
  tier: string
  reason: string
  inv: NormalizedInvoice
}

interface KeptLineExportRow {
  periodLabel: string
  inv: NormalizedInvoice
}

interface ExcludedGroupExportRow {
  periodLabel: string
  group: InvoiceGroup
}

function collectSuspectRows(periodLabel: string, report: ReconcileReport): SuspectExportRow[] {
  const out: SuspectExportRow[] = []
  const seen = new Set<string>()

  for (const r of report.rows) {
    if (r.status !== "mismatch") continue
    const trace = report.tracesByCode[r.code]
    if (!trace) continue

    for (const m of trace.tier1Matches) {
      const tierLabel =
        m.kind === "single"
          ? m.scope === "adjacent_period"
            ? "Tầng 1 (Khớp lệch kỳ liền kề)"
            : "Tầng 1 (Khớp chính xác 1 HĐ)"
          : "Tầng 1 (Khớp cặp 2 HĐ)"
      for (const inv of m.invoices) {
        const key = `t1:${periodLabel}:${r.code}:${inv.id}:${m.explanation}`
        if (seen.has(key)) continue
        seen.add(key)
        out.push({
          periodLabel,
          indicator: `${r.code} (Lệch ${r.diff > 0 ? "+" : ""}${r.diff.toLocaleString("vi-VN")})`,
          tier: tierLabel,
          reason: m.explanation,
          inv,
        })
      }
    }

    for (const a of trace.tier2Anomalies) {
      const key = `t2:${periodLabel}:${r.code}:${a.invoice.id}:${a.type}`
      if (seen.has(key)) continue
      seen.add(key)
      out.push({
        periodLabel,
        indicator: r.code,
        tier: "Tầng 2 (HĐ bất thường)",
        reason: a.reason,
        inv: a.invoice,
      })
    }
  }

  return out
}

function appendSuspectSheet(wb: ExcelJS.Workbook, rows: SuspectExportRow[]) {
  const ws = wb.addWorksheet("Hoa_Don_Nghi_Ngo")
  const headers = [
    "Kỳ",
    "Chỉ tiêu lệch",
    "Phân loại truy vết",
    "Phân hệ",
    "Ký hiệu",
    "Số HĐ",
    "Ngày HĐ",
    "MST đối tác",
    "Tên đối tác",
    "Thành tiền chưa thuế",
    "Thuế suất",
    "Tiền thuế GTGT",
    "Lý do / Gợi ý kiểm tra",
  ]
  const hr = ws.getRow(1)
  headers.forEach((h, i) => {
    const c = hr.getCell(i + 1)
    c.value = h
    c.fill = HDR_FILL
    c.font = HDR_FONT
    c.border = BORDER
    c.alignment = { vertical: "middle", horizontal: i === 9 || i === 11 ? "right" : "center", wrapText: true }
  })
  hr.height = 26

  rows.forEach((item, idx) => {
    const row = ws.getRow(2 + idx)
    const inv = item.inv
    const vals = [
      item.periodLabel,
      item.indicator,
      item.tier,
      inv.direction === "sales" ? "Bán ra" : "Mua vào",
      inv.kyHieu,
      inv.soHD,
      inv.ngayVN || inv.ngayIso,
      inv.mst,
      inv.tenKH,
      inv.thanhTien,
      inv.thueSuat,
      inv.tienThue,
      item.reason,
    ]
    vals.forEach((v, cIdx) => {
      const c = row.getCell(cIdx + 1)
      c.value = v
      c.font = BODY_FONT
      c.border = BORDER
      if (cIdx === 9 || cIdx === 11) c.numFmt = "#,##0"
      if (cIdx === 6 || cIdx === 10) c.alignment = { horizontal: "center" }
    })
  })
  ;[14, 22, 26, 11, 12, 12, 13, 16, 30, 18, 11, 16, 46].forEach((w, i) => (ws.getColumn(i + 1).width = w))
}

function appendKeptSheet(wb: ExcelJS.Workbook, rows: KeptLineExportRow[]) {
  const ws = wb.addWorksheet("Bang_Ke_Sau_Loai")
  const headers = [
    "Kỳ",
    "Phân hệ",
    "Ký hiệu",
    "Số HĐ",
    "Ngày HĐ",
    "MST đối tác",
    "Tên đối tác",
    "Tên hàng hóa, dịch vụ",
    "Thành tiền chưa thuế",
    "Thuế suất",
    "Tiền thuế GTGT",
    "Tổng thanh toán",
    "Ghi chú",
  ]
  const hr = ws.getRow(1)
  headers.forEach((h, i) => {
    const c = hr.getCell(i + 1)
    c.value = h
    c.fill = HDR_FILL
    c.font = HDR_FONT
    c.border = BORDER
    c.alignment = {
      vertical: "middle",
      horizontal: i === 8 || i === 10 || i === 11 ? "right" : "center",
      wrapText: true,
    }
  })
  hr.height = 26

  rows.forEach((item, idx) => {
    const row = ws.getRow(2 + idx)
    const inv = item.inv
    ;[
      item.periodLabel,
      inv.direction === "sales" ? "Bán ra" : "Mua vào",
      inv.kyHieu,
      inv.soHD,
      inv.ngayVN || inv.ngayIso,
      inv.mst,
      inv.tenKH,
      inv.tenHang,
      inv.thanhTien,
      inv.thueSuat,
      inv.tienThue,
      inv.tongTT,
      inv.ghiChu,
    ].forEach((v, cIdx) => {
      const c = row.getCell(cIdx + 1)
      c.value = v
      c.font = BODY_FONT
      c.border = BORDER
      if (cIdx === 8 || cIdx === 10 || cIdx === 11) c.numFmt = "#,##0"
      if (cIdx === 4 || cIdx === 9) c.alignment = { horizontal: "center" }
    })
  })
  ;[14, 11, 12, 12, 13, 16, 30, 32, 18, 11, 16, 18, 28].forEach((w, i) => (ws.getColumn(i + 1).width = w))
}

function appendExcludedSheet(wb: ExcelJS.Workbook, rows: ExcludedGroupExportRow[]) {
  const ws = wb.addWorksheet("HD_Da_Loai")
  const headers = [
    "Kỳ",
    "Phân hệ",
    "Ký hiệu",
    "Số HĐ",
    "Ngày HĐ",
    "MST đối tác",
    "Tên đối tác",
    "Số dòng hàng",
    "Thành tiền chưa thuế",
    "Thuế suất",
    "Tiền thuế GTGT",
    "Tổng thanh toán",
    "Lý do loại trừ",
    "Ghi chú gốc",
  ]
  const hr = ws.getRow(1)
  headers.forEach((h, i) => {
    const c = hr.getCell(i + 1)
    c.value = h
    c.fill = HDR_FILL
    c.font = HDR_FONT
    c.border = BORDER
    c.alignment = {
      vertical: "middle",
      horizontal: i === 8 || i === 10 || i === 11 ? "right" : "center",
      wrapText: true,
    }
  })
  hr.height = 26

  rows.forEach((item, idx) => {
    const row = ws.getRow(2 + idx)
    const g = item.group
    ;[
      item.periodLabel,
      g.direction === "sales" ? "Bán ra" : "Mua vào",
      g.kyHieu,
      g.soHD,
      g.ngayVN || g.ngayIso,
      g.mst,
      g.tenKH,
      g.lines.length,
      g.thanhTien,
      g.thueSuatSummary,
      g.tienThue,
      g.tongTT,
      g.exclusionReason || "Loại thủ công để khớp tờ khai",
      g.ghiChu,
    ].forEach((v, cIdx) => {
      const c = row.getCell(cIdx + 1)
      c.value = v
      c.font = BODY_FONT
      c.border = BORDER
      if (cIdx === 8 || cIdx === 10 || cIdx === 11) c.numFmt = "#,##0"
      if (cIdx === 4 || cIdx === 7 || cIdx === 9) c.alignment = { horizontal: "center" }
    })
  })
  ;[14, 11, 12, 12, 13, 16, 30, 12, 18, 12, 16, 18, 32, 26].forEach((w, i) => (ws.getColumn(i + 1).width = w))
}

export async function exportReconcileWorkbook(report: ReconcileReport) {
  const wb = new ExcelJS.Workbook()

  const ws1 = wb.addWorksheet("Doi_Chieu_01GTGT")
  ws1.getCell("A1").value = `ĐỐI CHIẾU SỔ SÁCH — TỜ KHAI 01/GTGT (${report.periodLabel})`
  ws1.getCell("A1").font = TITLE_FONT
  ws1.getCell("A2").value = `${report.xmlInfo.tenNNT || ""} | MST: ${report.xmlInfo.mst || "—"} | Tờ khai: ${report.xmlInfo.fileName}`
  ws1.getCell("A2").font = { name: "Arial", size: 9.5, color: { argb: "FF52525B" } }

  const h1 = ["Chỉ tiêu", "Diễn giải", "Theo Bảng kê (Sau loại)", "Theo Tờ khai 01/GTGT", "Chênh lệch", "Trạng thái", "Ghi chú"]
  const hr1 = ws1.getRow(4)
  h1.forEach((h, i) => {
    const c = hr1.getCell(i + 1)
    c.value = h
    c.fill = HDR_FILL
    c.font = HDR_FONT
    c.border = BORDER
    c.alignment = { vertical: "middle", horizontal: i >= 2 && i <= 4 ? "right" : "center" }
  })
  hr1.height = 24

  report.rows.forEach((r, idx) => {
    const row = ws1.getRow(5 + idx)
    ;[r.code, r.label, r.ledgerVal, r.xmlVal, r.diff, STATUS_LABEL[r.status], r.note].forEach((v, cIdx) => {
      const c = row.getCell(cIdx + 1)
      c.value = v
      c.font = BODY_FONT
      c.border = BORDER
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
    c.fill = HDR_FILL
    c.font = HDR_FONT
    c.border = BORDER
    c.alignment = { vertical: "middle", horizontal: i >= 2 ? "right" : "center" }
  })
  hr2.height = 24

  report.rateBreakdown.forEach((b, idx) => {
    const row = ws2.getRow(2 + idx)
    ;[b.direction === "sales" ? "Bán ra" : "Mua vào", b.rateLabel, b.rowCount, b.preTax, b.tax].forEach((v, cIdx) => {
      const c = row.getCell(cIdx + 1)
      c.value = v
      c.font = BODY_FONT
      c.border = BORDER
      if (cIdx >= 2) c.numFmt = "#,##0"
    })
  })
  ;[14, 22, 14, 22, 20].forEach((w, i) => (ws2.getColumn(i + 1).width = w))

  const suspects = collectSuspectRows(report.periodLabel, report)
  if (suspects.length > 0) {
    appendSuspectSheet(wb, suspects)
  }

  const allGroups = [...report.salesGroups, ...report.purchaseGroups]
  const keptLines: KeptLineExportRow[] = allGroups
    .filter((g) => !g.excluded)
    .flatMap((g) => g.lines.map((inv) => ({ periodLabel: report.periodLabel, inv })))
  const excludedGroups: ExcludedGroupExportRow[] = allGroups
    .filter((g) => g.excluded)
    .map((group) => ({ periodLabel: report.periodLabel, group }))

  appendKeptSheet(wb, keptLines)
  appendExcludedSheet(wb, excludedGroups)

  const buf = (await wb.xlsx.writeBuffer()) as ArrayBuffer
  const outName = `Doi_chieu_so_sach_01GTGT_${new Date().toISOString().slice(0, 10)}.xlsx`
  downloadBlob(
    new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    outName
  )
  return outName
}

export async function exportYearlyReconcileWorkbook(yearly: YearlyReconcileReport) {
  const wb = new ExcelJS.Workbook()

  const ws1 = wb.addWorksheet("Tong_Hop_Nam")
  ws1.getCell("A1").value = `ĐỐI CHIẾU BẢNG KÊ — TỜ KHAI 01/GTGT NĂM ${yearly.year}`
  ws1.getCell("A1").font = TITLE_FONT

  const h1 = [
    "Kỳ",
    "Tờ khai hiệu lực",
    "Mua vào [23] (Sổ)",
    "Mua vào [23] (TK)",
    "Lệch [23]",
    "Thuế MV [24] (Sổ)",
    "Thuế MV [24] (TK)",
    "Lệch [24]",
    "Bán ra [34] (Sổ)",
    "Bán ra [34] (TK)",
    "Lệch [34]",
    "Thuế BR [35] (Sổ)",
    "Thuế BR [35] (TK)",
    "Lệch [35]",
    "Trạng thái",
    "HĐ đã loại",
    "HĐ nghi ngờ",
  ]
  const hr1 = ws1.getRow(3)
  h1.forEach((h, i) => {
    const c = hr1.getCell(i + 1)
    c.value = h
    c.fill = HDR_FILL
    c.font = HDR_FONT
    c.border = BORDER
    c.alignment = { vertical: "middle", horizontal: i >= 2 && i <= 13 ? "right" : "center", wrapText: true }
  })
  hr1.height = 28

  yearly.periods.forEach((p, idx) => {
    const row = ws1.getRow(4 + idx)
    const vals = [
      p.periodLabel,
      p.selectedXml ? `${p.selectedXml.submitStatus} (${p.selectedXml.fileName})` : "Chưa có tờ khai",
      p.ledgerPurchaseTH,
      p.xmlPurchaseTH,
      p.diffPurchaseTH,
      p.ledgerPurchaseTax,
      p.xmlPurchaseTax,
      p.diffPurchaseTax,
      p.ledgerSalesTH,
      p.xmlSalesTH,
      p.diffSalesTH,
      p.ledgerSalesTax,
      p.xmlSalesTax,
      p.diffSalesTax,
      PERIOD_STATUS_LABEL[p.status],
      p.excludedCount,
      p.suspectCount,
    ]
    vals.forEach((v, cIdx) => {
      const c = row.getCell(cIdx + 1)
      c.value = v
      c.font = BODY_FONT
      c.border = BORDER
      if (cIdx >= 2 && cIdx <= 13) c.numFmt = "#,##0"
      if (cIdx === 15 || cIdx === 16) c.alignment = { horizontal: "center" }
    })
  })

  const totalRow = ws1.getRow(4 + yearly.periods.length)
  const t = yearly.totals
  ;[
    `Tổng năm ${yearly.year}`,
    "",
    t.ledgerPurchaseTH,
    t.xmlPurchaseTH,
    t.diffPurchaseTH,
    t.ledgerPurchaseTax,
    t.xmlPurchaseTax,
    t.diffPurchaseTax,
    t.ledgerSalesTH,
    t.xmlSalesTH,
    t.diffSalesTH,
    t.ledgerSalesTax,
    t.xmlSalesTax,
    t.diffSalesTax,
    `${t.matchedPeriods} khớp / ${t.mismatchedPeriods} lệch`,
    t.totalExcluded,
    t.totalSuspects,
  ].forEach((v, cIdx) => {
    const c = totalRow.getCell(cIdx + 1)
    c.value = v
    c.font = BOLD_FONT
    c.fill = TOTAL_FILL
    c.border = BORDER
    if (cIdx >= 2 && cIdx <= 13) c.numFmt = "#,##0"
    if (cIdx === 15 || cIdx === 16) c.alignment = { horizontal: "center" }
  })
  ;[14, 28, 17, 17, 15, 17, 17, 15, 17, 17, 15, 17, 17, 15, 16, 12, 12].forEach((w, i) => (ws1.getColumn(i + 1).width = w))

  const ws2 = wb.addWorksheet("Chi_Tiet_Chi_Tieu")
  const h2 = ["Kỳ", "Chỉ tiêu", "Diễn giải", "Theo Bảng kê (Sau loại)", "Theo Tờ khai", "Chênh lệch", "Trạng thái", "Ghi chú"]
  const hr2 = ws2.getRow(1)
  h2.forEach((h, i) => {
    const c = hr2.getCell(i + 1)
    c.value = h
    c.fill = HDR_FILL
    c.font = HDR_FONT
    c.border = BORDER
    c.alignment = { vertical: "middle", horizontal: i >= 3 && i <= 5 ? "right" : "center" }
  })
  hr2.height = 24

  let r2 = 2
  for (const p of yearly.periods) {
    if (!p.report) continue
    for (const r of p.report.rows) {
      const row = ws2.getRow(r2++)
      ;[p.periodLabel, r.code, r.label, r.ledgerVal, r.xmlVal, r.diff, STATUS_LABEL[r.status], r.note].forEach(
        (v, cIdx) => {
          const c = row.getCell(cIdx + 1)
          c.value = v
          c.font = BODY_FONT
          c.border = BORDER
          if (cIdx >= 3 && cIdx <= 5) c.numFmt = "#,##0"
        }
      )
    }
  }
  ;[14, 12, 42, 22, 20, 18, 16, 36].forEach((w, i) => (ws2.getColumn(i + 1).width = w))

  const allSuspects: SuspectExportRow[] = []
  const allKept: KeptLineExportRow[] = []
  const allExcluded: ExcludedGroupExportRow[] = []

  for (const p of yearly.periods) {
    if (!p.report) continue
    allSuspects.push(...collectSuspectRows(p.periodLabel, p.report))
    for (const g of [...p.report.salesGroups, ...p.report.purchaseGroups]) {
      if (g.excluded) {
        allExcluded.push({ periodLabel: p.periodLabel, group: g })
      } else {
        for (const inv of g.lines) {
          allKept.push({ periodLabel: p.periodLabel, inv })
        }
      }
    }
  }
  for (const inv of yearly.unassignedInvoices) {
    allSuspects.push({
      periodLabel: "Ngoài năm / Thiếu ngày",
      indicator: "—",
      tier: "Không phân được kỳ",
      reason: inv.ngayVN
        ? `Ngày HĐ ${inv.ngayVN} không thuộc năm ${yearly.year}`
        : "Thiếu hoặc sai định dạng ngày hóa đơn",
      inv,
    })
  }

  appendSuspectSheet(wb, allSuspects)
  appendKeptSheet(wb, allKept)
  appendExcludedSheet(wb, allExcluded)

  const buf = (await wb.xlsx.writeBuffer()) as ArrayBuffer
  const outName = `Doi_chieu_nam_${yearly.year}_01GTGT_${new Date().toISOString().slice(0, 10)}.xlsx`
  downloadBlob(
    new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    outName
  )
  return outName
}
