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
