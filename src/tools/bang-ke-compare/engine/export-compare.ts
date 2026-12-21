import ExcelJS from "exceljs"

import { formatDateVN } from "./parse"
import type { CompareSideResult, CompareStatus } from "./types"

const hdrFill: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F4E78" } }
const hdrFont = { name: "Calibri", size: 11, bold: true, color: { argb: "FFFFFFFF" } }
const baseFont = { name: "Calibri", size: 11 }
const boldFont = { name: "Calibri", size: 11, bold: true }
const totalFill: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } }
const diffFill: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEE2E2" } }
const warnFill: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF3C7" } }
const onlyFill: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE0F2FE" } }
const grey = { style: "thin" as const, color: { argb: "FFD9D9D9" } }
const borderThin = { top: grey, left: grey, bottom: grey, right: grey }

const STATUS_LABEL: Record<CompareStatus, string> = {
  MATCH: "Khớp",
  DIFF_AMOUNT: "Lệch tiền",
  DIFF_META: "Cảnh báo thông tin",
  ONLY_USER: "Chỉ có ở file bạn",
  ONLY_TOOL: "Chỉ có ở file tool",
}

function styleHeader(row: ExcelJS.Row) {
  row.height = 26
  row.eachCell((c) => {
    c.fill = hdrFill
    c.font = hdrFont
    c.alignment = { vertical: "middle", horizontal: "center", wrapText: true }
    c.border = borderThin
  })
}

function addSideSheet(wb: ExcelJS.Workbook, sheetName: string, side: CompareSideResult) {
  const ws = wb.addWorksheet(sheetName, { views: [{ state: "frozen", ySplit: 1 }] })
  styleHeader(
    ws.addRow([
      "STT",
      "Trạng thái",
      "Ký hiệu",
      "Số hóa đơn",
      "Ngày HĐ (Bạn)",
      "Ngày HĐ (Tool)",
      "MST",
      "Khách hàng / NCC",
      "Thành tiền (Bạn)",
      "Thành tiền (Tool)",
      "Chênh lệch TT",
      "Thuế GTGT (Bạn)",
      "Thuế GTGT (Tool)",
      "Chênh lệch Thuế",
      "Tổng TT (Bạn)",
      "Tổng TT (Tool)",
      "Chênh lệch Tổng",
      "Cảnh báo / Ghi chú",
    ])
  )

  side.rows.forEach((r, idx) => {
    const inv = r.user || r.tool
    const row = ws.addRow([
      idx + 1,
      STATUS_LABEL[r.status],
      inv?.kyHieu || "",
      inv?.soHD || "",
      r.user?.ngay ? formatDateVN(r.user.ngay) : "",
      r.tool?.ngay ? formatDateVN(r.tool.ngay) : "",
      inv?.mst || "",
      inv?.tenKH || "",
      r.user ? Math.round(r.user.thanhTien) : 0,
      r.tool ? Math.round(r.tool.thanhTien) : 0,
      r.diffTT,
      r.user ? Math.round(r.user.tienThue) : 0,
      r.tool ? Math.round(r.tool.tienThue) : 0,
      r.diffTax,
      r.user ? Math.round(r.user.tongTT) : 0,
      r.tool ? Math.round(r.tool.tongTT) : 0,
      r.diffPay,
      r.warnings.join("; "),
    ])
    row.font = baseFont
    const fill =
      r.status === "DIFF_AMOUNT"
        ? diffFill
        : r.status === "DIFF_META"
          ? warnFill
          : r.status === "ONLY_USER" || r.status === "ONLY_TOOL"
            ? onlyFill
            : undefined
    row.eachCell((c) => {
      c.border = borderThin
      if (fill) c.fill = fill
    })
    ;[1, 2, 3, 4, 5, 6].forEach((ci) => (row.getCell(ci).alignment = { horizontal: "center" }))
    ;[9, 10, 11, 12, 13, 14, 15, 16, 17].forEach((ci) => (row.getCell(ci).numFmt = "#,##0"))
  })

  const lastRow = 1 + side.rows.length
  const totRow = ws.addRow([
    "",
    "TỔNG CỘNG",
    "",
    `${side.rows.length} hóa đơn`,
    "",
    "",
    "",
    "",
    { formula: `SUM(I2:I${lastRow})`, result: side.userTT },
    { formula: `SUM(J2:J${lastRow})`, result: side.toolTT },
    { formula: `SUM(K2:K${lastRow})`, result: side.diffTT },
    { formula: `SUM(L2:L${lastRow})`, result: side.userTax },
    { formula: `SUM(M2:M${lastRow})`, result: side.toolTax },
    { formula: `SUM(N2:N${lastRow})`, result: side.diffTax },
    { formula: `SUM(O2:O${lastRow})`, result: side.userPay },
    { formula: `SUM(P2:P${lastRow})`, result: side.toolPay },
    { formula: `SUM(Q2:Q${lastRow})`, result: side.diffPay },
    "",
  ])
  totRow.font = boldFont
  totRow.eachCell((c) => {
    c.border = borderThin
    c.fill = totalFill
  })
  ;[9, 10, 11, 12, 13, 14, 15, 16, 17].forEach((ci) => (totRow.getCell(ci).numFmt = "#,##0"))

  ws.autoFilter = { from: "A1", to: `R${lastRow}` }
  ws.columns = [6, 18, 12, 12, 13, 13, 16, 34, 16, 16, 15, 16, 16, 15, 16, 16, 15, 36].map((width) => ({ width }))
}

export async function buildCompareWorkbookBuffer(opts: {
  sales: CompareSideResult | null
  purchase: CompareSideResult | null
  userFileName?: string
  toolLabel?: string
}): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook()
  const wsSum = wb.addWorksheet("Tổng hợp")
  wsSum.addRow(["BÁO CÁO SO SÁNH BẢNG KÊ HÓA ĐƠN"]).font = { name: "Calibri", size: 14, bold: true }
  wsSum.addRow([`Bảng kê của bạn: ${opts.userFileName || "—"}`]).font = baseFont
  wsSum.addRow([`Bảng kê từ tool: ${opts.toolLabel || "—"}`]).font = baseFont
  wsSum.addRow([])
  styleHeader(
    wsSum.addRow([
      "Chiều",
      "Cách ghép",
      "Số HĐ (Bạn)",
      "Số HĐ (Tool)",
      "Khớp",
      "Lệch tiền",
      "Cảnh báo TT",
      "Chỉ có file bạn",
      "Chỉ có file tool",
      "Thành tiền (Bạn)",
      "Thành tiền (Tool)",
      "Lệch Thành tiền",
      "Thuế GTGT (Bạn)",
      "Thuế GTGT (Tool)",
      "Lệch Thuế",
    ])
  )

  const sides: { label: string; data: CompareSideResult }[] = []
  if (opts.sales) sides.push({ label: "Bán ra", data: opts.sales })
  if (opts.purchase) sides.push({ label: "Mua vào", data: opts.purchase })

  for (const s of sides) {
    const d = s.data
    const row = wsSum.addRow([
      s.label,
      d.matchMode === "KY_HIEU_SO_HD" ? "Ký hiệu + Số HĐ" : "MST + Số HĐ",
      d.userInvoiceCount,
      d.toolInvoiceCount,
      d.matchCount,
      d.diffAmountCount,
      d.diffMetaCount,
      d.onlyUserCount,
      d.onlyToolCount,
      d.userTT,
      d.toolTT,
      d.diffTT,
      d.userTax,
      d.toolTax,
      d.diffTax,
    ])
    row.font = baseFont
    row.eachCell((c) => (c.border = borderThin))
    ;[1, 2].forEach((ci) => (row.getCell(ci).alignment = { horizontal: "center" }))
    for (let ci = 3; ci <= 15; ci++) row.getCell(ci).numFmt = "#,##0"
  }
  wsSum.columns = [12, 18, 13, 13, 10, 11, 13, 15, 15, 18, 18, 16, 18, 18, 16].map((width) => ({ width }))

  if (opts.sales) addSideSheet(wb, "So sánh Bán ra", opts.sales)
  if (opts.purchase) addSideSheet(wb, "So sánh Mua vào", opts.purchase)

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer
}
