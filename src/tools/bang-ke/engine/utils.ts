import type { Cell } from "./types"

export const norm = (s: unknown) =>
  String(s ?? "")
    .replace(/[\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()

/** Làm tròn nửa lên, đối xứng với số âm (giống Excel ROUND). */
export const roundHalfUp = (n: number) => (n >= 0 ? Math.round(n) : -Math.round(Math.abs(n)))

/**
 * Làm tròn mảng số (có thể có phần thập phân) thành mảng số nguyên sao cho tổng bằng đúng `target`.
 * Ưu tiên phân bổ chênh lệch ±1đ theo phương pháp phần dư lớn nhất (Largest Remainder) trên các dòng hợp lệ.
 */
export function roundArrayToTarget(
  values: number[],
  target: number,
  eligible?: boolean[],
): { rounded: number[]; deltas: number[] } {
  const rounded = values.map((v) => roundHalfUp(v))
  const deltas = values.map(() => 0)
  let rem = roundHalfUp(target) - rounded.reduce((s, v) => s + v, 0)
  if (rem === 0 || values.length === 0) return { rounded, deltas }

  const indices: number[] = []
  for (let i = 0; i < values.length; i++) {
    if (!eligible || eligible[i]) indices.push(i)
  }
  if (indices.length === 0) return { rounded, deltas }

  const dir = rem > 0 ? 1 : -1
  indices.sort((a, b) => {
    const scoreA = dir * (values[a] - rounded[a])
    const scoreB = dir * (values[b] - rounded[b])
    if (Math.abs(scoreB - scoreA) > 1e-9) return scoreB - scoreA
    const magDiff = Math.abs(values[b]) - Math.abs(values[a])
    if (magDiff !== 0) return magDiff
    return a - b
  })

  const stepCount = Math.min(Math.abs(rem), indices.length)
  for (let k = 0; k < stepCount; k++) {
    const idx = indices[k]
    rounded[idx] += dir
    deltas[idx] += dir
    rem -= dir
  }
  if (rem !== 0) {
    let maxIdx = indices[0]
    for (const idx of indices) {
      if (Math.abs(values[idx]) > Math.abs(values[maxIdx])) maxIdx = idx
    }
    rounded[maxIdx] += rem
    deltas[maxIdx] += rem
  }
  return { rounded, deltas }
}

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
