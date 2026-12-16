import { useEffect, useMemo, useState } from "react"
import { useSearchParams } from "react-router-dom"
import { FileSpreadsheet, FolderArchive, RotateCcw } from "lucide-react"
import { toast } from "sonner"

import { CaseBar } from "@/components/shared/case-bar"
import { CopyText, SortableHead, useSort, type SortAccessors } from "@/components/shared/data-table"
import { PageHeader } from "@/components/layout/page-header"
import { StatCard } from "@/components/shared/stat-card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { getCase, useCases, type ToolCase } from "@/lib/case-storage"
import { buildLedgerFile, readWorkbookRows, suggestPeriod } from "@/tools/bang-ke/engine/detect"
import { periodLabel } from "@/tools/bang-ke/engine/period"
import { schemaFor } from "@/tools/bang-ke/engine/schemas"
import type { Direction, Period } from "@/tools/bang-ke/engine/types"
import { defaultPeriod, type BangKeData } from "@/tools/bang-ke/state"
import { money } from "@/tools/bang-ke/ui/common"
import { FileDropzone } from "@/tools/bang-ke/ui/file-dropzone"
import { auditLedgers } from "./engine/audit"
import { exportAuditWorkbook } from "./engine/export-audit"
import {
  RISK_RULE_LABELS,
  type AuditCaseData,
  type PartnerAuditRow,
  type RiskFinding,
  type RiskSeverity,
} from "./engine/types"

const PERIOD_TYPE_ITEMS = [
  { label: "Quý", value: "quarter" },
  { label: "Tháng", value: "month" },
]

const THRESHOLD_ITEMS = [
  { label: "Từ 5.000.000 đ (Luật mới 01/07/2025)", value: "5000000" },
  { label: "Từ 20.000.000 đ (Quy định cũ)", value: "20000000" },
]

const SEV_MAP: Record<RiskSeverity, { label: string; variant: "destructive" | "default" | "secondary" }> = {
  high: { label: "Nghiêm trọng", variant: "destructive" },
  medium: { label: "Cần kiểm tra", variant: "default" },
  info: { label: "Lưu ý", variant: "secondary" },
}

const FINDING_SORT: SortAccessors<RiskFinding> = {
  severity: (f) => (f.severity === "high" ? 0 : f.severity === "medium" ? 1 : 2),
  rule: (f) => RISK_RULE_LABELS[f.rule],
  hoaDon: (f) => `${f.kyHieu} ${f.soHD}`,
  ngay: (f) => f.ngaySort,
  mst: (f) => f.mst,
  amount: (f) => f.amount,
}

const PARTNER_SORT: SortAccessors<PartnerAuditRow> = {
  mst: (p) => p.mst,
  name: (p) => p.displayName,
  count: (p) => p.invoiceCount,
  preTax: (p) => p.totalPreTax,
  tax: (p) => p.totalTax,
  pay: (p) => p.totalPay,
  status: (p) => (p.mstStatus === "ok" ? 1 : 0),
}

const PAGE_LIMIT = 150

function newAuditData(): AuditCaseData {
  return {
    sales: null,
    purchase: null,
    checkPeriod: true,
    period: defaultPeriod(),
    cashThreshold: 5_000_000,
  }
}

export default function InvoiceAuditTool() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [data, setData] = useState<AuditCaseData>(newAuditData)
  const [activeCaseId, setActiveCaseId] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const [tab, setTab] = useState<"findings" | "partners">("findings")
  const [sevFilter, setSevFilter] = useState<"all" | RiskSeverity>("all")
  const [search, setSearch] = useState("")
  const [limit, setLimit] = useState(PAGE_LIMIT)
  const [importOpen, setImportOpen] = useState(false)

  const bangKeCases = useCases("bang-ke") as ToolCase<BangKeData>[]

  useEffect(() => {
    const cid = searchParams.get("case")
    if (!cid || cid === activeCaseId) return
    getCase<AuditCaseData>(cid).then((c) => {
      if (c && c.toolId === "invoice-audit") {
        setData(c.data)
        setActiveCaseId(c.id)
        setDirty(false)
      }
    })
  }, [searchParams, activeCaseId])

  const update = (patch: Partial<AuditCaseData>) => {
    setData((prev) => ({ ...prev, ...patch }))
    setDirty(true)
  }

  async function loadFile(direction: Direction, file: File) {
    try {
      const rows = await readWorkbookRows(file)
      const lf = buildLedgerFile(file.name, rows, schemaFor("company", direction))
      const patch: Partial<AuditCaseData> = direction === "sales" ? { sales: lf } : { purchase: lf }
      const s = suggestPeriod(lf, data.period.type)
      if (s) patch.period = s.period
      update(patch)
      toast.success(`Đã nạp ${file.name}`)
    } catch (err) {
      toast.error("Không đọc được file: " + (err instanceof Error ? err.message : String(err)))
    }
  }

  function importFromBangKe(c: ToolCase<BangKeData>) {
    update({
      sales: c.data.sales,
      purchase: c.data.purchase,
      period: c.data.period ?? data.period,
    })
    setImportOpen(false)
    toast.success(`Đã nạp dữ liệu từ Case "${c.name}"`)
  }

  const hasFile = Boolean(data.sales || data.purchase)
  const report = useMemo(
    () =>
      hasFile
        ? auditLedgers({
            sales: data.sales,
            purchase: data.purchase,
            period: data.checkPeriod ? data.period : undefined,
            cashThreshold: data.cashThreshold,
          })
        : null,
    [hasFile, data.sales, data.purchase, data.checkPeriod, data.period, data.cashThreshold]
  )

  const q = search.trim().toLowerCase()
  const filteredFindings = useMemo(() => {
    if (!report) return []
    return report.findings.filter((f) => {
      if (sevFilter !== "all" && f.severity !== sevFilter) return false
      if (!q) return true
      return `${f.kyHieu} ${f.soHD} ${f.mst} ${f.partnerName} ${f.title} ${f.detail}`.toLowerCase().includes(q)
    })
  }, [report, sevFilter, q])

  const filteredPartners = useMemo(() => {
    if (!report) return []
    if (!q) return report.partners
    return report.partners.filter((p) =>
      `${p.mst} ${p.displayName} ${p.names.join(" ")} ${p.statusNote}`.toLowerCase().includes(q)
    )
  }, [report, q])

  const fSort = useSort(filteredFindings, FINDING_SORT)
  const pSort = useSort(filteredPartners, PARTNER_SORT)

  const periodNumItems = Array.from({ length: data.period.type === "quarter" ? 4 : 12 }, (_, i) => ({
    label: String(i + 1),
    value: String(i + 1),
  }))

  const defaultCaseName = useMemo(
    () => `Rủi ro HĐ - ${periodLabel(data.period)}`,
    [data.period]
  )

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Kiểm tra Rủi ro Hóa đơn & MST"
        description="Soát MST đối tác, hóa đơn trùng lặp, ngày lập sai kỳ, giá trị bất thường và ngưỡng thanh toán không dùng tiền mặt."
        actions={
          <>
            <Button variant="outline" disabled={!bangKeCases.length} onClick={() => setImportOpen(true)}>
              <FolderArchive data-icon="inline-start" />
              Nạp từ Case Bảng kê ({bangKeCases.length})
            </Button>
            <Button
              variant="outline"
              disabled={!report}
              onClick={async () => {
                if (!report) return
                const name = await exportAuditWorkbook(report)
                toast.success(`Đã xuất ${name}`)
              }}
            >
              <FileSpreadsheet data-icon="inline-start" />
              Xuất báo cáo (.xlsx)
            </Button>
            <Button
              variant="ghost"
              disabled={!hasFile}
              onClick={() => {
                setData(newAuditData())
                setDirty(false)
              }}
            >
              <RotateCcw data-icon="inline-start" />
              Làm mới
            </Button>
          </>
        }
      />

      <CaseBar<AuditCaseData>
        toolId="invoice-audit"
        activeId={activeCaseId}
        dirty={dirty}
        defaultName={defaultCaseName}
        getData={() => data}
        onLoad={(c) => {
          setData(c.data)
          setActiveCaseId(c.id)
          setDirty(false)
          setSearchParams({ case: c.id }, { replace: true })
          toast.success(`Đã mở Case "${c.name}"`)
        }}
        onSaved={(c) => {
          setActiveCaseId(c.id)
          setDirty(false)
          setSearchParams({ case: c.id }, { replace: true })
        }}
        onNew={() => {
          setData(newAuditData())
          setActiveCaseId(null)
          setDirty(false)
          setSearchParams({}, { replace: true })
        }}
      />

      <Card>
        <CardHeader>
          <CardTitle>Nguồn bảng kê &amp; Tham số kiểm tra</CardTitle>
          <CardDescription>Nạp trực tiếp file Excel từ Extool / taihoadon.online hoặc lấy từ Case Bảng kê đã lưu.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid gap-4 md:grid-cols-2">
            <FileDropzone
              title="Bảng kê Bán ra"
              fileName={data.sales?.fileName}
              onFile={(f) => loadFile("sales", f)}
              onClear={() => update({ sales: null })}
            />
            <FileDropzone
              title="Bảng kê Mua vào"
              fileName={data.purchase?.fileName}
              onFile={(f) => loadFile("purchase", f)}
              onClear={() => update({ purchase: null })}
            />
          </div>

          <div className="grid gap-4 rounded-lg border bg-muted/20 p-3 md:grid-cols-2">
            <div className="flex flex-col gap-2">
              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                <Checkbox
                  checked={data.checkPeriod}
                  onCheckedChange={(v) => update({ checkPeriod: Boolean(v) })}
                />
                Kiểm tra hóa đơn lập sai kỳ
              </label>
              <div className="grid grid-cols-3 gap-2">
                <Select
                  items={PERIOD_TYPE_ITEMS}
                  value={data.period.type}
                  disabled={!data.checkPeriod}
                  onValueChange={(v) => v && update({ period: { ...data.period, type: v as Period["type"], num: 1 } })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {PERIOD_TYPE_ITEMS.map((it) => (
                        <SelectItem key={it.value} value={it.value}>
                          {it.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                <Select
                  items={periodNumItems}
                  value={String(data.period.num)}
                  disabled={!data.checkPeriod}
                  onValueChange={(v) => v && update({ period: { ...data.period, num: Number(v) } })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {periodNumItems.map((it) => (
                        <SelectItem key={it.value} value={it.value}>
                          {it.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                <Input
                  type="number"
                  disabled={!data.checkPeriod}
                  className="tabular-nums"
                  value={data.period.year}
                  onChange={(e) => update({ period: { ...data.period, year: Number(e.target.value) || data.period.year } })}
                />
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">Ngưỡng thanh toán không dùng tiền mặt (Mua vào)</span>
              <Select
                items={THRESHOLD_ITEMS}
                value={String(data.cashThreshold)}
                onValueChange={(v) => v && update({ cashThreshold: Number(v) })}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {THRESHOLD_ITEMS.map((it) => (
                      <SelectItem key={it.value} value={it.value}>
                        {it.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {report && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Tổng hóa đơn đã quét" value={report.totalInvoices.toLocaleString("vi-VN")} />
            <StatCard
              label="Rủi ro nghiêm trọng"
              value={report.riskCountHigh}
              tone={report.riskCountHigh > 0 ? "bad" : "ok"}
              hint="Trùng HĐ, sai MST, ngoài kỳ, lệch tiền"
            />
            <StatCard
              label="Cần kiểm tra / Lưu ý"
              value={`${report.riskCountMedium} / ${report.riskCountInfo}`}
              hint="Bất thường giá trị, MST lệch tên, ≥ ngưỡng CK"
            />
            <StatCard
              label="Đối tác & MST rủi ro"
              value={`${report.riskyPartnerCount} / ${report.partnerCount}`}
              tone={report.riskyPartnerCount > 0 ? "bad" : "ok"}
              hint="Thiếu, sai cú pháp hoặc trùng MST khác tên"
            />
          </div>

          <Card>
            <CardHeader className="border-b pb-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <Tabs
                  value={tab}
                  onValueChange={(v) => {
                    setTab(v as typeof tab)
                    setLimit(PAGE_LIMIT)
                  }}
                >
                  <TabsList>
                    <TabsTrigger value="findings">
                      Cảnh báo rủi ro <Badge variant="secondary">{filteredFindings.length}</Badge>
                    </TabsTrigger>
                    <TabsTrigger value="partners">
                      Đối tác &amp; MST <Badge variant="secondary">{filteredPartners.length}</Badge>
                    </TabsTrigger>
                  </TabsList>
                </Tabs>
                <CardAction className="flex flex-wrap items-center gap-2">
                  {tab === "findings" && (
                    <div className="flex items-center gap-1">
                      {(
                        [
                          ["all", "Tất cả"],
                          ["high", "Nghiêm trọng"],
                          ["medium", "Cần kiểm tra"],
                          ["info", "Lưu ý"],
                        ] as const
                      ).map(([k, lbl]) => (
                        <Button
                          key={k}
                          size="xs"
                          variant={sevFilter === k ? "default" : "outline"}
                          onClick={() => {
                            setSevFilter(k)
                            setLimit(PAGE_LIMIT)
                          }}
                        >
                          {lbl}
                        </Button>
                      ))}
                    </div>
                  )}
                  <Input
                    className="w-64"
                    placeholder="Tìm số HĐ, MST, đối tác..."
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value)
                      setLimit(PAGE_LIMIT)
                    }}
                  />
                </CardAction>
              </div>
            </CardHeader>

            <CardContent className="pt-4">
              <Tabs value={tab}>
                <TabsContent value="findings">
                  {fSort.sorted.length === 0 ? (
                    <div className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">
                      Không có cảnh báo rủi ro nào khớp bộ lọc.
                    </div>
                  ) : (
                    <>
                      <div className="overflow-hidden rounded-lg border">
                        <Table sticky maxHeight="max-h-[62vh]">
                          <TableHeader>
                            <TableRow>
                              <SortableHead label="Mức độ" sortKey="severity" sort={fSort.sort} onToggle={fSort.toggle} />
                              <SortableHead label="Loại rủi ro" sortKey="rule" sort={fSort.sort} onToggle={fSort.toggle} />
                              <SortableHead label="Hóa đơn" sortKey="hoaDon" sort={fSort.sort} onToggle={fSort.toggle} />
                              <SortableHead label="Ngày" sortKey="ngay" sort={fSort.sort} onToggle={fSort.toggle} />
                              <SortableHead label="MST" sortKey="mst" sort={fSort.sort} onToggle={fSort.toggle} />
                              <TableHead>Chi tiết cảnh báo</TableHead>
                              <SortableHead label="Giá trị" sortKey="amount" align="right" sort={fSort.sort} onToggle={fSort.toggle} />
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {fSort.sorted.slice(0, limit).map((f) => {
                              const sev = SEV_MAP[f.severity]
                              return (
                                <TableRow key={f.id}>
                                  <TableCell>
                                    <Badge variant={sev.variant}>{sev.label}</Badge>
                                  </TableCell>
                                  <TableCell>
                                    <div className="font-medium">{RISK_RULE_LABELS[f.rule]}</div>
                                    <div className="text-xs text-muted-foreground">
                                      {f.direction === "sales" ? "Bán ra" : "Mua vào"}
                                    </div>
                                  </TableCell>
                                  <TableCell>
                                    {f.soHD !== "" ? (
                                      <CopyText value={String(f.soHD)} label="số HĐ" className="font-medium">
                                        {f.kyHieu} / {f.soHD}
                                      </CopyText>
                                    ) : (
                                      <span className="text-muted-foreground">—</span>
                                    )}
                                  </TableCell>
                                  <TableCell className="tabular-nums">{f.ngay || "—"}</TableCell>
                                  <TableCell>
                                    <CopyText value={f.mst} label="MST" />
                                  </TableCell>
                                  <TableCell className="max-w-80 whitespace-normal">
                                    <div className="font-medium">{f.title}</div>
                                    <div className="text-xs text-muted-foreground">{f.detail}</div>
                                  </TableCell>
                                  <TableCell className="text-right tabular-nums">
                                    {f.amount ? money(f.amount) : "—"}
                                  </TableCell>
                                </TableRow>
                              )
                            })}
                          </TableBody>
                        </Table>
                      </div>
                      {fSort.sorted.length > limit && (
                        <div className="pt-3 text-center">
                          <Button variant="outline" size="sm" onClick={() => setLimit(limit + PAGE_LIMIT)}>
                            Hiện thêm ({fSort.sorted.length - limit} cảnh báo)
                          </Button>
                        </div>
                      )}
                    </>
                  )}
                </TabsContent>

                <TabsContent value="partners">
                  <div className="overflow-hidden rounded-lg border">
                    <Table sticky maxHeight="max-h-[62vh]">
                      <TableHeader>
                        <TableRow>
                          <SortableHead label="MST" sortKey="mst" sort={pSort.sort} onToggle={pSort.toggle} />
                          <SortableHead label="Tên đối tác" sortKey="name" sort={pSort.sort} onToggle={pSort.toggle} />
                          <TableHead>Phân hệ</TableHead>
                          <SortableHead label="Số HĐ" sortKey="count" align="right" sort={pSort.sort} onToggle={pSort.toggle} />
                          <SortableHead label="Tiền hàng" sortKey="preTax" align="right" sort={pSort.sort} onToggle={pSort.toggle} />
                          <SortableHead label="Tiền thuế" sortKey="tax" align="right" sort={pSort.sort} onToggle={pSort.toggle} />
                          <SortableHead label="Tổng thanh toán" sortKey="pay" align="right" sort={pSort.sort} onToggle={pSort.toggle} />
                          <SortableHead label="Trạng thái MST" sortKey="status" sort={pSort.sort} onToggle={pSort.toggle} />
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {pSort.sorted.slice(0, limit).map((p) => (
                          <TableRow key={p.key}>
                            <TableCell>
                              <CopyText value={p.mst} label="MST" className="font-medium" />
                            </TableCell>
                            <TableCell className="max-w-72 whitespace-normal">
                              <div className="font-medium">{p.displayName}</div>
                              {p.names.length > 1 && (
                                <div className="mt-0.5 text-xs text-muted-foreground">
                                  Tên khác: {p.names.slice(1).join(" | ")}
                                </div>
                              )}
                            </TableCell>
                            <TableCell>
                              <div className="flex flex-wrap gap-1">
                                {p.directions.map((d) => (
                                  <Badge key={d} variant="outline">
                                    {d === "sales" ? "Bán ra" : "Mua vào"}
                                  </Badge>
                                ))}
                              </div>
                            </TableCell>
                            <TableCell className="text-right tabular-nums">{p.invoiceCount}</TableCell>
                            <TableCell className="text-right tabular-nums">{money(p.totalPreTax)}</TableCell>
                            <TableCell className="text-right tabular-nums">{money(p.totalTax)}</TableCell>
                            <TableCell className="text-right font-medium tabular-nums">{money(p.totalPay)}</TableCell>
                            <TableCell>
                              <Badge variant={p.mstStatus === "ok" ? "secondary" : "destructive"}>
                                {p.statusNote}
                              </Badge>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        </>
      )}

      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Nạp dữ liệu từ Case Bảng kê Hóa đơn</DialogTitle>
            <DialogDescription>
              Chọn Case Bảng kê đã lưu để kiểm tra ngay rủi ro hóa đơn và MST đối tác.
            </DialogDescription>
          </DialogHeader>
          <div className="flex max-h-80 flex-col gap-2 overflow-y-auto">
            {bangKeCases.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => importFromBangKe(c)}
                className="flex items-center justify-between gap-3 rounded-lg border p-3 text-left transition-colors hover:bg-muted/60"
              >
                <div className="min-w-0">
                  <div className="truncate font-medium">{c.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {c.data.sales ? `Bán ra: ${c.data.sales.fileName}` : "Không có Bán ra"} ·{" "}
                    {c.data.purchase ? `Mua vào: ${c.data.purchase.fileName}` : "Không có Mua vào"}
                  </div>
                </div>
                <Badge variant="outline">Chọn</Badge>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
