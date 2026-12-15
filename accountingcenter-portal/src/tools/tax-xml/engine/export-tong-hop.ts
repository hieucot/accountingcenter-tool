import ExcelJS from "exceljs"

import type { GtgtData, TaxRecord } from "./types"
import { downloadBlob } from "./utils"

export interface TongHopItem {
  year: string
  period: string
  submitStatus: string
  soLan: number
  source: string
  submitDate: string
  fileName: string
  gtgt: GtgtData
}

export interface CompanyInfo {
  tenNNT?: string
  mst?: string
  dchiNNT?: string
  vonDieuLe?: string | number
}

function normalizeDataItem(raw: Partial<TongHopItem>): TongHopItem {
  return {
    year: String(raw.year || "").trim(),
    period: String(raw.period || "").trim(),
    submitStatus: String(raw.submitStatus || "ChinhThuc").trim(),
    soLan: Number(raw.soLan) || 0,
    source: String(raw.source || "XML").trim(),
    submitDate: String(raw.submitDate || "").trim(),
    fileName: String(raw.fileName || "").trim(),
    gtgt: {
      ct21: Number(raw.gtgt?.ct21) || 0,
      ct22: Number(raw.gtgt?.ct22) || 0,
      ct23: Number(raw.gtgt?.ct23) || 0,
      ct24: Number(raw.gtgt?.ct24) || 0,
      ct25: Number(raw.gtgt?.ct25) || 0,
      ct26: Number(raw.gtgt?.ct26) || 0,
      ct27: Number(raw.gtgt?.ct27) || 0,
      ct28: Number(raw.gtgt?.ct28) || 0,
      ct37: Number(raw.gtgt?.ct37) || 0,
      ct38: Number(raw.gtgt?.ct38) || 0,
      ct42: Number(raw.gtgt?.ct42) || 0,
    },
  }
}

export async function buildTongHopWorkbookBuffer(
  rawItems: Partial<TongHopItem>[],
  companyInfo: CompanyInfo = {}
): Promise<{ buffer: ArrayBuffer; count: number; defaultYear: string | number }> {
  const items = rawItems.map(normalizeDataItem).filter((it) => it.year && it.period)
  if (!items.length) throw new Error("Không có dữ liệu tờ khai 01/GTGT nào để tổng hợp.")

  const sorted = [...items].sort((a, b) => {
    if (a.year !== b.year) return a.year.localeCompare(b.year)
    if (a.period !== b.period) return a.period.localeCompare(b.period)
    if (a.soLan !== b.soLan) return a.soLan - b.soLan
    return a.submitDate.localeCompare(b.submitDate)
  })

  const latestByPeriod = new Map<string, number>()
  sorted.forEach((item, idx) => latestByPeriod.set(`${item.year}::${item.period}`, idx))

  const MAX_DATA_ROW = Math.max(500, 7 + sorted.length + 100)
  const wb = new ExcelJS.Workbook()

  const hdrFill: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF18181B" } }
  const hdrFont = { name: "Arial", size: 9.5, bold: true, color: { argb: "FFFAFAFA" } }
  const titleFont = { name: "Arial", size: 13, bold: true, color: { argb: "FF09090B" } }
  const subFont = { name: "Arial", size: 9.5, italic: true, color: { argb: "FF71717A" } }
  const bodyFont = { name: "Arial", size: 9.5, color: { argb: "FF09090B" } }
  const totalFill: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF4F4F5" } }
  const totalFont = { name: "Arial", size: 9.5, bold: true, color: { argb: "FF09090B" } }
  const openBalFill: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } }
  const selectFill: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF9C3" } }
  const thin: Partial<ExcelJS.Border> = { style: "thin", color: { argb: "FFE4E4E7" } }
  const thinBorder: Partial<ExcelJS.Borders> = { top: thin, left: thin, bottom: thin, right: thin }

  const addCompanyBanner = (ws: ExcelJS.Worksheet) => {
    ws.getCell("A1").value = { formula: "Thong_Tin_DN!C6" }
    ws.getCell("A1").font = { name: "Arial", size: 10, bold: true, color: { argb: "FF09090B" } }
    ws.getCell("A2").value = { formula: '="MST: "&Thong_Tin_DN!C7' }
    ws.getCell("A2").font = { name: "Arial", size: 9.5, color: { argb: "FF52525B" } }
    ws.getCell("A3").value = { formula: "Thong_Tin_DN!C8" }
    ws.getCell("A3").font = { name: "Arial", size: 9.5, color: { argb: "FF52525B" } }
  }

  // 1. Thong_Tin_DN
  const wsInfo = wb.addWorksheet("Thong_Tin_DN")
  wsInfo.getColumn(1).width = 4
  wsInfo.getColumn(2).width = 28
  wsInfo.getColumn(3).width = 58
  wsInfo.getCell("B2").value = "THÔNG TIN DOANH NGHIỆP"
  wsInfo.getCell("B2").font = titleFont
  wsInfo.getCell("B3").value = "Thông tin công ty được trích xuất tự động từ XML — hiển thị trên tất cả các sheet."
  wsInfo.getCell("B3").font = subFont
  wsInfo.getRow(5).getCell(2).value = "Chỉ tiêu thông tin"
  wsInfo.getRow(5).getCell(3).value = "Nội dung kê khai"
  ;[2, 3].forEach((c) => {
    const cell = wsInfo.getRow(5).getCell(c)
    cell.fill = hdrFill
    cell.font = { ...hdrFont, size: 10 }
    cell.border = thinBorder
  })
  ;[
    ["Tên người nộp thuế", companyInfo.tenNNT || ""],
    ["Mã số thuế (MST)", companyInfo.mst || ""],
    ["Địa chỉ trụ sở", companyInfo.dchiNNT || ""],
    ["Vốn điều lệ (VNĐ)", companyInfo.vonDieuLe || ""],
  ].forEach((pair, idx) => {
    const row = wsInfo.getRow(6 + idx)
    row.getCell(2).value = pair[0]
    row.getCell(2).font = { ...bodyFont, bold: true }
    row.getCell(2).border = thinBorder
    row.getCell(3).value = pair[1]
    row.getCell(3).font = bodyFont
    row.getCell(3).border = thinBorder
  })

  // 2. Data
  const wsData = wb.addWorksheet("Data")
  addCompanyBanner(wsData)
  wsData.getCell("A5").value = "DỮ LIỆU PHẲNG TỜ KHAI THUẾ GTGT (01/GTGT)"
  wsData.getCell("A5").font = titleFont
  const dataHeaders = [
    "Năm", "Kỳ", "Trạng thái nộp", "Số lần BS", "Bản hiệu lực", "Nguồn dữ liệu", "Ngày nộp", "Tên file",
    "[21] Không phát sinh", "[22] Khấu trừ kỳ trước chuyển sang", "[23] Giá trị HHDV mua vào", "[24] Thuế GTGT HHDV mua vào",
    "[25] Thuế GTGT được khấu trừ", "[26] Doanh thu KCT", "[27] Doanh thu chịu thuế", "[28] Thuế GTGT bán ra",
    "[34] Tổng doanh thu bán ra", "[35] Tổng thuế GTGT bán ra", "[36] Thuế GTGT phát sinh", "[37] Điều chỉnh giảm",
    "[38] Điều chỉnh tăng", "[40] Thuế GTGT phải nộp", "[41] Thuế GTGT chưa khấu trừ hết", "[42] Thuế GTGT đề nghị hoàn",
    "[43] Thuế GTGT chuyển kỳ sau", "STT_Nam",
  ]
  const hdrRowData = wsData.getRow(7)
  dataHeaders.forEach((h, i) => {
    const cell = hdrRowData.getCell(i + 1)
    cell.value = h
    cell.fill = hdrFill
    cell.font = hdrFont
    cell.border = thinBorder
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true }
  })
  hdrRowData.height = 30

  sorted.forEach((item, idx) => {
    const rNum = 8 + idx
    const g = item.gtgt
    const isLatest = latestByPeriod.get(`${item.year}::${item.period}`) === idx ? "Có" : "Không"
    const row = wsData.getRow(rNum)
    const vals: ExcelJS.CellValue[] = [
      Number(item.year) || item.year, item.period, item.submitStatus, item.soLan || 0, isLatest, item.source || "XML", item.submitDate, item.fileName,
      g.ct21, g.ct22, g.ct23, g.ct24, g.ct25, g.ct26, g.ct27, g.ct28,
      { formula: `N${rNum}+O${rNum}` }, { formula: `P${rNum}` }, { formula: `R${rNum}-M${rNum}` },
      g.ct37, g.ct38,
      { formula: `MAX(0,S${rNum}-J${rNum}+T${rNum}-U${rNum})` },
      { formula: `MAX(0,-(S${rNum}-J${rNum}+T${rNum}-U${rNum}))` },
      g.ct42, { formula: `W${rNum}-X${rNum}` },
      { formula: `IF(A${rNum}=CT!$B$6,COUNTIF($A$8:A${rNum},CT!$B$6),"")` },
    ]
    vals.forEach((v, cIdx) => {
      const cell = row.getCell(cIdx + 1)
      cell.value = v
      cell.font = bodyFont
      cell.border = thinBorder
      if (cIdx >= 8 && cIdx <= 24) cell.numFmt = "#,##0"
      if ([0, 3, 4, 5].includes(cIdx)) cell.alignment = { horizontal: "center" }
    })
  })

  for (let rNum = 8 + sorted.length; rNum <= Math.min(MAX_DATA_ROW, 8 + sorted.length + 50); rNum++) {
    wsData.getRow(rNum).getCell(26).value = { formula: `IF(A${rNum}=CT!$B$6,COUNTIF($A$8:A${rNum},CT!$B$6),"")` }
  }
  ;[8, 8, 13, 10, 12, 13, 12, 34, 14, 16, 16, 16, 16, 15, 16, 16, 16, 16, 16, 14, 14, 16, 16, 16, 16, 8].forEach(
    (w, i) => (wsData.getColumn(i + 1).width = w)
  )
  wsData.getColumn(26).hidden = true
  wsData.views = [{ state: "frozen", ySplit: 7 }]

  // 3. TH
  const wsTh = wb.addWorksheet("TH")
  addCompanyBanner(wsTh)
  wsTh.getCell("A5").value = "TỔNG HỢP BÁO CÁO THUẾ GTGT (01/GTGT) THEO NĂM"
  wsTh.getCell("A5").font = titleFont
  const hdrRowTh = wsTh.getRow(7)
  ;["Năm", "Bán ra", "Thuế Bán ra", "Mua vào", "Thuế Mua vào", "Nộp thuế / Khấu trừ"].forEach((h, i) => {
    const cell = hdrRowTh.getCell(i + 1)
    cell.value = h
    cell.fill = hdrFill
    cell.font = hdrFont
    cell.border = thinBorder
    cell.alignment = { vertical: "middle", horizontal: "center" }
  })
  hdrRowTh.height = 24

  const years = [...new Set(sorted.map((r) => String(r.year)))].sort()
  years.forEach((yr, idx) => {
    const rNum = 8 + idx
    const row = wsTh.getRow(rNum)
    const vals: ExcelJS.CellValue[] = [
      Number(yr) || yr,
      { formula: `SUMIFS(Data!$Q$8:$Q$${MAX_DATA_ROW},Data!$A$8:$A$${MAX_DATA_ROW},A${rNum},Data!$E$8:$E$${MAX_DATA_ROW},"Có")` },
      { formula: `SUMIFS(Data!$R$8:$R$${MAX_DATA_ROW},Data!$A$8:$A$${MAX_DATA_ROW},A${rNum},Data!$E$8:$E$${MAX_DATA_ROW},"Có")` },
      { formula: `SUMIFS(Data!$K$8:$K$${MAX_DATA_ROW},Data!$A$8:$A$${MAX_DATA_ROW},A${rNum},Data!$E$8:$E$${MAX_DATA_ROW},"Có")` },
      { formula: `SUMIFS(Data!$L$8:$L$${MAX_DATA_ROW},Data!$A$8:$A$${MAX_DATA_ROW},A${rNum},Data!$E$8:$E$${MAX_DATA_ROW},"Có")` },
      { formula: `SUMIFS(Data!$S$8:$S$${MAX_DATA_ROW},Data!$A$8:$A$${MAX_DATA_ROW},A${rNum},Data!$E$8:$E$${MAX_DATA_ROW},"Có")` },
    ]
    vals.forEach((v, cIdx) => {
      const cell = row.getCell(cIdx + 1)
      cell.value = v
      cell.font = bodyFont
      cell.border = thinBorder
      if (cIdx === 0) cell.alignment = { horizontal: "center" }
      else cell.numFmt = "#,##0"
    })
  })
  const lastYearRow = 7 + years.length
  const thTotalRow = wsTh.getRow(lastYearRow + 1)
  ;["Tổng cộng", "B", "C", "D", "E", "F"].forEach((col, cIdx) => {
    const cell = thTotalRow.getCell(cIdx + 1)
    cell.value = cIdx === 0 ? "Tổng cộng" : { formula: `SUM(${col}8:${col}${lastYearRow})` }
    cell.fill = totalFill
    cell.font = totalFont
    cell.border = thinBorder
    if (cIdx > 0) cell.numFmt = "#,##0"
  })
  ;[12, 20, 18, 20, 18, 22].forEach((w, i) => (wsTh.getColumn(i + 1).width = w))
  wsTh.views = [{ state: "frozen", ySplit: 7 }]

  // 4. CT
  const wsCt = wb.addWorksheet("CT")
  addCompanyBanner(wsCt)
  wsCt.getCell("A5").value = "CHI TIẾT BÁO CÁO THUẾ GTGT (MẪU 01/GTGT)"
  wsCt.getCell("A5").font = titleFont
  wsCt.getCell("A6").value = "Chọn Năm"
  wsCt.getCell("A6").font = { ...bodyFont, bold: true }
  const defaultYear = Number(years[years.length - 1]) || years[years.length - 1]
  const cellYear = wsCt.getCell("B6")
  cellYear.value = defaultYear
  cellYear.font = { ...bodyFont, bold: true, size: 10.5 }
  cellYear.fill = selectFill
  cellYear.border = thinBorder
  cellYear.alignment = { horizontal: "center", vertical: "middle" }
  cellYear.dataValidation = { type: "list", allowBlank: false, formulae: [`"${years.join(",")}"`] }

  wsCt.getCell("A8").value = "BÁO CÁO TỔNG HỢP TỜ KHAI"
  wsCt.getCell("A8").font = { ...bodyFont, bold: true }
  const hdrRowCt = wsCt.getRow(9)
  ;["Kỳ/Năm", "Bán ra", "Thuế Bán ra", "Mua vào", "Thuế Mua vào", "Nộp thuế / Khấu trừ", "Ghi chú"].forEach((h, i) => {
    const cell = hdrRowCt.getCell(i + 1)
    cell.value = h
    cell.fill = hdrFill
    cell.font = hdrFont
    cell.border = thinBorder
    cell.alignment = { vertical: "middle", horizontal: "center" }
  })
  hdrRowCt.height = 24

  const openRow = wsCt.getRow(10)
  const openVals: ExcelJS.CellValue[] = [
    "Số dư đầu kỳ", null, null, null,
    { formula: `SUMIFS(Data!$J$8:$J$${MAX_DATA_ROW},Data!$A$8:$A$${MAX_DATA_ROW},$B$6,Data!$B$8:$B$${MAX_DATA_ROW},"Q1",Data!$C$8:$C$${MAX_DATA_ROW},"ChinhThuc")` },
    null, "Số dư ĐK chuyển sang ([22] tờ khai Q1 gốc)",
  ]
  openVals.forEach((v, cIdx) => {
    const cell = openRow.getCell(cIdx + 1)
    cell.value = v
    cell.fill = openBalFill
    cell.font = { ...bodyFont, italic: true, bold: cIdx === 0 || cIdx === 4 }
    cell.border = thinBorder
    if (cIdx >= 1 && cIdx <= 5) cell.numFmt = "#,##0"
    if (cIdx === 0) cell.alignment = { horizontal: "center" }
  })

  const hasMonthly = sorted.some((r) => /^T\d{2}$/.test(r.period))
  const periodList = hasMonthly
    ? ["T01", "T02", "T03", "T04", "T05", "T06", "T07", "T08", "T09", "T10", "T11", "T12"]
    : ["Q1", "Q2", "Q3", "Q4"]

  periodList.forEach((pCode, idx) => {
    const rNum = 11 + idx
    const row = wsCt.getRow(rNum)
    const matchCond = `INDEX((Data!$A$8:$A$${MAX_DATA_ROW}=$B$6)*(Data!$B$8:$B$${MAX_DATA_ROW}="${pCode}")*(Data!$E$8:$E$${MAX_DATA_ROW}="Có"),0)`
    const noteFormula = `IFERROR(INDEX(Data!$C$8:$C$${MAX_DATA_ROW},MATCH(1,${matchCond},0))&" ("&INDEX(Data!$G$8:$G$${MAX_DATA_ROW},MATCH(1,${matchCond},0))&")","")`
    const vals: ExcelJS.CellValue[] = [
      { formula: `"${pCode}/"&$B$6` },
      { formula: `SUMIFS(Data!$Q$8:$Q$${MAX_DATA_ROW},Data!$A$8:$A$${MAX_DATA_ROW},$B$6,Data!$B$8:$B$${MAX_DATA_ROW},"${pCode}",Data!$E$8:$E$${MAX_DATA_ROW},"Có")` },
      { formula: `SUMIFS(Data!$R$8:$R$${MAX_DATA_ROW},Data!$A$8:$A$${MAX_DATA_ROW},$B$6,Data!$B$8:$B$${MAX_DATA_ROW},"${pCode}",Data!$E$8:$E$${MAX_DATA_ROW},"Có")` },
      { formula: `SUMIFS(Data!$K$8:$K$${MAX_DATA_ROW},Data!$A$8:$A$${MAX_DATA_ROW},$B$6,Data!$B$8:$B$${MAX_DATA_ROW},"${pCode}",Data!$E$8:$E$${MAX_DATA_ROW},"Có")` },
      { formula: `SUMIFS(Data!$L$8:$L$${MAX_DATA_ROW},Data!$A$8:$A$${MAX_DATA_ROW},$B$6,Data!$B$8:$B$${MAX_DATA_ROW},"${pCode}",Data!$E$8:$E$${MAX_DATA_ROW},"Có")` },
      { formula: `SUMIFS(Data!$S$8:$S$${MAX_DATA_ROW},Data!$A$8:$A$${MAX_DATA_ROW},$B$6,Data!$B$8:$B$${MAX_DATA_ROW},"${pCode}",Data!$E$8:$E$${MAX_DATA_ROW},"Có")` },
      { formula: noteFormula },
    ]
    vals.forEach((v, cIdx) => {
      const cell = row.getCell(cIdx + 1)
      cell.value = v
      cell.font = bodyFont
      cell.border = thinBorder
      if (cIdx >= 1 && cIdx <= 5) cell.numFmt = "#,##0"
      if (cIdx === 0) cell.alignment = { horizontal: "center" }
    })
  })

  const lastCt1Row = 10 + periodList.length
  const ctTotalRow = wsCt.getRow(lastCt1Row + 1)
  ;["Tổng cộng", "B", "C", "D", "E", "F", ""].forEach((col, cIdx) => {
    const cell = ctTotalRow.getCell(cIdx + 1)
    cell.value = cIdx === 0 ? "Tổng cộng" : col ? { formula: `SUM(${col}10:${col}${lastCt1Row})` } : ""
    cell.fill = totalFill
    cell.font = totalFont
    cell.border = thinBorder
    if (cIdx >= 1 && cIdx <= 5) cell.numFmt = "#,##0"
  })

  const tbl2Start = lastCt1Row + 3
  wsCt.getCell(`A${tbl2Start}`).value = "BẢNG TỔNG HỢP ĐẦY ĐỦ CÁC LẦN NỘP"
  wsCt.getCell(`A${tbl2Start}`).font = { ...bodyFont, bold: true }
  const hdrRowCt2 = wsCt.getRow(tbl2Start + 1)
  ;["Kỳ/Năm", "Bán ra", "Thuế Bán ra", "Mua vào", "Thuế Mua vào", "Nộp thuế / Khấu trừ", "Trạng thái", "Ghi chú"].forEach((h, i) => {
    const cell = hdrRowCt2.getCell(i + 1)
    cell.value = h
    cell.fill = hdrFill
    cell.font = hdrFont
    cell.border = thinBorder
    cell.alignment = { vertical: "middle", horizontal: "center" }
  })
  hdrRowCt2.height = 24

  for (let k = 1; k <= 20; k++) {
    const rNum = tbl2Start + 1 + k
    const row = wsCt.getRow(rNum)
    const mExpr = `MATCH(${k},Data!$Z$8:$Z$${MAX_DATA_ROW},0)`
    const vals: ExcelJS.CellValue[] = [
      { formula: `IFERROR(INDEX(Data!$B$8:$B$${MAX_DATA_ROW},${mExpr})&"/"&INDEX(Data!$A$8:$A$${MAX_DATA_ROW},${mExpr}),"")` },
      { formula: `IFERROR(INDEX(Data!$Q$8:$Q$${MAX_DATA_ROW},${mExpr}),"")` },
      { formula: `IFERROR(INDEX(Data!$R$8:$R$${MAX_DATA_ROW},${mExpr}),"")` },
      { formula: `IFERROR(INDEX(Data!$K$8:$K$${MAX_DATA_ROW},${mExpr}),"")` },
      { formula: `IFERROR(INDEX(Data!$L$8:$L$${MAX_DATA_ROW},${mExpr}),"")` },
      { formula: `IFERROR(INDEX(Data!$S$8:$S$${MAX_DATA_ROW},${mExpr}),"")` },
      { formula: `IFERROR(IF(INDEX(Data!$E$8:$E$${MAX_DATA_ROW},${mExpr})="Có","Hiệu lực","Không hiệu lực"),"")` },
      { formula: `IFERROR(INDEX(Data!$C$8:$C$${MAX_DATA_ROW},${mExpr})&" ("&INDEX(Data!$G$8:$G$${MAX_DATA_ROW},${mExpr})&") - "&INDEX(Data!$F$8:$F$${MAX_DATA_ROW},${mExpr}),"")` },
    ]
    vals.forEach((v, cIdx) => {
      const cell = row.getCell(cIdx + 1)
      cell.value = v
      cell.font = bodyFont
      cell.border = thinBorder
      if (cIdx >= 1 && cIdx <= 5) cell.numFmt = "#,##0"
      if (cIdx === 0 || cIdx === 6) cell.alignment = { horizontal: "center" }
    })
  }
  ;[15, 18, 18, 18, 18, 22, 24, 30].forEach((w, i) => (wsCt.getColumn(i + 1).width = w))
  wsCt.views = [{ state: "frozen", ySplit: 9 }]

  return {
    buffer: (await wb.xlsx.writeBuffer()) as ArrayBuffer,
    count: sorted.length,
    defaultYear,
  }
}

export async function exportTongHopFromRecords(records: TaxRecord[]) {
  const gtgtRecords = records.filter((r) => r.category === "TK" && r.meta?.formCode === "01-GTGT" && r.meta?.gtgt)
  if (!gtgtRecords.length) throw new Error("Không có tờ khai 01/GTGT nào để tổng hợp.")
  const firstMeta = gtgtRecords[gtgtRecords.length - 1].meta
  const items: Partial<TongHopItem>[] = gtgtRecords.map((r) => ({
    year: r.meta.year,
    period: r.meta.period,
    submitStatus: r.meta.submitStatus,
    soLan: r.meta.soLan || 0,
    source: "XML",
    submitDate: r.meta.submitDate,
    fileName: r.newName,
    gtgt: r.meta.gtgt!,
  }))
  const res = await buildTongHopWorkbookBuffer(items, {
    tenNNT: firstMeta.tenNNT,
    mst: firstMeta.mst,
    dchiNNT: firstMeta.dchiNNT,
  })
  const outName = `Tong_hop_to_khai_${new Date().toISOString().slice(0, 10)}.xlsx`
  downloadBlob(new Blob([res.buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), outName)
  return { outName, ...res }
}

export async function mergeExcelAndExport(file: File, records: TaxRecord[]) {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await file.arrayBuffer())
  const wsInfo = wb.getWorksheet("Thong_Tin_DN")
  const cellVal = (ws: ExcelJS.Worksheet | undefined, addr: string) => {
    const v = ws?.getCell(addr)?.value
    if (v && typeof v === "object" && "result" in v) return v.result
    return v ?? ""
  }
  const oldCompany: CompanyInfo = {
    tenNNT: String(cellVal(wsInfo, "C6") || ""),
    mst: String(cellVal(wsInfo, "C7") || ""),
    dchiNNT: String(cellVal(wsInfo, "C8") || ""),
    vonDieuLe: (cellVal(wsInfo, "C9") as string | number) || "",
  }
  const wsData = wb.getWorksheet("Data")
  if (!wsData) throw new Error('File Excel không có sheet "Data" hợp lệ.')

  const numCell = (row: ExcelJS.Row, col: number) => {
    const v = row.getCell(col).value
    const raw = v && typeof v === "object" && "result" in v ? v.result : v
    return Number(raw) || 0
  }
  const strCell = (row: ExcelJS.Row, col: number) => {
    const v = row.getCell(col).value
    const raw = v && typeof v === "object" && "result" in v ? v.result : v
    return raw == null ? "" : String(raw).trim()
  }

  const mergedMap = new Map<string, Partial<TongHopItem>>()
  for (let r = 8; r <= wsData.rowCount; r++) {
    const row = wsData.getRow(r)
    const yr = strCell(row, 1)
    const pr = strCell(row, 2)
    if (!yr || !pr) continue
    const status = strCell(row, 3) || "ChinhThuc"
    const soLan = numCell(row, 4)
    mergedMap.set(`${yr}::${pr}::${status}::${soLan}`, {
      year: yr,
      period: pr,
      submitStatus: status,
      soLan,
      source: strCell(row, 6) || "XML",
      submitDate: strCell(row, 7),
      fileName: strCell(row, 8),
      gtgt: {
        ct21: numCell(row, 9), ct22: numCell(row, 10), ct23: numCell(row, 11), ct24: numCell(row, 12),
        ct25: numCell(row, 13), ct26: numCell(row, 14), ct27: numCell(row, 15), ct28: numCell(row, 16),
        ct37: numCell(row, 20), ct38: numCell(row, 21), ct42: numCell(row, 24),
      },
    })
  }
  const oldCount = mergedMap.size
  const gtgtRecords = records.filter((r) => r.category === "TK" && r.meta?.formCode === "01-GTGT" && r.meta?.gtgt)
  let newAdded = 0
  for (const rec of gtgtRecords) {
    const m = rec.meta
    const key = `${m.year}::${m.period}::${m.submitStatus}::${m.soLan || 0}`
    if (!mergedMap.has(key)) newAdded++
    mergedMap.set(key, {
      year: m.year, period: m.period, submitStatus: m.submitStatus, soLan: m.soLan || 0,
      source: "XML", submitDate: m.submitDate, fileName: rec.newName, gtgt: m.gtgt!,
    })
  }

  const latestMeta = gtgtRecords[gtgtRecords.length - 1]?.meta || {}
  const company: CompanyInfo = {
    tenNNT: latestMeta.tenNNT || oldCompany.tenNNT,
    mst: latestMeta.mst || oldCompany.mst,
    dchiNNT: latestMeta.dchiNNT || oldCompany.dchiNNT,
    vonDieuLe: oldCompany.vonDieuLe,
  }
  const res = await buildTongHopWorkbookBuffer(Array.from(mergedMap.values()), company)
  const outName = `Tong_hop_to_khai_${new Date().toISOString().slice(0, 10)}.xlsx`
  downloadBlob(new Blob([res.buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), outName)
  return { oldCount, newAdded, total: mergedMap.size, outName }
}
