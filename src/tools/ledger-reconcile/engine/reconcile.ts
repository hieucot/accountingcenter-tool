import { formatDateVN, normalizeDateIso } from "@/tools/bang-ke-compare/engine/parse"
import { periodLabel } from "@/tools/bang-ke/engine/period"
import type { DetailRow, LedgerFile, Period, VatResult } from "@/tools/bang-ke/engine/types"
import { roundHalfUp } from "@/tools/bang-ke/engine/utils"
import { processVatLedger } from "@/tools/bang-ke/engine/vat-ledger"
import { classifyInvoiceRateBucket, sortXml01LatestFirst } from "./parse-sources"
import type {
  CombinationSuggestion,
  DiscrepancyTrace,
  ExclusionEntry,
  InvoiceAnomaly,
  InvoiceGroup,
  InvoiceRateBucket,
  NormalizedInvoice,
  ParsedXml01,
  PeriodReconcileSummary,
  PeriodSummaryStatus,
  RateBucketRow,
  ReconcileInsight,
  ReconcileReport,
  ReconcileRow,
  SuspectMatch,
  Xml01Option,
  YearlyLedgerSource,
  YearlyReconcileReport,
} from "./types"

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
    hasRateDetail: true,
  }
}

export function getIndicatorsFromOption(opt: Xml01Option): ParsedXml01 {
  if (opt.indicators) return opt.indicators
  return parseXml01Indicators(opt.rawXml)
}

/**
 * Gom các dòng hàng liên tiếp của cùng 1 hóa đơn (Ký hiệu + Số HĐ + Ngày + MST) thành 1 InvoiceGroup.
 * Nếu cùng Số HĐ xuất hiện lại không liên tiếp (ví dụ bị nhập trùng ở dòng khác), sẽ tạo group riêng
 * với occurrence index (#2) để có thể tick loại riêng bản trùng mà không xóa nhầm bản gốc.
 */
export function groupInvoicesByKey(
  rows: NormalizedInvoice[],
  excludedInvoices?: Record<string, ExclusionEntry>
): InvoiceGroup[] {
  const groups: InvoiceGroup[] = []
  const occCount = new Map<string, number>()

  for (const r of rows) {
    const prev = groups[groups.length - 1]
    const lastLine = prev ? prev.lines[prev.lines.length - 1] : null
    const sameConsecutiveInv =
      prev &&
      lastLine &&
      prev.soHD &&
      prev.soHD === r.soHD &&
      prev.kyHieu === r.kyHieu &&
      prev.ngayIso === r.ngayIso &&
      prev.mst === r.mst &&
      lastLine.rowNum + 1 === r.rowNum

    if (sameConsecutiveInv) {
      const cloned: NormalizedInvoice = { ...r, groupKey: prev.groupKey }
      prev.lines.push(cloned)
      prev.thanhTien = roundHalfUp(prev.thanhTien + r.thanhTien)
      prev.tienThue = roundHalfUp(prev.tienThue + r.tienThue)
      prev.tongTT = roundHalfUp(prev.tongTT + r.tongTT)
      if (r.ghiChu && !prev.ghiChu.includes(r.ghiChu)) {
        prev.ghiChu = prev.ghiChu ? `${prev.ghiChu}; ${r.ghiChu}` : r.ghiChu
      }
      continue
    }

    const baseSig = `${r.direction}|${r.kyHieu.trim().toUpperCase()}|${r.soHD.trim()}|${r.ngayIso}|${r.mst.trim()}`
    const occ = (occCount.get(baseSig) ?? 0) + 1
    occCount.set(baseSig, occ)
    const groupKey = `${baseSig}|#${occ}`
    const ex = excludedInvoices?.[groupKey]
    const cloned: NormalizedInvoice = { ...r, groupKey }

    groups.push({
      groupKey,
      direction: r.direction,
      rowNum: r.rowNum,
      kyHieu: r.kyHieu,
      soHD: r.soHD,
      ngayIso: r.ngayIso,
      ngayVN: r.ngayVN,
      tenKH: r.tenKH,
      mst: r.mst,
      tenHangSummary: r.tenHang,
      thanhTien: r.thanhTien,
      tienThue: r.tienThue,
      tongTT: r.tongTT,
      thueSuatSummary: r.thueSuat,
      ghiChu: r.ghiChu,
      lines: [cloned],
      excluded: Boolean(ex),
      exclusionReason: ex?.reason ?? "",
      suspectBadge: null,
      suspectNote: "",
    })
  }

  for (const g of groups) {
    if (g.lines.length > 1) {
      const names = Array.from(new Set(g.lines.map((l) => l.tenHang).filter(Boolean)))
      g.tenHangSummary =
        names.length <= 2 ? names.join("; ") : `${names[0]}; ${names[1]} (+${names.length - 2} mặt hàng)`
      const rates = Array.from(new Set(g.lines.map((l) => l.thueSuat).filter(Boolean)))
      g.thueSuatSummary = rates.join(", ")
    }
  }

  return groups
}

/**
 * Tìm tổ hợp 1–5 hóa đơn (chưa bị loại) có tổng Thành tiền khớp mức lệch dương `targetPreTax`
 * (ưu tiên tổ hợp khớp đồng thời cả Thành tiền và Tiền thuế, hoặc có dấu hiệu bất thường).
 * Có cơ chế giới hạn thời gian (timeoutMs) để không bao giờ treo trình duyệt.
 */
export function findMatchingCombinations(opts: {
  groups: InvoiceGroup[]
  targetPreTax: number
  targetTax?: number
  tolerance?: number
  maxSize?: number
  maxResults?: number
  timeoutMs?: number
}): CombinationSuggestion[] {
  const tol = opts.tolerance ?? 10
  const maxSize = opts.maxSize ?? 4
  const maxResults = opts.maxResults ?? 6
  const deadline = Date.now() + (opts.timeoutMs ?? 350)

  const targetPre = Math.abs(opts.targetPreTax)
  const hasTaxTarget = typeof opts.targetTax === "number" && Math.abs(opts.targetTax) > tol
  const targetTax = hasTaxTarget ? Math.abs(opts.targetTax!) : 0

  if (targetPre <= tol && !hasTaxTarget) return []

  // Only consider non-excluded invoices with positive amount <= target + tol
  const pool = opts.groups
    .filter((g) => !g.excluded && g.thanhTien > 0 && (targetPre <= tol || g.thanhTien <= targetPre + tol))
    .sort((a, b) => {
      // Prioritize suspect invoices first, then larger amounts (faster pruning)
      const rank = (g: InvoiceGroup) => (g.suspectBadge === "tier1" ? 0 : g.suspectBadge === "tier2" ? 1 : 2)
      return rank(a) - rank(b) || b.thanhTien - a.thanhTien
    })
    .slice(0, 180)

  const results: CombinationSuggestion[] = []
  const seenKeys = new Set<string>()
  const picked: InvoiceGroup[] = []

  // Precompute suffix sums of remaining largest amounts? Pool isn't strictly sorted by thanhTien due to suspect priority,
  // so compute exact suffix sums of thanhTien for safe upper-bound pruning.
  const suffixPre = new Array<number>(pool.length + 1).fill(0)
  for (let i = pool.length - 1; i >= 0; i--) {
    suffixPre[i] = suffixPre[i + 1] + pool[i].thanhTien
  }

  function recordIfMatch(sumPre: number, sumTax: number) {
    const resPre = targetPre > tol ? Math.abs(sumPre - targetPre) : 0
    const resTax = hasTaxTarget ? Math.abs(sumTax - targetTax) : 0
    const preOk = targetPre <= tol || resPre <= tol
    const taxOk = !hasTaxTarget || resTax <= tol

    if (targetPre > tol && !preOk) return
    if (targetPre <= tol && hasTaxTarget && !taxOk) return

    const key = picked
      .map((g) => g.groupKey)
      .sort()
      .join("||")
    if (seenKeys.has(key)) return
    seenKeys.add(key)

    const matchesBoth = targetPre > tol && hasTaxTarget && preOk && taxOk
    const suspectBonus = picked.reduce((acc, g) => acc + (g.suspectBadge ? 20 : 0), 0)
    const score =
      (matchesBoth ? 100 : 0) +
      suspectBonus -
      picked.length * 10 -
      Math.min(20, resPre + resTax)

    results.push({
      groups: [...picked],
      sumPreTax: roundHalfUp(sumPre),
      sumTax: roundHalfUp(sumTax),
      residualPreTax: roundHalfUp(resPre),
      residualTax: roundHalfUp(resTax),
      matchesBoth,
      score,
    })
  }

  let nodesVisited = 0
  function dfs(startIdx: number, sumPre: number, sumTax: number) {
    if (results.length >= maxResults * 3) return
    if ((++nodesVisited & 511) === 0 && Date.now() > deadline) return

    if (picked.length > 0) {
      recordIfMatch(sumPre, sumTax)
    }
    if (picked.length >= maxSize) return
    if (targetPre > tol && sumPre > targetPre + tol) return
    if (targetPre > tol && sumPre + suffixPre[startIdx] < targetPre - tol) return

    for (let i = startIdx; i < pool.length; i++) {
      const g = pool[i]
      if (targetPre > tol && sumPre + g.thanhTien > targetPre + tol) continue
      picked.push(g)
      dfs(i + 1, sumPre + g.thanhTien, sumTax + g.tienThue)
      picked.pop()
      if (results.length >= maxResults * 3) return
    }
  }

  dfs(0, 0, 0)

  return results
    .sort((a, b) => b.score - a.score || a.groups.length - b.groups.length || a.residualPreTax - b.residualPreTax)
    .slice(0, maxResults)
}

function summarizeRatesFromInvoices(
  invoices: NormalizedInvoice[],
  direction: "sales" | "purchase"
): RateBucketRow[] {
  const order: InvoiceRateBucket[] = ["KCT", "0%", "5%", "8%", "10%", "OTHER"]
  const labels: Record<InvoiceRateBucket, string> = {
    KCT: "KCT / KKKNT",
    "0%": "Thuế suất 0%",
    "5%": "Thuế suất 5%",
    "8%": "Thuế suất 8%",
    "10%": "Thuế suất 10%",
    OTHER: "Khác",
  }
  const map = new Map<InvoiceRateBucket, { rowCount: number; preTax: number; tax: number }>()
  for (const k of order) map.set(k, { rowCount: 0, preTax: 0, tax: 0 })

  for (const r of invoices) {
    if (r.thanhTien === 0 && r.tienThue === 0 && !r.tenHang) continue
    const cur = map.get(r.rateBucket)!
    cur.rowCount++
    cur.preTax += r.thanhTien
    cur.tax += r.tienThue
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

function detailRowsToNormalized(
  detailRows: DetailRow[],
  direction: "sales" | "purchase"
): NormalizedInvoice[] {
  return detailRows.map((r, idx) => {
    const ngayIso = normalizeDateIso(r.ngay)
    const m = ngayIso.match(/^(\d{4})-(\d{2})-(\d{2})$/)
    const year = m ? Number(m[1]) : null
    const month = m ? Number(m[2]) : null
    const quarter = month ? Math.floor((month - 1) / 3) + 1 : null
    const rateBucket = classifyInvoiceRateBucket(r.tsLabel)
    const thanhTien = roundHalfUp(r.tt)
    const tienThue = roundHalfUp(r.tax)
    return {
      id: `${direction}-detail-${idx}`,
      direction,
      rowNum: idx + 1,
      kyHieu: r.kyHieu,
      soHD: String(r.soHD ?? "").trim(),
      ngayIso,
      ngayVN: formatDateVN(ngayIso),
      year,
      month,
      quarter,
      tenKH: r.tenKH,
      mst: r.mst,
      tenHang: r.tenHang,
      thanhTien,
      thueSuat: typeof r.tsLabel === "number" ? `${Math.round(r.tsLabel * 100)}%` : String(r.tsLabel || ""),
      rateBucket,
      tienThue,
      tongTT: roundHalfUp(thanhTien + tienThue),
      ghiChu: r.ghiChu,
    }
  })
}

function statusOf(diff: number, infoOnly = false): ReconcileRow["status"] {
  if (infoOnly && Math.abs(diff) > 10) return "info"
  const abs = Math.abs(diff)
  if (abs === 0) return "match"
  if (abs <= 10) return "rounding"
  return "mismatch"
}

function stripAccentsLower(s: string): string {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
}

interface IndicatorFilterSpec {
  direction: "sales" | "purchase"
  field: "preTax" | "tax"
  matchRate: (b: InvoiceRateBucket) => boolean
}

const INDICATOR_SPECS: Record<string, IndicatorFilterSpec> = {
  "[23]": { direction: "purchase", field: "preTax", matchRate: () => true },
  "[24]": { direction: "purchase", field: "tax", matchRate: () => true },
  "[25]": { direction: "purchase", field: "tax", matchRate: () => true },
  "[26]": { direction: "sales", field: "preTax", matchRate: (b) => b === "KCT" },
  "[27]": { direction: "sales", field: "preTax", matchRate: (b) => b !== "KCT" },
  "[28]": { direction: "sales", field: "tax", matchRate: (b) => b !== "KCT" },
  "[29]": { direction: "sales", field: "preTax", matchRate: (b) => b === "0%" },
  "[30]": { direction: "sales", field: "preTax", matchRate: (b) => b === "5%" },
  "[31]": { direction: "sales", field: "tax", matchRate: (b) => b === "5%" },
  "[32+32a]": { direction: "sales", field: "preTax", matchRate: (b) => b === "8%" || b === "10%" || b === "OTHER" },
  "[33]": { direction: "sales", field: "tax", matchRate: (b) => b === "8%" || b === "10%" || b === "OTHER" },
  "[34]": { direction: "sales", field: "preTax", matchRate: () => true },
  "[35]": { direction: "sales", field: "tax", matchRate: () => true },
}

function aggregateConsecutiveInvoices(rows: NormalizedInvoice[]): NormalizedInvoice[] {
  const out: NormalizedInvoice[] = []
  for (const r of rows) {
    const prev = out[out.length - 1]
    const sameInv =
      prev &&
      prev.soHD &&
      prev.soHD === r.soHD &&
      prev.kyHieu === r.kyHieu &&
      prev.ngayIso === r.ngayIso &&
      prev.mst === r.mst &&
      prev.rowNum + 1 === r.rowNum
    if (sameInv) {
      prev.thanhTien = roundHalfUp(prev.thanhTien + r.thanhTien)
      prev.tienThue = roundHalfUp(prev.tienThue + r.tienThue)
      prev.tongTT = roundHalfUp(prev.tongTT + r.tongTT)
      if (r.tenHang && !prev.tenHang.includes(r.tenHang)) {
        prev.tenHang = prev.tenHang ? `${prev.tenHang}; ${r.tenHang}` : r.tenHang
      }
      if (r.ghiChu && !prev.ghiChu.includes(r.ghiChu)) {
        prev.ghiChu = prev.ghiChu ? `${prev.ghiChu}; ${r.ghiChu}` : r.ghiChu
      }
    } else {
      out.push({ ...r })
    }
  }
  return out
}

function isInvoiceInPeriod(inv: NormalizedInvoice, period: Period): boolean {
  if (inv.year == null) return false
  if (inv.year !== period.year) return false
  if (period.type === "quarter") return inv.quarter === period.num
  return inv.month === period.num
}

function detectTier2Anomalies(
  rawRows: NormalizedInvoice[],
  period: Period
): InvoiceAnomaly[] {
  const anomalies: InvoiceAnomaly[] = []
  const seenByKey = new Map<string, NormalizedInvoice[]>()

  for (const inv of rawRows) {
    if (inv.ngayIso && !isInvoiceInPeriod(inv, period)) {
      anomalies.push({
        invoice: inv,
        type: "out_of_period",
        reason: `Ngày HĐ ${inv.ngayVN || inv.ngayIso} không thuộc kỳ ${periodLabel(period)}`,
      })
    }

    const text = stripAccentsLower(`${inv.ghiChu} ${inv.tenHang}`)
    if (
      text.includes("thay the") ||
      text.includes("dieu chinh") ||
      text.includes("bi huy") ||
      text.includes("da huy") ||
      text.includes("xoa bo") ||
      /\bhuy\b/.test(text)
    ) {
      anomalies.push({
        invoice: inv,
        type: "status_flag",
        reason: `Ghi chú/trạng thái đặc biệt: "${inv.ghiChu || inv.tenHang}"`,
      })
    }

    const rateNum =
      inv.rateBucket === "0%"
        ? 0
        : inv.rateBucket === "5%"
          ? 0.05
          : inv.rateBucket === "8%"
            ? 0.08
            : inv.rateBucket === "10%"
              ? 0.1
              : null
    if (rateNum !== null && inv.thanhTien !== 0) {
      const expected = roundHalfUp(inv.thanhTien * rateNum)
      const delta = Math.abs(inv.tienThue - expected)
      const tol = Math.max(100, Math.abs(inv.thanhTien) * 0.002)
      if (delta > tol) {
        anomalies.push({
          invoice: inv,
          type: "tax_mismatch",
          reason: `Thuế GTGT (${inv.tienThue.toLocaleString("vi-VN")} đ) lệch so với ${inv.rateBucket} × Thành tiền (${expected.toLocaleString("vi-VN")} đ)`,
        })
      }
    }

    if (inv.soHD) {
      const key = `${inv.mst.trim().toUpperCase()}::${inv.kyHieu.trim().toUpperCase()}::${inv.soHD.trim().replace(/^0+/, "") || inv.soHD.trim()}`
      const list = seenByKey.get(key)
      if (list) list.push(inv)
      else seenByKey.set(key, [inv])
    }
  }

  for (const group of seenByKey.values()) {
    if (group.length < 2) continue
    const first = group[0]
    for (let i = 1; i < group.length; i++) {
      const cur = group[i]
      const prev = group[i - 1]
      const nonConsecutive = cur.rowNum - prev.rowNum > 1
      const sameExactAmount =
        cur.ngayIso === first.ngayIso &&
        cur.thanhTien === first.thanhTien &&
        cur.tienThue === first.tienThue &&
        cur.thanhTien !== 0
      const diffDate = cur.ngayIso !== first.ngayIso
      if (nonConsecutive || sameExactAmount || diffDate) {
        anomalies.push({
          invoice: cur,
          type: "duplicate",
          reason: `Trùng Số HĐ ${cur.soHD}${cur.mst ? ` (MST ${cur.mst})` : ""} với dòng ${first.rowNum}`,
        })
      }
    }
  }

  return anomalies
}

export function traceIndicatorDiscrepancy(opts: {
  row: ReconcileRow
  period: Period
  currentInvoices: NormalizedInvoice[]
  adjacentInvoices?: { periodLabel: string; invoices: NormalizedInvoice[] }[]
  tolerance?: number
}): DiscrepancyTrace | null {
  const spec = INDICATOR_SPECS[opts.row.code]
  if (!spec) return null

  const tol = opts.tolerance ?? 10
  const target = Math.abs(opts.row.diff)
  const directionHint: SuspectMatch["directionHint"] =
    opts.row.diff > 0 ? "excess_in_ledger" : "missing_in_ledger"

  const bucketRaw = opts.currentInvoices.filter(
    (inv) => inv.direction === spec.direction && spec.matchRate(inv.rateBucket)
  )
  const bucketGrouped = aggregateConsecutiveInvoices(bucketRaw)

  const valOf = (inv: NormalizedInvoice) => (spec.field === "preTax" ? inv.thanhTien : inv.tienThue)

  const tier1Matches: SuspectMatch[] = []
  const seenMatchKeys = new Set<string>()

  if (target > tol) {
    for (const inv of bucketGrouped) {
      const v = Math.abs(valOf(inv))
      if (v === 0) continue
      const residual = Math.abs(v - target)
      if (residual <= tol) {
        const mk = `s:${inv.kyHieu}:${inv.soHD}:${inv.ngayIso}:${v}`
        if (seenMatchKeys.has(mk)) continue
        seenMatchKeys.add(mk)
        tier1Matches.push({
          kind: "single",
          field: spec.field,
          scope: "current_period",
          invoices: [inv],
          matchedAmount: v,
          residual,
          directionHint,
          explanation:
            directionHint === "excess_in_ledger"
              ? `Hóa đơn số ${inv.soHD} (${inv.ngayVN || inv.ngayIso}) khớp đúng số tiền thừa trên bảng kê`
              : `Hóa đơn số ${inv.soHD} (${inv.ngayVN || inv.ngayIso}) khớp mức chênh lệch (kiểm tra bị bỏ sót hoặc trùng trên tờ khai)`,
        })
      }
    }

    for (const adj of opts.adjacentInvoices ?? []) {
      const adjBucket = aggregateConsecutiveInvoices(
        adj.invoices.filter((inv) => inv.direction === spec.direction && spec.matchRate(inv.rateBucket))
      )
      for (const inv of adjBucket) {
        const v = Math.abs(valOf(inv))
        if (v === 0) continue
        const residual = Math.abs(v - target)
        if (residual <= tol) {
          const mk = `adj:${adj.periodLabel}:${inv.kyHieu}:${inv.soHD}:${v}`
          if (seenMatchKeys.has(mk)) continue
          seenMatchKeys.add(mk)
          tier1Matches.push({
            kind: "single",
            field: spec.field,
            scope: "adjacent_period",
            periodHint: adj.periodLabel,
            invoices: [inv],
            matchedAmount: v,
            residual,
            directionHint,
            explanation: `Hóa đơn số ${inv.soHD} nằm ở ${adj.periodLabel} (${inv.ngayVN || inv.ngayIso}) khớp đúng mức lệch — có thể bị kê khai lệch kỳ`,
          })
        }
      }
    }

    const candidates = bucketGrouped
      .filter((inv) => {
        const v = Math.abs(valOf(inv))
        return v > 0 && v < target + tol
      })
      .slice(0, 400)

    let pairFound = 0
    for (let i = 0; i < candidates.length && pairFound < 5; i++) {
      const a = candidates[i]
      const va = Math.abs(valOf(a))
      for (let j = i + 1; j < candidates.length && pairFound < 5; j++) {
        const b = candidates[j]
        const vb = Math.abs(valOf(b))
        const sum = va + vb
        const residual = Math.abs(sum - target)
        if (residual <= tol) {
          const mk = `p:${a.id}:${b.id}`
          if (seenMatchKeys.has(mk)) continue
          seenMatchKeys.add(mk)
          pairFound++
          tier1Matches.push({
            kind: "pair",
            field: spec.field,
            scope: "current_period",
            invoices: [a, b],
            matchedAmount: sum,
            residual,
            directionHint,
            explanation: `Tổng 2 hóa đơn số ${a.soHD} + ${b.soHD} khớp đúng mức chênh lệch`,
          })
        }
      }
    }
  }

  tier1Matches.sort((a, b) => {
    const scopeRank = (s: SuspectMatch["scope"]) => (s === "current_period" ? 0 : 1)
    const kindRank = (k: SuspectMatch["kind"]) => (k === "single" ? 0 : 1)
    return (
      scopeRank(a.scope) - scopeRank(b.scope) ||
      kindRank(a.kind) - kindRank(b.kind) ||
      a.residual - b.residual
    )
  })

  const tier2Anomalies = detectTier2Anomalies(bucketRaw, opts.period)

  return {
    code: opts.row.code,
    label: opts.row.label,
    direction: spec.direction,
    field: spec.field,
    diff: opts.row.diff,
    tier1Matches: tier1Matches.slice(0, 10),
    tier2Anomalies,
    tier3Invoices: bucketRaw,
  }
}

function annotateGroupsWithSuspects(
  groups: InvoiceGroup[],
  tracesByCode: Record<string, DiscrepancyTrace>,
  rows: ReconcileRow[]
) {
  const byGroupKey = new Map<string, InvoiceGroup>()
  for (const g of groups) byGroupKey.set(g.groupKey, g)

  for (const r of rows) {
    if (r.status !== "mismatch") continue
    const tr = tracesByCode[r.code]
    if (!tr) continue

    for (const m of tr.tier1Matches) {
      if (m.scope !== "current_period") continue
      for (const inv of m.invoices) {
        const g = inv.groupKey ? byGroupKey.get(inv.groupKey) : undefined
        if (g && !g.excluded) {
          g.suspectBadge = "tier1"
          g.suspectNote = g.suspectNote || `${r.code}: ${m.explanation}`
        }
      }
    }

    for (const a of tr.tier2Anomalies) {
      const g = a.invoice.groupKey ? byGroupKey.get(a.invoice.groupKey) : undefined
      if (g && !g.excluded && !g.suspectBadge) {
        g.suspectBadge = "tier2"
        g.suspectNote = a.reason
      }
    }
  }
}

export function reconcileInvoicesWithXml01(opts: {
  salesInvoices: NormalizedInvoice[]
  purchaseInvoices: NormalizedInvoice[]
  period: Period
  xml: Xml01Option
  excludedInvoices?: Record<string, ExclusionEntry>
  adjacentSales?: { periodLabel: string; invoices: NormalizedInvoice[] }[]
  adjacentPurchase?: { periodLabel: string; invoices: NormalizedInvoice[] }[]
  salesOrig?: { count: number; th: number; tax: number }
  purchOrig?: { count: number; th: number; tax: number }
}): ReconcileReport {
  const x = getIndicatorsFromOption(opts.xml)
  const includeRateDetail = x.hasRateDetail !== false

  const salesGroups = groupInvoicesByKey(opts.salesInvoices, opts.excludedInvoices)
  const purchaseGroups = groupInvoicesByKey(opts.purchaseInvoices, opts.excludedInvoices)

  const activeSales = salesGroups.filter((g) => !g.excluded).flatMap((g) => g.lines)
  const activePurchase = purchaseGroups.filter((g) => !g.excluded).flatMap((g) => g.lines)
  const excludedCount =
    salesGroups.filter((g) => g.excluded).length + purchaseGroups.filter((g) => g.excluded).length

  let pTH = 0
  let pTax = 0
  for (const r of activePurchase) {
    pTH += r.thanhTien
    pTax += r.tienThue
  }
  pTH = roundHalfUp(pTH)
  pTax = roundHalfUp(pTax)

  let sKct = 0
  let s0 = 0
  let s5TH = 0
  let s5Tax = 0
  let s10TH = 0
  let s10Tax = 0
  let sTaxableTH = 0
  let sTaxableTax = 0

  for (const r of activeSales) {
    const b = r.rateBucket
    if (b === "KCT") {
      sKct += r.thanhTien
    } else {
      sTaxableTH += r.thanhTien
      sTaxableTax += r.tienThue
      if (b === "0%") s0 += r.thanhTien
      else if (b === "5%") {
        s5TH += r.thanhTien
        s5Tax += r.tienThue
      } else {
        s10TH += r.thanhTien
        s10Tax += r.tienThue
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
  ]

  if (includeRateDetail) {
    rows.push(
      makeRow("[29]", "Doanh thu bán ra thuế suất 0%", "sales", s0, x.ct29),
      makeRow("[30]", "Doanh thu bán ra thuế suất 5%", "sales", s5TH, x.ct30),
      makeRow("[31]", "Thuế GTGT bán ra thuế suất 5%", "sales", s5Tax, x.ct31),
      makeRow("[32+32a]", "Doanh thu bán ra thuế suất 8% / 10%", "sales", s10TH, x.ct32 + x.ct32a),
      makeRow("[33]", "Thuế GTGT bán ra thuế suất 8% / 10%", "sales", s10Tax, x.ct33)
    )
  }

  rows.push(
    makeRow("[34]", "Tổng doanh thu HHDV bán ra ([26]+[27])", "sales", sTotalTH, x.ct34),
    makeRow("[35]", "Tổng thuế GTGT HHDV bán ra", "sales", sTotalTax, x.ct35),
    makeRow("[36]", "Thuế GTGT phát sinh trong kỳ ([35]-[25])", "summary", roundHalfUp(sTotalTax - pTax), x.ct36)
  )

  const rateBreakdown: RateBucketRow[] = [
    ...summarizeRatesFromInvoices(activeSales, "sales"),
    ...summarizeRatesFromInvoices(activePurchase, "purchase"),
  ]

  const tracesByCode: Record<string, DiscrepancyTrace> = {}
  for (const r of rows) {
    const spec = INDICATOR_SPECS[r.code]
    if (!spec) continue
    const trace = traceIndicatorDiscrepancy({
      row: r,
      period: opts.period,
      currentInvoices: spec.direction === "sales" ? activeSales : activePurchase,
      adjacentInvoices: spec.direction === "sales" ? opts.adjacentSales : opts.adjacentPurchase,
    })
    if (trace) tracesByCode[r.code] = trace
  }

  annotateGroupsWithSuspects(salesGroups, tracesByCode, rows)
  annotateGroupsWithSuspects(purchaseGroups, tracesByCode, rows)

  const insights: ReconcileInsight[] = []
  const purchOrigTH = roundHalfUp(opts.purchOrig?.th ?? 0)
  const purchOrigTax = roundHalfUp(opts.purchOrig?.tax ?? 0)
  const salesOrigTH = roundHalfUp(opts.salesOrig?.th ?? 0)
  const salesOrigTax = roundHalfUp(opts.salesOrig?.tax ?? 0)

  if (excludedCount > 0) {
    insights.push({
      id: "excluded-active",
      severity: "info",
      title: `Đang loại trừ ${excludedCount} hóa đơn khỏi bảng kê kỳ này`,
      detail: "Số liệu đối chiếu bên dưới đã trừ các hóa đơn bị loại. Bạn có thể điều chỉnh hoặc khôi phục ở bảng Chi tiết hóa đơn phía dưới.",
    })
  }
  if (purchOrigTH !== 0 || purchOrigTax !== 0) {
    insights.push({
      id: "purch-orig",
      severity: "info",
      title: `Mua vào có HĐ thay thế khác kỳ (${opts.purchOrig?.count ?? 0} HĐ)`,
      detail: `Giá trị đưa về kỳ gốc: ${purchOrigTH.toLocaleString("vi-VN")} đ tiền hàng, ${purchOrigTax.toLocaleString("vi-VN")} đ thuế — không nằm trong [23]/[24] kỳ này.`,
    })
  }
  if (salesOrigTH !== 0 || salesOrigTax !== 0) {
    insights.push({
      id: "sales-orig",
      severity: "info",
      title: `Bán ra có HĐ thay thế khác kỳ (${opts.salesOrig?.count ?? 0} HĐ)`,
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
      title:
        excludedCount > 0
          ? `Sổ sách đã khớp tờ khai 01/GTGT (sau khi loại ${excludedCount} HĐ)`
          : "Sổ sách khớp hoàn toàn với tờ khai 01/GTGT",
      detail: "Toàn bộ chỉ tiêu Mua vào và Bán ra đều khớp (hoặc chỉ lệch làm tròn ≤ 10 đ).",
    })
  } else {
    const exactMatchCodes = mismatchRows
      .filter((r) => (tracesByCode[r.code]?.tier1Matches.length ?? 0) > 0)
      .map((r) => r.code)
    insights.push({
      id: "has-mismatch",
      severity: "warn",
      title: `Phát hiện ${mismatchRows.length} chỉ tiêu chênh lệch trọng yếu (> 10 đ)`,
      detail: exactMatchCodes.length
        ? `Đã định vị được hóa đơn khớp mức lệch tại: ${exactMatchCodes.join(", ")}. Bạn có thể bấm "Soi HĐ lệch" hoặc lọc loại trực tiếp ở bảng Chi tiết hóa đơn bên dưới.`
        : `Kiểm tra lại các chỉ tiêu: ${mismatchRows.map((r) => r.code).join(", ")}. Dùng bảng Chi tiết hóa đơn bên dưới để dò tổ hợp và loại trừ.`,
    })
  }

  const maxAbsDiff = rows.reduce((m, r) => Math.max(m, Math.abs(r.diff)), 0)

  return {
    periodLabel: periodLabel(opts.period),
    xmlInfo: {
      fileName: opts.xml.fileName,
      source: opts.xml.source ?? "xml",
      year: opts.xml.year,
      period: opts.xml.period,
      submitStatus: opts.xml.submitStatus,
      mst: opts.xml.mst,
      tenNNT: opts.xml.tenNNT,
    },
    xmlIndicators: x,
    rows,
    rateBreakdown,
    insights,
    tracesByCode,
    salesGroups,
    purchaseGroups,
    excludedCount,
    totals: {
      matchCount: rows.filter((r) => r.status === "match" || r.status === "rounding").length,
      mismatchCount: mismatchRows.length,
      maxAbsDiff,
      salesOrigPeriodTH: salesOrigTH,
      purchOrigPeriodTH: purchOrigTH,
    },
  }
}

export function reconcileLedgerWithXml01(opts: {
  sales: LedgerFile | null
  purchase: LedgerFile | null
  period: Period
  xml: Xml01Option
  excludedInvoices?: Record<string, ExclusionEntry>
}): ReconcileReport {
  const salesVat: VatResult | null = opts.sales
    ? processVatLedger(opts.sales, { isCompany: true, direction: "sales", period: opts.period })
    : null
  const purchVat: VatResult | null = opts.purchase
    ? processVatLedger(opts.purchase, { isCompany: true, direction: "purchase", period: opts.period })
    : null

  const salesInvoices = detailRowsToNormalized(salesVat?.detailRows ?? [], "sales")
  const purchaseInvoices = detailRowsToNormalized(purchVat?.detailRows ?? [], "purchase")

  return reconcileInvoicesWithXml01({
    salesInvoices,
    purchaseInvoices,
    period: opts.period,
    xml: opts.xml,
    excludedInvoices: opts.excludedInvoices,
    salesOrig: salesVat
      ? { count: salesVat.counts.outOfPeriod, th: salesVat.sums.origTH, tax: salesVat.sums.origTax }
      : undefined,
    purchOrig: purchVat
      ? { count: purchVat.counts.outOfPeriod, th: purchVat.sums.origTH, tax: purchVat.sums.origTax }
      : undefined,
  })
}

export function makePeriodKey(type: Period["type"], num: number): string {
  return type === "quarter" ? `Q${num}` : `T${String(num).padStart(2, "0")}`
}

export function reconcileYearlyLedger(opts: {
  yearlyLedger: YearlyLedgerSource
  xmlOptions: Xml01Option[]
  year: number
  periodType: Period["type"]
  manualXmlByPeriod?: Record<string, string>
  excludedInvoices?: Record<string, ExclusionEntry>
}): YearlyReconcileReport {
  const count = opts.periodType === "quarter" ? 4 : 12
  const salesByPeriod = new Map<string, NormalizedInvoice[]>()
  const purchByPeriod = new Map<string, NormalizedInvoice[]>()
  const unassignedInvoices: NormalizedInvoice[] = []

  for (let i = 1; i <= count; i++) {
    const pk = makePeriodKey(opts.periodType, i)
    salesByPeriod.set(pk, [])
    purchByPeriod.set(pk, [])
  }

  const bucketInvoice = (inv: NormalizedInvoice, map: Map<string, NormalizedInvoice[]>) => {
    if (inv.year !== opts.year) {
      unassignedInvoices.push(inv)
      return
    }
    const idx = opts.periodType === "quarter" ? inv.quarter : inv.month
    if (!idx) {
      unassignedInvoices.push(inv)
      return
    }
    const pk = makePeriodKey(opts.periodType, idx)
    map.get(pk)?.push(inv)
  }

  for (const inv of opts.yearlyLedger.salesInvoices) bucketInvoice(inv, salesByPeriod)
  for (const inv of opts.yearlyLedger.purchaseInvoices) bucketInvoice(inv, purchByPeriod)

  const periods: PeriodReconcileSummary[] = []

  for (let i = 1; i <= count; i++) {
    const pk = makePeriodKey(opts.periodType, i)
    const period: Period = { type: opts.periodType, num: i, year: opts.year }
    const pLabel = periodLabel(period)

    const sInvs = salesByPeriod.get(pk) ?? []
    const pInvs = purchByPeriod.get(pk) ?? []

    const availableXmls = sortXml01LatestFirst(
      opts.xmlOptions.filter((o) => o.year === String(opts.year) && o.period === pk)
    )
    const manualId = opts.manualXmlByPeriod?.[pk]
    const selectedXml =
      (manualId ? availableXmls.find((o) => o.id === manualId) : null) ?? availableXmls[0] ?? null

    const adjacentSales: { periodLabel: string; invoices: NormalizedInvoice[] }[] = []
    const adjacentPurchase: { periodLabel: string; invoices: NormalizedInvoice[] }[] = []
    for (const delta of [-1, 1]) {
      const adjNum = i + delta
      if (adjNum >= 1 && adjNum <= count) {
        const adjKey = makePeriodKey(opts.periodType, adjNum)
        const adjLabel = periodLabel({ type: opts.periodType, num: adjNum, year: opts.year })
        adjacentSales.push({ periodLabel: adjLabel, invoices: salesByPeriod.get(adjKey) ?? [] })
        adjacentPurchase.push({ periodLabel: adjLabel, invoices: purchByPeriod.get(adjKey) ?? [] })
      }
    }

    let report: ReconcileReport | null = null
    let xmlPurchaseTH = 0
    let xmlPurchaseTax = 0
    let xmlSalesTH = 0
    let xmlSalesTax = 0
    let ledgerPurchaseTH = 0
    let ledgerPurchaseTax = 0
    let ledgerSalesTH = 0
    let ledgerSalesTax = 0
    let status: PeriodSummaryStatus = "missing_return"
    let mismatchCount = 0
    let suspectCount = 0
    let excludedCount = 0

    if (selectedXml) {
      const ind = getIndicatorsFromOption(selectedXml)
      xmlPurchaseTH = ind.ct23
      xmlPurchaseTax = ind.ct24
      xmlSalesTH = ind.ct34
      xmlSalesTax = ind.ct35

      report = reconcileInvoicesWithXml01({
        salesInvoices: sInvs,
        purchaseInvoices: pInvs,
        period,
        xml: selectedXml,
        excludedInvoices: opts.excludedInvoices,
        adjacentSales,
        adjacentPurchase,
      })

      excludedCount = report.excludedCount
      ledgerPurchaseTH = report.rows.find((r) => r.code === "[23]")?.ledgerVal ?? 0
      ledgerPurchaseTax = report.rows.find((r) => r.code === "[24]")?.ledgerVal ?? 0
      ledgerSalesTH = report.rows.find((r) => r.code === "[34]")?.ledgerVal ?? 0
      ledgerSalesTax = report.rows.find((r) => r.code === "[35]")?.ledgerVal ?? 0

      mismatchCount = report.totals.mismatchCount
      const hasAnyLedger = sInvs.length > 0 || pInvs.length > 0
      const hasAnyXml = xmlPurchaseTH !== 0 || xmlPurchaseTax !== 0 || xmlSalesTH !== 0 || xmlSalesTax !== 0
      if (!hasAnyLedger && hasAnyXml) {
        status = "missing_ledger"
      } else if (mismatchCount > 0) {
        status = "mismatch"
      } else if (report.rows.some((r) => r.status === "rounding")) {
        status = "rounding"
      } else {
        status = "match"
      }

      const suspectInvIds = new Set<string>()
      for (const r of report.rows) {
        if (r.status !== "mismatch") continue
        const tr = report.tracesByCode[r.code]
        if (!tr) continue
        for (const m of tr.tier1Matches) {
          for (const inv of m.invoices) suspectInvIds.add(inv.id)
        }
        for (const a of tr.tier2Anomalies) suspectInvIds.add(a.invoice.id)
      }
      suspectCount = suspectInvIds.size
    } else {
      const sGroups = groupInvoicesByKey(sInvs, opts.excludedInvoices)
      const pGroups = groupInvoicesByKey(pInvs, opts.excludedInvoices)
      excludedCount = sGroups.filter((g) => g.excluded).length + pGroups.filter((g) => g.excluded).length
      ledgerPurchaseTH = roundHalfUp(pGroups.filter((g) => !g.excluded).reduce((s, x) => s + x.thanhTien, 0))
      ledgerPurchaseTax = roundHalfUp(pGroups.filter((g) => !g.excluded).reduce((s, x) => s + x.tienThue, 0))
      ledgerSalesTH = roundHalfUp(sGroups.filter((g) => !g.excluded).reduce((s, x) => s + x.thanhTien, 0))
      ledgerSalesTax = roundHalfUp(sGroups.filter((g) => !g.excluded).reduce((s, x) => s + x.tienThue, 0))
      status = "missing_return"
    }

    periods.push({
      periodKey: pk,
      period,
      periodLabel: pLabel,
      availableXmls,
      selectedXml,
      salesCount: sInvs.length,
      purchaseCount: pInvs.length,
      excludedCount,
      report,
      ledgerPurchaseTH,
      xmlPurchaseTH,
      diffPurchaseTH: roundHalfUp(ledgerPurchaseTH - xmlPurchaseTH),
      ledgerPurchaseTax,
      xmlPurchaseTax,
      diffPurchaseTax: roundHalfUp(ledgerPurchaseTax - xmlPurchaseTax),
      ledgerSalesTH,
      xmlSalesTH,
      diffSalesTH: roundHalfUp(ledgerSalesTH - xmlSalesTH),
      ledgerSalesTax,
      xmlSalesTax,
      diffSalesTax: roundHalfUp(ledgerSalesTax - xmlSalesTax),
      status,
      mismatchCount,
      suspectCount,
    })
  }

  const sumField = (fn: (p: PeriodReconcileSummary) => number) =>
    roundHalfUp(periods.reduce((acc, p) => acc + fn(p), 0))

  const ledgerPurchaseTH = sumField((p) => p.ledgerPurchaseTH)
  const xmlPurchaseTH = sumField((p) => p.xmlPurchaseTH)
  const ledgerPurchaseTax = sumField((p) => p.ledgerPurchaseTax)
  const xmlPurchaseTax = sumField((p) => p.xmlPurchaseTax)
  const ledgerSalesTH = sumField((p) => p.ledgerSalesTH)
  const xmlSalesTH = sumField((p) => p.xmlSalesTH)
  const ledgerSalesTax = sumField((p) => p.ledgerSalesTax)
  const xmlSalesTax = sumField((p) => p.xmlSalesTax)

  return {
    year: opts.year,
    periodType: opts.periodType,
    periods,
    unassignedInvoices,
    totals: {
      ledgerPurchaseTH,
      xmlPurchaseTH,
      diffPurchaseTH: roundHalfUp(ledgerPurchaseTH - xmlPurchaseTH),
      ledgerPurchaseTax,
      xmlPurchaseTax,
      diffPurchaseTax: roundHalfUp(ledgerPurchaseTax - xmlPurchaseTax),
      ledgerSalesTH,
      xmlSalesTH,
      diffSalesTH: roundHalfUp(ledgerSalesTH - xmlSalesTH),
      ledgerSalesTax,
      xmlSalesTax,
      diffSalesTax: roundHalfUp(ledgerSalesTax - xmlSalesTax),
      matchedPeriods: periods.filter((p) => p.status === "match" || p.status === "rounding").length,
      mismatchedPeriods: periods.filter((p) => p.status === "mismatch" || p.status === "missing_ledger").length,
      missingReturnPeriods: periods.filter((p) => p.status === "missing_return").length,
      totalSuspects: periods.reduce((acc, p) => acc + p.suspectCount, 0),
      totalExcluded: periods.reduce((acc, p) => acc + p.excludedCount, 0),
    },
  }
}
