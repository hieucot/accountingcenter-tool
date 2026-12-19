import ExcelJS from "exceljs"
import JSZip from "jszip"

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
  const inputFill: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFFCC" } }
  const disabledFill: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD9D9D9" } }
  const formulaFill: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } }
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

  const years = [...new Set(sorted.map((r) => String(r.year)))].sort()
  const defaultYear = Number(years[years.length - 1]) || years[years.length - 1]
  const latestItemInYear = [...sorted].reverse().find((r) => String(r.year) === String(defaultYear))
  const suggestNextPeriod = (p?: string): string => {
    const q = (p || "").match(/^Q([1-4])$/)
    if (q) return `Q${Math.min(4, Number(q[1]) + 1)}`
    const t = (p || "").match(/^T(\d{2})$/)
    if (t) return `T${String(Math.min(12, Number(t[1]) + 1)).padStart(2, "0")}`
    return "Q4"
  }
  const defaultInputPeriod = suggestNextPeriod(latestItemInYear?.period)

  // 2. Nhap_Lieu (Form nhập tay ước tính, tự động liên kết sang Data -> TH / CT)
  const wsInput = wb.addWorksheet("Nhap_Lieu")
  addCompanyBanner(wsInput)
  wsInput.getColumn(1).width = 29
  wsInput.getColumn(2).width = 58
  wsInput.getColumn(3).width = 25
  wsInput.getColumn(4).width = 25

  wsInput.getCell("A5").value = "FORM NHẬP LIỆU TỜ KHAI THUẾ GTGT (MẪU 01/GTGT)"
  wsInput.getCell("A5").font = titleFont
  wsInput.getCell("A6").value =
    "Nhập số liệu vào các ô nền vàng — dữ liệu tự động cộng vào sheet Data, TH và CT để xem trước tổng hợp (không cần macro)."
  wsInput.getCell("A6").font = subFont

  wsInput.getCell("A8").value = "I. THÔNG TIN CHUNG KỲ TÍNH THUẾ"
  wsInput.getCell("A8").font = { ...bodyFont, bold: true }

  const metaRows: { label: string; value: ExcelJS.CellValue; list?: string }[] = [
    { label: "Năm", value: defaultYear },
    { label: "Kỳ tính thuế (Quý / Tháng)", value: defaultInputPeriod, list: '"Q1,Q2,Q3,Q4,T01,T02,T03,T04,T05,T06,T07,T08,T09,T10,T11,T12"' },
    { label: "Trạng thái nộp", value: "ChinhThuc", list: '"ChinhThuc,BS_L1,BS_L2,BS_L3"' },
    { label: "Bản hiệu lực (tính vào TH/CT)", value: "Có", list: '"Có,Không"' },
    { label: "Nguồn dữ liệu", value: "Nhập tay (Ước tính)", list: '"Nhập tay (Ước tính),XML,PDF"' },
    { label: "Ngày nhập / Ngày nộp (yyyy-mm-dd)", value: new Date().toISOString().slice(0, 10) },
  ]
  metaRows.forEach((m, idx) => {
    const row = wsInput.getRow(9 + idx)
    const cLabel = row.getCell(1)
    cLabel.value = m.label
    cLabel.font = { ...bodyFont, bold: true }
    cLabel.border = thinBorder

    const cVal = row.getCell(2)
    cVal.value = m.value
    cVal.font = { ...bodyFont, bold: idx <= 1 }
    cVal.fill = inputFill
    cVal.border = thinBorder
    cVal.alignment = { horizontal: "center", vertical: "middle" }
    if (m.list) {
      cVal.dataValidation = { type: "list", allowBlank: false, formulae: [m.list] }
    }
  })

  wsInput.getCell("A16").value = "II. CHỈ TIÊU TỜ KHAI 01/GTGT (Đơn vị: VNĐ)"
  wsInput.getCell("A16").font = { ...bodyFont, bold: true }
  const hdrRowInput = wsInput.getRow(17)
  ;["Mã CT", "Chỉ tiêu kê khai", "Giá trị HHDV (chưa thuế)", "Thuế GTGT"].forEach((h, i) => {
    const cell = hdrRowInput.getCell(i + 1)
    cell.value = h
    cell.fill = hdrFill
    cell.font = hdrFont
    cell.border = thinBorder
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true }
  })
  hdrRowInput.height = 24

  type InputCellSpec = { kind: "input"; val: number } | { kind: "formula"; formula: string } | { kind: "disabled" }
  const indicatorRows: { code: string; label: string; c: InputCellSpec; d: InputCellSpec; bold?: boolean }[] = [
    { code: "[21]", label: "Không phát sinh hoạt động mua, bán trong kỳ (0 hoặc 1)", c: { kind: "input", val: 0 }, d: { kind: "disabled" } },
    { code: "[22]", label: "Thuế GTGT còn được khấu trừ kỳ trước chuyển sang", c: { kind: "disabled" }, d: { kind: "input", val: 0 } },
    { code: "[23]-[24]", label: "Hàng hóa, dịch vụ mua vào trong kỳ", c: { kind: "input", val: 0 }, d: { kind: "input", val: 0 } },
    { code: "[25]", label: "Thuế GTGT của HHDV mua vào được khấu trừ kỳ này (tự lấy theo [24], có thể sửa tay)", c: { kind: "disabled" }, d: { kind: "formula", formula: "D20" } },
    { code: "[26]", label: "Hàng hóa, dịch vụ bán ra không chịu thuế GTGT", c: { kind: "input", val: 0 }, d: { kind: "disabled" } },
    { code: "[27]-[28]", label: "Hàng hóa, dịch vụ bán ra chịu thuế GTGT", c: { kind: "input", val: 0 }, d: { kind: "input", val: 0 } },
    { code: "[34]-[35]", label: "Tổng doanh thu và thuế GTGT của HHDV bán ra ([34]=[26]+[27]; [35]=[28])", c: { kind: "formula", formula: "C22+C23" }, d: { kind: "formula", formula: "D23" }, bold: true },
    { code: "[36]", label: "Thuế GTGT phát sinh trong kỳ ([36]=[35]-[25])", c: { kind: "disabled" }, d: { kind: "formula", formula: "D24-D21" }, bold: true },
    { code: "[37]", label: "Điều chỉnh giảm thuế GTGT còn được khấu trừ các kỳ trước", c: { kind: "disabled" }, d: { kind: "input", val: 0 } },
    { code: "[38]", label: "Điều chỉnh tăng thuế GTGT còn được khấu trừ các kỳ trước", c: { kind: "disabled" }, d: { kind: "input", val: 0 } },
    { code: "[40]", label: "Thuế GTGT còn phải nộp trong kỳ (=MAX(0, [36]-[22]+[37]-[38]))", c: { kind: "disabled" }, d: { kind: "formula", formula: "MAX(0,D25-D19+D26-D27)" }, bold: true },
    { code: "[41]", label: "Thuế GTGT chưa khấu trừ hết kỳ này (=MAX(0, -([36]-[22]+[37]-[38])))", c: { kind: "disabled" }, d: { kind: "formula", formula: "MAX(0,-(D25-D19+D26-D27))" }, bold: true },
    { code: "[42]", label: "Thuế GTGT đề nghị hoàn", c: { kind: "disabled" }, d: { kind: "input", val: 0 } },
    { code: "[43]", label: "Thuế GTGT còn được khấu trừ chuyển kỳ sau ([43]=[41]-[42])", c: { kind: "disabled" }, d: { kind: "formula", formula: "D29-D30" }, bold: true },
  ]

  const applySpec = (cell: ExcelJS.Cell, spec: InputCellSpec, bold?: boolean) => {
    cell.border = thinBorder
    cell.font = bold ? { ...bodyFont, bold: true } : bodyFont
    if (spec.kind === "input") {
      cell.value = spec.val
      cell.fill = inputFill
      cell.numFmt = "#,##0"
    } else if (spec.kind === "formula") {
      cell.value = { formula: spec.formula }
      cell.fill = formulaFill
      cell.numFmt = "#,##0"
    } else {
      cell.value = null
      cell.fill = disabledFill
    }
  }

  indicatorRows.forEach((ind, idx) => {
    const row = wsInput.getRow(18 + idx)
    const cCode = row.getCell(1)
    cCode.value = ind.code
    cCode.font = { ...bodyFont, bold: true }
    cCode.alignment = { horizontal: "center", vertical: "middle" }
    cCode.border = thinBorder

    const cLabel = row.getCell(2)
    cLabel.value = ind.label
    cLabel.font = ind.bold ? { ...bodyFont, bold: true } : bodyFont
    cLabel.border = thinBorder

    applySpec(row.getCell(3), ind.c, ind.bold)
    applySpec(row.getCell(4), ind.d, ind.bold)
  })
  wsInput.views = [{ state: "frozen", ySplit: 17 }]

  // 3. Data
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
      { formula: `IF(AND(A${rNum}<>"",OR(CT!$B$6="Tất cả",CT!$B$6="",ISNUMBER(SEARCH(","&A${rNum}&",",","&SUBSTITUTE(CT!$B$6," ","")&",")))),MAX($Z$7:Z${rNum - 1})+1,"")` },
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

  // Dòng liên kết trực tiếp từ sheet Nhap_Lieu (tự động kích hoạt khi người dùng nhập bất kỳ chỉ tiêu nào > 0)
  const manualRowNum = 8 + sorted.length
  const manualActiveCond =
    'AND(Nhap_Lieu!$B$9<>"",Nhap_Lieu!$B$10<>"",OR(Nhap_Lieu!$C$18<>0,Nhap_Lieu!$D$19<>0,Nhap_Lieu!$C$20<>0,Nhap_Lieu!$D$20<>0,Nhap_Lieu!$C$22<>0,Nhap_Lieu!$C$23<>0,Nhap_Lieu!$D$23<>0,Nhap_Lieu!$D$26<>0,Nhap_Lieu!$D$27<>0,Nhap_Lieu!$D$30<>0))'
  const manualRow = wsData.getRow(manualRowNum)
  const manualVals: ExcelJS.CellValue[] = [
    { formula: `IF(${manualActiveCond},Nhap_Lieu!$B$9,"")` },
    { formula: `IF(${manualActiveCond},Nhap_Lieu!$B$10,"")` },
    { formula: `IF(${manualActiveCond},Nhap_Lieu!$B$11,"")` },
    { formula: `IF(${manualActiveCond},IF(Nhap_Lieu!$B$11="ChinhThuc",0,IFERROR(VALUE(RIGHT(Nhap_Lieu!$B$11,1)),1)),"")` },
    { formula: `IF(${manualActiveCond},Nhap_Lieu!$B$12,"")` },
    { formula: `IF(${manualActiveCond},Nhap_Lieu!$B$13,"")` },
    { formula: `IF(${manualActiveCond},Nhap_Lieu!$B$14,"")` },
    { formula: `IF(${manualActiveCond},"Nhap_Lieu_Thu_Cong","")` },
    { formula: `IF(${manualActiveCond},Nhap_Lieu!$C$18,0)` },
    { formula: `IF(${manualActiveCond},Nhap_Lieu!$D$19,0)` },
    { formula: `IF(${manualActiveCond},Nhap_Lieu!$C$20,0)` },
    { formula: `IF(${manualActiveCond},Nhap_Lieu!$D$20,0)` },
    { formula: `IF(${manualActiveCond},Nhap_Lieu!$D$21,0)` },
    { formula: `IF(${manualActiveCond},Nhap_Lieu!$C$22,0)` },
    { formula: `IF(${manualActiveCond},Nhap_Lieu!$C$23,0)` },
    { formula: `IF(${manualActiveCond},Nhap_Lieu!$D$23,0)` },
    { formula: `N${manualRowNum}+O${manualRowNum}` },
    { formula: `P${manualRowNum}` },
    { formula: `R${manualRowNum}-M${manualRowNum}` },
    { formula: `IF(${manualActiveCond},Nhap_Lieu!$D$26,0)` },
    { formula: `IF(${manualActiveCond},Nhap_Lieu!$D$27,0)` },
    { formula: `MAX(0,S${manualRowNum}-J${manualRowNum}+T${manualRowNum}-U${manualRowNum})` },
    { formula: `MAX(0,-(S${manualRowNum}-J${manualRowNum}+T${manualRowNum}-U${manualRowNum}))` },
    { formula: `IF(${manualActiveCond},Nhap_Lieu!$D$30,0)` },
    { formula: `W${manualRowNum}-X${manualRowNum}` },
    { formula: `IF(AND(A${manualRowNum}<>"",OR(CT!$B$6="Tất cả",CT!$B$6="",ISNUMBER(SEARCH(","&A${manualRowNum}&",",","&SUBSTITUTE(CT!$B$6," ","")&",")))),MAX($Z$7:Z${manualRowNum - 1})+1,"")` },
  ]
  manualVals.forEach((v, cIdx) => {
    const cell = manualRow.getCell(cIdx + 1)
    cell.value = v
    cell.font = { ...bodyFont, italic: true }
    cell.border = thinBorder
    if (cIdx >= 8 && cIdx <= 24) cell.numFmt = "#,##0"
    if ([0, 3, 4, 5].includes(cIdx)) cell.alignment = { horizontal: "center" }
  })

  for (let rNum = manualRowNum + 1; rNum <= Math.min(MAX_DATA_ROW, manualRowNum + 50); rNum++) {
    wsData.getRow(rNum).getCell(26).value = {
      formula: `IF(AND(A${rNum}<>"",OR(CT!$B$6="Tất cả",CT!$B$6="",ISNUMBER(SEARCH(","&A${rNum}&",",","&SUBSTITUTE(CT!$B$6," ","")&",")))),MAX($Z$7:Z${rNum - 1})+1,"")`,
    }
  }
  ;[8, 8, 13, 10, 12, 13, 12, 34, 14, 16, 16, 16, 16, 15, 16, 16, 16, 16, 16, 14, 14, 16, 16, 16, 16, 8].forEach(
    (w, i) => (wsData.getColumn(i + 1).width = w)
  )
  wsData.getColumn(26).hidden = true
  wsData.views = [{ state: "frozen", ySplit: 7 }]

  // 4. TH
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

  // 5. CT
  const wsCt = wb.addWorksheet("CT")
  addCompanyBanner(wsCt)
  wsCt.getCell("A5").value = "CHI TIẾT BÁO CÁO THUẾ GTGT (MẪU 01/GTGT)"
  wsCt.getCell("A5").font = titleFont
  wsCt.getCell("A6").value = "Chọn Năm"
  wsCt.getCell("A6").font = { ...bodyFont, bold: true }
  const cellYear = wsCt.getCell("B6")
  cellYear.value = defaultYear
  cellYear.font = { ...bodyFont, bold: true, size: 10.5 }
  cellYear.fill = selectFill
  cellYear.border = thinBorder
  cellYear.alignment = { horizontal: "center", vertical: "middle" }
  cellYear.dataValidation = { type: "list", allowBlank: false, formulae: [`"${["Tất cả", ...years].join(",")}"`] }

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
    const noteFormula = `IF($B$6="Tất cả","",IFERROR(INDEX(Data!$C$8:$C$${MAX_DATA_ROW},MATCH(1,${matchCond},0))&" ("&INDEX(Data!$G$8:$G$${MAX_DATA_ROW},MATCH(1,${matchCond},0))&")",""))`
    const sumCol = (col: string) =>
      `IF($B$6="Tất cả",SUMIFS(Data!$${col}$8:$${col}$${MAX_DATA_ROW},Data!$B$8:$B$${MAX_DATA_ROW},"${pCode}",Data!$E$8:$E$${MAX_DATA_ROW},"Có"),SUMIFS(Data!$${col}$8:$${col}$${MAX_DATA_ROW},Data!$A$8:$A$${MAX_DATA_ROW},$B$6,Data!$B$8:$B$${MAX_DATA_ROW},"${pCode}",Data!$E$8:$E$${MAX_DATA_ROW},"Có"))`
    const vals: ExcelJS.CellValue[] = [
      { formula: `"${pCode}/"&$B$6` },
      { formula: sumCol("Q") },
      { formula: sumCol("R") },
      { formula: sumCol("K") },
      { formula: sumCol("L") },
      { formula: sumCol("S") },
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

  const botRowLimit = Math.max(20, sorted.length + 5)
  for (let k = 1; k <= botRowLimit; k++) {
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

function escXmlAttr(s: string): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

function isoDateToExcelSerial(isoDate: string): number | null {
  const m = String(isoDate || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return null
  const utc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  const epoch = Date.UTC(1899, 11, 30)
  return Math.round((utc - epoch) / 86400000)
}

function inlineStrCell(ref: string, style: number, val: string): string {
  if (!val) return `<c r="${ref}" s="${style}"/>`
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t>${escXmlAttr(val)}</t></is></c>`
}

function numCellXml(ref: string, style: number, val: number): string {
  const n = Number.isFinite(val) ? val : 0
  return `<c r="${ref}" s="${style}"><v>${n}</v></c>`
}

function getXlsmTemplateUrl(): string {
  const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL || "/"
  return `${base.endsWith("/") ? base : `${base}/`}tong-hop-template.xlsm`
}

/**
 * Tạo file .xlsm giữ nguyên nút & macro VBA (vbaProject.bin) + Power Query từ template chuẩn,
 * đồng thời nạp dữ liệu doanh nghiệp và danh sách tờ khai 01/GTGT vào tblData.
 */
export async function buildTongHopXlsmBuffer(
  rawItems: Partial<TongHopItem>[],
  companyInfo: CompanyInfo = {},
  templateBuf?: ArrayBuffer | Uint8Array
): Promise<{ buffer: ArrayBuffer; count: number; defaultYear: string | number }> {
  const items = rawItems.map(normalizeDataItem).filter((it) => it.year && it.period)
  if (!items.length) throw new Error("Không có dữ liệu tờ khai 01/GTGT nào để tổng hợp.")

  let tplData = templateBuf
  if (!tplData) {
    const res = await fetch(getXlsmTemplateUrl())
    if (!res.ok) throw new Error(`Không tải được file mẫu .xlsm (HTTP ${res.status})`)
    tplData = await res.arrayBuffer()
  }

  const sorted = [...items].sort((a, b) => {
    if (a.year !== b.year) return a.year.localeCompare(b.year)
    if (a.period !== b.period) return a.period.localeCompare(b.period)
    if (a.soLan !== b.soLan) return a.soLan - b.soLan
    return a.submitDate.localeCompare(b.submitDate)
  })
  const latestByPeriod = new Map<string, number>()
  sorted.forEach((item, idx) => latestByPeriod.set(`${item.year}::${item.period}`, idx))

  const years = [...new Set(sorted.map((r) => String(r.year)))].sort()
  const defaultYear = Number(years[years.length - 1]) || years[years.length - 1]
  const latestItemInYear = [...sorted].reverse().find((r) => String(r.year) === String(defaultYear))
  const nextPeriod = (() => {
    const q = (latestItemInYear?.period || "").match(/^Q([1-4])$/)
    if (q) return `Q${Math.min(4, Number(q[1]) + 1)}`
    const t = (latestItemInYear?.period || "").match(/^T(\d{2})$/)
    if (t) return `T${String(Math.min(12, Number(t[1]) + 1)).padStart(2, "0")}`
    return "Q4"
  })()

  const zip = await JSZip.loadAsync(tplData)

  // 1. sheet1.xml (Thong_Tin_DN): C6=tenNNT, C7=mst, C8=dchiNNT, C9=vonDieuLe
  const s1File = zip.file("xl/worksheets/sheet1.xml")
  if (s1File) {
    let s1 = await s1File.async("string")
    const replaceC = (rowNum: number, val: string | number | undefined) => {
      const strVal = val == null ? "" : String(val).trim()
      s1 = s1.replace(
        new RegExp(`<c r="C${rowNum}"([^/>]*)(?:/>|>[\\s\\S]*?</c>)`),
        (_, attrs: string) => {
          const cleanAttrs = attrs.replace(/\s+t="[^"]*"/g, "")
          if (!strVal) return `<c r="C${rowNum}"${cleanAttrs}/>`
          if (rowNum === 9 && /^\d+(?:\.\d+)?$/.test(strVal)) {
            return `<c r="C${rowNum}"${cleanAttrs}><v>${strVal}</v></c>`
          }
          return `<c r="C${rowNum}"${cleanAttrs} t="inlineStr"><is><t>${escXmlAttr(strVal)}</t></is></c>`
        }
      )
    }
    replaceC(6, companyInfo.tenNNT)
    replaceC(7, companyInfo.mst)
    replaceC(8, companyInfo.dchiNNT)
    replaceC(9, companyInfo.vonDieuLe)
    zip.file("xl/worksheets/sheet1.xml", s1)
  }

  // 2. sheet2.xml (Nhap_Lieu): dịch toàn bộ form lên 4 dòng (B9..B14 -> B5..B10, C18..D31 -> C14..D27) để khớp tuyệt đối tọa độ VBA modNhapLieu.LuuVaoData & XoaTrangForm
  const s2File = zip.file("xl/worksheets/sheet2.xml")
  if (s2File) {
    let s2 = await s2File.async("string")
    const hasOffsetBanner = /<row r="9"[^>]*>[\s\S]*?<c r="B9"/.test(s2)
    if (hasOffsetBanner) {
      s2 = s2.replace(/<sheetData>([\s\S]*?)<\/sheetData>/, (_, body: string) => {
        const shifted = body
          .replace(/<row r="[1-4]"[^>]*>(?:[\s\S]*?<\/row>)?|<row r="[1-4]"[^>]*\/>/g, "")
          .replace(/<row r="(\d+)"/g, (_, r: string) => `<row r="${Number(r) - 4}"`)
          .replace(/<c r="([A-Z]+)(\d+)"/g, (_, col: string, r: string) => `<c r="${col}${Number(r) - 4}"`)
          .replace(/<f>([^<]*)<\/f>/g, (_, formula: string) => {
            const shiftedF = formula.replace(/\b([A-Z]+)(\d+)\b/g, (__, col: string, r: string) => `${col}${Number(r) - 4}`)
            return `<f>${shiftedF}</f>`
          })
        return `<sheetData>${shifted}</sheetData>`
      })
      s2 = s2
        .replace(/<dimension ref="A1:D31"\/>/, `<dimension ref="A1:D27"/>`)
        .replace(/topLeftCell="A9"/, `topLeftCell="A1"`)
        .replace(/sqref="B(\d+)"/g, (_, r: string) => `sqref="B${Number(r) - 4}"`)
        .replace(/<xdr:row>(\d+)<\/xdr:row>/g, (_, r: string) => `<xdr:row>${Math.max(0, Number(r) - 4)}</xdr:row>`)

      const d1File = zip.file("xl/drawings/drawing1.xml")
      if (d1File) {
        const d1 = (await d1File.async("string")).replace(
          /<xdr:row>(\d+)<\/xdr:row>/g,
          (_, r: string) => `<xdr:row>${Math.max(0, Number(r) - 4)}</xdr:row>`
        )
        zip.file("xl/drawings/drawing1.xml", d1)
      }
      const vmlFile = zip.file("xl/drawings/vmlDrawing1.vml")
      if (vmlFile) {
        const vml = (await vmlFile.async("string")).replace(/<x:Anchor>([^<]+)<\/x:Anchor>/g, (_, coords: string) => {
          const nums = coords.trim().split(/\s*,\s*/).map((n) => Number(n))
          if (nums.length === 8 && nums.every((n) => Number.isFinite(n))) {
            nums[2] = Math.max(0, nums[2] - 4)
            nums[6] = Math.max(0, nums[6] - 4)
            return `<x:Anchor>${nums.join(", ")}</x:Anchor>`
          }
          return `<x:Anchor>${coords}</x:Anchor>`
        })
        zip.file("xl/drawings/vmlDrawing1.vml", vml)
      }
    }

    s2 = s2.replace(/<c r="B5"([^/>]*)(?:\/>|>[\s\S]*?<\/c>)/, (_, attrs: string) => {
      const clean = attrs.replace(/\s+t="[^"]*"/g, "")
      return typeof defaultYear === "number"
        ? `<c r="B5"${clean}><v>${defaultYear}</v></c>`
        : `<c r="B5"${clean} t="inlineStr"><is><t>${escXmlAttr(String(defaultYear))}</t></is></c>`
    })
    s2 = s2.replace(/<c r="B6"([^/>]*)(?:\/>|>[\s\S]*?<\/c>)/, (_, attrs: string) => {
      const clean = attrs.replace(/\s+t="[^"]*"/g, "")
      return `<c r="B6"${clean} t="inlineStr"><is><t>${escXmlAttr(nextPeriod)}</t></is></c>`
    })
    const todayIso = new Date().toISOString().slice(0, 10)
    s2 = s2.replace(/<c r="B10"([^/>]*)(?:\/>|>[\s\S]*?<\/c>)/, (_, attrs: string) => {
      const clean = attrs.replace(/\s+t="[^"]*"/g, "")
      return `<c r="B10"${clean} t="inlineStr"><is><t>${escXmlAttr(todayIso)}</t></is></c>`
    })
    zip.file("xl/worksheets/sheet2.xml", s2)
  }

  // 3. sheet3.xml (Data): ghi danh sách dòng vào tblData (A:Y) + 4 cột phụ ẩn:
  //    Z (STT_HieuLuc), AA (STT_DayDu) -> cho sheet CT lọc động theo B6
  //    AB (STT_Nam), AC (PhatSinh) -> cho sheet TH tổng hợp động theo năm không cần Power Query
  const maxHelperRow = Math.max(500, 7 + sorted.length + 100)
  const makeYearMatchExpr = (r: number) =>
    `OR(CT!$B$6=&quot;Tất cả&quot;,CT!$B$6=&quot;&quot;,ISNUMBER(SEARCH(&quot;,&quot;&amp;A${r}&amp;&quot;,&quot;,&quot;,&quot;&amp;SUBSTITUTE(CT!$B$6,&quot; &quot;,&quot;&quot;)&amp;&quot;,&quot;)))`
  const makeHelperCellsXml = (r: number, effVal?: number, allVal?: number, yrRankVal?: number, phatSinhVal?: number) => {
    const yExpr = makeYearMatchExpr(r)
    const fZ = `IF(AND(A${r}&lt;&gt;&quot;&quot;,E${r}=&quot;Có&quot;,${yExpr}),MAX($Z$7:Z${r - 1})+1,&quot;&quot;)`
    const fAA = `IF(AND(A${r}&lt;&gt;&quot;&quot;,${yExpr}),MAX($AA$7:AA${r - 1})+1,&quot;&quot;)`
    const fAB = `IF(AND(A${r}&lt;&gt;&quot;&quot;,E${r}=&quot;Có&quot;,COUNTIFS($A$8:A${r},A${r},$E$8:E${r},&quot;Có&quot;)=1),MAX($AB$7:AB${r - 1})+1,&quot;&quot;)`
    const fAC = `IF(A${r}=&quot;&quot;,&quot;&quot;,IF(V${r}&gt;0,V${r},-Y${r}))`
    const cZ = effVal !== undefined ? `<c r="Z${r}" s="1"><f>${fZ}</f><v>${effVal}</v></c>` : `<c r="Z${r}" s="1" t="str"><f>${fZ}</f><v/></c>`
    const cAA = allVal !== undefined ? `<c r="AA${r}" s="1"><f>${fAA}</f><v>${allVal}</v></c>` : `<c r="AA${r}" s="1" t="str"><f>${fAA}</f><v/></c>`
    const cAB = yrRankVal !== undefined ? `<c r="AB${r}" s="1"><f>${fAB}</f><v>${yrRankVal}</v></c>` : `<c r="AB${r}" s="1" t="str"><f>${fAB}</f><v/></c>`
    const cAC = phatSinhVal !== undefined ? `<c r="AC${r}" s="2"><f>${fAC}</f><v>${phatSinhVal}</v></c>` : `<c r="AC${r}" s="2" t="str"><f>${fAC}</f><v/></c>`
    return `${cZ}${cAA}${cAB}${cAC}`
  }

  const s3File = zip.file("xl/worksheets/sheet3.xml")
  if (s3File) {
    let s3 = await s3File.async("string")
    let effCounter = 0
    let allCounter = 0
    let yrCounter = 0
    const seenEffYears = new Set<string>()
    const rowsXml = sorted
      .map((item, idx) => {
        const r = 8 + idx
        const g = item.gtgt
        const isLatest = latestByPeriod.get(`${item.year}::${item.period}`) === idx ? "Có" : "Không"
        const inDefaultYear = String(item.year) === String(defaultYear)
        const effVal = inDefaultYear && isLatest === "Có" ? ++effCounter : undefined
        const allVal = inDefaultYear ? ++allCounter : undefined
        let yrRankVal: number | undefined
        if (isLatest === "Có" && !seenEffYears.has(String(item.year))) {
          seenEffYears.add(String(item.year))
          yrRankVal = ++yrCounter
        }
        const yrNum = Number(item.year)
        const cellA = Number.isFinite(yrNum) && yrNum > 0 ? numCellXml(`A${r}`, 3, yrNum) : inlineStrCell(`A${r}`, 3, item.year)
        const dateSerial = isoDateToExcelSerial(item.submitDate)
        const cellG = dateSerial !== null ? numCellXml(`G${r}`, 5, dateSerial) : inlineStrCell(`G${r}`, 5, item.submitDate)
        const ct34 = g.ct26 + g.ct27
        const ct35 = g.ct28
        const ct36 = ct35 - g.ct25
        const delta = ct36 - g.ct22 + g.ct37 - g.ct38
        const ct40 = Math.max(0, delta)
        const ct41 = Math.max(0, -delta)
        const ct43 = ct41 - g.ct42
        const phatSinh = ct40 > 0 ? ct40 : -ct43
        return [
          `<row r="${r}" spans="1:29">`,
          cellA,
          inlineStrCell(`B${r}`, 4, item.period),
          inlineStrCell(`C${r}`, 4, item.submitStatus),
          numCellXml(`D${r}`, 1, item.soLan || 0),
          inlineStrCell(`E${r}`, 4, isLatest),
          inlineStrCell(`F${r}`, 4, item.source || "XML"),
          cellG,
          inlineStrCell(`H${r}`, 4, item.fileName),
          numCellXml(`I${r}`, 2, g.ct21),
          numCellXml(`J${r}`, 2, g.ct22),
          numCellXml(`K${r}`, 2, g.ct23),
          numCellXml(`L${r}`, 2, g.ct24),
          numCellXml(`M${r}`, 2, g.ct25),
          numCellXml(`N${r}`, 2, g.ct26),
          numCellXml(`O${r}`, 2, g.ct27),
          numCellXml(`P${r}`, 2, g.ct28),
          `<c r="Q${r}" s="2"><f>N${r}+O${r}</f><v>${ct34}</v></c>`,
          `<c r="R${r}" s="2"><f>P${r}</f><v>${ct35}</v></c>`,
          `<c r="S${r}" s="2"><f>R${r}-M${r}</f><v>${ct36}</v></c>`,
          numCellXml(`T${r}`, 2, g.ct37),
          numCellXml(`U${r}`, 2, g.ct38),
          `<c r="V${r}" s="2"><f>MAX(0,S${r}-J${r}+T${r}-U${r})</f><v>${ct40}</v></c>`,
          `<c r="W${r}" s="2"><f>MAX(0,-(S${r}-J${r}+T${r}-U${r}))</f><v>${ct41}</v></c>`,
          numCellXml(`X${r}`, 2, g.ct42),
          `<c r="Y${r}" s="2"><f>W${r}-X${r}</f><v>${ct43}</v></c>`,
          makeHelperCellsXml(r, effVal, allVal, yrRankVal, phatSinh),
          `</row>`,
        ].join("")
      })
      .join("")

    const extraHelperRows: string[] = []
    for (let r = 8 + sorted.length; r <= maxHelperRow; r++) {
      extraHelperRows.push(`<row r="${r}" spans="26:29">${makeHelperCellsXml(r)}</row>`)
    }

    s3 = s3
      .replace(
        /<col min="26" max="16384"([^/]*)\/>/,
        `<col min="26" max="29" width="8" style="20" hidden="1"/><col min="30" max="16384"$1/>`
      )
      .replace(
        /(<row r="7"[^>]*>[\s\S]*?)(<\/row>)/,
        `$1${inlineStrCell("Z7", 24, "STT_HieuLuc")}${inlineStrCell("AA7", 24, "STT_DayDu")}${inlineStrCell("AB7", 24, "STT_Nam")}${inlineStrCell("AC7", 24, "PhatSinh")}$2`
      )
      .replace(/<dimension ref="[^"]*"\/>/, `<dimension ref="A1:AC${maxHelperRow}"/>`)
      .replace(/(<row r="8"[\s\S]*?)(<\/sheetData>)/, `${rowsXml}${extraHelperRows.join("")}$2`)
    zip.file("xl/worksheets/sheet3.xml", s3)
  }

  // 4. Cập nhật phạm vi bảng tblData (table1.xml)
  const lastDataRow = 7 + sorted.length
  const t1File = zip.file("xl/tables/table1.xml")
  if (t1File) {
    let t1 = await t1File.async("string")
    t1 = t1.replace(/ref="A7:Y\d+"/g, `ref="A7:Y${lastDataRow}"`)
    zip.file("xl/tables/table1.xml", t1)
  }

  const fmtVnDate = (iso: string) => {
    const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/)
    return m ? `${m[3]}/${m[2]}/${m[1]}` : iso || ""
  }

  const calcGtgt = (g: GtgtData) => {
    const ct34 = g.ct26 + g.ct27
    const ct35 = g.ct28
    const ct36 = ct35 - g.ct25
    const delta = ct36 - g.ct22 + g.ct37 - g.ct38
    const ct40 = Math.max(0, delta)
    const ct41 = Math.max(0, -delta)
    const ct43 = ct41 - g.ct42
    const phatSinh = ct40 > 0 ? ct40 : -ct43
    return { banRa: ct34, thueBanRa: ct35, muaVao: g.ct23, thueMuaVao: g.ct24, phatSinh }
  }

  const updateBannerCache = (xml: string) => {
    const ten = escXmlAttr(companyInfo.tenNNT || "")
    const mst = escXmlAttr(companyInfo.mst ? `MST: ${companyInfo.mst}` : "MST: ")
    const dchi = escXmlAttr(companyInfo.dchiNNT || "")
    return xml
      .replace(/(<c r="A1"[^>]*><f>[^<]*<\/f><v>)[^<]*(<\/v><\/c>)/, `$1${ten}$2`)
      .replace(/(<c r="A2"[^>]*><f>[^<]*<\/f><v>)[^<]*(<\/v><\/c>)/, `$1${mst}$2`)
      .replace(/(<c r="A3"[^>]*><f>[^<]*<\/f><v>)[^<]*(<\/v><\/c>)/, `$1${dchi}$2`)
  }

  const formulaStrCell = (ref: string, style: number, formula: string, val: string) =>
    val
      ? `<c r="${ref}" s="${style}" t="str"><f>${formula}</f><v>${escXmlAttr(val)}</v></c>`
      : `<c r="${ref}" s="${style}" t="str"><f>${formula}</f><v/></c>`
  const formulaNumCell = (ref: string, style: number, formula: string, val?: number) =>
    val !== undefined
      ? `<c r="${ref}" s="${style}"><f>${formula}</f><v>${val}</v></c>`
      : `<c r="${ref}" s="${style}" t="str"><f>${formula}</f><v/></c>`

  const s3Banner = zip.file("xl/worksheets/sheet3.xml")
  if (s3Banner) zip.file("xl/worksheets/sheet3.xml", updateBannerCache(await s3Banner.async("string")))

  // 5. Cập nhật sheet4.xml (TH) dùng công thức Excel động (INDEX/MATCH theo Data!AB + SUMIFS)
  // -> Tự cập nhật tức thời khi nhập tay từ Nhap_Lieu hoặc thêm dòng vào Data, không phụ thuộc Power Query Refresh
  const yearAgg = years.map((yr) => {
    let banRa = 0, thueBanRa = 0, muaVao = 0, thueMuaVao = 0, nopThue = 0
    sorted.forEach((item, idx) => {
      if (String(item.year) !== yr) return
      if (latestByPeriod.get(`${item.year}::${item.period}`) !== idx) return
      const c = calcGtgt(item.gtgt)
      banRa += c.banRa
      thueBanRa += c.thueBanRa
      muaVao += c.muaVao
      thueMuaVao += c.thueMuaVao
      nopThue += c.phatSinh
    })
    return { yr, banRa, thueBanRa, muaVao, thueMuaVao, nopThue }
  })

  const thSlots = Math.max(10, yearAgg.length + 5)
  const totR = 8 + thSlots
  const s4File = zip.file("xl/worksheets/sheet4.xml")
  if (s4File) {
    let s4 = updateBannerCache(await s4File.async("string"))
    const thRows: string[] = []
    for (let idx = 0; idx < thSlots; idx++) {
      const k = idx + 1
      const r = 8 + idx
      const sYear = idx === 0 ? 48 : 49
      const sNum = idx === 0 ? 42 : 43
      const y = yearAgg[idx]
      const mYr = `MATCH(${k},Data!$AB$8:$AB$${maxHelperRow},0)`
      const fYear = `IFERROR(INDEX(Data!$A$8:$A$${maxHelperRow},${mYr}),&quot;&quot;)`
      const sumIfs = (col: string) =>
        `IF(A${r}=&quot;&quot;,&quot;&quot;,SUMIFS(Data!$${col}$8:$${col}$${maxHelperRow},Data!$A$8:$A$${maxHelperRow},A${r},Data!$E$8:$E$${maxHelperRow},&quot;Có&quot;))`
      const yrNum = y ? Number(y.yr) : NaN
      const cA = y
        ? Number.isFinite(yrNum) && yrNum > 0
          ? `<c r="A${r}" s="${sYear}"><f>${fYear}</f><v>${yrNum}</v></c>`
          : formulaStrCell(`A${r}`, sYear, fYear, y.yr)
        : `<c r="A${r}" s="${sYear}" t="str"><f>${fYear}</f><v/></c>`
      thRows.push([
        `<row r="${r}" spans="1:6" ht="26.1" customHeight="1">`,
        cA,
        formulaNumCell(`B${r}`, sNum, sumIfs("Q"), y?.banRa),
        formulaNumCell(`C${r}`, sNum, sumIfs("R"), y?.thueBanRa),
        formulaNumCell(`D${r}`, sNum, sumIfs("K"), y?.muaVao),
        formulaNumCell(`E${r}`, sNum, sumIfs("L"), y?.thueMuaVao),
        formulaNumCell(`F${r}`, sNum, sumIfs("AC"), y?.nopThue),
        `</row>`,
      ].join(""))
    }
    const totBanRa = yearAgg.reduce((s, y) => s + y.banRa, 0)
    const totThueBanRa = yearAgg.reduce((s, y) => s + y.thueBanRa, 0)
    const totMuaVao = yearAgg.reduce((s, y) => s + y.muaVao, 0)
    const totThueMuaVao = yearAgg.reduce((s, y) => s + y.thueMuaVao, 0)
    const totNopThue = yearAgg.reduce((s, y) => s + y.nopThue, 0)
    const thTotalXml = [
      `<row r="${totR}" spans="1:6" ht="27.95" customHeight="1" thickBot="1">`,
      inlineStrCell(`A${totR}`, 47, "Tổng cộng"),
      `<c r="B${totR}" s="44"><f>SUM(B8:B${totR - 1})</f><v>${totBanRa}</v></c>`,
      `<c r="C${totR}" s="44"><f>SUM(C8:C${totR - 1})</f><v>${totThueBanRa}</v></c>`,
      `<c r="D${totR}" s="44"><f>SUM(D8:D${totR - 1})</f><v>${totMuaVao}</v></c>`,
      `<c r="E${totR}" s="44"><f>SUM(E8:E${totR - 1})</f><v>${totThueMuaVao}</v></c>`,
      `<c r="F${totR}" s="44"><f>SUM(F8:F${totR - 1})</f><v>${totNopThue}</v></c>`,
      `</row>`,
    ].join("")

    const thLastDataRow = Math.max(8, totR - 1)
    s4 = s4
      .replace(/<dimension ref="[^"]*"\/>/, `<dimension ref="A1:F${totR}"/>`)
      .replace(/(<row r="8"[\s\S]*?)(<\/sheetData>)/, `${thRows.join("")}${thTotalXml}$2`)
      .replace(/<conditionalFormatting sqref="F8:F\d+">/, `<conditionalFormatting sqref="F8:F${thLastDataRow}">`)
      .replace(/<tableParts\b[^>]*>[\s\S]*?<\/tableParts>/, "")
    zip.file("xl/worksheets/sheet4.xml", s4)

    for (const p of [
      "xl/worksheets/_rels/sheet4.xml.rels",
      "xl/tables/table2.xml",
      "xl/tables/_rels/table2.xml.rels",
      "xl/queryTables/queryTable1.xml",
    ]) {
      zip.remove(p)
    }
  }

  // 6. Cập nhật sheet5.xml (CT) dùng công thức Excel động liên kết trực tiếp Data!Z (bảng trên) & Data!AA (bảng dưới)
  // -> Cả 2 bảng đều lọc tức thời khi đổi năm (hoặc chọn "Tất cả") ở B6 và tự hiện thêm kỳ nhập tay từ Nhap_Lieu
  const yearRows = sorted
    .map((item, idx) => ({ item, isLatest: latestByPeriod.get(`${item.year}::${item.period}`) === idx }))
    .filter(({ item }) => String(item.year) === String(defaultYear))
  const effRows = yearRows.filter((x) => x.isLatest)
  const topSlots = Math.max(12, latestByPeriod.size + 12)
  const topTotalRow = 10 + topSlots
  const t2TitleRow = topTotalRow + 2
  const t2HeaderRow = t2TitleRow + 1
  const botSlots = Math.max(16, sorted.length + 16)
  const botTotalRow = t2HeaderRow + botSlots + 1

  const s5File = zip.file("xl/worksheets/sheet5.xml")
  if (s5File) {
    let s5 = updateBannerCache(await s5File.async("string"))
    s5 = s5.replace(/<c r="B6"([^/>]*)(?:\/>|>[\s\S]*?<\/c>)/, (_, attrs: string) => {
      const clean = attrs.replace(/\s+t="[^"]*"/g, "")
      return typeof defaultYear === "number"
        ? `<c r="B6"${clean}><v>${defaultYear}</v></c>`
        : `<c r="B6"${clean} t="inlineStr"><is><t>${escXmlAttr(String(defaultYear))}</t></is></c>`
    })

    // Cập nhật dropdown chọn năm ở ô B6 gồm "Tất cả" + toàn bộ các năm có trong dữ liệu
    const curYear = new Date().getFullYear()
    const dropdownYears = [
      ...new Set([
        "2017", "2018", "2019", "2020", "2021", "2022", "2023", "2024", "2025", "2026",
        String(curYear), String(curYear + 1),
        ...years,
      ]),
    ].sort()
    const dvList = ["Tất cả", ...dropdownYears].join(",")
    s5 = s5.replace(
      /(<dataValidation\b[^>]*sqref="B6"[^>]*><formula1>)[^<]*(<\/formula1>)/,
      `$1"${escXmlAttr(dvList)}"$2`
    )

    const ct1Rows: string[] = []
    let topTotBanRa = 0, topTotThueBanRa = 0, topTotMuaVao = 0, topTotThueMuaVao = 0, topTotPhatSinh = 0
    for (let idx = 0; idx < topSlots; idx++) {
      const k = idx + 1
      const r = 10 + idx
      const stTxt = idx === 0 ? 50 : 41
      const stNum = idx === 0 ? 51 : 46
      const mTop = `MATCH(${k},Data!$Z$8:$Z$${maxHelperRow},0)`
      const entry = effRows[idx]
      const c = entry ? calcGtgt(entry.item.gtgt) : null
      if (c) {
        topTotBanRa += c.banRa
        topTotThueBanRa += c.thueBanRa
        topTotMuaVao += c.muaVao
        topTotThueMuaVao += c.thueMuaVao
        topTotPhatSinh += c.phatSinh
      }
      const kyNam = entry ? `${entry.item.period}/${entry.item.year}` : ""
      const note = entry ? `${entry.item.submitStatus} (${fmtVnDate(entry.item.submitDate)}) - ${entry.item.source || "XML"}` : ""
      ct1Rows.push([
        `<row r="${r}" spans="1:7" ht="26.1" customHeight="1">`,
        formulaStrCell(`A${r}`, stTxt, `IFERROR(INDEX(Data!$B$8:$B$${maxHelperRow},${mTop})&amp;&quot;/&quot;&amp;INDEX(Data!$A$8:$A$${maxHelperRow},${mTop}),&quot;&quot;)`, kyNam),
        formulaNumCell(`B${r}`, stNum, `IFERROR(INDEX(Data!$Q$8:$Q$${maxHelperRow},${mTop}),&quot;&quot;)`, c?.banRa),
        formulaNumCell(`C${r}`, stNum, `IFERROR(INDEX(Data!$R$8:$R$${maxHelperRow},${mTop}),&quot;&quot;)`, c?.thueBanRa),
        formulaNumCell(`D${r}`, stNum, `IFERROR(INDEX(Data!$K$8:$K$${maxHelperRow},${mTop}),&quot;&quot;)`, c?.muaVao),
        formulaNumCell(`E${r}`, stNum, `IFERROR(INDEX(Data!$L$8:$L$${maxHelperRow},${mTop}),&quot;&quot;)`, c?.thueMuaVao),
        formulaNumCell(`F${r}`, stNum, `IFERROR(INDEX(Data!$AC$8:$AC$${maxHelperRow},${mTop}),&quot;&quot;)`, c?.phatSinh),
        formulaStrCell(`G${r}`, stTxt, `IFERROR(INDEX(Data!$C$8:$C$${maxHelperRow},${mTop})&amp;&quot; (&quot;&amp;TEXT(INDEX(Data!$G$8:$G$${maxHelperRow},${mTop}),&quot;dd/mm/yyyy&quot;)&amp;&quot;) - &quot;&amp;INDEX(Data!$F$8:$F$${maxHelperRow},${mTop}),&quot;&quot;)`, note),
        `</row>`,
      ].join(""))
    }
    const ct1TotalXml = [
      `<row r="${topTotalRow}" spans="1:7" ht="27.95" customHeight="1" thickBot="1">`,
      inlineStrCell(`A${topTotalRow}`, 47, "Tổng cộng"),
      `<c r="B${topTotalRow}" s="44"><f>SUM(B10:B${topTotalRow - 1})</f><v>${topTotBanRa}</v></c>`,
      `<c r="C${topTotalRow}" s="44"><f>SUM(C10:C${topTotalRow - 1})</f><v>${topTotThueBanRa}</v></c>`,
      `<c r="D${topTotalRow}" s="44"><f>SUM(D10:D${topTotalRow - 1})</f><v>${topTotMuaVao}</v></c>`,
      `<c r="E${topTotalRow}" s="44"><f>SUM(E10:E${topTotalRow - 1})</f><v>${topTotThueMuaVao}</v></c>`,
      `<c r="F${topTotalRow}" s="44"><f>SUM(F10:F${topTotalRow - 1})</f><v>${topTotPhatSinh}</v></c>`,
      `<c r="G${topTotalRow}" s="47"><f>COUNTIF(A10:A${topTotalRow - 1},&quot;&lt;&gt;&quot;)</f><v>${effRows.length}</v></c>`,
      `</row>`,
    ].join("")

    const ct2HeaderXml = [
      `<row r="${t2TitleRow}" spans="1:8" ht="26.25" customHeight="1">${inlineStrCell(`A${t2TitleRow}`, 17, "BẢNG TỔNG HỢP ĐẦY ĐỦ CÁC LẦN NỘP")}</row>`,
      `<row r="${t2HeaderRow}" spans="1:8" ht="35.25" customHeight="1">${inlineStrCell(`A${t2HeaderRow}`, 21, "Kỳ/Năm")}${inlineStrCell(`B${t2HeaderRow}`, 21, "Bán ra")}${inlineStrCell(`C${t2HeaderRow}`, 21, "Thuế Bán ra")}${inlineStrCell(`D${t2HeaderRow}`, 21, "Mua vào")}${inlineStrCell(`E${t2HeaderRow}`, 21, "Thuế Mua vào")}${inlineStrCell(`F${t2HeaderRow}`, 21, "Nộp thuế / Khấu trừ")}${inlineStrCell(`G${t2HeaderRow}`, 21, "Trạng thái")}${inlineStrCell(`H${t2HeaderRow}`, 21, "Ghi chú")}</row>`,
    ].join("")

    const ct2Rows: string[] = []
    let botTotBanRa = 0, botTotThueBanRa = 0, botTotMuaVao = 0, botTotThueMuaVao = 0, botTotPhatSinh = 0
    for (let idx = 0; idx < botSlots; idx++) {
      const k = idx + 1
      const r = t2HeaderRow + 1 + idx
      const stTxt = idx === 0 ? 50 : 41
      const stNum = idx === 0 ? 51 : 46
      const mBot = `MATCH(${k},Data!$AA$8:$AA$${maxHelperRow},0)`
      const entry = yearRows[idx]
      const c = entry ? calcGtgt(entry.item.gtgt) : null
      if (c) {
        botTotBanRa += c.banRa
        botTotThueBanRa += c.thueBanRa
        botTotMuaVao += c.muaVao
        botTotThueMuaVao += c.thueMuaVao
        botTotPhatSinh += c.phatSinh
      }
      const kyNam = entry ? `${entry.item.period}/${entry.item.year}` : ""
      const statusText = entry
        ? entry.item.submitStatus === "ChinhThuc"
          ? "Chính thức"
          : entry.item.soLan > 0
            ? `Bổ sung lần ${entry.item.soLan}`
            : entry.item.submitStatus
        : ""
      const note = entry
        ? `${fmtVnDate(entry.item.submitDate)} - ${entry.item.source || "XML"}${entry.isLatest ? " (Hiệu lực)" : " (Đã thay thế)"}`
        : ""
      ct2Rows.push([
        `<row r="${r}" spans="1:8" ht="26.1" customHeight="1">`,
        formulaStrCell(`A${r}`, stTxt, `IFERROR(INDEX(Data!$B$8:$B$${maxHelperRow},${mBot})&amp;&quot;/&quot;&amp;INDEX(Data!$A$8:$A$${maxHelperRow},${mBot}),&quot;&quot;)`, kyNam),
        formulaNumCell(`B${r}`, stNum, `IFERROR(INDEX(Data!$Q$8:$Q$${maxHelperRow},${mBot}),&quot;&quot;)`, c?.banRa),
        formulaNumCell(`C${r}`, stNum, `IFERROR(INDEX(Data!$R$8:$R$${maxHelperRow},${mBot}),&quot;&quot;)`, c?.thueBanRa),
        formulaNumCell(`D${r}`, stNum, `IFERROR(INDEX(Data!$K$8:$K$${maxHelperRow},${mBot}),&quot;&quot;)`, c?.muaVao),
        formulaNumCell(`E${r}`, stNum, `IFERROR(INDEX(Data!$L$8:$L$${maxHelperRow},${mBot}),&quot;&quot;)`, c?.thueMuaVao),
        formulaNumCell(`F${r}`, stNum, `IFERROR(INDEX(Data!$AC$8:$AC$${maxHelperRow},${mBot}),&quot;&quot;)`, c?.phatSinh),
        formulaStrCell(`G${r}`, stTxt, `IFERROR(IF(INDEX(Data!$C$8:$C$${maxHelperRow},${mBot})=&quot;ChinhThuc&quot;,&quot;Chính thức&quot;,IF(INDEX(Data!$D$8:$D$${maxHelperRow},${mBot})&gt;0,&quot;Bổ sung lần &quot;&amp;INDEX(Data!$D$8:$D$${maxHelperRow},${mBot}),INDEX(Data!$C$8:$C$${maxHelperRow},${mBot}))),&quot;&quot;)`, statusText),
        formulaStrCell(`H${r}`, stTxt, `IFERROR(TEXT(INDEX(Data!$G$8:$G$${maxHelperRow},${mBot}),&quot;dd/mm/yyyy&quot;)&amp;&quot; - &quot;&amp;INDEX(Data!$F$8:$F$${maxHelperRow},${mBot})&amp;IF(INDEX(Data!$E$8:$E$${maxHelperRow},${mBot})=&quot;Có&quot;,&quot; (Hiệu lực)&quot;,&quot; (Đã thay thế)&quot;),&quot;&quot;)`, note),
        `</row>`,
      ].join(""))
    }
    const ct2TotalXml = [
      `<row r="${botTotalRow}" spans="1:8" ht="27.95" customHeight="1" thickBot="1">`,
      inlineStrCell(`A${botTotalRow}`, 47, "Tổng cộng"),
      `<c r="B${botTotalRow}" s="44"><f>SUM(B${t2HeaderRow + 1}:B${botTotalRow - 1})</f><v>${botTotBanRa}</v></c>`,
      `<c r="C${botTotalRow}" s="44"><f>SUM(C${t2HeaderRow + 1}:C${botTotalRow - 1})</f><v>${botTotThueBanRa}</v></c>`,
      `<c r="D${botTotalRow}" s="44"><f>SUM(D${t2HeaderRow + 1}:D${botTotalRow - 1})</f><v>${botTotMuaVao}</v></c>`,
      `<c r="E${botTotalRow}" s="44"><f>SUM(E${t2HeaderRow + 1}:E${botTotalRow - 1})</f><v>${botTotThueMuaVao}</v></c>`,
      `<c r="F${botTotalRow}" s="44"><f>SUM(F${t2HeaderRow + 1}:F${botTotalRow - 1})</f><v>${botTotPhatSinh}</v></c>`,
      `<c r="G${botTotalRow}" s="47"><f>COUNTIF(A${t2HeaderRow + 1}:A${botTotalRow - 1},&quot;&lt;&gt;&quot;)</f><v>${yearRows.length}</v></c>`,
      inlineStrCell(`H${botTotalRow}`, 47, ""),
      `</row>`,
    ].join("")

    s5 = s5
      .replace(/<dimension ref="[^"]*"\/>/, `<dimension ref="A1:H${botTotalRow}"/>`)
      .replace(/(<row r="10"[\s\S]*?)(<\/sheetData>)/, `${ct1Rows.join("")}${ct1TotalXml}${ct2HeaderXml}${ct2Rows.join("")}${ct2TotalXml}$2`)
      .replace(
        /<conditionalFormatting sqref="F10:F\d+">/,
        `<conditionalFormatting sqref="F10:F${topTotalRow - 1} F${t2HeaderRow + 1}:F${botTotalRow - 1}">`
      )
      .replace(/<tableParts\b[^>]*>[\s\S]*?<\/tableParts>/, "")
    zip.file("xl/worksheets/sheet5.xml", s5)

    // Gỡ table3/table4 & queryTable2/queryTable3 cũ trên sheet CT (đã thay bằng công thức động) để OOXML sạch và không bị VBA RefreshStyle=0 gây lỗi 1004
    for (const p of [
      "xl/worksheets/_rels/sheet5.xml.rels",
      "xl/tables/table3.xml",
      "xl/tables/_rels/table3.xml.rels",
      "xl/tables/table4.xml",
      "xl/tables/_rels/table4.xml.rels",
      "xl/queryTables/queryTable2.xml",
      "xl/queryTables/queryTable3.xml",
    ]) {
      zip.remove(p)
    }
  }

  const ctFile = zip.file("[Content_Types].xml")
  if (ctFile) {
    let ctXml = await ctFile.async("string")
    ctXml = ctXml.replace(
      /<Override PartName="\/xl\/(?:tables\/table[234]|queryTables\/queryTable[123])\.xml"[^>]*\/>/g,
      ""
    )
    zip.file("[Content_Types].xml", ctXml)
  }

  // 7. Gỡ ExternalData cũ trên TH & CT + bật fullCalcOnLoad trong workbook.xml
  const wbFile = zip.file("xl/workbook.xml")
  if (wbFile) {
    let wbXml = await wbFile.async("string")
    wbXml = wbXml
      .replace(/<definedName name="ExternalData_[12]" localSheetId="[34]"[^>]*>[^<]*<\/definedName>/g, "")
      .replace(/<calcPr\b([^>]*?)\/>/, (_, attrs: string) =>
        /fullCalcOnLoad=/.test(attrs) ? `<calcPr${attrs}/>` : `<calcPr${attrs} fullCalcOnLoad="1"/>`
      )
    zip.file("xl/workbook.xml", wbXml)
  }

  zip.remove("xl/calcChain.xml")
  const buffer = await zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" })
  return { buffer, count: sorted.length, defaultYear }
}

export async function buildTongHopExcelForRecords(
  records: TaxRecord[],
  templateBuf?: ArrayBuffer | Uint8Array
): Promise<{
  buffer: ArrayBuffer
  outName: string
  mime: string
  count: number
  defaultYear: string | number
}> {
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
  const company: CompanyInfo = {
    tenNNT: firstMeta.tenNNT,
    mst: firstMeta.mst,
    dchiNNT: firstMeta.dchiNNT,
  }
  const dateTag = new Date().toISOString().slice(0, 10)
  try {
    const res = await buildTongHopXlsmBuffer(items, company, templateBuf)
    return {
      ...res,
      outName: `Tong_hop_to_khai_${dateTag}.xlsm`,
      mime: "application/vnd.ms-excel.sheet.macroEnabled.12",
    }
  } catch {
    const res = await buildTongHopWorkbookBuffer(items, company)
    return {
      ...res,
      outName: `Tong_hop_to_khai_${dateTag}.xlsx`,
      mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }
  }
}

export async function exportTongHopFromRecords(records: TaxRecord[]) {
  const res = await buildTongHopExcelForRecords(records)
  downloadBlob(new Blob([res.buffer], { type: res.mime }), res.outName)
  return res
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
  const dateTag = new Date().toISOString().slice(0, 10)
  try {
    const res = await buildTongHopXlsmBuffer(Array.from(mergedMap.values()), company)
    const outName = `Tong_hop_to_khai_${dateTag}.xlsm`
    downloadBlob(
      new Blob([res.buffer], { type: "application/vnd.ms-excel.sheet.macroEnabled.12" }),
      outName
    )
    return { oldCount, newAdded, total: mergedMap.size, outName }
  } catch {
    const res = await buildTongHopWorkbookBuffer(Array.from(mergedMap.values()), company)
    const outName = `Tong_hop_to_khai_${dateTag}.xlsx`
    downloadBlob(
      new Blob([res.buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
      outName
    )
    return { oldCount, newAdded, total: mergedMap.size, outName }
  }
}
