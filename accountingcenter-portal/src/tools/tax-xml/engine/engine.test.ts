import JSZip from "jszip"
import { describe, expect, it } from "vitest"

import { buildTongHopWorkbookBuffer } from "./export-tong-hop"
import {
  extractItaxEntriesFromZip,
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
    expect(detectYearAndPeriod("T", "04/2026", "", "")).toEqual({ year: "2026", period: "T04" })
    expect(detectYearAndPeriod("N", "2025", "", "")).toEqual({ year: "2025", period: "CaNam" })
    expect(parsePeriodFromText("Kỳ tính thuế: Quý 4 năm 2025")).toEqual({ year: "2025", period: "Q4" })
  })

  it("detectNotificationType & parseSubmitStatusFromText", () => {
    expect(detectNotificationType("V/v Chấp nhận hồ sơ khai thuế điện tử")).toBe("TB_ChapNhan")
    expect(detectNotificationType("Thông báo tiếp nhận hồ sơ")).toBe("TB_TiepNhan")
    expect(parseSubmitStatusFromText("", "B", 2)).toBe("BS_L2")
    expect(parseSubmitStatusFromText("", "C", 0)).toBe("ChinhThuc")
  })

  it("buildTongHopWorkbookBuffer xuất workbook 4 sheet hợp lệ", async () => {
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
})
