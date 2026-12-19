import type { Adjustment, Finding, LogRow, PeriodOverride } from "./types"

export function buildLog(args: {
  adjustments: Adjustment[]
  overrides: Record<string, PeriodOverride>
  catOverrides: Record<string, string>
  findings?: Finding[]
  /** map invKey -> nhãn "Ký hiệu / Số HĐ" để dễ đọc */
  invLabels?: Record<string, string>
}): LogRow[] {
  const log: LogRow[] = []
  for (const f of args.findings ?? []) {
    if (f.severity !== "error" && f.severity !== "warn") continue
    const ref =
      f.kyHieu || f.soHD
        ? `${f.kyHieu ?? ""} / ${f.soHD ?? ""}`
        : f.invKey
          ? (args.invLabels?.[f.invKey] ?? f.invKey)
          : ""
    log.push({
      group: f.severity === "error" ? "Cảnh báo lỗi" : "Cảnh báo dữ liệu",
      ref,
      content: `${f.title} — ${f.detail}`,
      value: f.severity === "error" ? "Cần kiểm tra" : "Lưu ý",
    })
  }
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
