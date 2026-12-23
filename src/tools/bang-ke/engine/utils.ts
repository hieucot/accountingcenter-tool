import type { Cell } from "./types"

export const norm = (s: unknown) =>
  String(s ?? "")
    .replace(/[\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()

/** Làm tròn nửa lên, đối xứng với số âm (giống Excel ROUND). */
export const roundHalfUp = (n: number) => (n >= 0 ? Math.round(n) : -Math.round(Math.abs(n)))

export const fmtMoney = (n: number) => Math.round(n).toLocaleString("en-US")

export const isValidDate = (d: unknown): d is Date => d instanceof Date && !isNaN(d.getTime())

export function toUTCDate(v: Cell | Date | undefined): Date | string {
  if (v instanceof Date && !isNaN(v.getTime())) return v
  if (typeof v === "number" && !isNaN(v)) return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000)
  if (typeof v === "string") {
    const t = v.trim()
    const m = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/)
    if (m) return new Date(Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1])))
    const iso = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
    if (iso) return new Date(Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])))
  }
  return v ? String(v) : ""
}

export function fmtDateVN(d: unknown) {
  if (!isValidDate(d)) return ""
  const dd = String(d.getUTCDate()).padStart(2, "0")
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0")
  return `${dd}/${mm}/${d.getUTCFullYear()}`
}

export const str = (v: Cell | undefined) => (v === null || v === undefined ? "" : String(v).trim())
export const num = (v: Cell | undefined) => Number(v) || 0

/** Chuẩn hóa Số hóa đơn sang kiểu number nếu chỉ gồm chữ số (vd "0004441" -> 4441); giữ string nếu có chữ cái. */
export function parseSoHD(v: Cell | undefined): number | string {
  if (typeof v === "number" && Number.isFinite(v)) return Math.trunc(v)
  if (v === null || v === undefined || typeof v === "boolean") return ""
  const s = String(v).trim()
  if (!s) return ""
  if (/^\d+$/.test(s)) return Number(s)
  return s
}
