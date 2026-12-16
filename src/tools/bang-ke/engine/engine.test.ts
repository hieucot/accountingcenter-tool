import { describe, expect, it } from "vitest"
import * as XLSX from "xlsx"

import { buildLedgerFile, expandSheetMerges } from "./detect"
import { VAT_PURCH_SCHEMA, VAT_SALES_SCHEMA, SALES_HKD_SCHEMA } from "./schemas"
import { processVatLedger } from "./vat-ledger"
import { DEFAULT_HKD_CONFIG, EMPTY_MASP, processHkdSales } from "./hkd-sales"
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
