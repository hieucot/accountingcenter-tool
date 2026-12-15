import type { Adjustment, LogRow, PeriodOverride } from "./types"

export function buildLog(args: {
  adjustments: Adjustment[]
  overrides: Record<string, PeriodOverride>
  catOverrides: Record<string, string>
  /** map invKey -> nhãn "Ký hiệu / Số HĐ" để dễ đọc */
  invLabels?: Record<string, string>
}): LogRow[] {
  const log: LogRow[] = []
  for (const a of args.adjustments) {
    log.push({ group: `Tự cân chỉnh: ${a.type}`, ref: `${a.kyHieu} / ${a.soHD}`, content: a.note, value: a.amount.toLocaleString("en-US") })
  }
  for (const [key, ov] of Object.entries(args.overrides)) {
    log.push({
      group: "Quyết định kỳ HĐ thay thế",
      ref: args.invLabels?.[key] ?? key,
      content: ov.relation === "diff" ? "Khác kỳ → đưa về kỳ gốc" : "Cùng kỳ",
      value: ov.targetPeriodLabel,
    })
  }
  for (const [prod, cat] of Object.entries(args.catOverrides)) {
    log.push({ group: "Quyết định ngành nghề", ref: prod, content: "Gán mã ngành", value: cat })
  }
  return log
}
