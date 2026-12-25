import { describe, expect, it } from "vitest"
import * as XLSX from "xlsx"

import { buildLedgerFile, expandSheetMerges, suggestCustomer } from "./detect"
import { VAT_PURCH_SCHEMA, VAT_SALES_SCHEMA, SALES_HKD_SCHEMA } from "./schemas"
import { processVatLedger } from "./vat-ledger"
import { DEFAULT_HKD_CONFIG, EMPTY_MASP, processHkdSales } from "./hkd-sales"
import { newBangKe } from "../state"
import type { Cell } from "./types"

const VAT_HDR = [
  "Ký hiệu hóa đơn", "Số hóa đơn", "Ngày lập hóa đơn", "Tên người bán", "MST người bán", "Tên hàng hóa, dịch vụ",
  "Thuế suất", "Thành tiền chưa thuế", "Tiền thuế", "Tổng tiền chưa thuế", "Tổng tiền thuế", "Tổng tiền thanh toán",
  "Trạng thái hóa đơn", "Số hóa đơn bị thay thế",
]
const d = (day: number, month: number, year = 2026) =>
  Math.round(Date.UTC(year, month - 1, day) / 86400000) + 25569

function vat(rows: Cell[][]) {
  return buildLedgerFile("t.xlsx", [VAT_HDR, ...rows], VAT_PURCH_SCHEMA)
}
const period = { type: "quarter" as const, num: 4, year: 2026 }

describe("vat ledger", () => {
  it("khớp header với hóa đơn thường", () => {
    const f = vat([
      ["C26T", 1, d(5, 10), "A", "0100", "Hàng 1", "8%", 1000, 80, 1500, 120, 1620, "Hóa đơn gốc", null],
      ["C26T", 1, d(5, 10), "A", "0100", "Hàng 2", "8%", 500, 40, null, null, null, "Hóa đơn gốc", null],
    ])
    const r = processVatLedger(f, { isCompany: true, direction: "purchase", period })
    expect(r.sums.outTH).toBe(1500)
    expect(r.sums.outTax).toBe(120)
    expect(r.counts.mismatch).toBe(0)
  })

  it("bù làm tròn thuế ≤ 5đ và ghi vào adjustments", () => {
    const f = vat([
      ["C26T", 2, d(5, 10), "A", "0100", "Hàng 1", "8%", 1001, 80, 1001, 82, 1083, "Hóa đơn gốc", null],
    ])
    const r = processVatLedger(f, { isCompany: true, direction: "purchase", period })
    expect(r.sums.outTax).toBe(82)
    expect(r.adjustments.map((a) => a.type)).toContain("Bù làm tròn thuế")
    expect(r.counts.mismatch).toBe(0)
  })

  it("làm tròn thành tiền và bù làm tròn khớp header (bao gồm lệch -6đ trên HĐ nhiều dòng)", () => {
    const f = vat([
      ["C26T", 21, d(5, 10), "A", "0100", "Hàng 1", "8%", 1000.4, 80, 1502, 120, 1622, "Hóa đơn gốc", null],
      ["C26T", 21, d(5, 10), "A", "0100", "Hàng 2", "8%", 500.4, 40, null, null, null, "Hóa đơn gốc", null],
    ])
    const r = processVatLedger(f, { isCompany: true, direction: "purchase", period })
    expect(r.sums.outTH).toBe(1502)
    expect(r.detailRows.map((x) => x.tt)).toEqual([1002, 500])
    expect(r.adjustments.map((a) => a.type)).toContain("Bù làm tròn tiền hàng")
    expect(r.counts.mismatch).toBe(0)

    // Mô phỏng đúng mẫu HĐ C25THL/10 (24 dòng: tổng dòng = 22.392.599, tổng header = 22.392.593 -> lệch -6đ)
    const sampleLines: [number, number][] = [
      [1361111, 108889], [518519, 41482], [666667, 53333], [1018519, 81482],
      [79630, 6370], [2074074, 165926], [305556, 24444], [194444, 15556],
      [5534727, 442778], [81019, 6482], [176389, 14111], [237037, 18963],
      [1293981, 103518], [2555556, 204444], [139352, 11148], [59259, 4741],
      [899537, 71963], [950000, 76000], [1775000, 142000], [74074, 5926],
      [1342593, 107407], [203704, 16296], [259259, 20741], [592592, 47407],
    ]
    const fSample = buildLedgerFile(
      "sample.xlsx",
      [
        VAT_HDR,
        ...sampleLines.map(([tt, tax], idx) => [
          "C25THL", 10, d(30, 10), "PHÚ TÀI LỘC", "3604000618", `Hàng ${idx + 1}`, "8%",
          tt, tax, idx === 0 ? 22392593 : null, idx === 0 ? 1791407 : null, idx === 0 ? 24184000 : null,
          "Hóa đơn mới", null,
        ]),
      ],
      VAT_PURCH_SCHEMA
    )
    const rSample = processVatLedger(fSample, { isCompany: true, direction: "purchase", period })
    expect(rSample.sums.outTH).toBe(22392593)
    expect(rSample.sums.outTax).toBe(1791407)
    expect(rSample.counts.mismatch).toBe(0)
    expect(rSample.adjustments).toHaveLength(1)
    expect(rSample.adjustments[0].amount).toBe(-6)
    expect(rSample.findings.some((x) => x.kind === "round-adjust" && x.severity === "warn")).toBe(true)

    // Bù làm tròn tiền hàng đến 50.000đ kèm cảnh báo; vượt 50.000đ thì không tự bù và báo mismatch
    const f45k = vat([
      ["C26T", 22, d(5, 10), "A", "0100", "Hàng A", "8%", 1000000, 80000, 1045000, 80000, 1125000, "Hóa đơn gốc", null],
    ])
    const r45k = processVatLedger(f45k, { isCompany: true, direction: "purchase", period })
    expect(r45k.sums.outTH).toBe(1045000)
    expect(r45k.counts.mismatch).toBe(0)
    expect(r45k.findings.some((x) => x.kind === "round-adjust" && x.severity === "warn")).toBe(true)

    const f60k = vat([
      ["C26T", 23, d(5, 10), "A", "0100", "Hàng A", "8%", 1000000, 80000, 1060000, 80000, 1140000, "Hóa đơn gốc", null],
    ])
    const r60k = processVatLedger(f60k, { isCompany: true, direction: "purchase", period })
    expect(r60k.sums.outTH).toBe(1000000)
    expect(r60k.counts.mismatch).toBe(1)
    expect(r60k.findings.some((x) => x.kind === "mismatch")).toBe(true)
  })

  it("HĐ có phí khác DSLPhi (OtherCharges = 20.000đ, mẫu C26TBT/4441): không bù trừ nhầm vào tiền hàng", () => {
    const f = vat([
      ["C26TBT", 4441, d(28, 10), "CƠ SỞ ĐĂNG KIỂM 72-05D", "3502418741-001", "Phí đăng kiểm ô tô tải đến 2T", "8%", 395454, 31636, 395454, 31636, 447090, "Hóa đơn mới", null],
      ["C26TBT", 4441, d(28, 10), "CƠ SỞ ĐĂNG KIỂM 72-05D", "3502418741-001", "OtherCharges", "KCT", 20000, 0, 395454, 31636, 447090, "Hóa đơn mới", null],
      ["C26TBT", 4441, d(28, 10), "CƠ SỞ ĐĂNG KIỂM 72-05D", "3502418741-001", "OtherTaxes", "KCT", 0, 0, 395454, 31636, 447090, "Hóa đơn mới", null],
    ])
    const r = processVatLedger(f, { isCompany: true, direction: "purchase", period })
    expect(r.detailRows[0].tt).toBe(395454)
    expect(r.detailRows[0].tax).toBe(31636)
    expect(r.detailRows[0].ghiChu).toBe("")
    expect(r.detailRows[1].tt).toBe(20000)
    expect(r.sums.outTH).toBe(415454)
    expect(r.sums.outTax).toBe(31636)
    expect(r.sums.outTH + r.sums.outTax).toBe(447090)
    expect(r.adjustments).toHaveLength(0)
    expect(r.counts.mismatch).toBe(0)
    expect(r.findings).toHaveLength(0)
  })

  it("CKTM dương được đổi dấu âm", () => {
    const f = vat([
      ["C26T", 3, d(5, 10), "A", "0100", "Hàng", "10%", 1000, 100, 900, 90, 990, "Hóa đơn gốc", null],
      ["C26T", 3, d(5, 10), "A", "0100", "Chiết khấu thương mại", "10%", 100, 10, null, null, null, "Hóa đơn gốc", null],
    ])
    const r = processVatLedger(f, { isCompany: true, direction: "purchase", period })
    expect(r.sums.outTH).toBe(900)
    expect(r.sums.outTax).toBe(90)
    expect(r.adjustments.some((a) => a.type === "Đổi dấu CKTM")).toBe(true)
  })

  it("HĐ CKTM độc lập (mẫu 104494): luôn đổi dấu âm dòng CKTM, giữ nguyên dòng ghi chú", () => {
    const hdr = [...VAT_HDR, "TÍNH CHẤT"]
    // Trường hợp 1: dòng CKTM dương khớp header dương
    const fPos = buildLedgerFile("104494-pos.xlsx", [
      hdr,
      ["C26TAA", 104494, d(8, 12), "FICO-YTL", "3901291046", "Chiết khấu thương mại", "8%", 11250000, 900000, 11250000, 900000, 12150000, "Hóa đơn mới", null, "Chiết khấu thương mại"],
      ["C26TAA", 104494, d(8, 12), "FICO-YTL", "3901291046", "Theo BBQT số 2611062 ngày 08/12/2026 - Xi măng Fico PCB40 bao", "8%", 0, 0, 11250000, 900000, 12150000, "Hóa đơn mới", null, "Ghi chú, diễn giải"],
    ], VAT_PURCH_SCHEMA)
    const rPos = processVatLedger(fPos, { isCompany: true, direction: "purchase", period })
    expect(rPos.detailRows[0].tt).toBe(-11250000)
    expect(rPos.detailRows[0].tax).toBe(-900000)
    expect(rPos.detailRows[1].tt).toBe(0)
    expect(rPos.detailRows[1].tax).toBe(0)
    expect(rPos.adjustments.some((a) => a.type === "Đổi dấu CKTM")).toBe(true)

    // Trường hợp 2: file nguồn đã âm CKTM, dòng ghi chú có thuế 1.800.000 -> giữ nguyên không đụng
    const fRaw = buildLedgerFile("104494-raw.xlsx", [
      hdr,
      ["C26TAA", 104494, d(8, 12), "FICO-YTL", "3901291046", "Chiết khấu thương mại", "8%", -11250000, -900000, 11250000, 900000, 12150000, "Hóa đơn mới", null, "Chiết khấu thương mại"],
      ["C26TAA", 104494, d(8, 12), "FICO-YTL", "3901291046", "Theo BBQT số 2611062 ngày 08/12/2026 - Xi măng Fico PCB40 bao", "8%", 0, 1800000, 11250000, 900000, 12150000, "Hóa đơn mới", null, "Ghi chú, diễn giải"],
    ], VAT_PURCH_SCHEMA)
    const rRaw = processVatLedger(fRaw, { isCompany: true, direction: "purchase", period })
    expect(rRaw.detailRows[0].tt).toBe(-11250000)
    expect(rRaw.detailRows[0].tax).toBe(-900000)
    expect(rRaw.detailRows[1].tt).toBe(0)
    expect(rRaw.detailRows[1].tax).toBe(1800000)
    expect(rRaw.adjustments).toHaveLength(0)
    expect(rRaw.findings.some((x) => x.severity === "warn" && x.title.includes("Dòng ghi chú"))).toBe(true)
  })

  it("HĐ bị thay thế cùng kỳ -> 0đ; HĐ thay thế khác kỳ -> sheet kỳ gốc", () => {
    const f = vat([
      ["C26T", 10, d(5, 10), "A", "0100", "Hàng", "8%", 1000, 80, 1000, 80, 1080, "Hóa đơn bị thay thế", null],
      ["C26T", 11, d(6, 10), "A", "0100", "Hàng", "8%", 1000, 80, 1000, 80, 1080, "Hóa đơn thay thế", "10"],
      ["C26T", 20, d(20, 11), "A", "0100", "Hàng", "8%", 700, 56, 700, 56, 756, "Hóa đơn thay thế", "5"],
      ["C26T", 5, d(15, 7), "A", "0100", "Hàng", "8%", 700, 56, 700, 56, 756, "Hóa đơn bị thay thế", null],
    ])
    const r = processVatLedger(f, { isCompany: true, direction: "purchase", period })
    // HĐ 10 bị thay thế bởi 11 (cùng kỳ) -> 0đ; HĐ 11 giữ số; HĐ 20 thay thế HĐ 5 (tháng 7) -> khác kỳ -> kỳ gốc;
    // HĐ 5 (bị thay thế, ngày 15/07 ngoài kỳ, thay thế bởi HĐ 20 tháng 11 -> cùng kỳ hiện tại) -> 0đ
    expect(r.sums.outTH).toBe(1000)
    expect(r.sums.origTH).toBe(700)
    expect(r.counts.outOfPeriod).toBe(1)
  })

  it("Bán ra: HĐ thay thế khác kỳ vẫn ghi nhận số HĐ ở kỳ hiện tại với 0đ và ghi chú trạng thái", () => {
    const salesHdr = [
      "Ký hiệu hóa đơn", "Số hóa đơn", "Ngày lập hóa đơn", "Tên khách hàng", "MST khách hàng", "Tên hàng hóa, dịch vụ",
      "Thuế suất", "Thành tiền chưa thuế", "Tiền thuế", "Tổng tiền chưa thuế", "Tổng tiền thuế", "Tổng tiền thanh toán",
      "Trạng thái hóa đơn", "Số hóa đơn bị thay thế", "Ngày hóa đơn bị thay thế",
    ]
    const f = buildLedgerFile(
      "banra.xlsx",
      [
        salesHdr,
        ["1C26TAA", 101, d(10, 10), "KH A", "0312345678", "SP 1", "8%", 1000, 80, 1000, 80, 1080, "Hóa đơn gốc", null, null],
        ["1C26TAA", 102, d(15, 11), "KH B", "0319998888", "SP 2", "10%", 5000, 500, 5000, 500, 5500, "Hóa đơn thay thế", "15", d(20, 8)],
      ],
      VAT_SALES_SCHEMA
    )
    const r = processVatLedger(f, { isCompany: true, direction: "sales", period })
    // Kỳ hiện tại giữ số tiền HĐ 101 (1000đ) và vẫn ghi nhận số HĐ 102 với 0đ + ghi chú trạng thái
    expect(r.sums.outTH).toBe(1000)
    expect(r.sums.outTax).toBe(80)
    expect(r.sums.origTH).toBe(5000)
    expect(r.sums.origTax).toBe(500)
    expect(r.counts.mismatch).toBe(0)

    const curRow102 = r.detailRows.find((x) => x.soHD === 102)
    expect(curRow102).toBeDefined()
    expect(curRow102!.tt).toBe(0)
    expect(curRow102!.tax).toBe(0)
    expect(curRow102!.ghiChu).toContain("Hóa đơn thay thế khác kỳ")
    expect(curRow102!.ghiChu).toContain("không kê số tiền kỳ này")

    const origRow102 = r.origPeriodRows.find((x) => x.soHD === 102)
    expect(origRow102).toBeDefined()
    expect(origRow102!.tt).toBe(5000)
    expect(origRow102!.tax).toBe(500)
  })

  it("không rõ kỳ -> finding cần quyết định, override chuyển HĐ về kỳ gốc", () => {
    const f = vat([
      ["C26T", 30, d(5, 10), "A", "0100", "Hàng", "8%", 1000, 80, 1000, 80, 1080, "Hóa đơn bị thay thế", null],
    ])
    const a = processVatLedger(f, { isCompany: true, direction: "purchase", period })
    const fnd = a.findings.find((x) => x.kind === "replace-period")!
    expect(fnd.relation).toBe("unknown")
    expect(fnd.needsDecision).toBe(true)
    expect(a.sums.outTH).toBe(0)

    const b = processVatLedger(f, {
      isCompany: true, direction: "purchase", period,
      overrides: { [fnd.invKey!]: { relation: "diff", targetPeriodLabel: "Quý 3/2026" } },
    })
    expect(b.sums.outTH).toBe(1000)
    expect(b.findings.find((x) => x.kind === "replace-period")!.needsDecision).toBe(false)
  })

  it("cảnh báo khi thuế ≠ thuế suất × tiền hàng", () => {
    const f = vat([
      ["C26T", 40, d(5, 10), "A", "0100", "Hàng", "10%", 1000, 80, 1000, 80, 1080, "Hóa đơn gốc", null],
    ])
    const r = processVatLedger(f, { isCompany: true, direction: "purchase", period })
    expect(r.findings.some((x) => x.kind === "tax-rate")).toBe(true)
  })

  it("schema bán ra công ty nhận diện cột", () => {
    const f = buildLedgerFile("x.xlsx", [["Ký hiệu hóa đơn", "Số hóa đơn", "Ngày lập hóa đơn", "Tên khách hàng", "Thành tiền chưa thuế"]], VAT_SALES_SCHEMA)
    expect(f.mapping.kyHieu).toBe(0)
    expect(f.mapping.tenDoiTac).toBe(3)
    expect(f.mapping.tienHang).toBe(4)
  })

  it("bung merge dọc theo hóa đơn, nhận diện 'NGÀY LẬP' và bỏ qua dòng TỔNG CỘNG", () => {
    const ws = XLSX.utils.aoa_to_sheet([
      ["BẢNG KÊ HÓA ĐƠN CHI TIẾT"],
      [],
      ["STT", "KÝ HIỆU HÓA ĐƠN", "SỐ HÓA ĐƠN", "NGÀY LẬP", "MST NGƯỜI BÁN", "TÊN NGƯỜI BÁN", "TỔNG TIỀN CHƯA THUẾ", "TỔNG TIỀN THUẾ", "TỔNG TIỀN THANH TOÁN", "TRẠNG THÁI HÓA ĐƠN", "TÊN HÀNG HÓA, DỊCH VỤ", "THUẾ SUẤT", "THÀNH TIỀN", "TIỀN THUẾ"],
      [1, "K26TAA", "709584", d(5, 10), "3700303206", "DKSH", 1500, 120, 1620, "Hóa đơn mới", "Hàng A", "8%", 1000, 80],
      [null, null, null, null, null, null, null, null, null, null, "Hàng B", "8%", 500, 40],
      ["TỔNG CỘNG", null, null, null, null, null, null, null, null, null, null, null, null, null],
    ])
    ws["!merges"] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 13 } },
      ...Array.from({ length: 10 }, (_, c) => ({ s: { r: 3, c }, e: { r: 4, c } })),
    ]
    const raw = expandSheetMerges(ws, XLSX.utils.sheet_to_json(ws, { header: 1, defval: null }))
    const f = buildLedgerFile("muavao.xlsx", raw, VAT_PURCH_SCHEMA)
    expect(f.headerRowIdx).toBe(2)
    expect(f.mapping.ngay).toBe(3)
    const r = processVatLedger(f, { isCompany: true, direction: "purchase", period })
    expect(r.reconRows.length).toBe(1)
    expect(r.detailRows.length).toBe(2)
    expect(r.sums.outTH).toBe(1500)
    expect(r.sums.outTax).toBe(120)
    expect(r.counts.mismatch).toBe(0)
  })
})

describe("hkd sales", () => {
  const hdr = ["Ký hiệu", "Mã hóa đơn", "Số hóa đơn", "Ngày hóa đơn", "Tính chất hóa đơn", "Trạng thái gửi CQT", "Mã số thuế", "Tên khách hàng", "Mã hàng", "Tên hàng", "Đơn vị tính", "Số lượng", "Đơn giá", "Thành tiền"]
  const f = buildLedgerFile(
    "b.xlsx",
    [
      hdr,
      ["C1", "m1", 1, d(1, 10), "Hóa đơn gốc", "", "", "KH", "BK001", "Bánh", "cái", 10, 100, 1000],
      ["C1", "m1", 1, d(1, 10), "Hóa đơn gốc", "", "", "KH", "CK", "CK", "", 0, 0, -100],
      ["C1", "m2", 2, d(2, 10), "Hóa đơn bị thay thế", "", "", "KH", "X1", "Sữa", "chai", 1, 50, 50],
    ],
    SALES_HKD_SCHEMA
  )
  const res = processHkdSales(f, { masp: EMPTY_MASP, config: DEFAULT_HKD_CONFIG, catOverrides: {} })

  it("phân bổ CK và vẫn khớp tổng", () => {
    const ok = res.reconRows.find((r) => r.soHD === 1)!
    expect(ok.outTotal).toBe(900)
    expect(res.adjustments.some((a) => a.type === "Phân bổ chiết khấu")).toBe(true)
  })

  it("HĐ bị thay thế -> 0đ", () => {
    expect(res.counts.replaced).toBe(1)
  })

  it("hàng ngoài MASP mặc định cần quyết định; catOverrides áp dụng", () => {
    expect(res.findings.some((x) => x.kind === "category" && x.needsDecision === false)).toBe(true) // BK -> SX tự phân loại
    const o = processHkdSales(f, { masp: EMPTY_MASP, config: DEFAULT_HKD_CONFIG, catOverrides: { "BÁNH": "DV" } })
    expect(o.detailRows.find((r) => r.tenHang === "Bánh")!.maNganh).toBe("DV")
  })
})

describe("bang-ke defaults & suggestCustomer", () => {
  it("mặc định tạo case mới ở chế độ Công ty", () => {
    expect(newBangKe().mode).toBe("company")
  })

  it("mua vào tự bắt tên công ty từ cột Tên người mua hàng", () => {
    const f = buildLedgerFile(
      "NQUY_CTS_muaVao.xlsx",
      [
        ["Ký hiệu hóa đơn", "Số hóa đơn", "Ngày lập hóa đơn", "Tên người bán", "MST người bán", "Tên người mua hàng", "Tên hàng hóa, dịch vụ", "Thành tiền chưa thuế"],
        ["C26T", 1, d(5, 10), "NCC A", "0100", "CÔNG TY TNHH NGUYÊN QUÝ", "Hàng 1", 1000],
        ["C26T", 2, d(6, 10), "NCC B", "0200", "CÔNG TY TNHH NGUYÊN QUÝ", "Hàng 2", 2000],
        ["C26T", 3, d(7, 10), "NCC C", "0300", "CÔNG TY KHÁC", "Hàng 3", 500],
      ],
      VAT_PURCH_SCHEMA
    )
    const s = suggestCustomer(f, "purchase")
    expect(s?.customer).toBe("CÔNG TY TNHH NGUYÊN QUÝ")
    expect(s?.hint).toContain("Tên người mua hàng")
  })

  it("bán ra tự bắt tên công ty từ cột Tên người bán khi có cột này", () => {
    const f = buildLedgerFile(
      "banra.xlsx",
      [
        ["Ký hiệu hóa đơn", "Số hóa đơn", "Ngày lập hóa đơn", "Tên người bán", "Tên khách hàng", "Tên hàng hóa, dịch vụ", "Thành tiền chưa thuế"],
        ["C26T", 1, d(5, 10), "CÔNG TY CP ABC", "Khách hàng 1", "DV 1", 1000],
        ["C26T", 2, d(6, 10), "CÔNG TY CP ABC", "Khách hàng 2", "DV 2", 2000],
      ],
      VAT_SALES_SCHEMA
    )
    const s = suggestCustomer(f, "sales")
    expect(s?.customer).toBe("CÔNG TY CP ABC")
    expect(s?.hint).toContain("Tên người bán")
  })

  it("bán ra không có cột Tên người bán thì quét vùng tiêu đề đầu file", () => {
    const f = buildLedgerFile(
      "banra_no_seller_col.xlsx",
      [
        ["BẢNG KÊ HÓA ĐƠN BÁN RA"],
        ["Đơn vị: Công ty TNHH Thương Mại XYZ - MST: 0312345678"],
        ["Ký hiệu hóa đơn", "Số hóa đơn", "Ngày lập hóa đơn", "Tên khách hàng", "Tên hàng hóa, dịch vụ", "Thành tiền chưa thuế"],
        ["C26T", 1, d(5, 10), "Khách hàng 1", "DV 1", 1000],
      ],
      VAT_SALES_SCHEMA
    )
    const s = suggestCustomer(f, "sales")
    expect(s?.customer).toBe("Công ty TNHH Thương Mại XYZ")
    expect(s?.hint).toContain("tiêu đề đầu file")
  })

  it("bán ra không có cột Tên người bán và không có tiêu đề thì trả null (không lấy nhầm tên khách hàng)", () => {
    const f = buildLedgerFile(
      "NQUY_CTS_banRa.xlsx",
      [
        ["Ký hiệu hóa đơn", "Số hóa đơn", "Ngày lập hóa đơn", "Tên khách hàng", "Tên hàng hóa, dịch vụ", "Thành tiền chưa thuế"],
        ["C26T", 1, d(5, 10), "Khách hàng 1", "DV 1", 1000],
      ],
      VAT_SALES_SCHEMA
    )
    expect(suggestCustomer(f, "sales")).toBeNull()
  })
})

describe("bang-ke: soHD kiểu number & gom hóa đơn ăn uống Tiếp khách", () => {
  it("chuẩn hóa Số hóa đơn dạng chuỗi chữ số sang number cho cả Bán ra và Mua vào", () => {
    const salesFile = buildLedgerFile(
      "ban-ra.xlsx",
      [
        ["Ký hiệu", "Số hóa đơn", "Ngày lập", "Tên khách hàng", "Tên hàng", "Thành tiền", "Thuế suất", "Tiền thuế", "Tổng tiền thanh toán"],
        ["1C26TAA", "0000441", d(10, 10), "Công ty A", "Dịch vụ tư vấn", 1000000, "8%", 80000, 1080000],
      ],
      VAT_SALES_SCHEMA
    )
    const salesRes = processVatLedger(salesFile, { isCompany: true, direction: "sales", period })
    expect(salesRes.detailRows[0].soHD).toBe(441)
    expect(typeof salesRes.detailRows[0].soHD).toBe("number")
    expect(salesRes.reconRows[0].soHD).toBe(441)

    const purchFile = buildLedgerFile(
      "mua-vao.xlsx",
      [
        ["Ký hiệu", "Số hóa đơn", "Ngày lập", "Tên người bán", "Tên hàng", "Thành tiền", "Thuế suất", "Tiền thuế", "Tổng tiền thanh toán"],
        ["2C26TBB", "00099", d(12, 10), "Công ty Văn Phòng Phẩm", "Giấy A4", 500000, "8%", 40000, 540000],
      ],
      VAT_PURCH_SCHEMA
    )
    const purchRes = processVatLedger(purchFile, { isCompany: true, direction: "purchase", period })
    expect(purchRes.detailRows[0].soHD).toBe(99)
    expect(typeof purchRes.detailRows[0].soHD).toBe("number")
  })

  it("tự nhận diện hóa đơn ăn uống bên Mua vào, gom theo từng mức thuế suất thành Tiếp khách và cho phép bỏ chọn", () => {
    const purchFile = buildLedgerFile(
      "mua-vao-tiep-khach.xlsx",
      [
        ["Ký hiệu", "Số hóa đơn", "Ngày lập", "Tên người bán", "Tên hàng", "ĐVT", "Số lượng", "Đơn giá", "Thành tiền", "Thuế suất", "Tiền thuế", "Tổng tiền thanh toán"],
        ["1C26TNH", "00123", d(15, 10), "Nhà hàng Hải Sản Biển Xanh", "Lẩu hải sản", "Nồi", 2, 500000, 1000000, "8%", 80000, 1650000],
        ["1C26TNH", "00123", d(15, 10), "Nhà hàng Hải Sản Biển Xanh", "Gỏi mực", "Đĩa", 1, 200000, 200000, "8%", 16000, 1650000],
        ["1C26TNH", "00123", d(15, 10), "Nhà hàng Hải Sản Biển Xanh", "Bia Tiger", "Thùng", 1, 321818, 321818, "10%", 32182, 1650000],
        ["1C26TVP", "00124", d(16, 10), "Công ty Văn phòng phẩm ABC", "Bìa còng hồ sơ", "Cái", 5, 40000, 200000, "8%", 16000, 216000],
      ],
      VAT_PURCH_SCHEMA
    )

    // Mặc định (4B): tự chọn gom hóa đơn ăn uống 123, không chọn nhầm "Bìa còng" ở hóa đơn 124
    const resDefault = processVatLedger(purchFile, { isCompany: true, direction: "purchase", period })
    expect(resDefault.diningCandidates).toHaveLength(2)
    expect(resDefault.diningCandidates?.find((c) => c.soHD === 123)?.suggested).toBe(true)
    expect(resDefault.diningCandidates?.find((c) => c.soHD === 124)?.suggested).toBe(false)

    // HĐ 123 có 2 mức thuế (8% và 10%) -> gom thành 2 dòng "Tiếp khách" với ĐVT/SL/Đơn giá/Ghi chú trống
    const rows123 = resDefault.detailRows.filter((r) => r.soHD === 123)
    expect(rows123).toHaveLength(2)
    expect(rows123[0]).toMatchObject({
      soHD: 123,
      tenHang: "Tiếp khách",
      dvt: "",
      sl: "",
      donGia: "",
      tt: 1200000,
      tsLabel: 0.08,
      tax: 96000,
      ghiChu: "",
    })
    expect(rows123[1]).toMatchObject({
      soHD: 123,
      tenHang: "Tiếp khách",
      dvt: "",
      sl: "",
      donGia: "",
      tt: 321818,
      tsLabel: 0.1,
      tax: 32182,
      ghiChu: "",
    })
    // Đối chiếu lệch vẫn khớp 0đ
    const recon123 = resDefault.reconRows.find((r) => r.soHD === 123)!
    expect(recon123.diffTH).toBe(0)
    expect(recon123.diffTax).toBe(0)
    expect(recon123.diffPay).toBe(0)

    // Khi người dùng bỏ tích HĐ 123 ở Bước 2 -> giữ nguyên 3 dòng hàng gốc
    const cand123 = resDefault.diningCandidates?.find((c) => c.soHD === 123)!
    const resUnchecked = processVatLedger(purchFile, {
      isCompany: true,
      direction: "purchase",
      period,
      diningOverrides: { [cand123.invKey]: false },
    })
    expect(resUnchecked.detailRows.filter((r) => r.soHD === 123)).toHaveLength(3)
  })

  it("Mua vào: KHÔNG gom nhầm 2 hóa đơn trùng Ký hiệu + Số HĐ nhưng khác MST / Tên người bán", () => {
    const purchFile = buildLedgerFile(
      "mua-vao-trung-so-khac-ncc.xlsx",
      [
        ["Ký hiệu", "Số hóa đơn", "Ngày lập", "Tên người bán", "MST người bán", "Tên hàng", "Thành tiền", "Thuế suất", "Tiền thuế", "Tổng tiền chưa thuế", "Tổng tiền thuế", "Tổng tiền thanh toán"],
        // NCC A: Nhà hàng — 1C26TAA số 12
        ["1C26TAA", "00012", d(10, 10), "Nhà hàng Phố Biển", "0101111111", "Lẩu hải sản", 1000000, "10%", 100000, 1500000, 150000, 1650000],
        // Dòng 2 cùng HĐ NCC A nhưng file gốc để trống MST/Tên người bán -> vẫn gom đúng vào NCC A
        ["1C26TAA", "00012", d(10, 10), "", "", "Nước ngọt", 500000, "10%", 50000, 1500000, 150000, 1650000],
        // NCC B: Văn phòng phẩm — CŨNG 1C26TAA số 12 nhưng khác MST & Tên người bán
        ["1C26TAA", "00012", d(15, 10), "Công ty VPP Hồng Hà", "0302222222", "Giấy in A4", 800000, "8%", 64000, 800000, 64000, 864000],
      ],
      VAT_PURCH_SCHEMA
    )

    const res = processVatLedger(purchFile, { isCompany: true, direction: "purchase", period })

    // Phải tách thành 2 hóa đơn độc lập trên bảng Đối chiếu
    expect(res.reconRows).toHaveLength(2)
    expect(res.reconRows[0]).toMatchObject({
      kyHieu: "1C26TAA",
      soHD: 12,
      tenDoiTac: "Nhà hàng Phố Biển",
      outTH: 1500000,
      diffTH: 0,
      diffTax: 0,
      diffPay: 0,
    })
    expect(res.reconRows[1]).toMatchObject({
      kyHieu: "1C26TAA",
      soHD: 12,
      tenDoiTac: "Công ty VPP Hồng Hà",
      outTH: 800000,
      diffTH: 0,
      diffTax: 0,
      diffPay: 0,
    })

    // NCC A được gom Tiếp khách (1 dòng 1.500.000), còn NCC B giữ nguyên "Giấy in A4" và đúng MST 0302222222
    expect(res.detailRows).toHaveLength(2)
    expect(res.detailRows[0]).toMatchObject({
      mst: "0101111111",
      tenKH: "Nhà hàng Phố Biển",
      tenHang: "Tiếp khách",
      tt: 1500000,
      tax: 150000,
    })
    expect(res.detailRows[1]).toMatchObject({
      mst: "0302222222",
      tenKH: "Công ty VPP Hồng Hà",
      tenHang: "Giấy in A4",
      tt: 800000,
      tax: 64000,
    })
  })

  it("Mua vào Công ty: xử lý CK, Thu hồi, Trả hàng, Giảm giá giống chiết khấu và không đổi dấu nhầm", () => {
    const purchFile = buildLedgerFile(
      "mua-vao-giam-tru.xlsx",
      [
        ["Ký hiệu", "Số hóa đơn", "Ngày lập", "Tên người bán", "MST người bán", "Tên hàng", "Thành tiền", "Thuế suất", "Tiền thuế", "Tổng tiền chưa thuế", "Tổng tiền thuế", "Tổng tiền thanh toán"],
        // HĐ 1: Có các dòng CK 5%, Thu hồi vỏ két, Trả hàng -> phải đổi dấu âm để khớp tổng 700.000
        ["1C26TAA", 101, d(5, 10), "NCC Vật Tư Xây Dựng", "0301000001", "Xi măng bao PCB40", 1000000, "10%", 100000, 700000, 70000, 770000],
        ["1C26TAA", 101, d(5, 10), "NCC Vật Tư Xây Dựng", "0301000001", "CK 5% thanh toán", 50000, "10%", 5000, 700000, 70000, 770000],
        ["1C26TAA", 101, d(5, 10), "NCC Vật Tư Xây Dựng", "0301000001", "Thu hồi vỏ bao", 150000, "10%", 15000, 700000, 70000, 770000],
        ["1C26TAA", 101, d(5, 10), "NCC Vật Tư Xây Dựng", "0301000001", "Trả hàng hỏng", 100000, "10%", 10000, 700000, 70000, 770000],
        // HĐ 2: Tên hàng chứa "CK" bên trong từ khác (LOCK, BLACK) -> KHÔNG được đổi dấu âm
        ["1C26TBB", 102, d(6, 10), "NCC Thiết Bị", "0302000002", "Ổ khóa LOCK cửa gỗ", 500000, "10%", 50000, 900000, 90000, 990000],
        ["1C26TBB", 102, d(6, 10), "NCC Thiết Bị", "0302000002", "Mực in BLACK HP", 400000, "10%", 40000, 900000, 90000, 990000],
        // HĐ 3: Hóa đơn Dịch vụ thu hồi phế liệu (tổng header dương = 2.000.000) -> KHÔNG được đổi dấu âm
        ["1C26TCC", 103, d(7, 10), "NCC Môi Trường", "0303000003", "Dịch vụ thu hồi phế liệu", 2000000, "8%", 160000, 2000000, 160000, 2160000],
        // HĐ 4: Dòng "Thu hồi" nhưng header hóa đơn bằng đúng tổng dương -> KHÔNG đổi dấu âm
        ["1C26TDD", 104, d(8, 10), "NCC Khác", "0304000004", "Thu hồi công cụ dụng cụ", 300000, "10%", 30000, 300000, 30000, 330000],
      ],
      VAT_PURCH_SCHEMA
    )

    const res = processVatLedger(purchFile, { isCompany: true, direction: "purchase", period })

    // HĐ 1: 1.000.000 - 50.000 - 150.000 - 100.000 = 700.000, khớp 0đ
    const recon101 = res.reconRows.find((r) => r.soHD === 101)!
    expect(recon101).toMatchObject({ outTH: 700000, outTax: 70000, diffTH: 0, diffTax: 0, diffPay: 0 })
    const rows101 = res.detailRows.filter((r) => r.soHD === 101)
    expect(rows101[1].tt).toBe(-50000)
    expect(rows101[2].tt).toBe(-150000)
    expect(rows101[3].tt).toBe(-100000)
    expect(res.adjustments.filter((a) => a.soHD === 101 && a.type === "Đổi dấu khoản giảm trừ")).toHaveLength(3)

    // HĐ 2: LOCK & BLACK giữ nguyên dương
    const recon102 = res.reconRows.find((r) => r.soHD === 102)!
    expect(recon102).toMatchObject({ outTH: 900000, outTax: 90000, diffTH: 0, diffTax: 0 })

    // HĐ 3 & 4: dịch vụ thu hồi / khớp tổng dương -> giữ nguyên dương
    expect(res.reconRows.find((r) => r.soHD === 103)).toMatchObject({ outTH: 2000000, diffTH: 0 })
    expect(res.reconRows.find((r) => r.soHD === 104)).toMatchObject({ outTH: 300000, diffTH: 0 })
  })

  it("Thành tiền có số lẻ thập phân: đối chiếu khớp trước rồi làm tròn nguyên không còn số lẻ (VAT & HKD)", () => {
    // 1. VAT có 20 dòng 1000.4 (tổng gốc = 20.008 khớp tuyệt đối header 20.008)
    // Nếu làm tròn từng dòng trước sẽ bị hụt 8đ và báo cảnh báo giả; logic mới khớp trước rồi phân bổ ±1đ theo phần dư
    const rows20 = Array.from({ length: 20 }, (_, i) => [
      "1C26TDE", 201, d(9, 10), "NCC Vật Tư", "0305000005", `Vật tư ${i + 1}`, 1000.4, "10%", 100, 20008, 2000, 22008,
    ])
    // 2. VAT có cả dòng và header mang số lẻ thập phân (1000.4 + 2000.4 = 3000.8, header = 3000.8)
    const rowsDecHeader = [
      ["1C26TDF", 202, d(10, 10), "NCC B", "0306000006", "Hàng X", 1000.4, "10%", 100, 3000.8, 300, 3300.8],
      ["1C26TDF", 202, d(10, 10), "NCC B", "0306000006", "Hàng Y", 2000.4, "10%", 200, 3000.8, 300, 3300.8],
    ]
    // 3. VAT không có cột tổng header (null), các dòng có số lẻ (1000.4 + 2000.4 = 3000.8 -> tổng làm tròn 3001)
    const rowsNoHeader = [
      ["1C26TDG", 203, d(11, 10), "NCC C", "0307000007", "Hàng Z1", 1000.4, "10%", 100, null, null, null],
      ["1C26TDG", 203, d(11, 10), "NCC C", "0307000007", "Hàng Z2", 2000.4, "10%", 200, null, null, null],
    ]
    const vatFile = buildLedgerFile(
      "mua-vao-so-le.xlsx",
      [
        ["Ký hiệu", "Số hóa đơn", "Ngày lập", "Tên người bán", "MST người bán", "Tên hàng", "Thành tiền", "Thuế suất", "Tiền thuế", "Tổng tiền chưa thuế", "Tổng tiền thuế", "Tổng tiền thanh toán"],
        ...rows20,
        ...rowsDecHeader,
        ...rowsNoHeader,
      ],
      VAT_PURCH_SCHEMA
    )
    const rVat = processVatLedger(vatFile, { isCompany: true, direction: "purchase", period })
    // Toàn bộ cột Thành tiền phải là số nguyên (không có số lẻ thập phân)
    expect(rVat.detailRows.every((r) => Number.isInteger(r.tt))).toBe(true)
    expect(rVat.counts.mismatch).toBe(0)

    // HĐ 201: tổng khớp 20.008, mỗi dòng chỉ 1000 hoặc 1001, KHÔNG bắn cảnh báo lệch > 5đ
    const d201 = rVat.detailRows.filter((r) => r.soHD === 201)
    expect(d201.reduce((s, r) => s + r.tt, 0)).toBe(20008)
    expect(d201.every((r) => r.tt === 1000 || r.tt === 1001)).toBe(true)
    expect(rVat.findings.some((f) => f.soHD === 201 && f.kind === "round-adjust")).toBe(false)

    // HĐ 202: header lẻ 3000.8 -> làm tròn thành 3001, khớp 0đ
    expect(rVat.reconRows.find((r) => r.soHD === 202)).toMatchObject({ outTH: 3001, hdTH: 3001, diffTH: 0, diffPay: 0 })

    // HĐ 203: không có header -> tổng làm tròn khớp 3001
    const d203 = rVat.detailRows.filter((r) => r.soHD === 203)
    expect(d203.reduce((s, r) => s + r.tt, 0)).toBe(3001)

    // 4. HKD bán ra có Thành tiền số lẻ (10000.4 * 3 = 30001.2 -> 30001)
    const hkdFile = buildLedgerFile(
      "hkd-so-le.xlsx",
      [
        ["Ký hiệu", "Mã hóa đơn", "Số hóa đơn", "Ngày hóa đơn", "Tính chất hóa đơn", "Trạng thái gửi CQT", "Mã số thuế", "Tên khách hàng", "Mã hàng", "Tên hàng", "Đơn vị tính", "Số lượng", "Đơn giá", "Thành tiền"],
        ["C1", "m10", 10, d(5, 10), "Hóa đơn gốc", "", "", "KH", "BK001", "Bánh A", "cái", 1, 10000.4, 10000.4],
        ["C1", "m10", 10, d(5, 10), "Hóa đơn gốc", "", "", "KH", "BK002", "Bánh B", "cái", 1, 10000.4, 10000.4],
        ["C1", "m10", 10, d(5, 10), "Hóa đơn gốc", "", "", "KH", "BK003", "Bánh C", "cái", 1, 10000.4, 10000.4],
      ],
      SALES_HKD_SCHEMA
    )
    const rHkd = processHkdSales(hkdFile, { masp: EMPTY_MASP, config: DEFAULT_HKD_CONFIG, catOverrides: {} })
    expect(rHkd.detailRows.every((r) => Number.isInteger(r.thanhTien))).toBe(true)
    expect(rHkd.reconRows[0]).toMatchObject({ rawTotal: 30001, outTotal: 30001, diff: 0, status: "Khớp 100%" })
    expect(rHkd.counts.mismatch).toBe(0)
  })
})
