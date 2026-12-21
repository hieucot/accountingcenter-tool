import { formatDateVN } from "./parse"
import type {
  CompareDirection,
  CompareInvoice,
  CompareInvoiceRow,
  CompareLineItem,
  CompareMatchMode,
  CompareSideResult,
  CompareStatus,
} from "./types"

export function normalizeInvoiceNo(s: string): string {
  const clean = String(s || "").trim().toUpperCase()
  if (!clean) return ""
  if (/^\d+$/.test(clean)) return clean.replace(/^0+/, "") || "0"
  return clean
}

export function normalizeKyHieu(s: string): string {
  return String(s || "").replace(/\s+/g, "").toUpperCase()
}

export function normalizeMst(s: string): string {
  return String(s || "").replace(/[^0-9-]/g, "").trim()
}

function buildKey(item: CompareLineItem, mode: CompareMatchMode): string {
  const soNorm = normalizeInvoiceNo(item.soHD)
  if (mode === "KY_HIEU_SO_HD") {
    const khNorm = normalizeKyHieu(item.kyHieu)
    if (khNorm) return `${khNorm}||${soNorm}`
  }
  const mstNorm = normalizeMst(item.mst)
  if (mstNorm) return `MST:${mstNorm}||${soNorm}`
  if (item.ngay) return `DATE:${item.ngay}||${soNorm}`
  return `NO:${soNorm}`
}

function groupInvoices(items: CompareLineItem[], mode: CompareMatchMode): Map<string, CompareInvoice> {
  const map = new Map<string, CompareInvoice>()
  for (const it of items) {
    const key = buildKey(it, mode)
    const cur = map.get(key)
    const hasValue = it.thanhTien !== 0 || it.tienThue !== 0 || it.tongTT !== 0
    if (!cur) {
      map.set(key, {
        key,
        kyHieu: it.kyHieu,
        soHD: it.soHD,
        soHDNorm: normalizeInvoiceNo(it.soHD),
        ngay: it.ngay,
        tenKH: it.tenKH,
        mst: it.mst,
        mstNorm: normalizeMst(it.mst),
        thueSuats: it.thueSuat && hasValue ? [it.thueSuat] : [],
        thanhTien: it.thanhTien,
        tienThue: it.tienThue,
        tongTT: it.tongTT,
        items: [it],
      })
    } else {
      cur.thanhTien += it.thanhTien
      cur.tienThue += it.tienThue
      cur.tongTT += it.tongTT
      if (!cur.kyHieu && it.kyHieu) cur.kyHieu = it.kyHieu
      if (!cur.ngay && it.ngay) cur.ngay = it.ngay
      if (!cur.tenKH && it.tenKH) cur.tenKH = it.tenKH
      if (!cur.mst && it.mst) {
        cur.mst = it.mst
        cur.mstNorm = normalizeMst(it.mst)
      }
      if (it.thueSuat && hasValue && !cur.thueSuats.includes(it.thueSuat)) {
        cur.thueSuats.push(it.thueSuat)
      }
      cur.items.push(it)
    }
  }
  for (const inv of map.values()) {
    inv.thueSuats.sort()
  }
  return map
}

function evaluatePair(
  user: CompareInvoice,
  tool: CompareInvoice,
  extraWarnings: string[] = []
): CompareInvoiceRow {
  const diffTT = Math.round(user.thanhTien - tool.thanhTien)
  const diffTax = Math.round(user.tienThue - tool.tienThue)
  const diffPay = Math.round(user.tongTT - tool.tongTT)
  const warnings = [...extraWarnings]

  if (user.ngay && tool.ngay && user.ngay !== tool.ngay) {
    warnings.push(`Lệch ngày HĐ (${formatDateVN(user.ngay)} vs ${formatDateVN(tool.ngay)})`)
  }
  if (user.mstNorm && tool.mstNorm && user.mstNorm !== tool.mstNorm) {
    warnings.push(`Lệch MST (${user.mstNorm} vs ${tool.mstNorm})`)
  }
  if (user.thueSuats.length && tool.thueSuats.length) {
    const a = user.thueSuats.join(", ")
    const b = tool.thueSuats.join(", ")
    if (a !== b) warnings.push(`Lệch thuế suất (${a} vs ${b})`)
  }

  let status: CompareStatus = "MATCH"
  if (diffTT !== 0 || diffTax !== 0 || diffPay !== 0) status = "DIFF_AMOUNT"
  else if (warnings.length > 0) status = "DIFF_META"

  return {
    id: `${user.key}::${tool.key}`,
    key: user.key,
    status,
    warnings,
    user,
    tool,
    diffTT,
    diffTax,
    diffPay,
  }
}

const STATUS_ORDER: Record<CompareStatus, number> = {
  DIFF_AMOUNT: 0,
  ONLY_USER: 1,
  ONLY_TOOL: 2,
  DIFF_META: 3,
  MATCH: 4,
}

export function compareSide(
  direction: CompareDirection,
  userItems: CompareLineItem[],
  toolItems: CompareLineItem[]
): CompareSideResult {
  const userHasKh = userItems.length > 0 && userItems.filter((i) => Boolean(i.kyHieu)).length >= userItems.length * 0.5
  const toolHasKh = toolItems.length > 0 && toolItems.filter((i) => Boolean(i.kyHieu)).length >= toolItems.length * 0.5
  const matchMode: CompareMatchMode = userHasKh && toolHasKh ? "KY_HIEU_SO_HD" : "MST_SO_HD"

  const userMap = groupInvoices(userItems, matchMode)
  const toolMap = groupInvoices(toolItems, matchMode)

  const rows: CompareInvoiceRow[] = []
  const matchedToolKeys = new Set<string>()
  const unmatchedUser: CompareInvoice[] = []

  // Pass 1: exact primary key match
  for (const [k, uInv] of userMap.entries()) {
    const tInv = toolMap.get(k)
    if (tInv) {
      matchedToolKeys.add(k)
      rows.push(evaluatePair(uInv, tInv))
    } else {
      unmatchedUser.push(uInv)
    }
  }

  const unmatchedTool: CompareInvoice[] = []
  for (const [k, tInv] of toolMap.entries()) {
    if (!matchedToolKeys.has(k)) unmatchedTool.push(tInv)
  }

  // Pass 2: fallback match by Số HĐ + Ngày HĐ (handles retail invoices where one side has blank MST/CCCD)
  const usedToolFallback = new Set<string>()
  const stillUnmatchedUser: CompareInvoice[] = []
  for (const uInv of unmatchedUser) {
    const candidates = unmatchedTool.filter(
      (tInv) =>
        !usedToolFallback.has(tInv.key) &&
        tInv.soHDNorm === uInv.soHDNorm &&
        Boolean(uInv.ngay) &&
        tInv.ngay === uInv.ngay
    )
    if (candidates.length === 1) {
      const tInv = candidates[0]
      usedToolFallback.add(tInv.key)
      const note =
        uInv.mstNorm !== tInv.mstNorm
          ? "Khớp theo Số HĐ + Ngày (MST 1 bên trống/khác)"
          : "Khớp theo Số HĐ + Ngày (Ký hiệu khác)"
      rows.push(evaluatePair(uInv, tInv, [note]))
    } else {
      stillUnmatchedUser.push(uInv)
    }
  }

  for (const uInv of stillUnmatchedUser) {
    rows.push({
      id: `user::${uInv.key}`,
      key: uInv.key,
      status: "ONLY_USER",
      warnings: ["Chỉ có trong bảng kê của bạn"],
      user: uInv,
      tool: null,
      diffTT: Math.round(uInv.thanhTien),
      diffTax: Math.round(uInv.tienThue),
      diffPay: Math.round(uInv.tongTT),
    })
  }

  for (const tInv of unmatchedTool) {
    if (usedToolFallback.has(tInv.key)) continue
    rows.push({
      id: `tool::${tInv.key}`,
      key: tInv.key,
      status: "ONLY_TOOL",
      warnings: ["Chỉ có trong bảng kê của tool"],
      user: null,
      tool: tInv,
      diffTT: -Math.round(tInv.thanhTien),
      diffTax: -Math.round(tInv.tienThue),
      diffPay: -Math.round(tInv.tongTT),
    })
  }

  rows.sort((a, b) => {
    const so = STATUS_ORDER[a.status] - STATUS_ORDER[b.status]
    if (so !== 0) return so
    const da = a.user?.ngay || a.tool?.ngay || ""
    const db = b.user?.ngay || b.tool?.ngay || ""
    if (da !== db) return da.localeCompare(db)
    const na = a.user?.soHDNorm || a.tool?.soHDNorm || ""
    const nb = b.user?.soHDNorm || b.tool?.soHDNorm || ""
    return na.localeCompare(nb, undefined, { numeric: true })
  })

  const sumInv = (m: Map<string, CompareInvoice>) => {
    let tt = 0, tax = 0, pay = 0
    for (const inv of m.values()) {
      tt += inv.thanhTien
      tax += inv.tienThue
      pay += inv.tongTT
    }
    return { tt: Math.round(tt), tax: Math.round(tax), pay: Math.round(pay) }
  }

  const uSum = sumInv(userMap)
  const tSum = sumInv(toolMap)

  return {
    direction,
    matchMode,
    userInvoiceCount: userMap.size,
    toolInvoiceCount: toolMap.size,
    matchCount: rows.filter((r) => r.status === "MATCH").length,
    diffAmountCount: rows.filter((r) => r.status === "DIFF_AMOUNT").length,
    diffMetaCount: rows.filter((r) => r.status === "DIFF_META").length,
    onlyUserCount: rows.filter((r) => r.status === "ONLY_USER").length,
    onlyToolCount: rows.filter((r) => r.status === "ONLY_TOOL").length,
    userTT: uSum.tt,
    userTax: uSum.tax,
    userPay: uSum.pay,
    toolTT: tSum.tt,
    toolTax: tSum.tax,
    toolPay: tSum.pay,
    diffTT: uSum.tt - tSum.tt,
    diffTax: uSum.tax - tSum.tax,
    diffPay: uSum.pay - tSum.pay,
    rows,
  }
}
