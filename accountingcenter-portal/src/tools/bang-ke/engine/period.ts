import type { Period } from "./types"
import { isValidDate } from "./utils"

export function periodRange(p: Period) {
  const startMonth = p.type === "quarter" ? (p.num - 1) * 3 : p.num - 1
  const endMonth = p.type === "quarter" ? startMonth + 2 : startMonth
  return {
    start: new Date(Date.UTC(p.year, startMonth, 1)),
    end: new Date(Date.UTC(p.year, endMonth + 1, 0, 23, 59, 59)),
  }
}

export function periodLabel(p: Period) {
  return p.type === "quarter" ? `Quý ${p.num}/${p.year}` : `Tháng ${String(p.num).padStart(2, "0")}/${p.year}`
}

export function previousPeriodLabel(p: Period) {
  const max = p.type === "quarter" ? 4 : 12
  const num = p.num > 1 ? p.num - 1 : max
  const year = p.num > 1 ? p.year : p.year - 1
  return periodLabel({ type: p.type, num, year })
}

export function isDateInPeriod(d: unknown, p: Period): boolean | null {
  if (!isValidDate(d)) return null
  const { start, end } = periodRange(p)
  return d.getTime() >= start.getTime() && d.getTime() <= end.getTime()
}

export function formatPeriodOfDate(d: unknown, type: Period["type"]) {
  if (!isValidDate(d)) return ""
  const y = d.getUTCFullYear()
  const m = d.getUTCMonth() + 1
  if (type === "quarter") return `Quý ${Math.floor((m - 1) / 3) + 1}/${y}`
  return `Tháng ${String(m).padStart(2, "0")}/${y}`
}
