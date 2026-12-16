import { describe, expect, it } from "vitest"

import { buildLedgerFile } from "@/tools/bang-ke/engine/detect"
import { schemaFor } from "@/tools/bang-ke/engine/schemas"
import { reconcileLedgerWithXml01 } from "./reconcile"

describe("ledger-reconcile", () => {
  it("matches ledger purchase & sales totals against 01/GTGT XML and spots discrepancies", () => {
    const sales = buildLedgerFile(
      "ban_ra.xlsx",
      [
        ["Ký hiệu", "Số hóa đơn", "Ngày lập", "Tên khách hàng", "Mã số thuế", "Tên hàng hóa, dịch vụ", "Thuế suất", "Thành tiền chưa thuế", "Tiền thuế"],
        ["1C25TBB", "10", "12/01/2025", "KHÁCH A", "0100111222", "SP chịu thuế 10%", "10%", 10000000, 1000000],
        ["1C25TBB", "11", "15/01/2025", "KHÁCH B", "0100222333", "Dịch vụ KCT", "KCT", 5000000, 0],
      ],
      schemaFor("company", "sales")
    )

    const purchase = buildLedgerFile(
      "mua_vao.xlsx",
      [
        ["Ký hiệu", "Số hóa đơn", "Ngày lập", "Tên người bán", "MST người bán", "Tên hàng hóa, dịch vụ", "Thuế suất", "Thành tiền chưa thuế", "Tiền thuế"],
        ["1C25TCC", "99", "20/02/2025", "NCC X", "0300999888", "Nguyên liệu", "8%", 6000000, 480000],
      ],
      schemaFor("company", "purchase")
    )

    const xmlRaw = `<HSoThueDTu>
      <CTieuTKhaiChinh>
        <ct23>6000000</ct23>
        <ct24>480000</ct24>
        <ct25>480000</ct25>
        <ct26>5000000</ct26>
        <ct27>10000000</ct27>
        <ct28>1000000</ct28>
        <ct29>0</ct29>
        <ct30>0</ct30>
        <ct31>0</ct31>
        <ct32>10000000</ct32>
        <ct33>1000000</ct33>
        <ct34>15000000</ct34>
        <ct35>1000000</ct35>
        <ct36>520000</ct36>
      </CTieuTKhaiChinh>
    </HSoThueDTu>`

    const report = reconcileLedgerWithXml01({
      sales,
      purchase,
      period: { type: "quarter", num: 1, year: 2025 },
      xml: {
        id: "x1",
        fileName: "2025_Q1_01-GTGT.xml",
        mst: "0100123456",
        tenNNT: "CONG TY TEST",
        year: "2025",
        period: "Q1",
        submitStatus: "ChinhThuc",
        soLan: 0,
        submitDate: "2025-04-20",
        rawXml: xmlRaw,
      },
    })

    expect(report.totals.mismatchCount).toBe(0)
    expect(report.rows.find((r) => r.code === "[36]")?.diff).toBe(0)
    expect(report.rateBreakdown.length).toBe(3)
  })
})
