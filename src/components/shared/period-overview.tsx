import { useMemo, useState } from "react"
import { Link } from "react-router-dom"

import { SortableHead, useSort, type SortAccessors } from "@/components/shared/data-table"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useCases, type ToolCase } from "@/lib/case-storage"
import { cn } from "@/lib/utils"
import type { BangKeData } from "@/tools/bang-ke/state"

type Quarter = 1 | 2 | 3 | 4
const QUARTERS: Quarter[] = [1, 2, 3, 4]

interface Cell {
  /** 0 = nạp file, 1 = rà soát, 2 = đã có kết quả (lấy bước cao nhất trong ô). */
  step: number
  count: number
  caseId: string
}

interface Row {
  key: string
  customer: string
  mode: "hkd" | "company"
  cells: Partial<Record<Quarter, Cell>>
  done: number
}

const STEP_LABEL = ["Nạp file", "Rà soát", "Có kết quả"] as const

const ROW_SORT: SortAccessors<Row> = {
  customer: (r) => r.customer,
  done: (r) => r.done,
}

const toQuarter = (p: BangKeData["period"]): Quarter =>
  (p.type === "quarter" ? Math.min(4, Math.max(1, p.num)) : Math.min(4, Math.max(1, Math.ceil(p.num / 3)))) as Quarter

function StepBadge({ cell }: { cell: Cell }) {
  const label = STEP_LABEL[Math.min(cell.step, 2)]
  return (
    <Badge
      variant={cell.step >= 2 ? "secondary" : cell.step === 1 ? "default" : "outline"}
      className={cn(cell.step >= 2 && "text-emerald-700 dark:text-emerald-400")}
    >
      {label}
      {cell.count > 1 && <span className="tabular-nums"> ×{cell.count}</span>}
    </Badge>
  )
}

/** So sánh tiến độ hồ sơ Bảng kê của từng khách hàng qua các quý trong năm. */
export function PeriodOverview() {
  const all = useCases("bang-ke") as ToolCase<BangKeData>[]
  const thisYear = new Date().getFullYear()
  const [pickedYear, setPickedYear] = useState<number | null>(null)

  const years = useMemo(() => {
    const set = new Set<number>([thisYear])
    for (const c of all) if (c.data?.period?.year) set.add(c.data.period.year)
    return [...set].sort((a, b) => b - a)
  }, [all, thisYear])
  const year = pickedYear ?? years[0] ?? thisYear

  const rows = useMemo<Row[]>(() => {
    const map = new Map<string, Row>()
    for (const c of all) {
      const d = c.data
      if (!d?.period || d.period.year !== year) continue
      const customer = d.customer?.trim() || "Chưa đặt tên"
      const key = `${customer.toLowerCase()}|${d.mode}`
      const row = map.get(key) ?? { key, customer, mode: d.mode, cells: {}, done: 0 }
      const q = toQuarter(d.period)
      const prev = row.cells[q]
      const step = Math.min(Math.max(d.step ?? 0, 0), 2)
      row.cells[q] = prev
        ? { step: Math.max(prev.step, step), count: prev.count + 1, caseId: prev.caseId } // `all` đã sắp theo mới nhất
        : { step, count: 1, caseId: c.id }
      map.set(key, row)
    }
    for (const r of map.values()) r.done = QUARTERS.filter((q) => (r.cells[q]?.step ?? -1) >= 2).length
    return [...map.values()]
  }, [all, year])

  const { sorted, sort, toggle } = useSort(rows, ROW_SORT, { key: "customer", dir: "asc" })
  const head = { sort, onToggle: toggle }

  const totals = useMemo(() => {
    let periods = 0
    let done = 0
    for (const r of rows) {
      for (const q of QUARTERS) {
        const cell = r.cells[q]
        if (!cell) continue
        periods++
        if (cell.step >= 2) done++
      }
    }
    return { periods, done }
  }, [rows])

  const currentQuarter = (Math.floor(new Date().getMonth() / 3) + 1) as Quarter

  return (
    <Card>
      <CardHeader>
        <CardTitle>Tiến độ Bảng kê theo kỳ</CardTitle>
        <CardDescription>
          {rows.length === 0
            ? `Chưa có Case Bảng kê nào cho năm ${year}.`
            : `Năm ${year}: ${rows.length} khách hàng · ${totals.done}/${totals.periods} kỳ đã có kết quả.`}
        </CardDescription>
        <CardAction className="flex flex-wrap items-center gap-1.5">
          {years.map((y) => (
            <Button
              key={y}
              size="xs"
              variant={y === year ? "default" : "outline"}
              className="tabular-nums"
              onClick={() => setPickedYear(y)}
            >
              {y}
            </Button>
          ))}
        </CardAction>
      </CardHeader>
      {rows.length > 0 && (
        <CardContent>
          <div className="overflow-hidden rounded-lg border">
            <Table sticky maxHeight="max-h-96">
              <TableHeader>
                <TableRow>
                  <SortableHead label="Khách hàng" sortKey="customer" {...head} />
                  {QUARTERS.map((q) => (
                    <TableHead key={q} className={cn(q === currentQuarter && year === thisYear && "text-foreground")}>
                      Quý {q}
                      {q === currentQuarter && year === thisYear && (
                        <span className="ml-1 text-xs font-normal text-muted-foreground">(hiện tại)</span>
                      )}
                    </TableHead>
                  ))}
                  <SortableHead label="Hoàn tất" sortKey="done" align="right" {...head} />
                </TableRow>
              </TableHeader>
              <TableBody>
                {sorted.map((r) => (
                  <TableRow key={r.key}>
                    <TableCell className="max-w-64 whitespace-normal">
                      <div className="font-medium">{r.customer}</div>
                      <div className="text-xs text-muted-foreground">
                        {r.mode === "company" ? "Công ty (GTGT)" : "Hộ kinh doanh"}
                      </div>
                    </TableCell>
                    {QUARTERS.map((q) => {
                      const cell = r.cells[q]
                      return (
                        <TableCell key={q}>
                          {cell ? (
                            <Link to={`/tools/bang-ke?case=${cell.caseId}`} className="inline-flex">
                              <StepBadge cell={cell} />
                            </Link>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      )
                    })}
                    <TableCell className="text-right tabular-nums">{r.done}/4</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      )}
    </Card>
  )
}
