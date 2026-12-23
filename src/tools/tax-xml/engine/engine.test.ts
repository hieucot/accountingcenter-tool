import fs from "node:fs"
import path from "node:path"
import ExcelJS from "exceljs"
import JSZip from "jszip"
import { describe, expect, it } from "vitest"

import { buildGntSummaryWorkbookBuffer } from "./export-gnt-summary"
import { buildTongHopWorkbookBuffer, buildTongHopXlsmBuffer } from "./export-tong-hop"
import {
  extractItaxEntriesFromZip,
  hasValidXsltTemplates,
  isBuiltinCacheStale,
  normalizeItaxEntries,
} from "./itax-xslt"
import { allocateUniqueArchivePath, detectToKhaiFolder, getArchiveDir } from "./organize"
import {
  detectFormCode,
  detectGntStatus,
  detectGntTaxLabel,
  detectNotificationType,
  detectYearAndPeriod,
  hasDigitalSignature,
  mergeTaxRecords,
  parseGntXml,
  parsePeriodFromText,
  parseSubmitStatusFromText,
  parseToKhaiXml,
} from "./parser"
import type { TaxRecord } from "./types"
import { formatDateVN, formatShortAmount, numberToVietnameseWords } from "./utils"

describe("tax-xml helpers & parsers", () => {
  it("formatShortAmount định dạng tiền tắt chuẩn", () => {
    expect(formatShortAmount(7_000_000)).toBe("7tr")
    expect(formatShortAmount(7_500_000)).toBe("7.5tr")
    expect(formatShortAmount(500_000)).toBe("500k")
    expect(formatShortAmount(1_250_000_000)).toBe("1.25ty")
  })

  it("numberToVietnameseWords đọc số tiền tiếng Việt", () => {
    expect(numberToVietnameseWords(1_500_000)).toBe("Một triệu năm trăm nghìn đồng chẵn")
    expect(numberToVietnameseWords(0)).toBe("Không đồng")
  })

  it("detectGntTaxLabel nhận diện tiểu mục và nội dung nộp", () => {
    expect(detectGntTaxLabel("1701", "", "")).toBe("GTGT")
    expect(detectGntTaxLabel("1052", "", "")).toBe("TNDN")
    expect(detectGntTaxLabel("4911", "", "")).toBe("CHAMNOP")
    expect(detectGntTaxLabel("", "Nộp thuế thu nhập cá nhân", "")).toBe("TNCN")
  })

  it("detectFormCode nhận diện mã tờ khai", () => {
    expect(detectFormCode("842", "")).toBe("01-GTGT")
    expect(detectFormCode("865", "")).toBe("05-QTT-TNCN")
    expect(detectFormCode("602", "")).toBe("BCTC-TT133")
    expect(detectFormCode("", "Báo cáo tình hình sử dụng hóa đơn BC26/AC")).toBe("BC26-AC")
    expect(detectFormCode("", "Thuyết minh báo cáo tài chính năm 2025")).toBe("TMBCTC")
  })

  it("detectYearAndPeriod & parsePeriodFromText phân tích kỳ", () => {
    expect(detectYearAndPeriod("Q", "1/2026", "01/01/2026", "31/03/2026")).toEqual({ year: "2026", period: "Q1" })
    expect(detectYearAndPeriod("", "Q3/2026", "", "")).toEqual({ year: "2026", period: "Q3" })
    expect(detectYearAndPeriod("", "T09/2026", "", "")).toEqual({ year: "2026", period: "T09" })
    expect(detectYearAndPeriod("T", "04/2026", "", "")).toEqual({ year: "2026", period: "T04" })
    expect(detectYearAndPeriod("N", "2025", "", "")).toEqual({ year: "2025", period: "CaNam" })
    expect(parsePeriodFromText("Kỳ tính thuế: Quý 4 năm 2025")).toEqual({ year: "2025", period: "Q4" })
  })

  it("detectNotificationType & parseSubmitStatusFromText", () => {
    expect(detectNotificationType("V/v Chấp nhận hồ sơ khai thuế điện tử")).toBe("TB_ChapNhan")
    expect(detectNotificationType("Thông báo V/v Chấp nhận nộp hồ sơ khai thuế điện tử")).toBe("TB_ChapNhan")
    expect(detectNotificationType("Chấp nhận nộp hồ sơ khai thuế điện tử")).toBe("TB_ChapNhan")
    expect(detectNotificationType("Thông báo tiếp nhận hồ sơ")).toBe("TB_TiepNhan")
    expect(parseSubmitStatusFromText("", "B", 2)).toBe("BS_L2")
    expect(parseSubmitStatusFromText("", "C", 0)).toBe("ChinhThuc")
  })

  it("buildTongHopWorkbookBuffer xuất workbook 5 sheet có Nhap_Lieu liên kết sang Data", async () => {
    const res = await buildTongHopWorkbookBuffer(
      [
        {
          year: "2026",
          period: "Q1",
          submitStatus: "ChinhThuc",
          soLan: 0,
          source: "XML",
          submitDate: "2026-04-07",
          fileName: "2026_Q1_01-GTGT.xml",
          gtgt: { ct21: 0, ct22: 1000, ct23: 50000, ct24: 5000, ct25: 5000, ct26: 0, ct27: 80000, ct28: 8000, ct37: 0, ct38: 0, ct42: 0 },
        },
      ],
      { tenNNT: "Công ty Test", mst: "0100123456", dchiNNT: "Hà Nội" }
    )
    expect(res.count).toBe(1)
    expect(res.defaultYear).toBe(2026)
    expect(res.buffer.byteLength).toBeGreaterThan(2000)

    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(res.buffer)
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Thong_Tin_DN", "Nhap_Lieu", "Data", "TH", "CT"])
    const wsInput = wb.getWorksheet("Nhap_Lieu")!
    expect(wsInput.getCell("B9").value).toBe(2026)
    expect(wsInput.getCell("B10").value).toBe("Q2")
    expect((wsInput.getCell("D28").value as { formula?: string })?.formula).toBe("MAX(0,D25-D19+D26-D27)")

    const wsData = wb.getWorksheet("Data")!
    const linkedYear = wsData.getCell("A9").value as { formula?: string }
    expect(linkedYear?.formula).toContain("Nhap_Lieu!$B$9")
  })

  it("hasDigitalSignature phân biệt XML có chữ ký và chưa ký", () => {
    expect(hasDigitalSignature("<HSoThueDTu><HSoKhaiThue /></HSoThueDTu>")).toBe(false)
    expect(hasDigitalSignature("<HSoThueDTu><Signature><SignatureValue>abc</SignatureValue></Signature></HSoThueDTu>")).toBe(true)
    expect(hasDigitalSignature("<HSoThueDTu><ds:X509Certificate>MIIC</ds:X509Certificate></HSoThueDTu>")).toBe(true)
  })

  it("normalizeItaxEntries & extractItaxEntriesFromZip chuẩn hóa đường dẫn theo DMucTKhai.xml", async () => {
    const normalized = normalizeItaxEntries([
      { path: "iTaxViewer/Data/DMucTKhai.xml", content: "<DMuc />" },
      { path: "iTaxViewer/Data/XSLT/01_GTGT.xsl", content: "<xsl />" },
      { path: "iTaxViewer/Data/css/ihtkk.css", content: "body{}" },
      { path: "iTaxViewer/iTaxViewer.exe", content: "bin" },
    ])
    expect(normalized.map((e) => e.path)).toEqual(["dmuctkhai.xml", "xslt/01_gtgt.xsl", "css/ihtkk.css"])

    const zip = new JSZip()
    zip.file("Data/DMucTKhai.xml", "<DMuc />")
    zip.file("Data/css/ihtkk.css", "body{}")
    zip.file("Data/readme.txt", "ignore")
    const buf = await zip.generateAsync({ type: "arraybuffer" })
    const extracted = await extractItaxEntriesFromZip(buf)
    expect(extracted.map((e) => e.path)).toEqual(["dmuctkhai.xml", "css/ihtkk.css"])
  })

  it("isBuiltinCacheStale chỉ báo cũ với cache builtin có signature khác", () => {
    expect(isBuiltinCacheStale(null, "etag|1|2")).toBe(false)
    expect(
      isBuiltinCacheStale({ source: "manual", signature: "old", fileCount: 10, updatedAt: "" }, "new")
    ).toBe(false)
    expect(
      isBuiltinCacheStale({ source: "builtin", signature: "same", fileCount: 10, updatedAt: "" }, "same")
    ).toBe(false)
    expect(
      isBuiltinCacheStale({ source: "builtin", signature: "same", fileCount: 10, updatedAt: "" }, "")
    ).toBe(false)
    expect(
      isBuiltinCacheStale({ source: "builtin", signature: "old", fileCount: 10, updatedAt: "" }, "new")
    ).toBe(true)
  })

  it("normalizeItaxEntries bỏ qua bản backup DMucTKhai.xml và giữ đủ XSLT/CSS", () => {
    const normalized = normalizeItaxEntries([
      { path: "data/back_up/DMucTKhai.xml", content: "<DMucOld />" },
      { path: "data/DMucTKhai.xml", content: "<DMucMain />" },
      { path: "data/xslt/TKhaiThue/01_GTGT.xslt", content: "<xsl />" },
      { path: "data/css/ihtkk.css", content: "body{}" },
    ])
    expect(normalized.map((e) => e.path)).toEqual(
      expect.arrayContaining(["dmuctkhai.xml", "xslt/tkhaithue/01_gtgt.xslt", "css/ihtkk.css"])
    )
    expect(normalized.find((e) => e.path === "dmuctkhai.xml")?.content).toBe("<DMucMain />")
    expect(hasValidXsltTemplates(normalized)).toBe(true)
  })

  it("hasValidXsltTemplates từ chối bộ mẫu chỉ có DMucTKhai.xml", () => {
    expect(hasValidXsltTemplates([{ path: "dmuctkhai.xml" }])).toBe(false)
    expect(hasValidXsltTemplates([{ path: "dmuctkhai.xml" }, { path: "xslt/a.xslt" }])).toBe(true)
  })

  it("public/itax-templates.zip giải nén ra > 2000 file hợp lệ và có XSLT", async () => {
    const zipPath = path.resolve(process.cwd(), "public/itax-templates.zip")
    const buf = fs.readFileSync(zipPath)
    const extracted = await extractItaxEntriesFromZip(buf)
    expect(extracted.length).toBeGreaterThan(2000)
    expect(hasValidXsltTemplates(extracted)).toBe(true)
    expect(extracted.some((e) => e.path === "dmuctbao.xml")).toBe(true)
  })

  it("đọc chuẩn Thông báo 01-2/TB-TĐT (bỏ qua 01-2/TB-TĐT, lấy đúng 01-GTGT, Q3/2026, ChinhThuc)", () => {
    const sampleTbText = `
      Mẫu số: 01-2/TB-TĐT
      Hà Nội, ngày 17 tháng 10 năm 2026
      THÔNG BÁO
      V/v: Chấp nhận việc nộp hồ sơ khai thuế điện tử
      - Tên tờ khai/Phụ lục: TỜ KHAI THUẾ GIÁ TRỊ GIA TĂNG Mẫu số 01/GTGT (TT80/2021)
      - Loại tờ khai: Chính thức
      - Kỳ tính thuế: Q3/2026
      - Lần nộp hoặc lần bổ sung: 1
      Ngày ký: 17/10/2026 03:45:34.
    `
    expect(detectNotificationType(sampleTbText)).toBe("TB_ChapNhan")
    expect(detectFormCode("", sampleTbText)).toBe("01-GTGT")
    expect(parsePeriodFromText(sampleTbText)).toEqual({ year: "2026", period: "Q3" })
    expect(parseSubmitStatusFromText(sampleTbText)).toBe("ChinhThuc")
  })

  it("buildTongHopXlsmBuffer giữ nguyên vbaProject.bin, đồng bộ ExternalData definedNames và khớp logic Power Query", async () => {
    const tplPath = path.resolve(process.cwd(), "public/tong-hop-template.xlsm")
    const tplBuf = fs.readFileSync(tplPath)
    const res = await buildTongHopXlsmBuffer(
      [
        {
          year: "2026",
          period: "Q1",
          submitStatus: "ChinhThuc",
          soLan: 0,
          source: "XML",
          submitDate: "2026-04-07",
          fileName: "2026_Q1_01-GTGT.xml",
          gtgt: { ct21: 0, ct22: 1000, ct23: 50000, ct24: 5000, ct25: 5000, ct26: 0, ct27: 80000, ct28: 8000, ct37: 0, ct38: 0, ct42: 0 },
        },
      ],
      { tenNNT: "Công ty Test XLSM", mst: "0100999888", dchiNNT: "TP.HCM" },
      tplBuf
    )
    const outZip = await JSZip.loadAsync(res.buffer)
    expect(outZip.file("xl/vbaProject.bin")).not.toBeNull()
    const table1 = await outZip.file("xl/tables/table1.xml")!.async("string")
    expect(table1).toContain('ref="A7:Y8"')

    const workbookXml = await outZip.file("xl/workbook.xml")!.async("string")
    expect(workbookXml).not.toContain('localSheetId="3"')
    expect(workbookXml).not.toContain('localSheetId="4"')
    expect(workbookXml).toContain('fullCalcOnLoad="1"')

    expect(outZip.file("xl/tables/table2.xml")).toBeNull()
    expect(outZip.file("xl/tables/table3.xml")).toBeNull()
    expect(outZip.file("xl/tables/table4.xml")).toBeNull()
    expect(outZip.file("xl/queryTables/queryTable1.xml")).toBeNull()
    expect(outZip.file("xl/queryTables/queryTable2.xml")).toBeNull()
    expect(outZip.file("xl/queryTables/queryTable3.xml")).toBeNull()

    const sheet3Xml = await outZip.file("xl/worksheets/sheet3.xml")!.async("string")
    expect(sheet3Xml).toContain("STT_HieuLuc")
    expect(sheet3Xml).toContain("STT_DayDu")
    expect(sheet3Xml).toContain("STT_Nam")
    expect(sheet3Xml).toContain("PhatSinh")
    expect(sheet3Xml).toContain("MAX($Z$7:Z7)+1")
    expect(sheet3Xml).toContain("MAX($AA$7:AA7)+1")
    expect(sheet3Xml).toContain("MAX($AB$7:AB7)+1")

    const sheet4Xml = await outZip.file("xl/worksheets/sheet4.xml")!.async("string")
    expect(sheet4Xml).toContain('sqref="F8:F17"')
    expect(sheet4Xml).not.toContain("<tableParts")

    const sheet5Xml = await outZip.file("xl/worksheets/sheet5.xml")!.async("string")
    expect(sheet5Xml).toContain("Tất cả")
    expect(sheet5Xml).toContain("2026")
    expect(sheet5Xml).toContain("Data!$Z$8:$Z$500")
    expect(sheet5Xml).toContain("Data!$AA$8:$AA$500")
    expect(sheet5Xml).not.toContain("<tableParts")

    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(res.buffer)
    expect(wb.getWorksheet("Thong_Tin_DN")!.getCell("C6").value).toBe("Công ty Test XLSM")
    expect(wb.getWorksheet("Thong_Tin_DN")!.getCell("C7").value).toBe("0100999888")

    const wsNhapLieu = wb.getWorksheet("Nhap_Lieu")!
    expect(wsNhapLieu.getCell("B5").value).toBe(2026)
    expect(wsNhapLieu.getCell("B6").value).toBe("Q2")
    expect(wsNhapLieu.getCell("B7").value).toBe("ChinhThuc")
    expect(String(wsNhapLieu.getCell("B10").value)).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect((wsNhapLieu.getCell("D17").value as { formula?: string })?.formula).toBe("D16")
    expect((wsNhapLieu.getCell("D24").value as { formula?: string })?.formula).toBe("MAX(0,D21-D15+D22-D23)")

    const wsData = wb.getWorksheet("Data")!
    expect(wsData.getCell("A8").value).toBe(2026)
    expect(wsData.getCell("B8").value).toBe("Q1")
    expect(wsData.getCell("O8").value).toBe(80000)
    expect(wsData.getCell("AB7").value).toBe("STT_Nam")
    expect(wsData.getCell("AC7").value).toBe("PhatSinh")
    expect((wsData.getCell("AB8").value as { result?: unknown })?.result).toBe(1)
    expect((wsData.getCell("AC8").value as { result?: unknown })?.result).toBe(2000)

    const wsTh = wb.getWorksheet("TH")!
    expect((wsTh.getCell("A8").value as { formula?: string; result?: unknown })?.formula).toContain("Data!$AB$8")
    expect((wsTh.getCell("A8").value as { result?: unknown })?.result).toBe(2026)
    expect((wsTh.getCell("B8").value as { formula?: string; result?: unknown })?.formula).toContain("SUMIFS(Data!$Q$8")
    expect((wsTh.getCell("B8").value as { result?: unknown })?.result).toBe(80000)
    expect((wsTh.getCell("C8").value as { result?: unknown })?.result).toBe(8000)
    expect((wsTh.getCell("D8").value as { result?: unknown })?.result).toBe(50000)
    expect((wsTh.getCell("E8").value as { result?: unknown })?.result).toBe(5000)
    expect((wsTh.getCell("F8").value as { result?: unknown })?.result).toBe(2000)
    // Có sẵn dòng dự phòng cho năm mới nhập tay (thSlots = 10 -> dòng 9..17 có công thức động, dòng 18 là Tổng cộng)
    expect((wsTh.getCell("A9").value as { formula?: string })?.formula).toContain("MATCH(2,Data!$AB$8")
    expect(wsTh.getCell("A18").value).toBe("Tổng cộng")

    const wsCt = wb.getWorksheet("CT")!
    expect(wsCt.getCell("B6").value).toBe(2026)
    expect((wsCt.getCell("A10").value as { result?: unknown })?.result).toBe("Q1/2026")
    expect((wsCt.getCell("B10").value as { result?: unknown })?.result).toBe(80000)
    expect((wsCt.getCell("F10").value as { result?: unknown })?.result).toBe(2000)
    // Bảng dưới (topSlots = 13 -> topTotalRow = 23, t2TitleRow = 25, t2HeaderRow = 26, row 27 = dòng dữ liệu đầu tiên)
    expect(wsCt.getCell("A25").value).toBe("BẢNG TỔNG HỢP ĐẦY ĐỦ CÁC LẦN NỘP")
    expect((wsCt.getCell("A27").value as { result?: unknown })?.result).toBe("Q1/2026")
    expect((wsCt.getCell("B27").value as { result?: unknown })?.result).toBe(80000)
    expect((wsCt.getCell("G27").value as { result?: unknown })?.result).toBe("Chính thức")
  })

  it("organize phân loại TO_KHAI (GTGT, TNCN, QuyetToan_BCTC kèm TB) và GNT theo năm", () => {
    const makeRec = (overrides: Partial<TaxRecord>): TaxRecord => ({
      id: "1",
      file: new File([""], "a.xml"),
      fileHandle: null,
      parentDirHandle: null,
      relPath: "a.xml",
      oldName: "a.xml",
      newName: "a.xml",
      category: "TK",
      status: "DOI_TEN",
      summary: "",
      meta: {},
      checked: true,
      companionPdfs: [],
      ...overrides,
    })

    expect(detectToKhaiFolder("01-GTGT")).toBe("GTGT")
    expect(detectToKhaiFolder("02-GTGT")).toBe("GTGT")
    expect(detectToKhaiFolder("05-KK-TNCN")).toBe("TNCN")
    expect(detectToKhaiFolder("03-TNDN")).toBe("QuyetToan_BCTC")
    expect(detectToKhaiFolder("05-QTT-TNCN")).toBe("QuyetToan_BCTC")
    expect(detectToKhaiFolder("BCTC-TT133")).toBe("QuyetToan_BCTC")
    expect(detectToKhaiFolder("TMBCTC")).toBe("QuyetToan_BCTC")

    expect(
      getArchiveDir(makeRec({ category: "TK", meta: { year: "2026", formCode: "01-GTGT" } }))
    ).toBe("TO_KHAI/2026/GTGT")

    expect(
      getArchiveDir(makeRec({ category: "TB", meta: { year: "2026", formCode: "01-GTGT", tbType: "TB_ChapNhan" } }))
    ).toBe("TO_KHAI/2026/GTGT")

    expect(
      getArchiveDir(makeRec({ category: "TB", meta: { year: "2025", formCode: "05-KK-TNCN", tbType: "TB_TiepNhan" } }))
    ).toBe("TO_KHAI/2025/TNCN")

    expect(
      getArchiveDir(makeRec({ category: "TK", meta: { year: "2025", formCode: "05-QTT-TNCN" } }))
    ).toBe("TO_KHAI/2025/QuyetToan_BCTC")

    expect(
      getArchiveDir(makeRec({ category: "TK", meta: { year: "2025", formCode: "TMBCTC" } }))
    ).toBe("TO_KHAI/2025/QuyetToan_BCTC")

    expect(
      getArchiveDir(makeRec({ category: "TB", meta: { year: "2025", formCode: "BCTC-TT200", tbType: "TB_ChapNhan" } }))
    ).toBe("TO_KHAI/2025/QuyetToan_BCTC")

    expect(
      getArchiveDir(makeRec({ category: "GNT", meta: { submitDate: "2026-04-15", taxTag: "GTGT", tongTien: 5000000 } }))
    ).toBe("GNT/2026")

    const used = new Set<string>()
    expect(allocateUniqueArchivePath(used, "TO_KHAI/2026/GTGT", "2026_Q1_01-GTGT.xml")).toBe(
      "TO_KHAI/2026/GTGT/2026_Q1_01-GTGT.xml"
    )
    expect(allocateUniqueArchivePath(used, "TO_KHAI/2026/GTGT", "2026_Q1_01-GTGT.xml")).toBe(
      "TO_KHAI/2026/GTGT/2026_Q1_01-GTGT_2.xml"
    )
  })

  it("buildGntSummaryWorkbookBuffer tổng hợp đúng số liệu GNT theo Năm × Loại thuế và chi tiết", async () => {
    const makeGnt = (id: string, submitDate: string, taxTag: string, tongTien: number, newName: string): TaxRecord => ({
      id,
      file: new File([""], newName),
      fileHandle: null,
      parentDirHandle: null,
      relPath: newName,
      oldName: newName,
      newName,
      category: "GNT",
      status: "DOI_TEN",
      summary: "",
      meta: {
        submitDate,
        taxTag,
        tongTien,
        soGnt: `GNT-${id}`,
        soCtu: `CT-${id}`,
        tenNnop: "Công ty Test GNT",
        mst: "0100123456",
        rows: [
          {
            soTkTbQd: "",
            maNdkt: taxTag === "GTGT" ? "1701" : "1052",
            maChuong: "754",
            kyThue: "Q1/2026",
            ndungNop: `Nộp thuế ${taxTag}`,
            tienPnop: tongTien,
            ghiChu: "",
          },
        ],
      },
      checked: true,
      companionPdfs: [],
    })

    const res = await buildGntSummaryWorkbookBuffer([
      makeGnt("1", "2026-04-10", "GTGT", 10_000_000, "2026-04-10_GNT_GTGT_10tr.xml"),
      makeGnt("2", "2026-07-15", "GTGT", 5_000_000, "2026-07-15_GNT_GTGT_5tr.xml"),
      makeGnt("3", "2025-03-20", "TNDN", 20_000_000, "2025-03-20_GNT_TNDN_20tr.xml"),
    ])

    expect(res.gntCount).toBe(3)
    expect(res.rowCount).toBe(3)
    expect(res.totalAmount).toBe(35_000_000)

    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(res.buffer)
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Tổng hợp", "Chi tiết GNT"])
    const wsDetail = wb.getWorksheet("Chi tiết GNT")!
    expect(wsDetail.getCell("C2").value).toEqual(new Date(Date.UTC(2025, 2, 20)))
    expect(wsDetail.getCell("C2").numFmt).toBe("dd/mm/yyyy")
    expect(wsDetail.getCell("I2").value).toBe(20_000_000)
    expect(wsDetail.getCell("I3").value).toBe(10_000_000)
    expect(wsDetail.getCell("I4").value).toBe(5_000_000)
  })

  it("public/fonts có đủ 4 file TTF tĩnh Merriweather hợp lệ cho xuất PDF", () => {
    const fontsDir = path.resolve(process.cwd(), "public/fonts")
    for (const file of [
      "Merriweather-Regular.ttf",
      "Merriweather-Bold.ttf",
      "Merriweather-Italic.ttf",
      "Merriweather-BoldItalic.ttf",
    ]) {
      const buf = fs.readFileSync(path.join(fontsDir, file))
      expect(buf.byteLength).toBeGreaterThan(100_000)
      // TrueType sfnt header: 00 01 00 00
      expect(buf.subarray(0, 4)).toEqual(Buffer.from([0x00, 0x01, 0x00, 0x00]))
    }
  })

  it("detectNotificationType nhận diện đúng TB_ChapNhan dù nội dung nhắc lại câu đã tiếp nhận hồ sơ", () => {
    expect(
      detectNotificationType(
        "Mẫu số: 01-2/TB-TĐT Thông báo về việc chấp nhận hồ sơ khai thuế điện tử. Cơ quan thuế đã tiếp nhận hồ sơ vào ngày 10/04/2026."
      )
    ).toBe("TB_ChapNhan")
    expect(
      detectNotificationType(
        "Thông báo chấp nhận. Căn cứ Thông báo tiếp nhận hồ sơ số 123, hồ sơ đã được cơ quan thuế chấp nhận."
      )
    ).toBe("TB_ChapNhan")
  })

  it("xử lý chuẩn 4 trường hợp XML hóa đơn (TB01/AC, TB03/AC, 107, kỳ DD/MM/YYYY, bỏ qua 09/xmldsig và fallback năm ký)", () => {
    expect(detectFormCode("107", "Thông báo kết quả hủy hóa đơn (TB03/AC)")).toBe("TB03-AC")
    expect(detectFormCode("106", "Thông báo phát hành hóa đơn (TB01/AC)")).toBe("TB01-AC")
    expect(
      detectFormCode(
        "",
        "TB03/AC - Thông báo kết quả hủy hóa đơn",
        '<Signature xmlns="http://www.w3.org/2000/09/xmldsig#"></Signature>'
      )
    ).toBe("TB03-AC")
    expect(
      detectFormCode(
        "",
        "",
        '<CKyDTu><Signature xmlns="http://www.w3.org/2000/09/xmldsig#"/></CKyDTu>'
      )
    ).not.toBe("09-XMLDSIG")

    expect(detectYearAndPeriod("D", "25/05/2022", "25/05/2022", "25/05/2022")).toEqual({ year: "2022", period: "T05" })
    expect(detectYearAndPeriod("", "22/02/2022", "", "")).toEqual({ year: "2022", period: "T02" })
    expect(parsePeriodFromText("Kỳ tính thuế: 25/05/2022")).toEqual({ year: "2022", period: "T05" })

    const makeMockDoc = (tags: Record<string, string>) =>
      ({
        getElementsByTagName: (tag: string) =>
          tag in tags ? [{ textContent: tags[tag], children: [] }] : [],
      }) as unknown as Document

    const resTb03 = parseToKhaiXml(
      makeMockDoc({
        maTKhai: "107",
        tenTKhai: "Thông báo kết quả hủy hóa đơn (TB03/AC)",
        kieuKy: "D",
        kyKKhai: "25/05/2022",
        kyKKhaiTuNgay: "25/05/2022",
        kyKKhaiDenNgay: "25/05/2022",
        ngayKy: "2022-05-25",
        loaiTKhai: "C",
      }),
      "orig.xml",
      '<HSoThueDTu><Signature xmlns="http://www.w3.org/2000/09/xmldsig#"><SignatureValue>abc</SignatureValue></Signature></HSoThueDTu>'
    )
    expect(resTb03.proposedName).toBe("2022_T05_TB03-AC_ChinhThuc_2022-05-25.xml")

    const resTbNotice = parseToKhaiXml(
      makeMockDoc({
        maTBao: "450",
        tenTBao: "V/v: Tiếp nhận hồ sơ khai thuế điện tử",
        ngayTBao: "2022-05-25",
        "tokhai-phuluc": "TB03/AC - Thông báo kết quả hủy hóa đơn",
        loaiToKhai: "Chính thức",
        kyTinhThue: "25/05/2022",
        lanNop: "1",
      }),
      "orig.xml",
      '<TBao><Signature xmlns="http://www.w3.org/2000/09/xmldsig#"/></TBao>'
    )
    expect(resTbNotice.proposedName).toBe("2022_T05_TB_TiepNhan_TB03-AC_ChinhThuc_2022-05-25.xml")

    const resFallbackYear = parseToKhaiXml(
      makeMockDoc({
        maTKhai: "106",
        tenTKhai: "Thông báo phát hành hóa đơn (TB01/AC)",
        ngayKy: "2022-02-22",
        loaiTKhai: "C",
      }),
      "orig.xml",
      '<HSoThueDTu><Signature><SignatureValue>abc</SignatureValue></Signature></HSoThueDTu>'
    )
    expect(resFallbackYear.meta.year).toBe("2022")
    expect(resFallbackYear.proposedName).toBe("2022_Ky_TB01-AC_ChinhThuc_2022-02-22.xml")

    expect(
      getArchiveDir({
        id: "x",
        file: new File([""], "x.xml"),
        fileHandle: null,
        parentDirHandle: null,
        relPath: "x.xml",
        oldName: "x.xml",
        newName: "KhongRoNam_Ky_TB03-AC_ChinhThuc_2022-05-25.xml",
        category: "TK",
        status: "DOI_TEN",
        summary: "",
        meta: { year: "KhongRoNam", formCode: "TB03-AC", submitDate: "2022-05-25" },
        checked: true,
        companionPdfs: [],
      })
    ).toBe("TO_KHAI/2022/HoaDon")
  })

  it("detectGntStatus & parseGntXml nhận diện đúng GNT Thành công, Không thành công và Chưa xác nhận", async () => {
    const makeGntDoc = (
      tags: Record<string, string>,
      opts?: { sigPropIds?: string[]; sigIds?: string[] }
    ) =>
      ({
        getElementsByTagName: (tag: string) => {
          if (tag === "SignatureProperty") {
            return (opts?.sigPropIds || []).map((id) => ({
              getAttribute: (a: string) => (a === "Id" ? id : null),
              getElementsByTagName: (t: string) =>
                t === "DateTimeStamp" ? [{ textContent: "10042026103000" }] : [],
            }))
          }
          if (tag === "Signature") {
            return (opts?.sigIds || []).map((id) => ({
              getAttribute: (a: string) => (a === "Id" ? id : null),
              getElementsByTagName: () => [],
            }))
          }
          if (tag === "ROW_CTIET") {
            return [
              {
                getElementsByTagName: (t: string) => {
                  const m: Record<string, string> = {
                    MA_NDKT: "1701",
                    MA_CHUONG: "754",
                    KY_THUE: "Q1/2026",
                    NDUNG_NOP: "Thuế GTGT",
                    TIEN_PNOP: tags.TONG_TIEN || "5000000",
                  }
                  return t in m ? [{ textContent: m[t] }] : []
                },
              },
            ]
          }
          return tag in tags ? [{ textContent: tags[tag], children: [] }] : []
        },
      }) as unknown as Document

    // 1. Thành công (có TimeSignatureNHTM)
    const okRes = parseGntXml(
      makeGntDoc({ NGAY_LAP: "10/04/2026", TONG_TIEN: "5000000", SO_CTU: "CT001" }, { sigPropIds: ["TimeSignatureNHTM"] }),
      "gnt_ok.xml"
    )
    expect(okRes.meta.gntStatus).toBe("THANH_CONG")
    expect(okRes.proposedName).toBe("2026-04-10_GNT_GTGT_5tr.xml")

    // 2. Không thành công (có mã lỗi / mô tả lỗi từ ngân hàng)
    const failRes = parseGntXml(
      makeGntDoc({
        NGAY_LAP: "10/04/2026",
        TONG_TIEN: "8000000",
        MA_LOI: "99",
        MOTA_LOI: "Tài khoản không đủ số dư",
      }),
      "gnt_fail.xml"
    )
    expect(failRes.meta.gntStatus).toBe("KHONG_THANH_CONG")
    expect(failRes.meta.gntStatusNote).toContain("không đủ số dư")
    expect(failRes.proposedName).toBe("2026-04-10_GNT_GTGT_8tr_KhongThanhCong.xml")

    // 3. Không thành công qua thẻ TRANG_THAI
    const failByStatus = detectGntStatus(
      makeGntDoc({ TRANG_THAI: "Nộp thuế không thành công - Ngân hàng từ chối" })
    )
    expect(failByStatus.gntStatus).toBe("KHONG_THANH_CONG")

    // 4. Chưa xác nhận (chưa có NHTM, không có lỗi)
    const pendingRes = parseGntXml(makeGntDoc({ NGAY_LAP: "10/04/2026", TONG_TIEN: "3000000" }), "gnt_pending.xml")
    expect(pendingRes.meta.gntStatus).toBe("CHUA_XAC_NHAN")

    // 5. buildGntSummaryWorkbookBuffer chỉ cộng tổng tiền GNT Thành công
    const sumRes = await buildGntSummaryWorkbookBuffer([
      {
        id: "ok",
        relPath: "ok.xml",
        oldName: "ok.xml",
        newName: okRes.proposedName,
        category: "GNT",
        status: "DOI_TEN",
        note: "",
        summary: okRes.summary,
        meta: okRes.meta,
        checked: true,
        rawXml: "",
      },
      {
        id: "fail",
        relPath: "fail.xml",
        oldName: "fail.xml",
        newName: failRes.proposedName,
        category: "GNT",
        status: "DOI_TEN",
        note: failRes.meta.gntStatusNote,
        summary: failRes.summary,
        meta: failRes.meta,
        checked: false,
        rawXml: "",
      },
    ])
    expect(sumRes.gntCount).toBe(2)
    expect(sumRes.totalAmount).toBe(5_000_000)
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(sumRes.buffer)
    const wsDet = wb.getWorksheet("Chi tiết GNT")!
    const statuses = [wsDet.getCell("M2").value, wsDet.getCell("M3").value].sort()
    expect(statuses).toEqual(["Không thành công", "Thành công"])
    // Kiểm tra cột Ngày nộp xuất chuẩn Date với numFmt dd/mm/yyyy và summary hiển thị DD/MM/YYYY
    expect(okRes.summary).toContain("10/04/2026")
    expect(wsDet.getCell("C2").numFmt).toBe("dd/mm/yyyy")
  })

  it("formatDateVN chuyển YYYY-MM-DD sang DD/MM/YYYY và mergeTaxRecords thêm tiếp + chống trùng", async () => {
    expect(formatDateVN("2026-10-25")).toBe("25/10/2026")
    expect(formatDateVN("05/04/2026")).toBe("05/04/2026")

    const mkRec = (id: string, oldName: string, newName: string, rawXml: string): TaxRecord => ({
      id,
      relPath: oldName,
      oldName,
      newName,
      category: "TK",
      status: "DOI_TEN",
      note: "",
      summary: "2026 Q4 | 01-GTGT | ChinhThuc",
      meta: {},
      checked: true,
      rawXml,
      companionPdfs: [],
    })

    const existing = [mkRec("1", "a.xml", "2026_Q4_01-GTGT.xml", "<xml>1</xml>")]
    const incoming = [
      mkRec("2", "a_dup.xml", "2026_Q4_01-GTGT.xml", "<xml>1</xml>"), // trùng nội dung XML
      mkRec("3", "b.xml", "2026_Q4_01-GTGT.xml", "<xml>2</xml>"), // mới nhưng trùng tên đầu ra
    ]
    const res = await mergeTaxRecords(existing, incoming)
    expect(res.addedCount).toBe(1)
    expect(res.skippedDupCount).toBe(1)
    expect(res.merged).toHaveLength(2)
    expect(res.merged[0].newName).not.toBe(res.merged[1].newName)
  })
})
