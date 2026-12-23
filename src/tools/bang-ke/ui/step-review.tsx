import { useMemo, useState } from "react"
import { AlertCircle, ArrowRight, Check, CheckCircle2, Info, Search, Utensils } from "lucide-react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { previousPeriodLabel } from "../engine/period"
import type { DiningCandidate, Finding, PeriodOverride } from "../engine/types"
import { fmtDateVN, fmtMoney } from "../engine/utils"
import type { BangKeData, Computed } from "../state"
import { ColumnMappingSection } from "./step-mapping"

const PAGE = 150

const CAT_ITEMS = [
  { label: "TM — Thương mại 1%", value: "TM" },
  { label: "SX — Sản xuất 3%", value: "SX" },
  { label: "DV — Dịch vụ 5%", value: "DV" },
  { label: "BDS — Cho thuê", value: "BDS" },
]

export function StepReview({
  data,
  computed,
  hasMissingCols,
  update,
  onGoResult,
}: {
  data: BangKeData
  computed: Computed | null
  hasMissingCols: boolean
  update: (p: Partial<BangKeData>) => void
  onGoResult: () => void
}) {
  const [decisionTab, setDecisionTab] = useState<"todo" | "replace-period" | "category">("todo")
  const [infoTab, setInfoTab] = useState<"mismatch" | "round-adjust" | "tax-rate" | "draft">("mismatch")
  const [limit, setLimit] = useState(PAGE)

  const all = computed?.findings ?? []

  const decided = (f: Finding) =>
    f.kind === "replace-period"
      ? Boolean(data.overrides[f.direction]?.[f.invKey!])
      : f.kind === "category"
        ? Boolean(data.catOverrides[f.productKey!])
        : false

  const isTodo = (f: Finding) => f.needsDecision && !decided(f)

  const groups = useMemo(() => {
    const todo = all.filter(isTodo)
    const replacePeriod = all.filter((f) => f.kind === "replace-period")
    const category = all.filter((f) => f.kind === "category")
    const mismatch = all.filter((f) => f.kind === "mismatch")
    const roundAdjust = all.filter((f) => f.kind === "round-adjust")
    const taxRate = all.filter((f) => f.kind === "tax-rate")
    const draft = all.filter((f) => f.kind === "draft")
    return { todo, replacePeriod, category, mismatch, roundAdjust, taxRate, draft }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, data.overrides, data.catOverrides])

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

  const confirmAllSamePeriod = () => {
    const ovs = { sales: { ...data.overrides.sales }, purchase: { ...data.overrides.purchase } }
    for (const f of all) {
      if (f.kind === "replace-period" && isTodo(f)) {
        ovs[f.direction][f.invKey!] = { relation: "same", targetPeriodLabel: "" }
      }
    }
    update({ overrides: ovs })
  }

  const decisionRows =
    decisionTab === "todo"
      ? groups.todo
      : decisionTab === "replace-period"
        ? groups.replacePeriod
        : groups.category

  const hasAnyInfo = groups.mismatch.length + groups.roundAdjust.length + groups.taxRate.length + groups.draft.length > 0
  const activeInfoTab =
    infoTab === "mismatch" && groups.mismatch.length === 0 && groups.roundAdjust.length > 0
      ? "round-adjust"
      : infoTab
  const undecidedReplaceCount = groups.todo.filter((f) => f.kind === "replace-period").length

  const renderDecisionControl = (f: Finding) => {
    if (f.kind === "replace-period") {
      return <ReplaceDecision f={f} data={data} onChange={(ov) => setOverride(f, ov)} />
    }
    if (f.kind === "category") {
      const items = [{ label: `Giữ ${f.category} (tự động)`, value: "__auto__" }, ...CAT_ITEMS]
      const val = data.catOverrides[f.productKey!] ?? "__auto__"
      return (
        <Select
          items={items}
          value={val}
          onValueChange={(v) => setCat(f, !v || v === "__auto__" ? "" : v)}
        >
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {items.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      )
    }
    return null
  }

  return (
    <div className="flex flex-col gap-4">
      <ColumnMappingSection data={data} update={update} />

      {hasMissingCols ? (
        <Alert variant="destructive">
          <AlertCircle />
          <AlertTitle>Chưa thể tính toán đối chiếu</AlertTitle>
          <AlertDescription>
            Vui lòng ánh xạ đủ các cột bắt buộc (*) ở mục Ánh xạ cột phía trên để hệ thống kiểm tra hóa đơn.
          </AlertDescription>
        </Alert>
      ) : computed?.error ? (
        <Alert variant="destructive">
          <AlertCircle />
          <AlertTitle>Lỗi xử lý dữ liệu</AlertTitle>
          <AlertDescription>{computed.error}</AlertDescription>
        </Alert>
      ) : (
        <>
          {/* Khu vực B: Cần bạn quyết định */}
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center gap-2">
                {groups.todo.length > 0 ? (
                  <AlertCircle className="size-4 text-amber-600" />
                ) : (
                  <CheckCircle2 className="size-4 text-emerald-600" />
                )}
                <CardTitle>
                  {groups.todo.length > 0
                    ? `Cần bạn quyết định (${groups.todo.length} mục)`
                    : "Đã sẵn sàng sang Kết quả"}
                </CardTitle>
              </div>
              <CardDescription>
                {groups.todo.length > 0
                  ? "Chọn kỳ gốc cho hóa đơn thay thế chưa rõ kỳ hoặc phân nhóm ngành nghề cho sản phẩm mới."
                  : "Không còn mục nào bắt buộc phải chọn. Bạn vẫn có thể xem lại hoặc sửa các quyết định đã tự nhận diện."}
              </CardDescription>
              <CardAction className="flex flex-wrap gap-2">
                {undecidedReplaceCount > 0 && (
                  <Button size="sm" variant="outline" onClick={confirmAllSamePeriod}>
                    <Check data-icon="inline-start" />
                    Xác nhận "Cùng kỳ" ({undecidedReplaceCount})
                  </Button>
                )}
                {groups.todo.length === 0 && (
                  <Button size="sm" onClick={onGoResult}>
                    Sang Kết quả <ArrowRight data-icon="inline-end" />
                  </Button>
                )}
              </CardAction>
            </CardHeader>

            <CardContent className="flex flex-col gap-3">
              <Tabs
                value={decisionTab}
                onValueChange={(v) => {
                  setDecisionTab(v as typeof decisionTab)
                  setLimit(PAGE)
                }}
              >
                <TabsList>
                  <TabsTrigger value="todo">
                    Cần chọn
                    <Badge variant={groups.todo.length ? "destructive" : "secondary"}>{groups.todo.length}</Badge>
                  </TabsTrigger>
                  <TabsTrigger value="replace-period">
                    HĐ thay thế
                    <Badge variant="secondary">{groups.replacePeriod.length}</Badge>
                  </TabsTrigger>
                  <TabsTrigger value="category">
                    Ngành nghề SP
                    <Badge variant="secondary">{groups.category.length}</Badge>
                  </TabsTrigger>
                </TabsList>

                <TabsContent value={decisionTab} className="pt-2">
                  {decisionRows.length === 0 ? (
                    <div className="rounded-md border border-dashed py-6 text-center text-sm text-muted-foreground">
                      Không có mục nào trong nhóm này.
                    </div>
                  ) : (
                    <>
                      <div className="overflow-hidden rounded-lg border">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead className="w-28">Phân loại</TableHead>
                              <TableHead className="w-40">Hóa đơn / Nguồn</TableHead>
                              <TableHead className="w-24">Ngày</TableHead>
                              <TableHead>Nội dung</TableHead>
                              <TableHead className="w-[300px]">Quyết định</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {decisionRows.slice(0, limit).map((f) => (
                              <TableRow key={f.id}>
                                <TableCell>
                                  <Badge variant={isTodo(f) ? "default" : "secondary"}>
                                    {f.kind === "replace-period" ? "Thay thế" : "Ngành nghề"}
                                  </Badge>
                                </TableCell>
                                <TableCell className="font-medium tabular-nums">
                                  {f.kyHieu ? `${f.kyHieu} / ${f.soHD}` : "Danh mục SP"}
                                  <div className="text-xs font-normal text-muted-foreground">
                                    {f.direction === "sales" ? "Bán ra" : "Mua vào"}
                                  </div>
                                </TableCell>
                                <TableCell className="tabular-nums">{fmtDateVN(f.ngay) || "—"}</TableCell>
                                <TableCell className="whitespace-normal">
                                  <div className="font-medium">{f.title}</div>
                                  <div className="text-xs text-muted-foreground">{f.detail}</div>
                                </TableCell>
                                <TableCell className="whitespace-normal">{renderDecisionControl(f)}</TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                      {decisionRows.length > limit && (
                        <div className="pt-3 text-center">
                          <Button variant="outline" size="sm" onClick={() => setLimit(limit + PAGE)}>
                            Hiện thêm ({decisionRows.length - limit} mục)
                          </Button>
                        </div>
                      )}
                    </>
                  )}
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>

          {/* Khu vực B2: Rà soát gom hóa đơn ăn uống (Tiếp khách — Mua vào) */}
          {computed?.purchase?.diningCandidates && computed.purchase.diningCandidates.length > 0 && (
            <DiningMergeSection
              candidates={computed.purchase.diningCandidates}
              overrides={data.diningOverrides ?? {}}
              onChange={(next) => update({ diningOverrides: next })}
            />
          )}

          {/* Khu vực C: Cảnh báo đối chiếu */}
          {!hasAnyInfo ? (
            <Card size="sm">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="size-4 text-emerald-600" />
                  <CardTitle>Cảnh báo đối chiếu</CardTitle>
                  <Badge variant="secondary">0 cảnh báo</Badge>
                </div>
                <CardDescription>
                  Không phát hiện lệch tiền so với header, lệch thuế suất hay hóa đơn đang phát hành.
                </CardDescription>
              </CardHeader>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Info className="size-4 text-muted-foreground" />
                  <CardTitle>Cảnh báo đối chiếu (tham khảo)</CardTitle>
                </div>
                <CardDescription>
                  Các mục chênh lệch tự động phát hiện khi đối chiếu dòng hàng và header trên file nguồn.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Tabs
                  value={activeInfoTab}
                  onValueChange={(v) => setInfoTab(v as typeof infoTab)}
                >
                  <TabsList>
                    <TabsTrigger value="mismatch">
                      Lệch tiền
                      <Badge variant={groups.mismatch.length ? "destructive" : "secondary"}>
                        {groups.mismatch.length}
                      </Badge>
                    </TabsTrigger>
                    <TabsTrigger value="round-adjust">
                      Bù tiền hàng
                      <Badge variant={groups.roundAdjust.length ? "default" : "secondary"}>
                        {groups.roundAdjust.length}
                      </Badge>
                    </TabsTrigger>
                    <TabsTrigger value="tax-rate">
                      Thuế suất
                      <Badge variant="secondary">{groups.taxRate.length}</Badge>
                    </TabsTrigger>
                    <TabsTrigger value="draft">
                      Đang phát hành
                      <Badge variant="secondary">{groups.draft.length}</Badge>
                    </TabsTrigger>
                  </TabsList>

                  <InfoTable value="mismatch" rows={groups.mismatch} emptyText="Không có hóa đơn nào bị lệch tiền so với header." />
                  <InfoTable value="round-adjust" rows={groups.roundAdjust} emptyText="Không có hóa đơn nào tự bù tiền hàng (> 5đ)." />
                  <InfoTable value="tax-rate" rows={groups.taxRate} emptyText="Không có dòng hàng nào lệch giữa thuế suất × tiền hàng và tiền thuế." />
                  <InfoTable value="draft" rows={groups.draft} emptyText="Không có hóa đơn đang phát hành / chưa có số." />
                </Tabs>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  )
}

function InfoTable({ value, rows, emptyText }: { value: string; rows: Finding[]; emptyText: string }) {
  const [limit, setLimit] = useState(100)
  return (
    <TabsContent value={value} className="pt-2">
      {rows.length === 0 ? (
        <div className="rounded-md border border-dashed py-6 text-center text-sm text-muted-foreground">{emptyText}</div>
      ) : (
        <>
          <div className="overflow-hidden rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-40">Hóa đơn</TableHead>
                  <TableHead className="w-24">Ngày</TableHead>
                  <TableHead>Chi tiết chênh lệch</TableHead>
                  <TableHead className="w-56">Hướng xử lý</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.slice(0, limit).map((f) => (
                  <TableRow key={f.id}>
                    <TableCell className="font-medium tabular-nums">
                      {f.kyHieu ? `${f.kyHieu} / ${f.soHD}` : "—"}
                      <div className="text-xs font-normal text-muted-foreground">
                        {f.direction === "sales" ? "Bán ra" : "Mua vào"}
                      </div>
                    </TableCell>
                    <TableCell className="tabular-nums">{fmtDateVN(f.ngay) || "—"}</TableCell>
                    <TableCell className="whitespace-normal">
                      <div className="font-medium">{f.title}</div>
                      <div className="text-xs text-muted-foreground">{f.detail}</div>
                    </TableCell>
                    <TableCell className="whitespace-normal text-muted-foreground">
                      {f.kind === "draft"
                        ? "Kiểm tra trạng thái phát hành trên cổng CQT."
                        : f.kind === "round-adjust"
                          ? "Đã tự bù vào dòng tiền hàng lớn nhất để khớp tổng chưa thuế. Kiểm tra lại nếu chênh lệch lớn."
                          : "Kiểm tra số liệu gốc trên Extool hoặc xem ở tab Đối chiếu tại Bước 3."}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {rows.length > limit && (
            <div className="pt-3 text-center">
              <Button variant="outline" size="sm" onClick={() => setLimit(limit + 100)}>
                Hiện thêm ({rows.length - limit} mục)
              </Button>
            </div>
          )}
        </>
      )}
    </TabsContent>
  )
}

function ReplaceDecision({
  f,
  data,
  onChange,
}: {
  f: Finding
  data: BangKeData
  onChange: (ov: PeriodOverride | null) => void
}) {
  const ov = data.overrides[f.direction]?.[f.invKey!]
  const relation = ov?.relation ?? (f.relation === "unknown" ? "" : f.relation ?? "")
  const label = ov?.targetPeriodLabel ?? f.targetPeriodLabel ?? ""
  const items = [
    { label: f.relation === "unknown" ? "Chưa rõ kỳ — chọn…" : "Theo tự nhận diện", value: "__auto__" },
    { label: "Cùng kỳ", value: "same" },
    { label: "Khác kỳ → đưa về kỳ gốc", value: "diff" },
  ]
  const selectVal = ov ? ov.relation : f.relation === "unknown" ? "__auto__" : (f.relation ?? "__auto__")

  return (
    <div className="flex flex-col gap-1.5">
      <Select
        items={items}
        value={selectVal}
        onValueChange={(v) => {
          if (!v || v === "__auto__") return onChange(null)
          onChange({
            relation: v as "same" | "diff",
            targetPeriodLabel: v === "diff" ? label || previousPeriodLabel(data.period) : "",
          })
        }}
      >
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      {relation === "diff" && (
        <Input
          className="h-8"
          placeholder="VD: Quý 3/2026"
          value={label}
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

function DiningMergeSection({
  candidates,
  overrides,
  onChange,
}: {
  candidates: DiningCandidate[]
  overrides: Record<string, boolean>
  onChange: (next: Record<string, boolean>) => void
}) {
  const [tab, setTab] = useState<"suggested" | "all">("suggested")
  const [query, setQuery] = useState("")
  const [limit, setLimit] = useState(PAGE)

  const isSelected = (c: DiningCandidate) =>
    Object.prototype.hasOwnProperty.call(overrides, c.invKey) ? Boolean(overrides[c.invKey]) : c.suggested

  const suggestedList = useMemo(() => candidates.filter((c) => c.suggested), [candidates])
  const selectedCount = useMemo(() => candidates.filter(isSelected).length, [candidates, overrides])

  const visibleList = useMemo(() => {
    const base = tab === "suggested" ? suggestedList : candidates
    const q = query.trim().toLowerCase()
    if (!q) return base
    return base.filter(
      (c) =>
        c.tenDoiTac.toLowerCase().includes(q) ||
        String(c.soHD).toLowerCase().includes(q) ||
        c.kyHieu.toLowerCase().includes(q) ||
        c.sampleItems.some((item) => item.toLowerCase().includes(q)) ||
        c.matchedKeywords.some((kw) => kw.toLowerCase().includes(q))
    )
  }, [tab, suggestedList, candidates, query])

  const toggleOne = (c: DiningCandidate, checked: boolean) => {
    const next = { ...overrides }
    if (checked === c.suggested) delete next[c.invKey]
    else next[c.invKey] = checked
    onChange(next)
  }

  const selectAllSuggested = () => {
    const next = { ...overrides }
    for (const c of suggestedList) delete next[c.invKey]
    onChange(next)
  }

  const clearAll = () => {
    const next: Record<string, boolean> = {}
    for (const c of candidates) {
      if (c.suggested) next[c.invKey] = false
    }
    onChange(next)
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <Utensils className="size-4 text-muted-foreground" />
          <CardTitle>Gom hóa đơn ăn uống (Tiếp khách — Mua vào)</CardTitle>
          <Badge variant={selectedCount > 0 ? "default" : "secondary"}>
            Đang gom {selectedCount}/{candidates.length} HĐ
          </Badge>
        </div>
        <CardDescription>
          Tự chọn sẵn hóa đơn ăn uống theo tên người bán và tên hàng. Khi gom, các dòng cùng thuế suất sẽ gộp thành 1 dòng "Tiếp khách" (để trống ĐVT, SL, Đơn giá, Ghi chú).
        </CardDescription>
        <CardAction className="flex flex-wrap gap-2">
          {suggestedList.length > 0 && (
            <Button size="sm" variant="outline" onClick={selectAllSuggested}>
              Chọn tất cả gợi ý ({suggestedList.length})
            </Button>
          )}
          {selectedCount > 0 && (
            <Button size="sm" variant="outline" onClick={clearAll}>
              Bỏ chọn tất cả
            </Button>
          )}
        </CardAction>
      </CardHeader>

      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Tabs
            value={tab}
            onValueChange={(v) => {
              setTab(v as "suggested" | "all")
              setLimit(PAGE)
            }}
          >
            <TabsList>
              <TabsTrigger value="suggested">
                Gợi ý ăn uống
                <Badge variant={suggestedList.length > 0 ? "default" : "secondary"}>{suggestedList.length}</Badge>
              </TabsTrigger>
              <TabsTrigger value="all">
                Tất cả HĐ Mua vào
                <Badge variant="secondary">{candidates.length}</Badge>
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-8"
              placeholder="Tìm nhà cung cấp, số HĐ, mặt hàng..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>

        {visibleList.length === 0 ? (
          <div className="rounded-md border border-dashed py-6 text-center text-sm text-muted-foreground">
            {tab === "suggested"
              ? "Không phát hiện hóa đơn ăn uống nào theo từ khóa. Bạn có thể chuyển sang tab Tất cả HĐ Mua vào để chọn thủ công."
              : "Không tìm thấy hóa đơn phù hợp."}
          </div>
        ) : (
          <>
            <div className="overflow-hidden rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12 text-center">Gom</TableHead>
                    <TableHead className="w-40">Hóa đơn</TableHead>
                    <TableHead className="w-28">Ngày</TableHead>
                    <TableHead>Nhà cung cấp</TableHead>
                    <TableHead>Mặt hàng gốc</TableHead>
                    <TableHead className="w-32 text-right">Tiền hàng</TableHead>
                    <TableHead className="w-28 text-right">Thuế GTGT</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleList.slice(0, limit).map((c) => {
                    const checked = isSelected(c)
                    return (
                      <TableRow key={c.invKey}>
                        <TableCell className="text-center">
                          <div className="flex justify-center">
                            <Checkbox
                              checked={checked}
                              onCheckedChange={(v) => toggleOne(c, Boolean(v))}
                              aria-label={`Gom hóa đơn ${c.kyHieu} ${c.soHD}`}
                            />
                          </div>
                        </TableCell>
                        <TableCell className="font-medium tabular-nums">
                          {c.kyHieu ? `${c.kyHieu} / ${c.soHD}` : String(c.soHD)}
                          <div className="text-xs font-normal text-muted-foreground">{c.lineCount} dòng gốc</div>
                        </TableCell>
                        <TableCell className="tabular-nums">{fmtDateVN(c.ngay) || "—"}</TableCell>
                        <TableCell className="max-w-60 whitespace-normal">
                          <div className="font-medium">{c.tenDoiTac || "—"}</div>
                          {c.matchedKeywords.length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {c.matchedKeywords.map((kw) => (
                                <Badge key={kw} variant="secondary" className="text-xs font-normal">
                                  {kw}
                                </Badge>
                              ))}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="max-w-72 whitespace-normal text-xs text-muted-foreground">
                          {c.sampleItems.length > 0 ? c.sampleItems.join("; ") : "—"}
                          {c.lineCount > c.sampleItems.length ? ` (+${c.lineCount - c.sampleItems.length} dòng)` : ""}
                        </TableCell>
                        <TableCell className="text-right font-medium tabular-nums">{fmtMoney(c.totalTH)}</TableCell>
                        <TableCell className="text-right tabular-nums">{fmtMoney(c.totalTax)}</TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
            {visibleList.length > limit && (
              <div className="pt-2 text-center">
                <Button variant="outline" size="sm" onClick={() => setLimit(limit + PAGE)}>
                  Hiện thêm ({visibleList.length - limit} hóa đơn)
                </Button>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
