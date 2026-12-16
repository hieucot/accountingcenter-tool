import fs from "node:fs"
import path from "node:path"
import ExcelJS from "exceljs"
import JSZip from "jszip"
import { describe, expect, it } from "vitest"

import { buildTongHopWorkbookBuffer, buildTongHopXlsmBuffer } from "./export-tong-hop"
import {
  extractItaxEntriesFromZip,
  hasValidXsltTemplates,
  isBuiltinCacheStale,
  normalizeItaxEntries,
} from "./itax-xslt"
import {
  detectFormCode,
  detectGntTaxLabel,
  detectNotificationType,
  detectYearAndPeriod,
  hasDigitalSignature,
  parsePeriodFromText,
  parseSubmitStatusFromText,
} from "./parser"
import { formatShortAmount, numberToVietnameseWords } from "./utils"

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

  it("buildTongHopXlsmBuffer giữ nguyên vbaProject.bin và ghi đủ Data + Thong_Tin_DN", async () => {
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

    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(res.buffer)
    expect(wb.getWorksheet("Thong_Tin_DN")!.getCell("C6").value).toBe("Công ty Test XLSM")
    expect(wb.getWorksheet("Thong_Tin_DN")!.getCell("C7").value).toBe("0100999888")
    expect(wb.getWorksheet("Data")!.getCell("A8").value).toBe(2026)
    expect(wb.getWorksheet("Data")!.getCell("B8").value).toBe("Q1")
    expect(wb.getWorksheet("Data")!.getCell("O8").value).toBe(80000)

    const wsTh = wb.getWorksheet("TH")!
    expect(wsTh.getCell("A8").value).toBe(2026)
    expect(wsTh.getCell("B8").value).toBe(80000)
    expect(wsTh.getCell("C8").value).toBe(8000)
    expect(wsTh.getCell("D8").value).toBe(50000)
    expect(wsTh.getCell("E8").value).toBe(5000)
    expect(wsTh.getCell("F8").value).toBe(3000)

    const wsCt = wb.getWorksheet("CT")!
    expect(wsCt.getCell("B6").value).toBe(2026)
    expect(wsCt.getCell("A10").value).toBe("Q1/2026")
    expect(wsCt.getCell("B10").value).toBe(80000)
    expect(wsCt.getCell("F10").value).toBe(3000)
  })
})
