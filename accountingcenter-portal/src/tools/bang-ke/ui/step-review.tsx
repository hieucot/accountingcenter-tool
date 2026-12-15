import { useMemo, useState } from "react"
import { Check } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { previousPeriodLabel } from "../engine/period"
import type { Finding, FindingKind, PeriodOverride } from "../engine/types"
import { fmtDateVN } from "../engine/utils"
import type { BangKeData, Computed } from "../state"
import { NativeSelect } from "./common"

type Filter = "todo" | "all" | FindingKind

const FILTERS: { key: Filter; label: string }[] = [
  { key: "todo", label: "Cần quyết định" },
  { key: "replace-period", label: "HĐ thay thế" },
  { key: "mismatch", label: "Lệch tiền" },
  { key: "tax-rate", label: "Thuế suất" },
  { key: "category", label: "Ngành nghề" },
  { key: "draft", label: "Đang phát hành" },
  { key: "all", label: "Tất cả" },
]

const KIND_LABEL: Record<FindingKind, string> = {
  "replace-period": "Thay thế",
  mismatch: "Lệch tiền",
  "tax-rate": "Thuế suất",
  category: "Ngành",
  draft: "Đang PH",
}

const PAGE = 200

export function StepReview({
  data, computed, update,
}: {
  data: BangKeData
  computed: Computed
  update: (p: Partial<BangKeData>) => void
}) {
  const [filter, setFilter] = useState<Filter>("todo")
  const [limit, setLimit] = useState(PAGE)
  const all = computed.findings

  const decided = (f: Finding) =>
    f.kind === "replace-period"
      ? Boolean(data.overrides[f.direction]?.[f.invKey!])
      : f.kind === "category" ? Boolean(data.catOverrides[f.productKey!]) : false

  const isTodo = (f: Finding) => f.needsDecision && !decided(f)
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: all.length, todo: all.filter(isTodo).length }
    for (const f of all) c[f.kind] = (c[f.kind] ?? 0) + 1
    return c
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, data.overrides, data.catOverrides])

  const rows = all.filter((f) => (filter === "all" ? true : filter === "todo" ? isTodo(f) : f.kind === filter))

  const setOverride = (f: Finding, ov: PeriodOverride | null) => {
    const dir = { ...data.overrides[f.direction] }
    if (ov) dir[f.invKey!] = ov
    else delete dir[f.invKey!]
    update({ overrides: { ...data.overrides, [f.direction]: dir } })
  }
  const setCat = (f: Finding, cat: string) => {
    const next = { ...data.catOverrides }
    if (cat) next[f.productKey!] = cat
    else delete next[f.productKey!]
    update({ catOverrides: next })
  }
  const confirmAll = () => {
    const ovs = { sales: { ...data.overrides.sales }, purchase: { ...data.overrides.purchase } }
    for (const f of rows) {
      if (f.kind === "replace-period" && isTodo(f)) ovs[f.direction][f.invKey!] = { relation: "same", targetPeriodLabel: "" }
    }
    update({ overrides: ovs })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Rà soát cảnh báo</CardTitle>
        <CardDescription>
          {counts.todo
            ? `Còn ${counts.todo} mục cần bạn quyết định. Các mục khác tool đã tự xử lý — xem để đối chiếu.`
            : "Không còn mục nào cần quyết định. Có thể sang bước Kết quả."}
        </CardDescription>
        <div className="flex flex-wrap gap-2 pt-2">
          {FILTERS.map((f) => (
            <Button
              key={f.key} size="sm" variant={filter === f.key ? "default" : "outline"}
              onClick={() => { setFilter(f.key); setLimit(PAGE) }}
            >
              {f.label} <Badge variant="secondary" className="ml-1">{counts[f.key] ?? 0}</Badge>
            </Button>
          ))}
          {filter === "replace-period" || filter === "todo" ? (
            <Button size="sm" variant="ghost" className="ml-auto" onClick={confirmAll}>
              <Check /> Xác nhận "Cùng kỳ" cho các HĐ chưa rõ
            </Button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-24">Loại</TableHead>
              <TableHead className="w-40">Hóa đơn</TableHead>
              <TableHead className="w-24">Ngày</TableHead>
              <TableHead>Nội dung</TableHead>
              <TableHead className="w-[320px]">Xử lý</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.slice(0, limit).map((f) => (
              <TableRow key={f.id}>
                <TableCell>
                  <Badge variant={f.severity === "error" ? "destructive" : f.severity === "warn" ? "default" : "secondary"}>
                    {KIND_LABEL[f.kind]}
                  </Badge>
                </TableCell>
                <TableCell className="font-medium">
                  {f.kyHieu ? `${f.kyHieu} / ${f.soHD}` : "—"}
                  <div className="text-xs font-normal text-muted-foreground">{f.direction === "sales" ? "Bán ra" : "Mua vào"}</div>
                </TableCell>
                <TableCell>{fmtDateVN(f.ngay)}</TableCell>
                <TableCell className="whitespace-normal">
                  <div className="font-medium">{f.title}</div>
                  <div className="text-xs text-muted-foreground">{f.detail}</div>
                </TableCell>
                <TableCell className="whitespace-normal">
                  {f.kind === "replace-period" && (
                    <ReplaceDecision f={f} data={data} onChange={(ov) => setOverride(f, ov)} />
                  )}
                  {f.kind === "category" && (
                    <NativeSelect value={data.catOverrides[f.productKey!] ?? ""} onChange={(e) => setCat(f, e.target.value)}>
                      <option value="">{`Giữ ${f.category} (tự động)`}</option>
                      <option value="TM">TM — Thương mại 1%</option>
                      <option value="SX">SX — Sản xuất 3%</option>
                      <option value="DV">DV — Dịch vụ 5%</option>
                      <option value="BDS">BDS — Cho thuê</option>
                    </NativeSelect>
                  )}
                  {(f.kind === "mismatch" || f.kind === "tax-rate" || f.kind === "draft") && (
                    <span className="text-xs text-muted-foreground">Kiểm tra lại số liệu gốc trên Extool / cổng CQT.</span>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {!rows.length && (
              <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">Không có mục nào.</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
        {rows.length > limit && (
          <div className="pt-3 text-center">
            <Button variant="outline" size="sm" onClick={() => setLimit(limit + PAGE)}>
              Hiện thêm ({rows.length - limit} mục)
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function ReplaceDecision({
  f, data, onChange,
}: {
  f: Finding
  data: BangKeData
  onChange: (ov: PeriodOverride | null) => void
}) {
  const ov = data.overrides[f.direction]?.[f.invKey!]
  const relation = ov?.relation ?? (f.relation === "unknown" ? "" : f.relation)
  const label = ov?.targetPeriodLabel ?? f.targetPeriodLabel ?? ""
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <NativeSelect
          value={relation}
          onChange={(e) => {
            const v = e.target.value
            if (!v) return onChange(null)
            onChange({ relation: v as "same" | "diff", targetPeriodLabel: v === "diff" ? label || previousPeriodLabel(data.period) : "" })
          }}
        >
          <option value="">{f.relation === "unknown" ? "⚠ Chưa rõ kỳ — chọn…" : "Theo tự nhận diện"}</option>
          <option value="same">Cùng kỳ</option>
          <option value="diff">Khác kỳ → đưa về kỳ gốc</option>
        </NativeSelect>
      </div>
      {relation === "diff" && (
        <Input
          className="h-8" placeholder="VD: Quý 3/2026" value={label}
          onChange={(e) => onChange({ relation: "diff", targetPeriodLabel: e.target.value })}
        />
      )}
      {f.relation && f.relation !== "unknown" && !ov && (
        <span className="text-xs text-muted-foreground">
          Tự nhận diện: {f.relation === "same" ? "cùng kỳ" : `khác kỳ (${f.targetPeriodLabel})`}
        </span>
      )}
    </div>
  )
}
