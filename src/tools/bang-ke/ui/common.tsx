import { cn } from "@/lib/utils"
import { missingRequired } from "../engine/detect"
import { schemaFor } from "../engine/schemas"
import type { Direction, LedgerFile, Mode } from "../engine/types"

export function NativeSelect({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "h-8 w-full min-w-0 rounded-md border border-input bg-background px-2.5 text-sm outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30",
        className
      )}
      {...props}
    />
  )
}

export const money = (n: number) => Math.round(n).toLocaleString("vi-VN")

export function summarizeLedgerFile(file: LedgerFile, mode: Mode, direction: Direction) {
  const schema = schemaFor(mode, direction)
  const missing = missingRequired(schema, file.mapping)
  const dataRowCount = Math.max(0, file.rawRows.length - file.headerRowIdx - 1)
  const kyHieuIdx = file.mapping.kyHieu ?? -1
  const soHDIdx = file.mapping.soHD ?? -1
  const invKeys = new Set<string>()
  if (kyHieuIdx >= 0 || soHDIdx >= 0) {
    for (let i = file.headerRowIdx + 1; i < file.rawRows.length; i++) {
      const r = file.rawRows[i]
      if (!r) continue
      const kh = kyHieuIdx >= 0 ? String(r[kyHieuIdx] ?? "").trim() : ""
      const so = soHDIdx >= 0 ? String(r[soHDIdx] ?? "").trim() : ""
      if (kh || so) invKeys.add(`${kh}||${so}`)
    }
  }
  return {
    missing,
    dataRowCount,
    invoiceCount: invKeys.size,
  }
}
