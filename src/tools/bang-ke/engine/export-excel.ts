import ExcelJS from "exceljs"

import { CAT_INFO } from "./hkd-sales"
import type { HkdResult, LogRow, MaspData, VatResult } from "./types"

const headerFill: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F4E78" } }
const errorFill: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFE4E6" } }
const warnFill: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF3CD" } }
const headerFont = { name: "Calibri", size: 11, bold: true, color: { argb: "FFFFFFFF" } }
const baseFont = { name: "Calibri", size: 11 }
const boldFont = { name: "Calibri", size: 11, bold: true }
const grey = { style: "thin" as const, color: { argb: "FFD9D9D9" } }
const borderThin = { top: grey, left: grey, bottom: grey, right: grey }

function styleHeader(row: ExcelJS.Row, border = true) {
  row.eachCell((c) => {
    c.fill = headerFill
    c.font = headerFont
    c.alignment = { vertical: "middle", horizontal: "center", wrapText: true }
    if (border) c.border = borderThin
  })
  return row
}

function addLogSheet(wb: ExcelJS.Workbook, log: LogRow[]) {
  const ws = wb.addWorksheet("Nhật ký xử lý", { views: [{ state: "frozen", ySplit: 1 }] })
  styleHeader(ws.addRow(["Nhóm", "Đối tượng", "Nội dung", "Giá trị / Quyết định"]))
  for (const l of log) {
    const row = ws.addRow([l.group, l.ref, l.content, l.value])
    row.font = baseFont
    if (l.group.startsWith("Cảnh báo lỗi")) row.eachCell((c) => (c.fill = errorFill))
    else if (l.group.startsWith("Cảnh báo dữ liệu")) row.eachCell((c) => (c.fill = warnFill))
  }
  if (!log.length) ws.addRow(["", "", "Không có điều chỉnh hoặc quyết định nào.", ""])
  ws.columns = [{ width: 24 }, { width: 26 }, { width: 70 }, { width: 34 }]
}

export async function buildHkdWorkbook(res: HkdResult, masp: MaspData, log: LogRow[]): Promise<ArrayBuffer> {
  const { detailRows, reconRows, products } = res
  const wb = new ExcelJS.Workbook()

  const wsDetail = wb.addWorksheet("Chi tiết", { views: [{ state: "frozen", ySplit: 1 }] })
  styleHeader(
    wsDetail.addRow(["Ký hiệu", "Số hóa đơn", "Ngày hóa đơn", "Tên khách hàng", "Mã số thuế", "Tên hàng", "Đơn vị tính", "Số lượng", "Đơn giá", "Thành tiền", "Mã ngành nghề", "Ghi chú"])
  ).height = 24
  const prodLastRow = products.length + 1
  detailRows.forEach((d, i) => {
    const rIdx = i + 2
    const dg = d.isFormulaDonGia && d.sl !== 0 ? { formula: `J${rIdx}/H${rIdx}`, result: d.donGia } : d.donGia
    const mn = d.useLookup
      ? { formula: `INDEX('Danh mục ngành nghề'!$E$2:$E$${prodLastRow},MATCH(F${rIdx},'Danh mục ngành nghề'!$A$2:$A$${prodLastRow},0))`, result: d.maNganh }
      : ""
    const row = wsDetail.addRow([d.kyHieu, d.soHD, d.ngay, d.khachHang, d.mst, d.tenHang, d.dvt, d.sl, dg, d.thanhTien, mn, d.ghiChu])
    row.font = baseFont
    if (typeof d.soHD === "number") row.getCell(2).numFmt = "0"
    row.getCell(3).numFmt = "dd/mm/yyyy"
    row.getCell(8).numFmt = "#,##0.##"
    row.getCell(9).numFmt = "#,##0.##"
    row.getCell(10).numFmt = "#,##0"
    row.getCell(11).alignment = { horizontal: "center" }
  })
  wsDetail.autoFilter = { from: "A1", to: `L${detailRows.length + 1}` }
  wsDetail.columns = [12, 12, 13, 28, 14, 40, 12, 11, 14, 16, 14, 28].map((width) => ({ width }))
  const detailLastRow = detailRows.length + 1

  const usedCats = [...new Set(products.map((p) => p.maNganh))].filter(Boolean)
  const wsSummary = wb.addWorksheet("Tổng hợp ngành nghề")
  wsSummary.addRow(["BẢNG TỔNG HỢP DOANH THU & THUẾ HKD THEO NGÀNH NGHỀ"]).font = { name: "Calibri", size: 14, bold: true }
  wsSummary.addRow([])
  styleHeader(
    wsSummary.addRow(["Mã ngành nghề", "Tên nhóm ngành nghề", "Số dòng hàng", "Doanh thu (Thành tiền)", "Tỷ lệ thuế (%)", "Tiền thuế dự kiến", "Ghi chú"])
  ).height = 24
  usedCats.forEach((code, idx) => {
    const rIdx = 4 + idx
    const meta = CAT_INFO[code] ?? { name: `Nhóm ngành ${code}`, rate: masp.rateMeta[code] ?? null }
    const row = wsSummary.addRow([
      code, meta.name,
      { formula: `COUNTIF('Chi tiết'!$K$2:$K$${detailLastRow},A${rIdx})` },
      { formula: `SUMIF('Chi tiết'!$K$2:$K$${detailLastRow},A${rIdx},'Chi tiết'!$J$2:$J$${detailLastRow})` },
      meta.rate !== null ? meta.rate : "",
      meta.rate !== null ? { formula: `D${rIdx}*E${rIdx}` } : { formula: `IF(ISNUMBER(E${rIdx}),D${rIdx}*E${rIdx},0)` },
      meta.rate !== null ? "" : "Kiểm tra và điền tỷ lệ thuế nếu cần",
    ])
    row.font = baseFont
    row.eachCell((c) => (c.border = borderThin))
    row.getCell(1).alignment = { horizontal: "center" }
    row.getCell(3).numFmt = "#,##0"
    row.getCell(4).numFmt = "#,##0"
    row.getCell(5).numFmt = "0.0%"
    row.getCell(6).numFmt = "#,##0"
  })
  const sumEnd = 3 + usedCats.length
  const tot = wsSummary.addRow([
    "TỔNG", "Tổng cộng trên sheet Chi tiết",
    { formula: `SUM(C4:C${sumEnd})` }, { formula: `SUM(D4:D${sumEnd})` }, "", { formula: `SUM(F4:F${sumEnd})` },
    { formula: `IF(D${sumEnd + 1}=SUM('Chi tiết'!$J$2:$J$${detailLastRow}),"Khớp 100% với sheet Chi tiết","Kiểm tra lại mã ngành trống/sai")` },
  ])
  tot.font = boldFont
  tot.eachCell((c) => {
    c.border = borderThin
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } }
  })
  ;[3, 4, 6].forEach((c) => (tot.getCell(c).numFmt = "#,##0"))
  wsSummary.columns = [15, 42, 14, 22, 15, 18, 42].map((width) => ({ width }))

  const wsCat = wb.addWorksheet("Danh mục ngành nghề", { views: [{ state: "frozen", ySplit: 1 }] })
  styleHeader(wsCat.addRow(["Tên hàng", "Mã hàng tham khảo", "Số dòng phát sinh", "Doanh thu sau CK", "Mã ngành nghề", "Nguồn đối chiếu"])).height = 24
  for (const p of products) {
    const row = wsCat.addRow([p.tenHang, p.maHangRef, p.count, p.revenue, p.maNganh, p.source])
    row.font = baseFont
    row.eachCell((c) => (c.border = borderThin))
    row.getCell(3).numFmt = "#,##0"
    row.getCell(4).numFmt = "#,##0"
    row.getCell(5).alignment = { horizontal: "center" }
  }
  wsCat.autoFilter = { from: "A1", to: `F${products.length + 1}` }
  wsCat.columns = [46, 22, 18, 20, 16, 26].map((width) => ({ width }))

  const wsRecon = wb.addWorksheet("Đối chiếu lệch", { views: [{ state: "frozen", ySplit: 3 }] })
  const rt = wsRecon.addRow([
    "TỔNG ĐỐI CHIẾU", `${reconRows.length} hóa đơn`, "", "",
    { formula: `SUM(E4:E${reconRows.length + 3})` }, { formula: `SUM('Chi tiết'!$J$2:$J$${detailLastRow})` },
    { formula: "F1-E1" }, { formula: 'IF(G1=0,"Khớp 100%","Lệch")' },
  ])
  rt.font = boldFont
  ;[5, 6, 7].forEach((c) => (rt.getCell(c).numFmt = "#,##0"))
  wsRecon.addRow([])
  styleHeader(wsRecon.addRow(["Ký hiệu", "Số hóa đơn", "Ngày hóa đơn", "Tính chất hóa đơn", "Thành tiền gốc", "Thành tiền Chi tiết", "Chênh lệch", "Trạng thái"])).height = 24
  for (const r of reconRows) {
    const row = wsRecon.addRow([r.kyHieu, r.soHD, r.ngay, r.tinhChat, r.rawTotal, r.outTotal, r.diff, r.status])
    row.font = baseFont
    if (typeof r.soHD === "number") row.getCell(2).numFmt = "0"
    row.getCell(3).numFmt = "dd/mm/yyyy"
    ;[5, 6, 7].forEach((c) => (row.getCell(c).numFmt = "#,##0"))
  }
  wsRecon.autoFilter = { from: "A3", to: `H${reconRows.length + 3}` }
  wsRecon.columns = [12, 13, 14, 22, 18, 18, 14, 26].map((width) => ({ width }))

  addLogSheet(wb, log)
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer
}

export async function buildVatWorkbook(res: VatResult, hdr: string[], log: LogRow[]): Promise<ArrayBuffer> {
  const { detailRows, origPeriodRows, reconRows, processedRawRows, sums, isCompany, direction, findings } = res
  const errorInvKeys = new Set<string>()
  const warnInvKeys = new Set<string>()
  for (const f of findings) {
    const key = f.invKey ?? `${f.kyHieu ?? ""}||${f.soHD ?? ""}`
    if (f.severity === "error") errorInvKeys.add(key)
    else if (f.severity === "warn") warnInvKeys.add(key)
  }
  const wb = new ExcelJS.Workbook()

  const wsDetail = wb.addWorksheet("Chi tiết", { views: [{ state: "frozen", ySplit: 1 }] })
  styleHeader(
    wsDetail.addRow(["Ký hiệu", "Số hóa đơn", "Ngày hóa đơn", "Tên khách hàng", "Mã số thuế", "Tên hàng", "Đơn vị tính", "Số lượng", "Đơn giá", "Thành tiền", "Thuế suất", "Tiền thuế GTGT", "Tổng tiền thanh toán", "Ghi chú"])
  ).height = 24
  detailRows.forEach((d, i) => {
    const rIdx = i + 2
    const row = wsDetail.addRow([
      d.kyHieu, d.soHD, d.ngay, d.tenKH, d.mst, d.tenHang, d.dvt, d.sl, d.donGia, d.tt, d.tsLabel, d.tax,
      { formula: `J${rIdx}+L${rIdx}`, result: d.tt + d.tax }, d.ghiChu,
    ])
    row.font = baseFont
    const invKey = d.invKey ?? `${d.kyHieu}||${d.soHD}`
    if (errorInvKeys.has(invKey)) row.eachCell((c) => (c.fill = errorFill))
    else if (warnInvKeys.has(invKey)) row.eachCell((c) => (c.fill = warnFill))
    if (typeof d.soHD === "number") row.getCell(2).numFmt = "0"
    row.getCell(3).numFmt = "dd/mm/yyyy"
    if (typeof d.sl === "number") row.getCell(8).numFmt = "#,##0.##"
    if (typeof d.donGia === "number") row.getCell(9).numFmt = "#,##0.##"
    row.getCell(10).numFmt = "#,##0"
    if (typeof d.tsLabel === "number") row.getCell(11).numFmt = "0%"
    row.getCell(12).numFmt = "#,##0"
    row.getCell(13).numFmt = "#,##0"
  })
  wsDetail.autoFilter = { from: "A1", to: `N${Math.max(2, detailRows.length + 1)}` }
  wsDetail.columns = [12, 12, 13, 32, 14, 38, 11, 11, 14, 15, 11, 15, 18, 32].map((width) => ({ width }))

  if (isCompany) {
    const wsOrig = wb.addWorksheet("Kê khai kỳ gốc", { views: [{ state: "frozen", ySplit: 1 }] })
    styleHeader(
      wsOrig.addRow(["Kỳ kê khai gốc", "Ký hiệu", "Số hóa đơn", "Ngày hóa đơn", "Tên khách hàng", "Mã số thuế", "Tên hàng", "Đơn vị tính", "Số lượng", "Đơn giá", "Thành tiền", "Thuế suất", "Tiền thuế GTGT", "Tổng tiền thanh toán", "Ghi chú"])
    ).height = 24
    origPeriodRows.forEach((d, i) => {
      const rIdx = i + 2
      const row = wsOrig.addRow([
        d.origPeriod, d.kyHieu, d.soHD, d.ngay, d.tenKH, d.mst, d.tenHang, d.dvt, d.sl, d.donGia, d.tt, d.tsLabel, d.tax,
        { formula: `K${rIdx}+M${rIdx}`, result: d.tt + d.tax }, d.ghiChu,
      ])
      row.font = baseFont
      if (typeof d.soHD === "number") row.getCell(3).numFmt = "0"
      row.getCell(4).numFmt = "dd/mm/yyyy"
      if (typeof d.sl === "number") row.getCell(9).numFmt = "#,##0.##"
      if (typeof d.donGia === "number") row.getCell(10).numFmt = "#,##0.##"
      row.getCell(11).numFmt = "#,##0"
      if (typeof d.tsLabel === "number") row.getCell(12).numFmt = "0%"
      row.getCell(13).numFmt = "#,##0"
      row.getCell(14).numFmt = "#,##0"
    })
    wsOrig.autoFilter = { from: "A1", to: `O${Math.max(2, origPeriodRows.length + 1)}` }
    wsOrig.columns = [16, 12, 12, 13, 32, 14, 38, 11, 11, 14, 15, 11, 15, 18, 32].map((width) => ({ width }))
  }

  const wsRaw = wb.addWorksheet("Gốc đã xử lý", { views: [{ state: "frozen", ySplit: 1 }] })
  const hRaw = wsRaw.addRow(hdr)
  hRaw.eachCell((c) => {
    c.fill = headerFill
    c.font = headerFont
  })
  for (const r of processedRawRows) wsRaw.addRow(r)

  const wsRecon = wb.addWorksheet("Đối chiếu lệch")
  const titleDir = direction === "sales" ? "BÁN RA" : "MUA VÀO"
  const titleMode = isCompany ? `CÔNG TY (${res.periodLabel})` : "HKD"
  wsRecon.addRow([`BÁO CÁO ĐỐI CHIẾU & XỬ LÝ SỐ LIỆU BẢNG KÊ ${titleDir} - ${titleMode}`]).font = { name: "Calibri", size: 14, bold: true }
  wsRecon.addRow([])
  const dLast = Math.max(2, detailRows.length + 1)
  const oLast = Math.max(2, origPeriodRows.length + 1)
  const fmt = (row: ExcelJS.Row, cols: number[]) => cols.forEach((c) => (row.getCell(c).numFmt = "#,##0"))

  if (isCompany) {
    styleHeader(wsRecon.addRow(["Chỉ tiêu kiểm tra", "Tổng gốc (trước xử lý)", "Tổng Chi tiết (kỳ này)", "Tổng Kê khai kỳ gốc", "Tổng sau xử lý", "Tổng theo hóa đơn (Header)", "Chênh lệch sau xử lý"]))
    const metrics: [string, number, string, number, number, number][] = [
      ["Thành tiền chưa thuế", sums.rawTH, "J", sums.outTH, sums.origTH, sums.hdTH],
      ["Tiền thuế GTGT", sums.rawTax, "L", sums.outTax, sums.origTax, sums.hdTax],
      ["Tổng tiền thanh toán", sums.rawTH + sums.rawTax, "M", sums.outTH + sums.outTax, sums.origTH + sums.origTax, sums.hdPay],
    ]
    const origCol = { J: "K", L: "M", M: "N" } as const
    metrics.forEach(([name, raw, col, out, orig, hd], idx) => {
      const rIdx = 4 + idx
      const row = wsRecon.addRow([
        name, raw,
        { formula: `SUM('Chi tiết'!$${col}$2:$${col}$${dLast})`, result: out },
        { formula: `SUM('Kê khai kỳ gốc'!$${origCol[col as "J" | "L" | "M"]}$2:$${origCol[col as "J" | "L" | "M"]}$${oLast})`, result: orig },
        { formula: `C${rIdx}+D${rIdx}` }, hd, { formula: `E${rIdx}-F${rIdx}` },
      ])
      row.font = boldFont
      row.eachCell((c) => (c.border = borderThin))
      fmt(row, [2, 3, 4, 5, 6, 7])
    })
  } else {
    styleHeader(wsRecon.addRow(["Chỉ tiêu kiểm tra", "Tổng gốc (trước xử lý)", "Tổng sau xử lý (Chi tiết)", "Tổng theo hóa đơn (Header)", "Chênh lệch sau xử lý"]))
    const metrics: [string, number, string, number, number][] = [
      ["Thành tiền chưa thuế", sums.rawTH, "J", sums.outTH, sums.hdTH],
      ["Tiền thuế GTGT", sums.rawTax, "L", sums.outTax, sums.hdTax],
      ["Tổng tiền thanh toán", sums.rawTH + sums.rawTax, "M", sums.outTH + sums.outTax, sums.hdPay],
    ]
    metrics.forEach(([name, raw, col, out, hd], idx) => {
      const rIdx = 4 + idx
      const row = wsRecon.addRow([name, raw, { formula: `SUM('Chi tiết'!$${col}$2:$${col}$${dLast})`, result: out }, hd, { formula: `C${rIdx}-D${rIdx}` }])
      row.font = boldFont
      row.eachCell((c) => (c.border = borderThin))
      fmt(row, [2, 3, 4, 5])
    })
  }
  wsRecon.addRow([])
  styleHeader(
    wsRecon.addRow(["Ký hiệu", "Số hóa đơn", "Ngày", direction === "sales" ? "Tên khách hàng" : "Tên người bán", "Trạng thái", "Tiền hàng (CT)", "Tiền hàng (HD)", "Lệch hàng", "Thuế (CT)", "Thuế (HD)", "Lệch thuế", "Tổng TT (CT)", "Tổng TT (HD)", "Lệch TT"])
  )
  for (const r of reconRows) {
    const row = wsRecon.addRow([r.kyHieu, r.soHD, r.ngay, r.tenDoiTac, r.trangThai, r.outTH, r.hdTH, r.diffTH, r.outTax, r.hdTax, r.diffTax, r.outPay, r.hdPay, r.diffPay])
    row.font = baseFont
    const invKey = r.invKey ?? `${r.kyHieu}||${r.soHD}`
    if (errorInvKeys.has(invKey) || r.diffTH !== 0 || r.diffTax !== 0 || r.diffPay !== 0) row.eachCell((c) => (c.fill = errorFill))
    else if (warnInvKeys.has(invKey)) row.eachCell((c) => (c.fill = warnFill))
    if (typeof r.soHD === "number") row.getCell(2).numFmt = "0"
    row.getCell(3).numFmt = "dd/mm/yyyy"
    fmt(row, [6, 7, 8, 9, 10, 11, 12, 13, 14])
  }
  wsRecon.columns = [14, 14, 14, 30, 28, 16, 16, 12, 15, 15, 12, 16, 16, 12].map((width) => ({ width }))

  addLogSheet(wb, log)
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer
}

export function downloadBuffer(buf: ArrayBuffer, name: string) {
  const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })
  const a = document.createElement("a")
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
}
