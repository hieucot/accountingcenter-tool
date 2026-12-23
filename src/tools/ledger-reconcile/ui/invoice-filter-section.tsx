import { Fragment, useMemo, useState } from "react"
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  RotateCcw,
  Search,
  Sparkles,
} from "lucide-react"
import { toast } from "sonner"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { money } from "@/tools/bang-ke/ui/common"
import { findMatchingCombinations } from "../engine/reconcile"
import type { CombinationSuggestion, InvoiceGroup, ReconcileReport } from "../engine/types"

const REASON_PRESETS = [
  "Không đủ ĐK khấu trừ",
  "Chuyển kỳ sau",
  "HĐ trùng",
  "HĐ hủy / thay thế",
  "Bỏ sót — cần kê khai BS",
  "Loại để khớp tờ khai",
]

type FilterMode = "all" | "suspect" | "kept" | "excluded"

const FILTER_ITEMS: { value: FilterMode; label: string }[] = [
  { value: "all", label: "Tất cả hóa đơn" },
  { value: "suspect", label: "Nghi ngờ gây lệch" },
  { value: "kept", label: "Đang giữ lại" },
  { value: "excluded", label: "Đã loại trừ" },
]

function formatDiff(diff: number): string {
  if (diff === 0) return "0"
  return `${diff > 0 ? "+" : ""}${money(diff)}`
}

export function InvoiceFilterSection({
  report,
  onToggleExclude,
  onSetReason,
  onApplyBatchExclude,
  onClearPeriodExclusions,
}: {
  report: ReconcileReport
  onToggleExclude: (groupKey: string, exclude: boolean, defaultReason?: string) => void
  onSetReason: (groupKey: string, reason: string) => void
  onApplyBatchExclude: (groupKeys: string[], reason: string) => void
  onClearPeriodExclusions: (groupKeys: string[]) => void
}) {
  const [direction, setDirection] = useState<"sales" | "purchase">(() => {
    const pDiff = Math.abs(report.rows.find((r) => r.code === "[23]")?.diff ?? 0)
    const sDiff = Math.abs(report.rows.find((r) => r.code === "[34]")?.diff ?? 0)
    if (pDiff > 10 && sDiff <= 10) return "purchase"
    if (sDiff > 10) return "sales"
    return report.purchaseGroups.length > 0 && report.salesGroups.length === 0 ? "purchase" : "sales"
  })
  const [search, setSearch] = useState("")
  const [filterMode, setFilterMode] = useState<FilterMode>("all")
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({})
  const [suggestions, setSuggestions] = useState<CombinationSuggestion[] | null>(null)

  const groups = direction === "sales" ? report.salesGroups : report.purchaseGroups
  const salesExcludedCount = report.salesGroups.filter((g) => g.excluded).length
  const purchExcludedCount = report.purchaseGroups.filter((g) => g.excluded).length

  // Live totals for the active direction
  const live = useMemo(() => {
    let origPre = 0
    let origTax = 0
    let exclPre = 0
    let exclTax = 0
    let exclCount = 0

    for (const g of groups) {
      origPre += g.thanhTien
      origTax += g.tienThue
      if (g.excluded) {
        exclPre += g.thanhTien
        exclTax += g.tienThue
        exclCount++
      }
    }

    const keptPre = origPre - exclPre
    const keptTax = origTax - exclTax
    const xmlPre = direction === "sales" ? report.xmlIndicators.ct34 : report.xmlIndicators.ct23
    const xmlTax = direction === "sales" ? report.xmlIndicators.ct35 : report.xmlIndicators.ct24
    const xmlCt25 = report.xmlIndicators.ct25

    const diffPre = keptPre - xmlPre
    const diffTax = keptTax - xmlTax
    const diffCt25 = keptTax - xmlCt25

    return {
      origPre,
      origTax,
      exclPre,
      exclTax,
      exclCount,
      keptPre,
      keptTax,
      xmlPre,
      xmlTax,
      xmlCt25,
      diffPre,
      diffTax,
      diffCt25,
    }
  }, [groups, direction, report.xmlIndicators])

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase()
    return groups.filter((g) => {
      if (filterMode === "suspect" && !g.suspectBadge) return false
      if (filterMode === "kept" && g.excluded) return false
      if (filterMode === "excluded" && !g.excluded) return false
      if (!q) return true
      return (
        g.soHD.toLowerCase().includes(q) ||
        g.kyHieu.toLowerCase().includes(q) ||
        g.mst.toLowerCase().includes(q) ||
        g.tenKH.toLowerCase().includes(q) ||
        g.tenHangSummary.toLowerCase().includes(q) ||
        g.ngayVN.toLowerCase().includes(q) ||
        g.ghiChu.toLowerCase().includes(q)
      )
    })
  }, [groups, search, filterMode])

  function handleFindCombinations() {
    if (live.diffPre <= 10 && live.diffTax <= 10) {
      toast.info("Số liệu hiện tại đã khớp hoặc đang lệch âm (không thể khớp bằng cách loại thêm hóa đơn).")
      setSuggestions([])
      return
    }
    const found = findMatchingCombinations({
      groups,
      targetPreTax: live.diffPre > 10 ? live.diffPre : 0,
      targetTax: live.diffTax > 10 ? live.diffTax : undefined,
      maxSize: 4,
      maxResults: 5,
      timeoutMs: 350,
    })
    setSuggestions(found)
    if (!found.length) {
      toast.info("Không tìm thấy tổ hợp 1–4 hóa đơn nào khớp đúng mức chênh lệch hiện tại.")
    }
  }

  function toggleExpand(key: string) {
    setExpandedKeys((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const preCode = direction === "sales" ? "[34]" : "[23]"
  const taxCode = direction === "sales" ? "[35]" : "[24]"

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Chi tiết hóa đơn & Lọc loại trừ khớp tờ khai — {report.periodLabel}</CardTitle>
            <CardDescription>
              Mỗi dòng là 1 hóa đơn (đã gom các dòng hàng cùng Ký hiệu, Số HĐ, Ngày, MST). Tick chọn để loại trừ tạm và xem số liệu đối soát khớp ngay theo thời gian thực.
            </CardDescription>
          </div>
          {live.exclCount > 0 && (
            <Button
              size="xs"
              variant="outline"
              onClick={() => {
                onClearPeriodExclusions(groups.filter((g) => g.excluded).map((g) => g.groupKey))
                setSuggestions(null)
              }}
            >
              <RotateCcw data-icon="inline-start" />
              Khôi phục {live.exclCount} HĐ đã loại
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        {/* Sub-tabs Bán ra / Mua vào */}
        <Tabs
          value={direction}
          onValueChange={(v) => {
            setDirection(v as "sales" | "purchase")
            setSuggestions(null)
          }}
        >
          <TabsList className="w-fit">
            <TabsTrigger value="sales" className="gap-1.5">
              <span>Bán ra ({report.salesGroups.length} HĐ)</span>
              {salesExcludedCount > 0 && <Badge variant="destructive">Loại {salesExcludedCount}</Badge>}
            </TabsTrigger>
            <TabsTrigger value="purchase" className="gap-1.5">
              <span>Mua vào ({report.purchaseGroups.length} HĐ)</span>
              {purchExcludedCount > 0 && <Badge variant="destructive">Loại {purchExcludedCount}</Badge>}
            </TabsTrigger>
          </TabsList>
        </Tabs>

        {/* Live Reconciliation Preview Bar */}
        <div className="grid gap-3 rounded-lg border bg-muted/20 p-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Tiền hàng chưa thuế {preCode}
              </span>
              <Badge
                variant={
                  Math.abs(live.diffPre) === 0
                    ? "secondary"
                    : Math.abs(live.diffPre) <= 10
                      ? "outline"
                      : "destructive"
                }
              >
                Lệch: {formatDiff(live.diffPre)} đ
              </Badge>
            </div>
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs tabular-nums">
              <span>
                Gốc: <strong className="text-foreground">{money(live.origPre)}</strong>
              </span>
              {live.exclPre !== 0 && (
                <span className="text-destructive">
                  Đã loại: <strong>−{money(live.exclPre)}</strong>
                </span>
              )}
              <span>
                Sau loại: <strong className="text-foreground">{money(live.keptPre)}</strong>
              </span>
              <span className="text-muted-foreground">
                Tờ khai: <strong className="text-foreground">{money(live.xmlPre)}</strong>
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Tiền thuế GTGT {taxCode}
                {direction === "purchase" && live.xmlCt25 < live.xmlTax ? ` (Khấu trừ [25]: ${money(live.xmlCt25)})` : ""}
              </span>
              <Badge
                variant={
                  Math.abs(live.diffTax) === 0
                    ? "secondary"
                    : Math.abs(live.diffTax) <= 10
                      ? "outline"
                      : "destructive"
                }
              >
                Lệch: {formatDiff(live.diffTax)} đ
              </Badge>
            </div>
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs tabular-nums">
              <span>
                Gốc: <strong className="text-foreground">{money(live.origTax)}</strong>
              </span>
              {live.exclTax !== 0 && (
                <span className="text-destructive">
                  Đã loại: <strong>−{money(live.exclTax)}</strong>
                </span>
              )}
              <span>
                Sau loại: <strong className="text-foreground">{money(live.keptTax)}</strong>
              </span>
              <span className="text-muted-foreground">
                Tờ khai: <strong className="text-foreground">{money(live.xmlTax)}</strong>
              </span>
            </div>
          </div>
        </div>

        {/* Negative diff warning */}
        {(live.diffPre < -10 || live.diffTax < -10) && (
          <Alert>
            <AlertTriangle />
            <AlertTitle>Bảng kê đang thấp hơn tờ khai (lệch âm)</AlertTitle>
            <AlertDescription>
              Loại thêm hóa đơn sẽ làm chênh lệch âm lớn hơn. Hãy kiểm tra hóa đơn bị thiếu trên bảng kê, hóa đơn lập ở kỳ liền kề (bấm "Soi HĐ lệch" ở bảng chỉ tiêu phía trên), hoặc bỏ chọn hóa đơn vừa loại nhầm.
            </AlertDescription>
          </Alert>
        )}

        {/* Toolbar: Search + Filter + Find Combination */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-1 flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm số HĐ, MST, đối tác, ngày..."
                className="pl-8"
              />
            </div>

            <div className="w-44">
              <Select
                items={FILTER_ITEMS}
                value={filterMode}
                onValueChange={(v) => v && setFilterMode(v as FilterMode)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {FILTER_ITEMS.map((it) => (
                      <SelectItem key={it.value} value={it.value}>
                        {it.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            disabled={live.diffPre <= 10 && live.diffTax <= 10}
            onClick={handleFindCombinations}
          >
            <Sparkles data-icon="inline-start" />
            Tìm tổ hợp HĐ khớp lệch (1–4 HĐ)
          </Button>
        </div>

        {/* Combination suggestions panel */}
        {suggestions !== null && (
          <div className="rounded-lg border bg-muted/10 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="text-sm font-medium">
                {suggestions.length > 0
                  ? `Gợi ý ${suggestions.length} tổ hợp hóa đơn cần loại để khớp mức lệch hiện tại`
                  : "Không tìm thấy tổ hợp 1–4 hóa đơn khớp đúng mức lệch"}
              </div>
              <Button size="xs" variant="ghost" onClick={() => setSuggestions(null)}>
                Đóng gợi ý
              </Button>
            </div>
            {suggestions.length > 0 && (
              <div className="flex flex-col gap-2">
                {suggestions.map((s, idx) => (
                  <div
                    key={idx}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-md border bg-background p-2.5"
                  >
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant={s.matchesBoth ? "default" : "secondary"}>
                          {s.groups.length} HĐ{s.matchesBoth ? " (Khớp cả Tiền hàng & Thuế)" : " (Khớp Tiền hàng)"}
                        </Badge>
                        <span className="text-xs font-medium tabular-nums">
                          Tổng tiền hàng: {money(s.sumPreTax)} đ | Tổng thuế: {money(s.sumTax)} đ
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 text-xs text-muted-foreground">
                        {s.groups.map((g) => (
                          <span key={g.groupKey} className="rounded bg-muted px-1.5 py-0.5 tabular-nums">
                            HĐ {g.soHD} ({g.ngayVN || g.ngayIso}) — {money(g.thanhTien)} đ
                          </span>
                        ))}
                      </div>
                    </div>
                    <Button
                      size="xs"
                      variant="destructive"
                      onClick={() => {
                        onApplyBatchExclude(
                          s.groups.map((g) => g.groupKey),
                          "Loại theo tổ hợp khớp tờ khai"
                        )
                        setSuggestions(null)
                        toast.success(`Đã đánh dấu loại ${s.groups.length} hóa đơn`)
                      }}
                    >
                      Loại tổ hợp này
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Grouped Invoice Table */}
        <div className="max-h-[520px] overflow-auto rounded-lg border">
          <Table sticky>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12 text-center">Loại</TableHead>
                <TableHead className="w-10" />
                <TableHead className="w-24">Ký hiệu</TableHead>
                <TableHead className="w-24">Số HĐ</TableHead>
                <TableHead className="w-28">Ngày HĐ</TableHead>
                <TableHead className="w-32">MST</TableHead>
                <TableHead className="min-w-[180px]">Đối tác / Hàng hóa</TableHead>
                <TableHead className="text-right">Thành tiền</TableHead>
                <TableHead className="w-16 text-center">TS</TableHead>
                <TableHead className="text-right">Tiền thuế</TableHead>
                <TableHead className="min-w-[200px]">Trạng thái / Lý do loại</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredGroups.map((g: InvoiceGroup) => {
                const isMulti = g.lines.length > 1
                const isExpanded = Boolean(expandedKeys[g.groupKey])
                return (
                  <Fragment key={g.groupKey}>
                    <TableRow
                      className={
                        g.excluded
                          ? "bg-destructive/5 text-muted-foreground"
                          : g.suspectBadge === "tier1"
                            ? "bg-amber-500/10"
                            : undefined
                      }
                    >
                      <TableCell className="text-center">
                        <Checkbox
                          checked={g.excluded}
                          onCheckedChange={(checked) =>
                            onToggleExclude(g.groupKey, Boolean(checked), "Loại để khớp tờ khai")
                          }
                          aria-label={`Loại hóa đơn ${g.soHD}`}
                        />
                      </TableCell>
                      <TableCell className="px-1">
                        {isMulti ? (
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="size-6"
                            onClick={() => toggleExpand(g.groupKey)}
                            title={`Xem ${g.lines.length} dòng hàng`}
                          >
                            {isExpanded ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                          </Button>
                        ) : null}
                      </TableCell>
                      <TableCell className="font-mono text-xs">{g.kyHieu || "—"}</TableCell>
                      <TableCell className={`font-semibold tabular-nums ${g.excluded ? "line-through" : ""}`}>
                        <div>{g.soHD}</div>
                        {isMulti && <div className="text-xs font-normal text-muted-foreground">{g.lines.length} dòng</div>}
                      </TableCell>
                      <TableCell className="tabular-nums">{g.ngayVN || "—"}</TableCell>
                      <TableCell className="font-mono text-xs">{g.mst || "—"}</TableCell>
                      <TableCell className="max-w-[240px]">
                        <div className={`truncate font-medium ${g.excluded ? "line-through" : ""}`} title={g.tenKH}>
                          {g.tenKH || "—"}
                        </div>
                        <div className="truncate text-xs text-muted-foreground" title={g.tenHangSummary}>
                          {g.tenHangSummary || "—"}
                        </div>
                      </TableCell>
                      <TableCell className={`text-right tabular-nums ${g.excluded ? "line-through" : ""}`}>
                        {money(g.thanhTien)}
                      </TableCell>
                      <TableCell className="text-center text-xs">{g.thueSuatSummary || "—"}</TableCell>
                      <TableCell className={`text-right tabular-nums ${g.excluded ? "line-through" : ""}`}>
                        {money(g.tienThue)}
                      </TableCell>
                      <TableCell>
                        {g.excluded ? (
                          <div className="flex flex-col gap-1">
                            <Select
                              items={REASON_PRESETS.map((r) => ({ value: r, label: r }))}
                              value={REASON_PRESETS.includes(g.exclusionReason) ? g.exclusionReason : "Loại để khớp tờ khai"}
                              onValueChange={(v) => v && onSetReason(g.groupKey, v)}
                            >
                              <SelectTrigger className="h-7 w-full text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectGroup>
                                  {REASON_PRESETS.map((r) => (
                                    <SelectItem key={r} value={r}>
                                      {r}
                                    </SelectItem>
                                  ))}
                                </SelectGroup>
                              </SelectContent>
                            </Select>
                          </div>
                        ) : g.suspectBadge === "tier1" ? (
                          <div className="flex flex-col gap-0.5">
                            <Badge variant="destructive" className="w-fit text-xs">
                              Khớp mức lệch
                            </Badge>
                            {g.suspectNote && (
                              <span className="line-clamp-2 text-xs text-muted-foreground" title={g.suspectNote}>
                                {g.suspectNote}
                              </span>
                            )}
                          </div>
                        ) : g.suspectBadge === "tier2" ? (
                          <div className="flex flex-col gap-0.5">
                            <Badge variant="outline" className="w-fit text-xs">
                              Bất thường
                            </Badge>
                            {g.suspectNote && (
                              <span className="line-clamp-2 text-xs text-muted-foreground" title={g.suspectNote}>
                                {g.suspectNote}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                            <CheckCircle2 className="size-3.5" />
                            Giữ lại
                          </span>
                        )}
                      </TableCell>
                    </TableRow>

                    {isMulti && isExpanded && (
                      <TableRow className="bg-muted/20">
                        <TableCell colSpan={11} className="p-2 pl-12">
                          <div className="overflow-hidden rounded-md border bg-background">
                            <Table>
                              <TableHeader>
                                <TableRow>
                                  <TableHead className="w-16">Dòng</TableHead>
                                  <TableHead>Tên hàng hóa, dịch vụ</TableHead>
                                  <TableHead className="text-right">Thành tiền</TableHead>
                                  <TableHead className="w-16 text-center">TS</TableHead>
                                  <TableHead className="text-right">Tiền thuế</TableHead>
                                  <TableHead>Ghi chú</TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {g.lines.map((line) => (
                                  <TableRow key={line.id}>
                                    <TableCell className="tabular-nums text-muted-foreground">{line.rowNum}</TableCell>
                                    <TableCell className="whitespace-normal">{line.tenHang || "—"}</TableCell>
                                    <TableCell className="text-right tabular-nums">{money(line.thanhTien)}</TableCell>
                                    <TableCell className="text-center text-xs">{line.thueSuat || "—"}</TableCell>
                                    <TableCell className="text-right tabular-nums">{money(line.tienThue)}</TableCell>
                                    <TableCell className="text-xs text-muted-foreground">{line.ghiChu || "—"}</TableCell>
                                  </TableRow>
                                ))}
                              </TableBody>
                            </Table>
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                )
              })}

              {filteredGroups.length === 0 && (
                <TableRow>
                  <TableCell colSpan={11} className="py-8 text-center text-sm text-muted-foreground">
                    Không có hóa đơn nào phù hợp với bộ lọc.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  )
}
