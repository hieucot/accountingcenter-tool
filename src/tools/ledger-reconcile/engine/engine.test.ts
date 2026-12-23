import * as XLSX from "xlsx"
import { describe, expect, it } from "vitest"

import { parseTongHopExcel01, parseYearlyLedgerWorkbook } from "./parse-sources"
import { reconcileYearlyLedger } from "./reconcile"
import type { Xml01Option } from "./types"

function makeYearlyWorkbookBuffer(): ArrayBuffer {
  const wb = XLSX.utils.book_new()
  const salesRows = [
    ["STT", "Ký hiệu", "Số hóa đơn", "Ngày hóa đơn", "Tên khách hàng", "Mã số thuế", "Tên hàng hóa", "Thành tiền", "Thuế suất", "Tiền thuế GTGT", "Ghi chú"],
    [1, "1C25TAA", "0000101", "15/01/2025", "Cty A", "0101234567", "Dịch vụ tư vấn", 10000000, "10%", 1000000, ""],
    [2, "1C25TAA", "0000102", "20/02/2025", "Cty B", "0102345678", "Bán hàng hóa", 5000000, "8%", 400000, ""],
    // Extra invoice in Q1 that causes +2,500,000 preTax / +250,000 tax diff
    [3, "1C25TAA", "0000103", "28/03/2025", "Cty C", "0103456789", "Phí vận chuyển", 2500000, "10%", 250000, "Hóa đơn thay thế"],
    // Q2 invoice
    [4, "1C25TAA", "0000201", "05/04/2025", "Cty D", "0104567890", "Hàng quý 2", 8000000, "10%", 800000, ""],
  ]
  const purchRows = [
    ["STT", "Ký hiệu", "Số hóa đơn", "Ngày hóa đơn", "Tên người bán", "MST", "Tên hàng", "Thành tiền", "Thuế suất", "Tiền thuế GTGT", "Ghi chú"],
    [1, "1C25TBB", "501", "10/01/2025", "NCC 1", "0301111111", "Vật tư A", 3000000, "10%", 300000, ""],
    [2, "1C25TBB", "502", "18/02/2025", "NCC 2", "0302222222", "Vật tư B", 4000000, "10%", 400000, ""],
    // Duplicate of 501 (non-consecutive)
    [3, "1C25TBB", "501", "10/01/2025", "NCC 1", "0301111111", "Vật tư A", 3000000, "10%", 300000, ""],
    // Tax mismatch in Q2 (10% of 6,000,000 should be 600,000, not 450,000)
    [4, "1C25TBB", "601", "12/04/2025", "NCC 3", "0303333333", "Dịch vụ Q2", 6000000, "10%", 450000, ""],
  ]

  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(salesRows), "BAN RA")
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(purchRows), "MUA VAO")
  return XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer
}

function makeTongHopExcelBuffer(): ArrayBuffer {
  const wb = XLSX.utils.book_new()
  const rows = [
    ["CÔNG TY TNHH KIỂM THỬ"],
    ["MST: 0312345678"],
    [""],
    [""],
    ["DỮ LIỆU PHẲNG TỜ KHAI THUẾ GTGT (01/GTGT)"],
    [""],
    [
      "Năm", "Kỳ", "Trạng thái nộp", "Số lần BS", "Bản hiệu lực", "Nguồn dữ liệu", "Ngày nộp", "Tên file",
      "[21] Không phát sinh", "[22] Khấu trừ kỳ trước", "[23] Giá trị HHDV mua vào", "[24] Thuế GTGT HHDV mua vào",
      "[25] Thuế GTGT được khấu trừ", "[26] Doanh thu KCT", "[27] Doanh thu chịu thuế", "[28] Thuế GTGT bán ra",
      "[34] Tổng doanh thu bán ra", "[35] Tổng thuế GTGT bán ra", "[36] Thuế GTGT phát sinh",
    ],
    // Q1 ChinhThuc (outdated)
    [2025, "Q1", "ChinhThuc", 0, "Không", "XML", "2025-04-20", "01GTGT_Q1_CT.xml", 0, 0, 7000000, 700000, 700000, 0, 10000000, 1000000, 10000000, 1000000, 300000],
    // Q1 BS1 (latest - should be auto-selected! Sales = 15,000,000 / 1,400,000 => diff = +2,500,000 / +250,000 = invoice 0000103!)
    [2025, "Q1", "BS1", 1, "Có", "XML", "2025-05-10", "01GTGT_Q1_BS1.xml", 0, 0, 7000000, 700000, 700000, 0, 15000000, 1400000, 15000000, 1400000, 700000],
    // Q2 ChinhThuc (Sales = 8,000,000 matches; Purchase = 6,000,000 / 600,000 => tax diff = -150,000)
    [2025, "Q2", "ChinhThuc", 0, "Có", "XML", "2025-07-20", "01GTGT_Q2_CT.xml", 0, 0, 6000000, 600000, 600000, 0, 8000000, 800000, 8000000, 800000, 200000],
  ]
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "Data")
  return XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer
}

describe("ledger-reconcile yearly & 3-tier discrepancy pinpointing", () => {
  it("parses yearly 2-sheet Excel workbook and formats dates as DD/MM/YYYY", () => {
    const ledger = parseYearlyLedgerWorkbook(makeYearlyWorkbookBuffer(), "BangKe_2025.xlsx")
    expect(ledger.salesSheetName).toBe("BAN RA")
    expect(ledger.purchaseSheetName).toBe("MUA VAO")
    expect(ledger.salesInvoices).toHaveLength(4)
    expect(ledger.purchaseInvoices).toHaveLength(4)
    expect(ledger.detectedYears).toEqual([2025])
    expect(ledger.salesInvoices[0].ngayVN).toBe("15/01/2025")
    expect(ledger.salesInvoices[0].quarter).toBe(1)
    expect(ledger.salesInvoices[3].quarter).toBe(2)
  })

  it("parses Excel Tổng hợp 01/GTGT (Data sheet) into Xml01Option[]", () => {
    const opts = parseTongHopExcel01(makeTongHopExcelBuffer(), "Tong_hop_01GTGT.xlsm")
    expect(opts).toHaveLength(3)
    expect(opts[0].source).toBe("excel")
    expect(opts[0].mst).toBe("0312345678")
    expect(opts[1].submitStatus).toBe("BS1")
    expect(opts[1].soLan).toBe(1)
    expect(opts[1].indicators?.ct27).toBe(15000000)
    expect(opts[1].indicators?.hasRateDetail).toBe(false)
  })

  it("auto-selects latest supplementary return (4A) and pinpoints single/pair/anomaly invoices (3A)", () => {
    const ledger = parseYearlyLedgerWorkbook(makeYearlyWorkbookBuffer(), "BangKe_2025.xlsx")
    const xmlOptions = parseTongHopExcel01(makeTongHopExcelBuffer(), "Tong_hop_01GTGT.xlsm")

    const yearly = reconcileYearlyLedger({
      yearlyLedger: ledger,
      xmlOptions,
      year: 2025,
      periodType: "quarter",
    })

    const q1 = yearly.periods[0]
    expect(q1.periodKey).toBe("Q1")
    // Auto-selected BS1 instead of ChinhThuc
    expect(q1.selectedXml?.submitStatus).toBe("BS1")
    expect(q1.status).toBe("mismatch")

    // Sales [34] diff = 17,500,000 - 15,000,000 = +2,500,000 -> Tier 1 pinpoints invoice 0000103
    const salesTrace = q1.report?.tracesByCode["[34]"]
    expect(salesTrace).toBeDefined()
    expect(salesTrace?.diff).toBe(2500000)
    expect(salesTrace?.tier1Matches.some((m) => m.kind === "single" && m.invoices[0].soHD === "0000103")).toBe(true)
    // Tier 2 also flags invoice 0000103 for replacement status note
    expect(salesTrace?.tier2Anomalies.some((a) => a.type === "status_flag" && a.invoice.soHD === "0000103")).toBe(true)

    // Purchase [23] diff = 10,000,000 - 7,000,000 = +3,000,000 -> Tier 1 pinpoints invoice 501 AND Tier 2 flags duplicate 501
    const purchTrace = q1.report?.tracesByCode["[23]"]
    expect(purchTrace?.diff).toBe(3000000)
    expect(purchTrace?.tier1Matches.some((m) => m.kind === "single" && m.invoices[0].soHD === "501")).toBe(true)
    expect(purchTrace?.tier2Anomalies.some((a) => a.type === "duplicate" && a.invoice.soHD === "501")).toBe(true)

    // Q2 Purchase [24] has tax_mismatch anomaly (450,000 vs 600,000)
    const q2 = yearly.periods[1]
    const q2PurchTaxTrace = q2.report?.tracesByCode["[24]"]
    expect(q2PurchTaxTrace?.diff).toBe(-150000)
    expect(q2PurchTaxTrace?.tier2Anomalies.some((a) => a.type === "tax_mismatch" && a.invoice.soHD === "601")).toBe(true)
  })

  it("detects 2-invoice pair match and adjacent-period invoice match in Tier 1", () => {
    const ledger = parseYearlyLedgerWorkbook(makeYearlyWorkbookBuffer(), "BangKe_2025.xlsx")
    // Construct a Q1 return where Sales = 10,000,000 (diff = +7,500,000 = 5,000,000 (0000102) + 2,500,000 (0000103))
    // AND Purchase = 10,000,000 + 6,000,000 = 16,000,000 (diff = -6,000,000 = invoice 601 sitting in Q2!)
    const xmlOptions: Xml01Option[] = [
      {
        id: "test-q1",
        fileName: "01GTGT_Q1.xml",
        source: "excel",
        mst: "0312345678",
        tenNNT: "Test",
        year: "2025",
        period: "Q1",
        submitStatus: "ChinhThuc",
        soLan: 0,
        submitDate: "2025-04-20",
        rawXml: "",
        indicators: {
          ct22: 0,
          ct23: 16000000,
          ct24: 1000000,
          ct25: 1000000,
          ct26: 0,
          ct27: 10000000,
          ct28: 1000000,
          ct29: 0,
          ct30: 0,
          ct31: 0,
          ct32: 0,
          ct32a: 0,
          ct33: 0,
          ct34: 10000000,
          ct35: 1000000,
          ct36: 0,
          ct37: 0,
          ct38: 0,
          ct40: 0,
          ct43: 0,
          hasRateDetail: false,
        },
      },
    ]

    const yearly = reconcileYearlyLedger({
      yearlyLedger: ledger,
      xmlOptions,
      year: 2025,
      periodType: "quarter",
    })

    const q1 = yearly.periods[0]
    const salesTrace = q1.report?.tracesByCode["[34]"]
    expect(
      salesTrace?.tier1Matches.some(
        (m) =>
          m.kind === "pair" &&
          m.invoices.map((i) => i.soHD).sort().join(",") === "0000102,0000103"
      )
    ).toBe(true)

    const purchTrace = q1.report?.tracesByCode["[23]"]
    expect(
      purchTrace?.tier1Matches.some(
        (m) => m.scope === "adjacent_period" && m.invoices[0].soHD === "601"
      )
    ).toBe(true)
  })

  it("groups multi-line invoices, recalculates live after exclusion, and finds matching combinations", async () => {
    const { findMatchingCombinations } = await import("./reconcile")
    const ledger = parseYearlyLedgerWorkbook(makeYearlyWorkbookBuffer(), "BangKe_2025.xlsx")
    const xmlOptions = parseTongHopExcel01(makeTongHopExcelBuffer(), "Tong_hop_01GTGT.xlsm")

    const before = reconcileYearlyLedger({
      yearlyLedger: ledger,
      xmlOptions,
      year: 2025,
      periodType: "quarter",
    })
    const q1Before = before.periods[0]
    expect(q1Before.status).toBe("mismatch")

    const salesCombos = findMatchingCombinations({
      groups: q1Before.report!.salesGroups,
      targetPreTax: 2500000,
      targetTax: 250000,
    })
    expect(salesCombos.length).toBeGreaterThan(0)
    expect(salesCombos[0].matchesBoth).toBe(true)
    expect(salesCombos[0].groups[0].soHD).toBe("0000103")

    const dup501 = q1Before.report!.purchaseGroups.find((g) => g.soHD === "501" && g.groupKey.endsWith("#2"))!
    expect(dup501).toBeDefined()

    const after = reconcileYearlyLedger({
      yearlyLedger: ledger,
      xmlOptions,
      year: 2025,
      periodType: "quarter",
      excludedInvoices: {
        [salesCombos[0].groups[0].groupKey]: { reason: "HĐ hủy / thay thế" },
        [dup501.groupKey]: { reason: "HĐ trùng" },
      },
    })
    const q1After = after.periods[0]
    expect(q1After.status).toBe("match")
    expect(q1After.excludedCount).toBe(2)
    expect(q1After.diffSalesTH).toBe(0)
    expect(q1After.diffPurchaseTH).toBe(0)
  })
})
