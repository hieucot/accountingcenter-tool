import { useCallback, useMemo, useState, type ReactNode } from "react"
import { ArrowDown, ArrowUp, ArrowUpDown, Check, Copy } from "lucide-react"
import { toast } from "sonner"

import { TableHead } from "@/components/ui/table"
import { cn } from "@/lib/utils"

/* ---------------------------------------------------------------- Sắp xếp */

export type SortDir = "asc" | "desc"
export interface SortState {
  key: string
  dir: SortDir
}
export type SortValue = string | number | null | undefined
/** Bảng accessor nên khai báo ở cấp module để tránh tính lại không cần thiết. */
export type SortAccessors<T> = Record<string, (row: T) => SortValue>

const isEmpty = (v: SortValue) => v === null || v === undefined || v === ""

function compareValues(a: SortValue, b: SortValue): number {
  if (typeof a === "number" && typeof b === "number") return a - b
  return String(a).localeCompare(String(b), "vi", { numeric: true, sensitivity: "base" })
}

/** Chuyển Date | chuỗi ngày về timestamp để sắp xếp đúng thứ tự thời gian. */
export function dateSortKey(d: unknown): number | null {
  if (d instanceof Date) return Number.isNaN(d.getTime()) ? null : d.getTime()
  if (typeof d === "string" || typeof d === "number") {
    const t = new Date(d).getTime()
    return Number.isNaN(t) ? null : t
  }
  return null
}

/**
 * Sắp xếp client-side. Bấm cột: tăng → giảm → bỏ sắp xếp (về thứ tự gốc).
 */
export function useSort<T>(rows: T[], accessors: SortAccessors<T>, initial: SortState | null = null) {
  const [sort, setSort] = useState<SortState | null>(initial)

  const sorted = useMemo(() => {
    if (!sort) return rows
    const get = accessors[sort.key]
    if (!get) return rows
    const factor = sort.dir === "asc" ? 1 : -1
    // Array.prototype.sort ổn định -> các dòng bằng nhau giữ thứ tự gốc.
    return [...rows].sort((x, y) => {
      const a = get(x)
      const b = get(y)
      const ae = isEmpty(a)
      const be = isEmpty(b)
      // Ô trống luôn nằm cuối, không bị đảo theo chiều sắp xếp.
      if (ae || be) return ae && be ? 0 : ae ? 1 : -1
      return compareValues(a, b) * factor
    })
  }, [rows, sort, accessors])

  const toggle = useCallback((key: string) => {
    setSort((prev) => {
      if (!prev || prev.key !== key) return { key, dir: "asc" }
      if (prev.dir === "asc") return { key, dir: "desc" }
      return null
    })
  }, [])

  return { sorted, sort, toggle }
}

/** Ô tiêu đề có thể bấm để sắp xếp. */
export function SortableHead({
  label,
  sortKey,
  sort,
  onToggle,
  align = "left",
  className,
}: {
  label: ReactNode
  sortKey: string
  sort: SortState | null
  onToggle: (key: string) => void
  align?: "left" | "right"
  className?: string
}) {
  const active = sort?.key === sortKey
  const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown
  return (
    <TableHead
      aria-sort={!active ? "none" : sort.dir === "asc" ? "ascending" : "descending"}
      className={cn(align === "right" && "text-right", className)}
    >
      <button
        type="button"
        onClick={() => onToggle(sortKey)}
        className={cn(
          "-mx-1.5 inline-flex items-center gap-1 rounded-md px-1.5 py-1 transition-colors hover:bg-muted-foreground/10 hover:text-foreground",
          align === "right" && "flex-row-reverse",
          active && "text-foreground"
        )}
      >
        {label}
        <Icon className={cn("size-3.5 shrink-0", !active && "opacity-40")} />
      </button>
    </TableHead>
  )
}

/* ------------------------------------------------------------ Click để copy */

export async function copyToClipboard(text: string, label?: string) {
  const value = text.trim()
  if (!value) return
  try {
    await navigator.clipboard.writeText(value)
    toast.success(label ? `Đã sao chép ${label}: ${value}` : `Đã sao chép: ${value}`, { duration: 1800 })
  } catch {
    toast.error("Không thể sao chép. Hãy cấp quyền clipboard cho trình duyệt.")
  }
}

/**
 * Văn bản bấm-để-sao-chép (MST, số HĐ, tên file...). Hiện biểu tượng khi rê chuột / focus.
 */
export function CopyText({
  value,
  label,
  wrap = false,
  children,
  className,
}: {
  value: string
  /** Tên hiển thị trong thông báo, ví dụ "MST", "số HĐ". */
  label?: string
  /** Cho phép xuống dòng (tên file dài) thay vì cắt bớt bằng "…". */
  wrap?: boolean
  children?: ReactNode
  className?: string
}) {
  const [done, setDone] = useState(false)
  if (!value) return <span className="text-muted-foreground">—</span>
  return (
    <button
      type="button"
      title={`Bấm để sao chép${label ? ` ${label}` : ""}`}
      onClick={async (e) => {
        e.stopPropagation()
        await copyToClipboard(value, label)
        setDone(true)
        window.setTimeout(() => setDone(false), 1200)
      }}
      className={cn(
        "group/copy inline-flex max-w-full items-center gap-1 rounded-sm text-left tabular-nums outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50",
        className
      )}
    >
      <span className={cn("min-w-0", wrap ? "break-all" : "truncate")}>{children ?? value}</span>
      {done ? (
        <Check className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
      ) : (
        <Copy className="size-3 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover/copy:opacity-100 group-focus-visible/copy:opacity-100" />
      )}
    </button>
  )
}
