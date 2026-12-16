import { periodLabel } from "@/tools/bang-ke/engine/period"
import type { DetailRow, LedgerFile, Period, VatResult } from "@/tools/bang-ke/engine/types"
import { roundHalfUp } from "@/tools/bang-ke/engine/utils"
import { processVatLedger } from "@/tools/bang-ke/engine/vat-ledger"
import type {
  RateBucketRow,
  ReconcileInsight,
  ReconcileReport,
  ReconcileRow,
  Xml01Option,
} from "./types"

interface ParsedXml01 {
  ct22: number
  ct23: number
  ct24: number
  ct25: number
  ct26: number
  ct27: number
  ct28: number
  ct29: number
  ct30: number
  ct31: number
  ct32: number
  ct32a: number
  ct33: number
  ct34: number
  ct35: number
  ct36: number
  ct37: number
  ct38: number
  ct40: number
  ct43: number
}

export function parseXml01Indicators(rawXml: string): ParsedXml01 {
  let n: (tag: string) => number
  let hasTag: (tag: string) => boolean
  if (typeof DOMParser !== "undefined") {
    const doc = new DOMParser().parseFromString(rawXml, "text/xml")
    hasTag = (tag: string) => Boolean(doc.getElementsByTagName(tag)[0])
    n = (tag: string) => {
      const el = doc.getElementsByTagName(tag)[0]
      if (!el || el.children.length > 0) return 0
      return Number((el.textContent || "").trim()) || 0
    }
  } else {
    const readLeaf = (tag: string): string | null => {
      const esc = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      const m = rawXml.match(new RegExp(`<${esc}\\b[^>]*>\\s*([^<]*)\\s*</${esc}>`, "i"))
      return m ? m[1].trim() : null
    }
    hasTag = (tag: string) => readLeaf(tag) !== null
    n = (tag: string) => Number(readLeaf(tag) ?? 0) || 0
  }
  const ct26 = n("ct26")
  const ct29 = n("ct29")
  const ct30 = n("ct30")
  const ct31 = n("ct31")
  const ct32 = n("ct32")
  const ct32a = n("ct32a")
  const ct33 = n("ct33")
  const ct27 = n("ct27") || ct29 + ct30 + ct32 + ct32a
  const ct28 = n("ct28") || ct31 + ct33
  const ct34 = n("ct34") || ct26 + ct27
  const ct35 = n("ct35") || ct28
  const ct25 = n("ct25")
  const ct36 = hasTag("ct36") ? n("ct36") : ct35 - ct25

  return {
    ct22: n("ct22"),
    ct23: n("ct23"),
    ct24: n("ct24"),
    ct25,
    ct26,
    ct27,
    ct28,
    ct29,
    ct30,
    ct31,
    ct32,
    ct32a,
    ct33,
    ct34,
    ct35,
    ct36,
    ct37: n("ct37"),
    ct38: n("ct38"),
    ct40: n("ct40"),
    ct43: n("ct43"),
  }
}

function classifyRateBucket(tsLabel: string | number): "KCT" | "0%" | "5%" | "8%" | "10%" | "OTHER" {
  if (typeof tsLabel === "number") {
    const pct = Math.round(tsLabel * 100)
    if (pct === 0) return "0%"
    if (pct === 5) return "5%"
    if (pct === 8) return "8%"
    if (pct === 10) return "10%"
    return "OTHER"
  }
  const s = String(tsLabel || "").trim().toUpperCase()
  if (!s || s === "KCT" || s === "KKKNT") return "KCT"
  if (s === "0%" || s === "0") return "0%"
  if (s === "5%" || s === "5") return "5%"
  if (s === "8%" || s === "8") return "8%"
  if (s === "10%" || s === "10") return "10%"
  return "OTHER"
}

function summarizeRates(detailRows: DetailRow[], direction: "sales" | "purchase"): RateBucketRow[] {
  const order = ["KCT", "0%", "5%", "8%", "10%", "OTHER"] as const
  const labels: Record<(typeof order)[number], string> = {
    KCT: "KCT / KKKNT",
    "0%": "Thuế suất 0%",
    "5%": "Thuế suất 5%",
    "8%": "Thuế suất 8%",
    "10%": "Thuế suất 10%",
    OTHER: "Khác",
  }
  const map = new Map<(typeof order)[number], { rowCount: number; preTax: number; tax: number }>()
  for (const k of order) map.set(k, { rowCount: 0, preTax: 0, tax: 0 })

  for (const r of detailRows) {
    if (r.tt === 0 && r.tax === 0 && !r.tenHang) continue
    const k = classifyRateBucket(r.tsLabel)
    const cur = map.get(k)!
    cur.rowCount++
    cur.preTax += r.tt
    cur.tax += r.tax
  }

  return order
    .map((k) => {
      const v = map.get(k)!
      return {
        direction,
        rateLabel: labels[k],
        rowCount: v.rowCount,
        preTax: roundHalfUp(v.preTax),
        tax: roundHalfUp(v.tax),
      }
    })
    .filter((r) => r.rowCount > 0)
}

function statusOf(diff: number, infoOnly = false): ReconcileRow["status"] {
  if (infoOnly && Math.abs(diff) > 10) return "info"
  const abs = Math.abs(diff)
  if (abs === 0) return "match"
  if (abs <= 10) return "rounding"
  return "mismatch"
}

export function reconcileLedgerWithXml01(opts: {
  sales: LedgerFile | null
  purchase: LedgerFile | null
  period: Period
  xml: Xml01Option
}): ReconcileReport {
  const x = parseXml01Indicators(opts.xml.rawXml)

  const salesVat: VatResult | null = opts.sales
    ? processVatLedger(opts.sales, { isCompany: true, direction: "sales", period: opts.period })
    : null
  const purchVat: VatResult | null = opts.purchase
    ? processVatLedger(opts.purchase, { isCompany: true, direction: "purchase", period: opts.period })
    : null

  const pTH = roundHalfUp(purchVat?.sums.outTH ?? 0)
  const pTax = roundHalfUp(purchVat?.sums.outTax ?? 0)

  // Split sales detail rows by rate buckets
  let sKct = 0
  let s0 = 0
  let s5TH = 0
  let s5Tax = 0
  let s10TH = 0
  let s10Tax = 0
  let sTaxableTH = 0
  let sTaxableTax = 0

  for (const r of salesVat?.detailRows ?? []) {
    const b = classifyRateBucket(r.tsLabel)
    if (b === "KCT") {
      sKct += r.tt
    } else {
      sTaxableTH += r.tt
      sTaxableTax += r.tax
      if (b === "0%") s0 += r.tt
      else if (b === "5%") {
        s5TH += r.tt
        s5Tax += r.tax
      } else {
        s10TH += r.tt
        s10Tax += r.tax
      }
    }
  }

  sKct = roundHalfUp(sKct)
  s0 = roundHalfUp(s0)
  s5TH = roundHalfUp(s5TH)
  s5Tax = roundHalfUp(s5Tax)
  s10TH = roundHalfUp(s10TH)
  s10Tax = roundHalfUp(s10Tax)
  sTaxableTH = roundHalfUp(sTaxableTH)
  sTaxableTax = roundHalfUp(sTaxableTax)
  const sTotalTH = roundHalfUp(sKct + sTaxableTH)
  const sTotalTax = roundHalfUp(sTaxableTax)

  const makeRow = (
    code: string,
    label: string,
    section: ReconcileRow["section"],
    ledgerVal: number,
    xmlVal: number,
    note = "",
    infoOnly = false
  ): ReconcileRow => {
    const diff = roundHalfUp(ledgerVal - xmlVal)
    return {
      code,
      label,
      section,
      ledgerVal,
      xmlVal,
      diff,
      status: statusOf(diff, infoOnly),
      note,
    }
  }

  const rows: ReconcileRow[] = [
    makeRow("[23]", "Giá trị HHDV mua vào (chưa thuế)", "purchase", pTH, x.ct23),
    makeRow("[24]", "Thuế GTGT của HHDV mua vào", "purchase", pTax, x.ct24),
    makeRow(
      "[25]",
      "Thuế GTGT được khấu trừ kỳ này",
      "purchase",
      pTax,
      x.ct25,
      x.ct25 < x.ct24 ? "Tờ khai chỉ khấu trừ một phần (phân bổ KCT / loại trừ không đủ ĐK)" : "",
      x.ct25 < x.ct24 && Math.abs(pTax - x.ct24) <= 10
    ),
    makeRow("[26]", "Doanh thu bán ra không chịu thuế (KCT / KKKNT)", "sales", sKct, x.ct26),
    makeRow("[27]", "Doanh thu bán ra chịu thuế GTGT", "sales", sTaxableTH, x.ct27),
    makeRow("[28]", "Thuế GTGT HHDV bán ra", "sales", sTotalTax, x.ct28),
    makeRow("[29]", "Doanh thu bán ra thuế suất 0%", "sales", s0, x.ct29),
    makeRow("[30]", "Doanh thu bán ra thuế suất 5%", "sales", s5TH, x.ct30),
    makeRow("[31]", "Thuế GTGT bán ra thuế suất 5%", "sales", s5Tax, x.ct31),
    makeRow("[32+32a]", "Doanh thu bán ra thuế suất 8% / 10%", "sales", s10TH, x.ct32 + x.ct32a),
    makeRow("[33]", "Thuế GTGT bán ra thuế suất 8% / 10%", "sales", s10Tax, x.ct33),
    makeRow("[34]", "Tổng doanh thu HHDV bán ra ([26]+[27])", "sales", sTotalTH, x.ct34),
    makeRow("[35]", "Tổng thuế GTGT HHDV bán ra", "sales", sTotalTax, x.ct35),
    makeRow("[36]", "Thuế GTGT phát sinh trong kỳ ([35]-[25])", "summary", roundHalfUp(sTotalTax - pTax), x.ct36),
  ]

  const rateBreakdown: RateBucketRow[] = [
    ...(salesVat ? summarizeRates(salesVat.detailRows, "sales") : []),
    ...(purchVat ? summarizeRates(purchVat.detailRows, "purchase") : []),
  ]

  const insights: ReconcileInsight[] = []
  const purchOrigTH = roundHalfUp(purchVat?.sums.origTH ?? 0)
  const purchOrigTax = roundHalfUp(purchVat?.sums.origTax ?? 0)
  const salesOrigTH = roundHalfUp(salesVat?.sums.origTH ?? 0)
  const salesOrigTax = roundHalfUp(salesVat?.sums.origTax ?? 0)

  if (purchOrigTH !== 0 || purchOrigTax !== 0) {
    insights.push({
      id: "purch-orig",
      severity: "info",
      title: `Mua vào có HĐ thay thế khác kỳ (${purchVat?.counts.outOfPeriod ?? 0} HĐ)`,
      detail: `Giá trị đưa về kỳ gốc: ${purchOrigTH.toLocaleString("vi-VN")} đ tiền hàng, ${purchOrigTax.toLocaleString("vi-VN")} đ thuế — không nằm trong [23]/[24] kỳ này.`,
    })
  }
  if (salesOrigTH !== 0 || salesOrigTax !== 0) {
    insights.push({
      id: "sales-orig",
      severity: "info",
      title: `Bán ra có HĐ thay thế khác kỳ (${salesVat?.counts.outOfPeriod ?? 0} HĐ)`,
      detail: `Giá trị đưa về kỳ gốc: ${salesOrigTH.toLocaleString("vi-VN")} đ doanh thu, ${salesOrigTax.toLocaleString("vi-VN")} đ thuế.`,
    })
  }

  if (x.ct25 < x.ct24) {
    insights.push({
      id: "ct25-lt-ct24",
      severity: "info",
      title: "Thuế được khấu trừ [25] nhỏ hơn Thuế mua vào [24]",
      detail: `Chênh lệch ${(x.ct24 - x.ct25).toLocaleString("vi-VN")} đ (thường do phân bổ thuế đầu vào dùng chung cho doanh thu KCT hoặc loại trừ HĐ không đủ ĐK khấu trừ).`,
    })
  }

  const mismatchRows = rows.filter((r) => r.status === "mismatch")
  if (mismatchRows.length === 0) {
    insights.push({
      id: "all-match",
      severity: "ok",
      title: "Sổ sách khớp hoàn toàn với tờ khai 01/GTGT",
      detail: "Toàn bộ chỉ tiêu Mua vào [23]-[24] và Bán ra [26]-[36] đều khớp (hoặc chỉ lệch làm tròn ≤ 10 đ).",
    })
  } else {
    insights.push({
      id: "has-mismatch",
      severity: "warn",
      title: `Phát hiện ${mismatchRows.length} chỉ tiêu chênh lệch trọng yếu (> 10 đ)`,
      detail: `Kiểm tra lại các chỉ tiêu: ${mismatchRows.map((r) => r.code).join(", ")}.`,
    })
  }

  const maxAbsDiff = rows.reduce((m, r) => Math.max(m, Math.abs(r.diff)), 0)

  return {
    periodLabel: periodLabel(opts.period),
    xmlInfo: {
      fileName: opts.xml.fileName,
      year: opts.xml.year,
      period: opts.xml.period,
      submitStatus: opts.xml.submitStatus,
      mst: opts.xml.mst,
      tenNNT: opts.xml.tenNNT,
    },
    rows,
    rateBreakdown,
    insights,
    totals: {
      matchCount: rows.filter((r) => r.status === "match" || r.status === "rounding").length,
      mismatchCount: mismatchRows.length,
      maxAbsDiff,
      salesOrigPeriodTH: salesOrigTH,
      purchOrigPeriodTH: purchOrigTH,
    },
  }
}
