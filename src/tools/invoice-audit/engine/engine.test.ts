import { describe, expect, it } from "vitest"

import { buildLedgerFile } from "@/tools/bang-ke/engine/detect"
import { schemaFor } from "@/tools/bang-ke/engine/schemas"
import { auditLedgers, isValidVietnameseMst } from "./audit"

describe("invoice-audit", () => {
  it("validates Vietnamese MST format", () => {
    expect(isValidVietnameseMst("0312345678")).toBe(true)
    expect(isValidVietnameseMst("0312345678-001")).toBe(true)
    expect(isValidVietnameseMst("0000000000")).toBe(false)
    expect(isValidVietnameseMst("12345")).toBe(false)
  })

  it("flags invalid MST, missing MST, wrong period, cash threshold, and MST-name conflict", () => {
    const purchase = buildLedgerFile(
      "mua_vao.xlsx",
      [
        ["Ký hiệu", "Số hóa đơn", "Ngày lập", "Tên người bán", "MST người bán", "Tên hàng hóa, dịch vụ", "Thành tiền chưa thuế", "Tiền thuế", "Tổng tiền thanh toán"],
        ["1C25TAA", "0001", "15/02/2025", "CÔNG TY TNHH ALPHA", "0311111111", "Hàng hóa A", 10000000, 1000000, 11000000],
        ["1C25TAA", "0002", "18/02/2025", "CÔNG TY CỔ PHẦN BETA", "0311111111", "Hàng hóa B", 2000000, 200000, 2200000],
        ["1C25TAA", "0003", "20/05/2025", "CÔNG TY GAMMA", "123", "Hàng hóa C", 1000000, 100000, 1100000],
        ["1C25TAA", "0004", "10/03/2025", "CỬA HÀNG DELTA", "", "Hàng hóa D", 1000000, 0, 1000000],
      ],
      schemaFor("company", "purchase")
    )

    const report = auditLedgers({
      sales: null,
      purchase,
      period: { type: "quarter", num: 1, year: 2025 },
      cashThreshold: 5_000_000,
    })

    expect(report.totalInvoices).toBe(4)
    expect(report.findings.some((f) => f.rule === "mst-conflict")).toBe(true)
    expect(report.findings.some((f) => f.rule === "mst-invalid" && f.soHD === "0003")).toBe(true)
    expect(report.findings.some((f) => f.rule === "wrong-period" && f.soHD === "0003")).toBe(true)
    expect(report.findings.some((f) => f.rule === "mst-missing" && f.soHD === "0004")).toBe(true)
    expect(report.findings.some((f) => f.rule === "cash-threshold" && f.soHD === "0001")).toBe(true)
    expect(report.riskyPartnerCount).toBeGreaterThanOrEqual(3)
  })
})
