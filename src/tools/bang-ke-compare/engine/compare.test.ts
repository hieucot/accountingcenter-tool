import ExcelJS from "exceljs"
import { describe, expect, it } from "vitest"
import * as XLSX from "xlsx"

import { compareSide } from "./compare"
import { buildCompareWorkbookBuffer } from "./export-compare"
import { formatDateVN, normalizeDateIso, normalizeTaxRate, parseWorkbookForCompare } from "./parse"
import type { CompareLineItem } from "./types"

function makeItem(overrides: Partial<CompareLineItem>): CompareLineItem {
  return {
    rowNum: 2,
    kyHieu: "1C26TAA",
    soHD: "0000001",
    ngay: "2026-10-15",
    tenKH: "Công ty A",
    mst: "0312345678",
    tenHang: "Hàng hóa A",
    dvt: "Cái",
    sl: 1,
    donGia: 1_000_000,
    thanhTien: 1_000_000,
    thueSuat: "10%",
    tienThue: 100_000,
    tongTT: 1_100_000,
    ghiChu: "",
    ...overrides,
  }
}

describe("bang-ke-compare parse", () => {
  it("normalizes dates and tax rates properly", () => {
    expect(normalizeDateIso("15/10/2026")).toBe("2026-10-15")
    expect(normalizeDateIso("2026-10-15")).toBe("2026-10-15")
    expect(formatDateVN("2026-10-15")).toBe("15/10/2026")
    expect(normalizeTaxRate(0.08)).toBe("8%")
    expect(normalizeTaxRate(0.1)).toBe("10%")
    expect(normalizeTaxRate("KCT")).toBe("KCT")
    expect(normalizeTaxRate("Không chịu thuế")).toBe("KCT")
  })

  it("parses combined user workbook with BAN RA (with Ký hiệu) and MUA VAO (no Ký hiệu) and skips totals/footer", () => {
    const wb = XLSX.utils.book_new()

    // BAN RA: header at row 8 (index 7), data rows 9-11, blank row 12, Tổng cộng row 13
    const banRaAoa: unknown[][] = [
      ["CÔNG TY ABC"],
      ["BẢNG KÊ BÁN RA QUÝ 4/2026"],
      [],
      [],
      [],
      [],
      [],
      [
        "STT",
        "Ký hiệu hóa đơn ",
        "Số hóa đơn",
        "Ngày hóa đơn",
        "Tên khách hàng",
        "Mã số thuế",
        "Tên hàng",
        "Đơn vị tính",
        "Số lượng",
        "Đơn giá",
        "Thành tiền",
        "Thuế suất",
        "Tiền thuế GTGT",
        "Tổng tiền thanh toán",
        "Ghi chú",
      ],
      [1, "1C26TAA", "0000012", "15/10/2026", "Công ty A", "0312345678", "SP 1", "Cái", 2, 500000, 1000000, 0.08, 80000, 1080000, ""],
      [1, "1C26TAA", "0000012", "15/10/2026", "Công ty A", "0312345678", "SP 2", "Cái", 1, 500000, 500000, 0.08, 40000, 540000, ""],
      [2, "1C26TAA", "13", "20/10/2026", "Khách lẻ", "", "SP 3", "Cái", 1, 200000, 200000, 0.1, 20000, 220000, ""],
      [],
      ["Tổng cộng", "", "", "", "", "", "", "", "", "", 1700000, "", 140000, 1840000, ""],
    ]
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(banRaAoa), "BAN RA")

    // MUA VAO: header at row 8 WITHOUT Ký hiệu, includes zero-value description row, Tổng cộng, and footer table
    const muaVaoAoa: unknown[][] = [
      ["CÔNG TY ABC"],
      ["BẢNG KÊ MUA VÀO QUÝ 4/2026"],
      [],
      [],
      [],
      [],
      [],
      [
        "STT",
        "Số hóa đơn",
        "Ngày hóa đơn",
        "Tên khách hàng",
        "Mã số thuế",
        "Tên hàng",
        "Đơn vị tính",
        "Số lượng",
        "Đơn giá",
        "Thành tiền",
        "Thuế suất",
        "Tiền thuế GTGT",
        "Tổng tiền thanh toán",
        "Ghi chú",
      ],
      [1, "677", "05/11/2026", "NCC Xe", "0100123456", "Xe tải", "Chiếc", 1, 500000000, 500000000, 0.1, 50000000, 550000000, ""],
      [1, "677", "05/11/2026", "NCC Xe", "0100123456", "Số khung: XYZ", "", 0, 0, 0, "", 0, 0, ""],
      [2, "88", "08/11/2026", "NCC KCT", "0100999888", "Dịch vụ KCT", "Lần", 1, 3000000, 3000000, "KCT", 0, 3000000, ""],
      [],
      ["Tổng cộng", "", "", "", "", "", "", "", "", 503000000, "", 50000000, 553000000, ""],
      [],
      ["STT", "Người kê", "Nội dung", "Ngày kê"],
      [1, "Nguyễn A", "Kê quý 4", "20/01/2027"],
    ]
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(muaVaoAoa), "MUA VAO")

    const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer
    const parsed = parseWorkbookForCompare(buf, "BANG KE QUY 4 2026.xlsx")

    expect(parsed.salesSheetName).toBe("BAN RA")
    expect(parsed.purchaseSheetName).toBe("MUA VAO")

    const sales = parsed.sheets["BAN RA"]
    expect(sales.headerRow).toBe(8)
    expect(sales.hasKyHieu).toBe(true)
    expect(sales.items).toHaveLength(3)
    expect(sales.items[0].thueSuat).toBe("8%")
    expect(sales.items[0].ngay).toBe("2026-10-15")

    const purchase = parsed.sheets["MUA VAO"]
    expect(purchase.headerRow).toBe(8)
    expect(purchase.hasKyHieu).toBe(false)
    expect(purchase.items).toHaveLength(3)
    expect(purchase.items[2].thueSuat).toBe("KCT")
  })
})

describe("bang-ke-compare engine", () => {
  it("compares sales by Ký hiệu + Số HĐ across all 5 statuses", () => {
    const userItems: CompareLineItem[] = [
      // MATCH (multi-line, leading zeros vs stripped)
      makeItem({ kyHieu: "1C26TAA", soHD: "0000012", thanhTien: 1_000_000, tienThue: 80_000, tongTT: 1_080_000, thueSuat: "8%" }),
      makeItem({ kyHieu: "1C26TAA", soHD: "0000012", thanhTien: 500_000, tienThue: 40_000, tongTT: 540_000, thueSuat: "8%" }),
      // DIFF_AMOUNT
      makeItem({ kyHieu: "1C26TAA", soHD: "13", thanhTien: 2_000_000, tienThue: 200_000, tongTT: 2_200_000 }),
      // DIFF_META (date differs)
      makeItem({ kyHieu: "1C26TAA", soHD: "14", ngay: "2026-10-20", thanhTien: 1_000_000, tienThue: 100_000, tongTT: 1_100_000 }),
      // ONLY_USER
      makeItem({ kyHieu: "1C26TAA", soHD: "15", thanhTien: 500_000, tienThue: 50_000, tongTT: 550_000 }),
    ]

    const toolItems: CompareLineItem[] = [
      makeItem({ kyHieu: "1C26TAA", soHD: "12", thanhTien: 1_500_000, tienThue: 120_000, tongTT: 1_620_000, thueSuat: "8%" }),
      makeItem({ kyHieu: "1C26TAA", soHD: "13", thanhTien: 1_900_000, tienThue: 190_000, tongTT: 2_090_000 }),
      makeItem({ kyHieu: "1C26TAA", soHD: "14", ngay: "2026-10-21", thanhTien: 1_000_000, tienThue: 100_000, tongTT: 1_100_000 }),
      // ONLY_TOOL
      makeItem({ kyHieu: "1C26TAA", soHD: "16", thanhTien: 300_000, tienThue: 30_000, tongTT: 330_000 }),
    ]

    const res = compareSide("sales", userItems, toolItems)
    expect(res.matchMode).toBe("KY_HIEU_SO_HD")
    expect(res.matchCount).toBe(1)
    expect(res.diffAmountCount).toBe(1)
    expect(res.diffMetaCount).toBe(1)
    expect(res.onlyUserCount).toBe(1)
    expect(res.onlyToolCount).toBe(1)

    const diffRow = res.rows.find((r) => r.status === "DIFF_AMOUNT")
    expect(diffRow?.diffTT).toBe(100_000)
    expect(diffRow?.diffTax).toBe(10_000)
    expect(diffRow?.diffPay).toBe(110_000)

    const metaRow = res.rows.find((r) => r.status === "DIFF_META")
    expect(metaRow?.warnings.some((w) => w.includes("Lệch ngày HĐ (20/10/2026 vs 21/10/2026)"))).toBe(true)
  })

  it("falls back to MST + Số HĐ when user side lacks Ký hiệu, and pass-2 Số HĐ + Ngày when MST is missing", () => {
    const userItems: CompareLineItem[] = [
      // No Ký hiệu, includes zero-value description row with blank tax rate
      makeItem({ kyHieu: "", soHD: "677", mst: "0100123456", ngay: "2026-11-05", thanhTien: 500_000_000, tienThue: 50_000_000, tongTT: 550_000_000, thueSuat: "10%" }),
      makeItem({ kyHieu: "", soHD: "677", mst: "0100123456", ngay: "2026-11-05", thanhTien: 0, tienThue: 0, tongTT: 0, thueSuat: "" }),
      // Missing MST on user side -> pass 2 fallback by Số HĐ + Ngày
      makeItem({ kyHieu: "", soHD: "99", mst: "", ngay: "2026-11-10", thanhTien: 2_000_000, tienThue: 200_000, tongTT: 2_200_000, thueSuat: "10%" }),
    ]

    const toolItems: CompareLineItem[] = [
      makeItem({ kyHieu: "1C26TXX", soHD: "0000677", mst: "0100123456", ngay: "2026-11-05", thanhTien: 500_000_000, tienThue: 50_000_000, tongTT: 550_000_000, thueSuat: "10%" }),
      makeItem({ kyHieu: "1C26TYY", soHD: "0000099", mst: "0300999888", ngay: "2026-11-10", thanhTien: 2_000_000, tienThue: 200_000, tongTT: 2_200_000, thueSuat: "10%" }),
    ]

    const res = compareSide("purchase", userItems, toolItems)
    expect(res.matchMode).toBe("MST_SO_HD")
    expect(res.matchCount).toBe(1)
    expect(res.diffMetaCount).toBe(1)
    expect(res.onlyUserCount).toBe(0)
    expect(res.onlyToolCount).toBe(0)

    const fallbackRow = res.rows.find((r) => r.status === "DIFF_META")
    expect(fallbackRow?.warnings.some((w) => w.includes("Số HĐ + Ngày"))).toBe(true)
  })

  it("exports comparison report workbook with summary and detail sheets", async () => {
    const sales = compareSide(
      "sales",
      [makeItem({ soHD: "1", thanhTien: 1_000_000, tienThue: 100_000, tongTT: 1_100_000 })],
      [makeItem({ soHD: "1", thanhTien: 1_000_000, tienThue: 100_000, tongTT: 1_100_000 })]
    )
    const purchase = compareSide(
      "purchase",
      [makeItem({ kyHieu: "", soHD: "5", thanhTien: 2_000_000, tienThue: 200_000, tongTT: 2_200_000 })],
      [makeItem({ kyHieu: "1K26TAA", soHD: "5", thanhTien: 1_500_000, tienThue: 150_000, tongTT: 1_650_000 })]
    )

    const buf = await buildCompareWorkbookBuffer({
      sales,
      purchase,
      userFileName: "BANG_KE_Q4.xlsx",
      toolLabel: "Case Q4",
    })

    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(buf)
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Tổng hợp", "So sánh Bán ra", "So sánh Mua vào"])

    const wsSum = wb.getWorksheet("Tổng hợp")!
    // Row 6 = Bán ra, Row 7 = Mua vào
    expect(wsSum.getRow(6).getCell(1).value).toBe("Bán ra")
    expect(wsSum.getRow(6).getCell(5).value).toBe(1) // matchCount
    expect(wsSum.getRow(7).getCell(1).value).toBe("Mua vào")
    expect(wsSum.getRow(7).getCell(6).value).toBe(1) // diffAmountCount
    expect(wsSum.getRow(7).getCell(12).value).toBe(500_000) // diffTT
  })
})
