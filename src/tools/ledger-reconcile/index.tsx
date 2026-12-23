import { useEffect, useMemo, useRef, useState } from "react"
import { useSearchParams } from "react-router-dom"
import {
  AlertTriangle,
  CalendarRange,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  FolderArchive,
  Info,
  RotateCcw,
  SearchCode,
  Trash2,
} from "lucide-react"
import { toast } from "sonner"

import { CaseBar } from "@/components/shared/case-bar"
import { PageHeader } from "@/components/layout/page-header"
import { StatCard } from "@/components/shared/stat-card"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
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
import { analyzeXmlFile } from "@/tools/tax-xml/engine/parser"
import type { TaxCaseData } from "@/tools/tax-xml/engine/types"
import { exportReconcileWorkbook, exportYearlyReconcileWorkbook } from "./engine/export-reconcile"
import {
  detectPeriodTypeFromXmls,
  formatSubmitDateVN,
  parseTongHopExcel01,
  parseYearlyLedgerWorkbook,
  sortXml01LatestFirst,
} from "./engine/parse-sources"
import { reconcileLedgerWithXml01, reconcileYearlyLedger } from "./engine/reconcile"
import type {
  DiscrepancyTrace,
  PeriodSummaryStatus,
  ReconcileCaseData,
  ReconcileMode,
  ReconcileReport,
  ReconcileRow,
  Xml01Option,
} from "./engine/types"
import { DiscrepancyDialog } from "./ui/discrepancy-dialog"
import { InvoiceFilterSection } from "./ui/invoice-filter-section"

const PERIOD_TYPE_ITEMS = [
  { label: "Theo Quý (Q1–Q4)", value: "quarter" },
  { label: "Theo Tháng (T01–T12)", value: "month" },
]

function newReconcileData(): ReconcileCaseData {
  const dp = defaultPeriod()
  return {
    mode: "yearly",
    yearlyLedger: null,
    yearlyYear: dp.year,
    yearlyPeriodType: "quarter",
    manualXmlByPeriod: {},
    sales: null,
    purchase: null,
    period: dp,
    xmlOptions: [],
    selectedXmlId: "",
    excludedInvoices: {},
  }
}

function mergeXmlOptions(existing: Xml01Option[], incoming: Xml01Option[]): { merged: Xml01Option[]; added: number } {
  const sig = (o: Xml01Option) =>
    `${o.source ?? "xml"}|${o.year}|${o.period}|${o.submitStatus}|${o.soLan}|${o.fileName.toLowerCase()}`
  const seen = new Set(existing.map(sig))
  const next = [...existing]
  let added = 0
  for (const item of incoming) {
    const k = sig(item)
    if (seen.has(k)) continue
    seen.add(k)
    next.push(item)
    added++
  }
  return { merged: next, added }
}

function renderPeriodStatusBadge(status: PeriodSummaryStatus) {
  switch (status) {
    case "match":
      return <Badge variant="secondary">Khớp</Badge>
    case "rounding":
      return <Badge variant="outline">Làm tròn</Badge>
    case "mismatch":
      return <Badge variant="destructive">Lệch</Badge>
    case "missing_ledger":
      return <Badge variant="destructive">Thiếu sổ</Badge>
    case "missing_return":
      return <Badge variant="outline">Thiếu tờ khai</Badge>
  }
}

function formatDiff(diff: number): string {
  if (diff === 0) return "0"
  return `${diff > 0 ? "+" : ""}${money(diff)}`
}

export default function LedgerReconcileTool() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [data, setData] = useState<ReconcileCaseData>(newReconcileData)
  const [activeCaseId, setActiveCaseId] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const [importBangKeOpen, setImportBangKeOpen] = useState(false)
  const [importXmlOpen, setImportXmlOpen] = useState(false)
  const [activePeriodKey, setActivePeriodKey] = useState<string>("")
  const [traceModal, setTraceModal] = useState<{
    periodLabel: string
    row: ReconcileRow
    trace: DiscrepancyTrace
  } | null>(null)

  const returnInputRef = useRef<HTMLInputElement>(null)
  const bangKeCases = useCases("bang-ke") as ToolCase<BangKeData>[]
  const xmlCases = useCases("tax-xml") as ToolCase<TaxCaseData>[]

  const mode: ReconcileMode = data.mode ?? (data.yearlyLedger ? "yearly" : data.sales || data.purchase ? "single" : "yearly")
  const yearlyYear = data.yearlyYear ?? data.period.year
  const yearlyPeriodType: Period["type"] = data.yearlyPeriodType ?? "quarter"

  useEffect(() => {
    const cid = searchParams.get("case")
    if (!cid || cid === activeCaseId) return
    getCase<ReconcileCaseData>(cid).then((c) => {
      if (c && c.toolId === "ledger-reconcile") {
        setData(c.data)
        setActiveCaseId(c.id)
        setDirty(false)
      }
    })
  }, [searchParams, activeCaseId])

  const update = (patch: Partial<ReconcileCaseData>) => {
    setData((prev) => ({ ...prev, ...patch }))
    setDirty(true)
  }

  function pickBestXml(options: Xml01Option[], period: Period): string {
    if (!options.length) return ""
    const targetP = period.type === "quarter" ? `Q${period.num}` : `T${String(period.num).padStart(2, "0")}`
    const targetY = String(period.year)
    const matched = options.filter((o) => o.year === targetY && o.period === targetP)
    const pool = matched.length ? matched : options
    return sortXml01LatestFirst(pool)[0].id
  }

  async function loadYearlyFile(file: File) {
    try {
      const buf = await file.arrayBuffer()
      const parsed = parseYearlyLedgerWorkbook(buf, file.name)
      if (!parsed.salesInvoices.length && !parsed.purchaseInvoices.length) {
        toast.error("Không tìm thấy dữ liệu hóa đơn trong sheet Bán ra / Mua vào của file.")
        return
      }
      const nextYear = parsed.detectedYears[0] ?? yearlyYear
      update({
        mode: "yearly",
        yearlyLedger: parsed,
        yearlyYear: nextYear,
      })
      toast.success(
        `Đã nạp ${file.name} (${parsed.salesInvoices.length} dòng Bán ra, ${parsed.purchaseInvoices.length} dòng Mua vào)`
      )
    } catch (err) {
      toast.error("Không đọc được file bảng kê năm: " + (err instanceof Error ? err.message : String(err)))
    }
  }

  async function loadLedger(direction: Direction, file: File) {
    try {
      const rows = await readWorkbookRows(file)
      const lf = buildLedgerFile(file.name, rows, schemaFor("company", direction))
      const patch: Partial<ReconcileCaseData> = direction === "sales" ? { sales: lf } : { purchase: lf }
      const s = suggestPeriod(lf, data.period.type)
      if (s) patch.period = s.period
      update(patch)
      toast.success(`Đã nạp ${file.name}`)
    } catch (err) {
      toast.error("Không đọc được file: " + (err instanceof Error ? err.message : String(err)))
    }
  }

  async function handleReturnFiles(fileList: FileList) {
    const files = Array.from(fileList)
    if (!files.length) return
    const incoming: Xml01Option[] = []

    for (const f of files) {
      const lower = f.name.toLowerCase()
      if (lower.endsWith(".xml")) {
        try {
          const rec = await analyzeXmlFile(f)
          if (rec.category === "TK" && rec.meta.formCode === "01-GTGT") {
            incoming.push({
              id: rec.id,
              fileName: rec.newName || rec.oldName,
              source: "xml",
              mst: rec.meta.mst || "",
              tenNNT: rec.meta.tenNNT || "",
              year: rec.meta.year || "",
              period: rec.meta.period || "",
              submitStatus: rec.meta.submitStatus || "ChinhThuc",
              soLan: rec.meta.soLan || 0,
              submitDate: rec.meta.submitDate || "",
              rawXml: rec.rawXml,
            })
          }
        } catch {
          // skip unreadable XML
        }
      } else if (lower.endsWith(".xlsx") || lower.endsWith(".xlsm") || lower.endsWith(".xls")) {
        try {
          const buf = await f.arrayBuffer()
          const parsedExcel = parseTongHopExcel01(buf, f.name)
          incoming.push(...parsedExcel)
        } catch {
          // skip unreadable Excel
        }
      }
    }

    if (!incoming.length) {
      toast.error("Không tìm thấy tờ khai 01/GTGT hợp lệ trong các file XML / Excel Tổng hợp đã chọn.")
      return
    }

    const { merged, added } = mergeXmlOptions(data.xmlOptions, incoming)
    const detectedType = detectPeriodTypeFromXmls(merged)
    const patch: Partial<ReconcileCaseData> = {
      xmlOptions: merged,
      selectedXmlId: pickBestXml(merged, data.period),
    }
    if (detectedType) patch.yearlyPeriodType = detectedType
    if (!data.yearlyLedger && incoming[0]?.year && /^\d{4}$/.test(incoming[0].year)) {
      patch.yearlyYear = Number(incoming[0].year)
    }
    update(patch)
    toast.success(
      added > 0
        ? `Đã nạp thêm ${added} tờ khai 01/GTGT (tổng ${merged.length} tờ khai).`
        : `Tất cả ${incoming.length} tờ khai đã có trong danh sách.`
    )
  }

  function importFromBangKe(c: ToolCase<BangKeData>) {
    const p = c.data.period ?? data.period
    update({
      mode: "single",
      sales: c.data.sales,
      purchase: c.data.purchase,
      period: p,
      selectedXmlId: data.xmlOptions.length ? pickBestXml(data.xmlOptions, p) : data.selectedXmlId,
    })
    setImportBangKeOpen(false)
    toast.success(`Đã nạp Bảng kê từ Case "${c.name}"`)
  }

  function importFromXmlCase(c: ToolCase<TaxCaseData>) {
    const incoming: Xml01Option[] = (c.data.records ?? [])
      .filter((r) => r.category === "TK" && r.meta?.formCode === "01-GTGT" && r.rawXml)
      .map((r) => ({
        id: r.id,
        fileName: r.newName || r.oldName,
        source: "xml",
        mst: r.meta.mst || "",
        tenNNT: r.meta.tenNNT || "",
        year: r.meta.year || "",
        period: r.meta.period || "",
        submitStatus: r.meta.submitStatus || "ChinhThuc",
        soLan: r.meta.soLan || 0,
        submitDate: r.meta.submitDate || "",
        rawXml: r.rawXml,
      }))
    if (!incoming.length) {
      toast.error(`Case "${c.name}" không chứa tờ khai 01/GTGT nào.`)
      return
    }
    const { merged, added } = mergeXmlOptions(data.xmlOptions, incoming)
    const detectedType = detectPeriodTypeFromXmls(merged)
    update({
      xmlOptions: merged,
      selectedXmlId: pickBestXml(merged, data.period),
      ...(detectedType ? { yearlyPeriodType: detectedType } : {}),
    })
    setImportXmlOpen(false)
    toast.success(`Đã nạp ${added} tờ khai 01/GTGT từ Case "${c.name}" (tổng ${merged.length})`)
  }

  // Exclusion handlers (persisted in Case)
  const excludedInvoices = data.excludedInvoices ?? {}

  function handleToggleExclude(groupKey: string, exclude: boolean, defaultReason = "Loại để khớp tờ khai") {
    const next = { ...excludedInvoices }
    if (exclude) {
      next[groupKey] = { reason: next[groupKey]?.reason || defaultReason }
    } else {
      delete next[groupKey]
    }
    update({ excludedInvoices: next })
  }

  function handleSetExclusionReason(groupKey: string, reason: string) {
    const next = { ...excludedInvoices, [groupKey]: { reason } }
    update({ excludedInvoices: next })
  }

  function handleApplyBatchExclude(groupKeys: string[], reason: string) {
    const next = { ...excludedInvoices }
    for (const k of groupKeys) next[k] = { reason }
    update({ excludedInvoices: next })
  }

  function handleClearPeriodExclusions(groupKeys: string[]) {
    const next = { ...excludedInvoices }
    for (const k of groupKeys) delete next[k]
    update({ excludedInvoices: next })
  }

  // Yearly report
  const yearlyReport = useMemo(() => {
    if (mode !== "yearly" || !data.yearlyLedger) return null
    return reconcileYearlyLedger({
      yearlyLedger: data.yearlyLedger,
      xmlOptions: data.xmlOptions,
      year: yearlyYear,
      periodType: yearlyPeriodType,
      manualXmlByPeriod: data.manualXmlByPeriod,
      excludedInvoices: data.excludedInvoices,
    })
  }, [mode, data.yearlyLedger, data.xmlOptions, yearlyYear, yearlyPeriodType, data.manualXmlByPeriod, data.excludedInvoices])

  // Auto-select first mismatched period (or first period with a report) in yearly mode
  const effectivePeriodSummary = useMemo(() => {
    if (!yearlyReport) return null
    const explicit = yearlyReport.periods.find((p) => p.periodKey === activePeriodKey)
    if (explicit) return explicit
    return (
      yearlyReport.periods.find((p) => p.status === "mismatch") ??
      yearlyReport.periods.find((p) => p.report != null) ??
      yearlyReport.periods[0] ??
      null
    )
  }, [yearlyReport, activePeriodKey])

  // Single-period report
  const selectedXml = useMemo(
    () => data.xmlOptions.find((o) => o.id === data.selectedXmlId) ?? data.xmlOptions[0] ?? null,
    [data.xmlOptions, data.selectedXmlId]
  )

  const hasSingleLedger = Boolean(data.sales || data.purchase)
  const singleReport = useMemo(() => {
    if (mode !== "single" || !hasSingleLedger || !selectedXml) return null
    return reconcileLedgerWithXml01({
      sales: data.sales,
      purchase: data.purchase,
      period: data.period,
      xml: selectedXml,
      excludedInvoices: data.excludedInvoices,
    })
  }, [mode, hasSingleLedger, selectedXml, data.sales, data.purchase, data.period, data.excludedInvoices])

  const activeDetailReport: ReconcileReport | null =
    mode === "yearly" ? (effectivePeriodSummary?.report ?? null) : singleReport

  const periodNumItems = Array.from({ length: data.period.type === "quarter" ? 4 : 12 }, (_, i) => ({
    label: String(i + 1),
    value: String(i + 1),
  }))

  const xmlSelectItems = useMemo(
    () =>
      sortXml01LatestFirst(data.xmlOptions).map((o) => ({
        value: o.id,
        label: `${o.year} ${o.period} — ${o.submitStatus}${o.source === "excel" ? " [Excel]" : " [XML]"} (${o.fileName})`,
      })),
    [data.xmlOptions]
  )

  const defaultCaseName = useMemo(
    () => (mode === "yearly" ? `Đối chiếu năm ${yearlyYear}` : `Đối chiếu ${periodLabel(data.period)}`),
    [mode, yearlyYear, data.period]
  )

  const canExport = mode === "yearly" ? Boolean(yearlyReport) : Boolean(singleReport)
  const hasAnyData = Boolean(data.yearlyLedger || hasSingleLedger || data.xmlOptions.length)

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Đối chiếu Sổ sách — Tờ khai 01/GTGT"
        description="Đối chiếu bảng kê hóa đơn cả năm (2 sheet Bán ra / Mua vào) hoặc theo kỳ với tờ khai 01/GTGT (XML / Excel tổng hợp) và chỉ ra hóa đơn gây lệch."
        actions={
          <>
            <Button
              variant="outline"
              disabled={!canExport}
              onClick={async () => {
                if (mode === "yearly" && yearlyReport) {
                  const name = await exportYearlyReconcileWorkbook(yearlyReport)
                  toast.success(`Đã xuất ${name}`)
                } else if (singleReport) {
                  const name = await exportReconcileWorkbook(singleReport)
                  toast.success(`Đã xuất ${name}`)
                }
              }}
            >
              <FileSpreadsheet data-icon="inline-start" />
              Xuất Excel đối chiếu
            </Button>
            <Button
              variant="ghost"
              disabled={!hasAnyData}
              onClick={() => {
                setData(newReconcileData())
                setActivePeriodKey("")
                setDirty(false)
              }}
            >
              <RotateCcw data-icon="inline-start" />
              Làm mới
            </Button>
          </>
        }
      />

      <input
        ref={returnInputRef}
        type="file"
        multiple
        accept=".xml,.xlsx,.xlsm,.xls"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) handleReturnFiles(e.target.files)
          e.target.value = ""
        }}
      />

      <CaseBar<ReconcileCaseData>
        toolId="ledger-reconcile"
        activeId={activeCaseId}
        dirty={dirty}
        defaultName={defaultCaseName}
        getData={() => data}
        onLoad={(c) => {
          setData(c.data)
          setActiveCaseId(c.id)
          setActivePeriodKey("")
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
          setData(newReconcileData())
          setActiveCaseId(null)
          setActivePeriodKey("")
          setDirty(false)
          setSearchParams({}, { replace: true })
        }}
      />

      <Tabs
        value={mode}
        onValueChange={(v) => update({ mode: v as ReconcileMode })}
        className="flex flex-col gap-4"
      >
        <TabsList className="w-fit">
          <TabsTrigger value="yearly" className="gap-1.5">
            <CalendarRange className="size-4" />
            <span>Đối chiếu cả năm (1 file Excel)</span>
          </TabsTrigger>
          <TabsTrigger value="single" className="gap-1.5">
            <FileSpreadsheet className="size-4" />
            <span>Đối chiếu theo từng kỳ</span>
          </TabsTrigger>
        </TabsList>

        <div className="grid gap-4 lg:grid-cols-2">
          <TabsContent value="yearly" className="mt-0">
            <Card className="h-full">
              <CardHeader>
                <CardTitle>1. Bảng kê Hóa đơn cả năm (Excel 2 sheet)</CardTitle>
                <CardDescription>
                  Nạp 1 file Excel chứa sheet Bán ra và Mua vào. Hệ thống tự tách hóa đơn theo Ngày hóa đơn vào từng Quý / Tháng.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <FileDropzone
                  title="File Excel Bảng kê cả năm (BAN RA + MUA VAO)"
                  fileName={data.yearlyLedger?.fileName}
                  onFile={loadYearlyFile}
                  onClear={() => update({ yearlyLedger: null })}
                />

                {data.yearlyLedger && (
                  <div className="rounded-lg border bg-muted/20 p-3 text-xs text-muted-foreground">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="secondary">
                        Bán ra: {data.yearlyLedger.salesInvoices.length.toLocaleString("vi-VN")} dòng
                        {data.yearlyLedger.salesSheetName ? ` (${data.yearlyLedger.salesSheetName})` : ""}
                      </Badge>
                      <Badge variant="secondary">
                        Mua vào: {data.yearlyLedger.purchaseInvoices.length.toLocaleString("vi-VN")} dòng
                        {data.yearlyLedger.purchaseSheetName ? ` (${data.yearlyLedger.purchaseSheetName})` : ""}
                      </Badge>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <Select
                    items={PERIOD_TYPE_ITEMS}
                    value={yearlyPeriodType}
                    onValueChange={(v) => v && update({ yearlyPeriodType: v as Period["type"] })}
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
                  <Input
                    type="number"
                    className="tabular-nums"
                    value={yearlyYear}
                    onChange={(e) => update({ yearlyYear: Number(e.target.value) || yearlyYear })}
                    placeholder="Năm đối chiếu"
                  />
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="single" className="mt-0">
            <Card className="h-full">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle>1. Nguồn Sổ sách (Bảng kê từng kỳ)</CardTitle>
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={!bangKeCases.length}
                    onClick={() => setImportBangKeOpen(true)}
                  >
                    <FolderArchive data-icon="inline-start" />
                    Nạp từ Case Bảng kê ({bangKeCases.length})
                  </Button>
                </div>
                <CardDescription>Nạp bảng kê Bán ra / Mua vào và chọn đúng kỳ kê khai cần đối chiếu.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <FileDropzone
                    title="Bảng kê Bán ra"
                    fileName={data.sales?.fileName}
                    onFile={(f) => loadLedger("sales", f)}
                    onClear={() => update({ sales: null })}
                  />
                  <FileDropzone
                    title="Bảng kê Mua vào"
                    fileName={data.purchase?.fileName}
                    onFile={(f) => loadLedger("purchase", f)}
                    onClear={() => update({ purchase: null })}
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <Select
                    items={PERIOD_TYPE_ITEMS}
                    value={data.period.type}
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
                    className="tabular-nums"
                    value={data.period.year}
                    onChange={(e) => update({ period: { ...data.period, year: Number(e.target.value) || data.period.year } })}
                  />
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <Card className="h-full">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>2. Tờ khai 01/GTGT (XML / Excel Tổng hợp)</CardTitle>
                <Button size="xs" variant="outline" disabled={!xmlCases.length} onClick={() => setImportXmlOpen(true)}>
                  <FolderArchive data-icon="inline-start" />
                  Nạp từ Case XML ({xmlCases.length})
                </Button>
              </div>
              <CardDescription>
                Chọn nhiều file XML 01/GTGT (có thể chọn thêm nhiều đợt) hoặc file Excel Tổng hợp tờ khai (.xlsm / .xlsx) từ tool XML Thuế.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" onClick={() => returnInputRef.current?.click()}>
                  <FileText data-icon="inline-start" />
                  {data.xmlOptions.length > 0 ? "Thêm file XML / Excel Tổng hợp" : "Chọn file XML / Excel Tổng hợp"}
                </Button>
                {data.xmlOptions.length > 0 && (
                  <>
                    <Badge variant="secondary">{data.xmlOptions.length} tờ khai 01/GTGT đã nạp</Badge>
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      onClick={() => update({ xmlOptions: [], selectedXmlId: "", manualXmlByPeriod: {} })}
                    >
                      <Trash2 data-icon="inline-start" />
                      Xóa hết
                    </Button>
                  </>
                )}
              </div>

              {mode === "single" && data.xmlOptions.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">Tờ khai dùng để đối chiếu:</span>
                  <Select
                    items={xmlSelectItems}
                    value={selectedXml?.id ?? ""}
                    onValueChange={(v) => v && update({ selectedXmlId: v })}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {xmlSelectItems.map((it) => (
                          <SelectItem key={it.value} value={it.value}>
                            {it.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>
              )}

              {mode === "single" && selectedXml && (
                <div className="rounded-lg border bg-muted/20 p-3 text-xs text-muted-foreground">
                  <div className="font-medium text-foreground">{selectedXml.tenNNT || "Đơn vị kê khai"}</div>
                  <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 tabular-nums">
                    <span>MST: {selectedXml.mst || "—"}</span>
                    <span>
                      Kỳ {selectedXml.period}/{selectedXml.year}
                    </span>
                    <span>{selectedXml.submitStatus}</span>
                    {selectedXml.submitDate && <span>Ngày nộp: {formatSubmitDateVN(selectedXml.submitDate)}</span>}
                  </div>
                </div>
              )}

              {mode === "yearly" && data.xmlOptions.length > 0 && (
                <div className="rounded-lg border bg-muted/20 p-3 text-xs text-muted-foreground">
                  <div className="font-medium text-foreground">
                    Tự động chọn tờ khai Bổ sung mới nhất cho từng kỳ trong năm {yearlyYear}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {Array.from(new Set(data.xmlOptions.map((o) => `${o.period}/${o.year}`)))
                      .sort()
                      .slice(0, 12)
                      .map((tag) => (
                        <Badge key={tag} variant="outline" className="font-normal">
                          {tag}
                        </Badge>
                      ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </Tabs>

      {/* YEARLY OVERVIEW SECTION */}
      {mode === "yearly" && yearlyReport && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label={`Kỳ khớp năm ${yearlyReport.year}`}
              value={`${yearlyReport.totals.matchedPeriods} / ${yearlyReport.periods.length}`}
              tone={yearlyReport.totals.mismatchedPeriods === 0 ? "ok" : "default"}
            />
            <StatCard
              label="Kỳ có chênh lệch"
              value={yearlyReport.totals.mismatchedPeriods}
              tone={yearlyReport.totals.mismatchedPeriods > 0 ? "bad" : "ok"}
              hint={
                yearlyReport.totals.missingReturnPeriods > 0
                  ? `${yearlyReport.totals.missingReturnPeriods} kỳ chưa có tờ khai`
                  : undefined
              }
            />
            <StatCard
              label="Lệch thuế Bán ra [35] cả năm"
              value={`${formatDiff(yearlyReport.totals.diffSalesTax)} đ`}
              tone={Math.abs(yearlyReport.totals.diffSalesTax) > 10 ? "bad" : "ok"}
            />
            <StatCard
              label="Hóa đơn nghi ngờ phát hiện"
              value={yearlyReport.totals.totalSuspects}
              tone={yearlyReport.totals.totalSuspects > 0 ? "bad" : "ok"}
              hint="Bấm từng kỳ để soi chi tiết"
            />
          </div>

          {yearlyReport.unassignedInvoices.length > 0 && (
            <Alert variant="destructive">
              <AlertTriangle />
              <AlertTitle>
                Có {yearlyReport.unassignedInvoices.length} dòng hóa đơn không phân bổ được vào năm {yearlyReport.year}
              </AlertTitle>
              <AlertDescription>
                Các hóa đơn này có ngày lập thuộc năm khác hoặc thiếu ngày hóa đơn. Danh sách đã được đưa vào sheet{" "}
                <span className="font-medium">Hoa_Don_Nghi_Ngo</span> khi xuất Excel.
              </AlertDescription>
            </Alert>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Tổng hợp đối chiếu cả năm {yearlyReport.year}</CardTitle>
              <CardDescription>
                Bấm vào một kỳ bất kỳ để xem chi tiết chỉ tiêu [23]–[36] và truy vết hóa đơn lệch ở bên dưới.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-28">Kỳ</TableHead>
                      <TableHead className="min-w-[200px]">Tờ khai hiệu lực</TableHead>
                      <TableHead className="text-right">Lệch MV [23]</TableHead>
                      <TableHead className="text-right">Lệch Thuế MV [24]</TableHead>
                      <TableHead className="text-right">Lệch BR [34]</TableHead>
                      <TableHead className="text-right">Lệch Thuế BR [35]</TableHead>
                      <TableHead className="w-28 text-center">Trạng thái</TableHead>
                      <TableHead className="w-28 text-right">HĐ nghi ngờ</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {yearlyReport.periods.map((p) => {
                      const isSelected = effectivePeriodSummary?.periodKey === p.periodKey
                      return (
                        <TableRow
                          key={p.periodKey}
                          onClick={() => setActivePeriodKey(p.periodKey)}
                          className={`cursor-pointer ${isSelected ? "bg-muted/60" : "hover:bg-muted/30"}`}
                        >
                          <TableCell className="font-semibold">
                            <div>{p.periodLabel}</div>
                            <div className="text-xs font-normal text-muted-foreground">
                              BR: {p.salesCount} / MV: {p.purchaseCount}
                            </div>
                          </TableCell>
                          <TableCell onClick={(e) => e.stopPropagation()}>
                            {p.availableXmls.length > 1 ? (
                              <Select
                                items={p.availableXmls.map((o) => ({
                                  value: o.id,
                                  label: `${o.submitStatus}${o.submitDate ? ` (${formatSubmitDateVN(o.submitDate)})` : ""}`,
                                }))}
                                value={p.selectedXml?.id ?? ""}
                                onValueChange={(v) => {
                                  if (!v) return
                                  update({
                                    manualXmlByPeriod: {
                                      ...(data.manualXmlByPeriod ?? {}),
                                      [p.periodKey]: v,
                                    },
                                  })
                                }}
                              >
                                <SelectTrigger className="h-8 w-full text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectGroup>
                                    {p.availableXmls.map((o) => (
                                      <SelectItem key={o.id} value={o.id}>
                                        {o.submitStatus}
                                        {o.submitDate ? ` (${formatSubmitDateVN(o.submitDate)})` : ""}
                                      </SelectItem>
                                    ))}
                                  </SelectGroup>
                                </SelectContent>
                              </Select>
                            ) : p.selectedXml ? (
                              <div className="text-xs">
                                <div className="font-medium text-foreground">{p.selectedXml.submitStatus}</div>
                                <div className="truncate text-muted-foreground">
                                  {p.selectedXml.submitDate
                                    ? formatSubmitDateVN(p.selectedXml.submitDate)
                                    : p.selectedXml.fileName}
                                </div>
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground">Chưa nạp tờ khai</span>
                            )}
                          </TableCell>
                          <TableCell
                            className={`text-right tabular-nums ${Math.abs(p.diffPurchaseTH) > 10 ? "font-medium text-destructive" : ""}`}
                          >
                            {p.selectedXml ? formatDiff(p.diffPurchaseTH) : "—"}
                          </TableCell>
                          <TableCell
                            className={`text-right tabular-nums ${Math.abs(p.diffPurchaseTax) > 10 ? "font-medium text-destructive" : ""}`}
                          >
                            {p.selectedXml ? formatDiff(p.diffPurchaseTax) : "—"}
                          </TableCell>
                          <TableCell
                            className={`text-right tabular-nums ${Math.abs(p.diffSalesTH) > 10 ? "font-medium text-destructive" : ""}`}
                          >
                            {p.selectedXml ? formatDiff(p.diffSalesTH) : "—"}
                          </TableCell>
                          <TableCell
                            className={`text-right tabular-nums ${Math.abs(p.diffSalesTax) > 10 ? "font-medium text-destructive" : ""}`}
                          >
                            {p.selectedXml ? formatDiff(p.diffSalesTax) : "—"}
                          </TableCell>
                          <TableCell className="text-center">{renderPeriodStatusBadge(p.status)}</TableCell>
                          <TableCell className="text-right">
                            {p.suspectCount > 0 ? (
                              <Badge variant="destructive">{p.suspectCount} HĐ</Badge>
                            ) : (
                              <span className="text-xs text-muted-foreground">0</span>
                            )}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                    <TableRow className="bg-muted/40 font-semibold">
                      <TableCell>Tổng năm {yearlyReport.year}</TableCell>
                      <TableCell className="text-xs font-normal text-muted-foreground">
                        {yearlyReport.totals.matchedPeriods} khớp / {yearlyReport.totals.mismatchedPeriods} lệch
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{formatDiff(yearlyReport.totals.diffPurchaseTH)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatDiff(yearlyReport.totals.diffPurchaseTax)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatDiff(yearlyReport.totals.diffSalesTH)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatDiff(yearlyReport.totals.diffSalesTax)}</TableCell>
                      <TableCell className="text-center">
                        {yearlyReport.totals.mismatchedPeriods === 0 ? (
                          <Badge variant="secondary">Khớp năm</Badge>
                        ) : (
                          <Badge variant="destructive">Cần rà soát</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{yearlyReport.totals.totalSuspects}</TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </>
      )}

      {/* SINGLE-PERIOD STATS */}
      {mode === "single" && singleReport && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Kỳ đối chiếu"
            value={singleReport.periodLabel}
            hint={`${singleReport.xmlInfo.period}/${singleReport.xmlInfo.year}`}
          />
          <StatCard
            label="Chỉ tiêu khớp"
            value={`${singleReport.totals.matchCount} / ${singleReport.rows.length}`}
            tone={singleReport.totals.mismatchCount === 0 ? "ok" : "default"}
          />
          <StatCard
            label="Chỉ tiêu lệch (> 10đ)"
            value={singleReport.totals.mismatchCount}
            tone={singleReport.totals.mismatchCount > 0 ? "bad" : "ok"}
          />
          <StatCard
            label="Chênh lệch lớn nhất"
            value={`${money(singleReport.totals.maxAbsDiff)} đ`}
            tone={singleReport.totals.maxAbsDiff > 10 ? "bad" : "ok"}
          />
        </div>
      )}

      {/* DETAILED PERIOD REPORT (SHARED BY BOTH MODES) */}
      {activeDetailReport && (
        <>
          <div className="flex flex-col gap-2">
            {activeDetailReport.insights.map((ins) => (
              <Alert key={ins.id} variant={ins.severity === "warn" ? "destructive" : "default"}>
                {ins.severity === "ok" ? (
                  <CheckCircle2 />
                ) : ins.severity === "warn" ? (
                  <AlertTriangle />
                ) : (
                  <Info />
                )}
                <AlertTitle>{ins.title}</AlertTitle>
                <AlertDescription>{ins.detail}</AlertDescription>
              </Alert>
            ))}
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Bảng đối chiếu chỉ tiêu 01/GTGT — {activeDetailReport.periodLabel}</CardTitle>
              <CardDescription>
                Chênh lệch = Số liệu Bảng kê (Sổ sách) − Số liệu Tờ khai ({activeDetailReport.xmlInfo.fileName}).
                {activeDetailReport.xmlInfo.source === "excel"
                  ? " File Excel Tổng hợp chỉ chứa các chỉ tiêu [23]–[28] và [34]–[36]."
                  : ""}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto rounded-lg border">
                <Table sticky>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-24">Chỉ tiêu</TableHead>
                      <TableHead>Nội dung chỉ tiêu</TableHead>
                      <TableHead className="text-right">Theo Bảng kê</TableHead>
                      <TableHead className="text-right">Theo Tờ khai</TableHead>
                      <TableHead className="text-right">Chênh lệch</TableHead>
                      <TableHead className="w-28 text-center">Kết luận</TableHead>
                      <TableHead className="w-40 text-right">Truy vết HĐ</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {activeDetailReport.rows.map((r) => {
                      const trace = activeDetailReport.tracesByCode[r.code]
                      const t1Count = trace?.tier1Matches.length ?? 0
                      const t2Count = trace?.tier2Anomalies.length ?? 0
                      return (
                        <TableRow
                          key={r.code}
                          className={r.section === "summary" ? "bg-muted/30 font-medium" : undefined}
                        >
                          <TableCell className="font-semibold tabular-nums">{r.code}</TableCell>
                          <TableCell className="whitespace-normal">
                            <div>{r.label}</div>
                            {r.note && <div className="text-xs text-muted-foreground">{r.note}</div>}
                            {r.status === "mismatch" && trace && (t1Count > 0 || t2Count > 0) && (
                              <div className="mt-1 flex flex-wrap gap-1.5">
                                {t1Count > 0 && (
                                  <Badge variant="destructive" className="text-xs font-normal">
                                    Khớp {t1Count} gợi ý HĐ lệch
                                  </Badge>
                                )}
                                {t2Count > 0 && (
                                  <Badge variant="outline" className="text-xs font-normal">
                                    {t2Count} HĐ bất thường
                                  </Badge>
                                )}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{money(r.ledgerVal)}</TableCell>
                          <TableCell className="text-right tabular-nums">{money(r.xmlVal)}</TableCell>
                          <TableCell
                            className={`text-right tabular-nums ${r.status === "mismatch" ? "font-semibold text-destructive" : ""}`}
                          >
                            {formatDiff(r.diff)}
                          </TableCell>
                          <TableCell className="text-center">
                            {r.status === "match" ? (
                              <Badge variant="secondary">Khớp</Badge>
                            ) : r.status === "rounding" ? (
                              <Badge variant="outline">Làm tròn</Badge>
                            ) : r.status === "info" ? (
                              <Badge variant="outline">Lưu ý</Badge>
                            ) : (
                              <Badge variant="destructive">Lệch</Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            {trace ? (
                              <Button
                                size="xs"
                                variant={r.status === "mismatch" ? "destructive" : "outline"}
                                onClick={() =>
                                  setTraceModal({
                                    periodLabel: activeDetailReport.periodLabel,
                                    row: r,
                                    trace,
                                  })
                                }
                              >
                                <SearchCode data-icon="inline-start" />
                                {r.status === "mismatch" ? "Soi HĐ lệch" : `Xem (${trace.tier3Invoices.length})`}
                              </Button>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>

          <InvoiceFilterSection
            key={`${mode}-${activeDetailReport.periodLabel}`}
            report={activeDetailReport}
            onToggleExclude={handleToggleExclude}
            onSetReason={handleSetExclusionReason}
            onApplyBatchExclude={handleApplyBatchExclude}
            onClearPeriodExclusions={handleClearPeriodExclusions}
          />

          {activeDetailReport.rateBreakdown.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Phân tích Bảng kê theo nhóm thuế suất — {activeDetailReport.periodLabel}</CardTitle>
                <CardDescription>
                  Chi tiết doanh thu / giá trị mua vào theo từng mức thuế suất để kiểm tra nhanh các chỉ tiêu [26], [29]–[33].
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="overflow-hidden rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Phân hệ</TableHead>
                        <TableHead>Nhóm thuế suất</TableHead>
                        <TableHead className="text-right">Số dòng hàng</TableHead>
                        <TableHead className="text-right">Giá trị chưa thuế</TableHead>
                        <TableHead className="text-right">Tiền thuế GTGT</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {activeDetailReport.rateBreakdown.map((b, i) => (
                        <TableRow key={`${b.direction}-${b.rateLabel}-${i}`}>
                          <TableCell>
                            <Badge variant={b.direction === "sales" ? "default" : "secondary"}>
                              {b.direction === "sales" ? "Bán ra" : "Mua vào"}
                            </Badge>
                          </TableCell>
                          <TableCell className="font-medium">{b.rateLabel}</TableCell>
                          <TableCell className="text-right tabular-nums">{b.rowCount.toLocaleString("vi-VN")}</TableCell>
                          <TableCell className="text-right tabular-nums">{money(b.preTax)}</TableCell>
                          <TableCell className="text-right tabular-nums">{money(b.tax)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          )}
        </>
      )}

      <DiscrepancyDialog
        open={Boolean(traceModal)}
        onOpenChange={(open) => {
          if (!open) setTraceModal(null)
        }}
        periodLabel={traceModal?.periodLabel ?? ""}
        row={traceModal?.row ?? null}
        trace={traceModal?.trace ?? null}
      />

      <Dialog open={importBangKeOpen} onOpenChange={setImportBangKeOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Nạp Bảng kê từ Case đã lưu</DialogTitle>
            <DialogDescription>Chọn Case Bảng kê để lấy dữ liệu Bán ra, Mua vào và kỳ kê khai.</DialogDescription>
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
                  <div className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                    <span>{c.data.sales ? `Bán ra: ${c.data.sales.fileName}` : "Không có Bán ra"}</span>
                    <span>{c.data.purchase ? `Mua vào: ${c.data.purchase.fileName}` : "Không có Mua vào"}</span>
                  </div>
                </div>
                <Badge variant="outline">Chọn</Badge>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={importXmlOpen} onOpenChange={setImportXmlOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Nạp Tờ khai 01/GTGT từ Case XML</DialogTitle>
            <DialogDescription>Chọn Case Quản lý XML Thuế chứa tờ khai 01/GTGT cần đối chiếu.</DialogDescription>
          </DialogHeader>
          <div className="flex max-h-80 flex-col gap-2 overflow-y-auto">
            {xmlCases.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => importFromXmlCase(c)}
                className="flex items-center justify-between gap-3 rounded-lg border p-3 text-left transition-colors hover:bg-muted/60"
              >
                <div className="min-w-0">
                  <div className="truncate font-medium">{c.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {(c.data.records ?? []).filter((r) => r.meta?.formCode === "01-GTGT").length} tờ khai 01/GTGT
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
