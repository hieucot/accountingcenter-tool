import { describe, expect, it } from "vitest"

import type { TaxRecord } from "@/tools/tax-xml/engine/types"
import { aggregateTaxObligations } from "./aggregator"

function makeDecl(partial: Partial<TaxRecord> & { rawXml: string }): TaxRecord {
  return {
    id: crypto.randomUUID(),
    relPath: partial.oldName || "tk.xml",
    oldName: partial.oldName || "tk.xml",
    newName: partial.newName || "tk.xml",
    category: "TK",
    status: "DA_CHUAN",
    note: "",
    summary: "",
    checked: false,
    meta: partial.meta ?? {},
    rawXml: partial.rawXml,
  }
}

function makeGnt(opts: {
  submitDate: string
  kyThue: string
  maNdkt: string
  tienPnop: number
  ndungNop?: string
}): TaxRecord {
  return {
    id: crypto.randomUUID(),
    relPath: "gnt.xml",
    oldName: "gnt.xml",
    newName: "gnt.xml",
    category: "GNT",
    status: "DA_CHUAN",
    note: "",
    summary: "",
    checked: false,
    rawXml: "",
    meta: {
      submitDate: opts.submitDate,
      tongTien: opts.tienPnop,
      mst: "0100123456",
      tenNnop: "CONG TY TEST",
      rows: [
        {
          soTkTbQd: "",
          maNdkt: opts.maNdkt,
          maChuong: "754",
          kyThue: opts.kyThue,
          ndungNop: opts.ndungNop || "",
          tienPnop: opts.tienPnop,
          ghiChu: "",
        },
      ],
    },
  }
}

describe("aggregateTaxObligations", () => {
  it("resolves effective amended declaration and matches GNT payments across tax types", () => {
    const gtgtOrig = makeDecl({
      oldName: "Q1_orig.xml",
      meta: {
        mst: "0100123456",
        tenNNT: "CONG TY TEST",
        formCode: "01-GTGT",
        year: "2025",
        period: "Q1",
        submitStatus: "ChinhThuc",
        soLan: 0,
        submitDate: "2025-04-20",
        hasSig: true,
      },
      rawXml: "<HSoThueDTu><CTieuTKhaiChinh><ct40>10000000</ct40><ct43>0</ct43></CTieuTKhaiChinh></HSoThueDTu>",
    })

    const gtgtBs1 = makeDecl({
      oldName: "Q1_bs1.xml",
      meta: {
        mst: "0100123456",
        tenNNT: "CONG TY TEST",
        formCode: "01-GTGT",
        year: "2025",
        period: "Q1",
        submitStatus: "BS_L1",
        soLan: 1,
        submitDate: "2025-05-05",
        hasSig: true,
      },
      rawXml: "<HSoThueDTu><CTieuTKhaiChinh><ct40>15000000</ct40><ct43>0</ct43></CTieuTKhaiChinh></HSoThueDTu>",
    })

    const tndn2025 = makeDecl({
      oldName: "TNDN_2025.xml",
      meta: {
        mst: "0100123456",
        tenNNT: "CONG TY TEST",
        formCode: "03-TNDN",
        year: "2025",
        period: "CaNam",
        submitStatus: "ChinhThuc",
        soLan: 0,
        submitDate: "2026-03-25",
        hasSig: true,
      },
      rawXml: "<HSoThueDTu><maTKhai>892</maTKhai><CTieuTKhaiChinh><ctE>45000000</ctE><ctE1>45000000</ctE1><ctG>20000000</ctG><ctI>25000000</ctI></CTieuTKhaiChinh></HSoThueDTu>",
    })

    const gntGtgt = makeGnt({ submitDate: "2025-04-25", kyThue: "Q1/2025", maNdkt: "1701", tienPnop: 10000000 })
    const gntTndn = makeGnt({ submitDate: "2026-03-28", kyThue: "CN/2025", maNdkt: "1052", tienPnop: 45000000 })

    const report = aggregateTaxObligations([gtgtOrig, gtgtBs1, tndn2025, gntGtgt, gntTndn], "2025")

    const gtgtRow = report.byTaxType.find((r) => r.taxType === "GTGT")!
    const tndnRow = report.byTaxType.find((r) => r.taxType === "TNDN")!

    expect(gtgtRow.payable).toBe(15000000)
    expect(gtgtRow.paid).toBe(10000000)
    expect(gtgtRow.remaining).toBe(5000000)
    expect(tndnRow.payable).toBe(45000000)
    expect(tndnRow.paid).toBe(45000000)
    expect(tndnRow.remaining).toBe(0)
    expect(report.totals.remaining).toBe(5000000)
    expect(report.declarations.filter((d) => d.effective)).toHaveLength(2)
  })

  it("avoids double counting 05-QTT-TNCN when 05-KK-TNCN exists in same year and warns on mismatch", () => {
    const kkQ1 = makeDecl({
      meta: {
        mst: "0100123456",
        formCode: "05-KK-TNCN",
        year: "2025",
        period: "Q1",
        submitStatus: "ChinhThuc",
        soLan: 0,
        submitDate: "2025-04-20",
      },
      rawXml: "<HSoThueDTu><maTKhai>864</maTKhai><CTieuTKhaiChinh><ct27>3000000</ct27></CTieuTKhaiChinh></HSoThueDTu>",
    })

    const qtt2025 = makeDecl({
      meta: {
        mst: "0100123456",
        formCode: "05-QTT-TNCN",
        year: "2025",
        period: "CaNam",
        submitStatus: "ChinhThuc",
        soLan: 0,
        submitDate: "2026-03-25",
      },
      rawXml: "<HSoThueDTu><maTKhai>953</maTKhai><NVuKhauTruThue><ct31>5000000</ct31></NVuKhauTruThue><NVuQToanThay><ct40>0</ct40></NVuQToanThay></HSoThueDTu>",
    })

    const report = aggregateTaxObligations([kkQ1, qtt2025], "2025")
    const tncn = report.byTaxType.find((r) => r.taxType === "TNCN")!
    expect(tncn.payable).toBe(3000000)
    expect(report.warnings.some((w) => w.id === "tncn-diff-2025")).toBe(true)
  })
})
