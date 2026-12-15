import { readFileSync, existsSync } from "node:fs"
import { resolve } from "node:path"
import * as XLSX from "xlsx"
import { describe, expect, it } from "vitest"

import { buildLedgerFile } from "./detect"
import { SALES_HKD_SCHEMA, VAT_PURCH_SCHEMA } from "./schemas"
import { DEFAULT_HKD_CONFIG, parseMaspRows, processHkdSales } from "./hkd-sales"
import { processVatLedger } from "./vat-ledger"
import { buildHkdWorkbook, buildVatWorkbook } from "./export-excel"
import type { RawRows } from "./types"

const base = resolve(__dirname, "../../../../../legacy/bang-ke")
const rows = (p: string) => {
  const wb = XLSX.read(readFileSync(resolve(base, p)), { type: "buffer" })
  return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: null }) as RawRows
}
const has = existsSync(base)

describe.skipIf(!has)("file mẫu thật (legacy/bang-ke)", () => {
  it("bán ra HKD: xử lý + xuất Excel", async () => {
    const f = buildLedgerFile("ban_ra.xlsx", rows("ban_ra/BangKeChiTiet_01102026-31122026_075077000539_20261209161110922.xlsx"), SALES_HKD_SCHEMA)
    const missing = Object.entries(f.mapping).filter(([, v]) => v < 0).map(([k]) => k)
    console.log("HKD sales header row", f.headerRowIdx, "unmapped:", missing.join(","))
    const masp = parseMaspRows(rows("ban_ra/MASP.xlsx"))
    const res = processHkdSales(f, { masp, config: DEFAULT_HKD_CONFIG, catOverrides: {} })
    console.log("HKD:", res.reconRows.length, "HĐ,", res.detailRows.length, "dòng, lệch:", res.counts.mismatch,
      "chưa mã ngành:", res.findings.filter((x) => x.kind === "category" && x.needsDecision).length,
      "doanh thu:", res.detailRows.reduce((s, r) => s + r.thanhTien, 0))
    expect(res.reconRows.length).toBeGreaterThan(0)
    const buf = await buildHkdWorkbook(res, masp, [])
    expect(buf.byteLength).toBeGreaterThan(1000)
  }, 60000)

  it("mua vào công ty: xử lý + xuất Excel", async () => {
    const f = buildLedgerFile("mua_vao.xlsx", rows("mua_vao/075077000539 HD mua vao 20261209_133829.xlsx"), VAT_PURCH_SCHEMA)
    console.log("Purch unmapped:", Object.entries(f.mapping).filter(([, v]) => v < 0).map(([k]) => k).join(","))
    const res = processVatLedger(f, { isCompany: true, direction: "purchase", period: { type: "quarter", num: 4, year: 2026 } })
    console.log("Mua vào:", res.reconRows.length, "HĐ, lệch:", res.counts.mismatch, "tự sửa:", res.adjustments.length,
      "chưa rõ kỳ:", res.counts.unknownRel, "cảnh báo thuế suất:", res.findings.filter((x) => x.kind === "tax-rate").length,
      "sums:", JSON.stringify(res.sums))
    expect(res.reconRows.length).toBeGreaterThan(0)
    const buf = await buildVatWorkbook(res, f.hdr, [])
    expect(buf.byteLength).toBeGreaterThan(1000)
  }, 60000)
})
