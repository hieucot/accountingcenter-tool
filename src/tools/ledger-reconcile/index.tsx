import { useEffect, useMemo, useRef, useState } from "react"
import { useSearchParams } from "react-router-dom"
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  FolderArchive,
  Info,
  RotateCcw,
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
import { exportReconcileWorkbook } from "./engine/export-reconcile"
import { reconcileLedgerWithXml01 } from "./engine/reconcile"
import type { ReconcileCaseData, Xml01Option } from "./engine/types"

const PERIOD_TYPE_ITEMS = [
  { label: "Quý", value: "quarter" },
  { label: "Tháng", value: "month" },
]

function newReconcileData(): ReconcileCaseData {
  return {
    sales: null,
    purchase: null,
    period: defaultPeriod(),
    xmlOptions: [],
    selectedXmlId: "",
  }
}

export default function LedgerReconcileTool() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [data, setData] = useState<ReconcileCaseData>(newReconcileData)
  const [activeCaseId, setActiveCaseId] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const [importBangKeOpen, setImportBangKeOpen] = useState(false)
  const [importXmlOpen, setImportXmlOpen] = useState(false)

  const xmlInputRef = useRef<HTMLInputElement>(null)
  const bangKeCases = useCases("bang-ke") as ToolCase<BangKeData>[]
  const xmlCases = useCases("tax-xml") as ToolCase<TaxCaseData>[]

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

  function pickBestXml(options: Xml01Option[], period: Period): string {
    if (!options.length) return ""
    const targetP = period.type === "quarter" ? `Q${period.num}` : `T${String(period.num).padStart(2, "0")}`
    const targetY = String(period.year)
    const matched = options.filter((o) => o.year === targetY && o.period === targetP)
    const pool = matched.length ? matched : options
    const sorted = [...pool].sort((a, b) => b.soLan - a.soLan || b.submitDate.localeCompare(a.submitDate))
    return sorted[0].id
  }

  async function handleXmlFiles(fileList: FileList) {
    const files = Array.from(fileList).filter((f) => f.name.toLowerCase().endsWith(".xml"))
    if (!files.length) return toast.error("Vui lòng chọn file .xml tờ khai 01/GTGT.")
    const options: Xml01Option[] = []
    for (const f of files) {
      const rec = await analyzeXmlFile(f)
      if (rec.category === "TK" && rec.meta.formCode === "01-GTGT") {
        options.push({
          id: rec.id,
          fileName: rec.newName || rec.oldName,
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
    }
    if (!options.length) return toast.error("Không tìm thấy tờ khai 01/GTGT hợp lệ trong các file đã chọn.")
    update({ xmlOptions: options, selectedXmlId: pickBestXml(options, data.period) })
    toast.success(`Đã nạp ${options.length} tờ khai 01/GTGT.`)
  }

  function importFromBangKe(c: ToolCase<BangKeData>) {
    const p = c.data.period ?? data.period
    update({
      sales: c.data.sales,
      purchase: c.data.purchase,
      period: p,
      selectedXmlId: data.xmlOptions.length ? pickBestXml(data.xmlOptions, p) : data.selectedXmlId,
    })
    setImportBangKeOpen(false)
    toast.success(`Đã nạp Bảng kê từ Case "${c.name}"`)
  }

  function importFromXmlCase(c: ToolCase<TaxCaseData>) {
    const options: Xml01Option[] = (c.data.records ?? [])
      .filter((r) => r.category === "TK" && r.meta?.formCode === "01-GTGT" && r.rawXml)
      .map((r) => ({
        id: r.id,
        fileName: r.newName || r.oldName,
        mst: r.meta.mst || "",
        tenNNT: r.meta.tenNNT || "",
        year: r.meta.year || "",
        period: r.meta.period || "",
        submitStatus: r.meta.submitStatus || "ChinhThuc",
        soLan: r.meta.soLan || 0,
        submitDate: r.meta.submitDate || "",
        rawXml: r.rawXml,
      }))
    if (!options.length) {
      toast.error(`Case "${c.name}" không chứa tờ khai 01/GTGT nào.`)
      return
    }
    update({ xmlOptions: options, selectedXmlId: pickBestXml(options, data.period) })
    setImportXmlOpen(false)
    toast.success(`Đã nạp ${options.length} tờ khai 01/GTGT từ Case "${c.name}"`)
  }

  const selectedXml = useMemo(
    () => data.xmlOptions.find((o) => o.id === data.selectedXmlId) ?? data.xmlOptions[0] ?? null,
    [data.xmlOptions, data.selectedXmlId]
  )

  const hasLedger = Boolean(data.sales || data.purchase)
  const report = useMemo(() => {
    if (!hasLedger || !selectedXml) return null
    return reconcileLedgerWithXml01({
      sales: data.sales,
      purchase: data.purchase,
      period: data.period,
      xml: selectedXml,
    })
  }, [hasLedger, selectedXml, data.sales, data.purchase, data.period])

  const periodNumItems = Array.from({ length: data.period.type === "quarter" ? 4 : 12 }, (_, i) => ({
    label: String(i + 1),
    value: String(i + 1),
  }))

  const xmlSelectItems = data.xmlOptions.map((o) => ({
    value: o.id,
    label: `${o.year} ${o.period} · ${o.submitStatus} (${o.fileName})`,
  }))

  const defaultCaseName = useMemo(
    () => `Đối chiếu ${periodLabel(data.period)}`,
    [data.period]
  )

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Đối chiếu Sổ sách — Tờ khai 01/GTGT"
        description="So khớp tự động từng chỉ tiêu [23]–[36] giữa Bảng kê hóa đơn (Bán ra / Mua vào) và tờ khai XML 01/GTGT trước khi nộp."
        actions={
          <>
            <Button
              variant="outline"
              disabled={!report}
              onClick={async () => {
                if (!report) return
                const name = await exportReconcileWorkbook(report)
                toast.success(`Đã xuất ${name}`)
              }}
            >
              <FileSpreadsheet data-icon="inline-start" />
              Xuất Excel đối chiếu
            </Button>
            <Button
              variant="ghost"
              disabled={!hasLedger && !data.xmlOptions.length}
              onClick={() => {
                setData(newReconcileData())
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
        ref={xmlInputRef}
        type="file"
        multiple
        accept=".xml"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) handleXmlFiles(e.target.files)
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
          setDirty(false)
          setSearchParams({}, { replace: true })
        }}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle>1. Nguồn Sổ sách (Bảng kê Hóa đơn)</CardTitle>
              <Button size="xs" variant="outline" disabled={!bangKeCases.length} onClick={() => setImportBangKeOpen(true)}>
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

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle>2. Tờ khai 01/GTGT (XML)</CardTitle>
              <Button size="xs" variant="outline" disabled={!xmlCases.length} onClick={() => setImportXmlOpen(true)}>
                <FolderArchive data-icon="inline-start" />
                Nạp từ Case XML ({xmlCases.length})
              </Button>
            </div>
            <CardDescription>Chọn một hoặc nhiều file XML 01/GTGT (eTax/HTKK) để đối chiếu.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" onClick={() => xmlInputRef.current?.click()}>
                <FileText data-icon="inline-start" />
                Chọn file XML 01/GTGT
              </Button>
              {data.xmlOptions.length > 0 && (
                <Badge variant="secondary">{data.xmlOptions.length} tờ khai 01/GTGT đã nạp</Badge>
              )}
            </div>

            {data.xmlOptions.length > 0 && (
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

            {selectedXml && (
              <div className="rounded-lg border bg-muted/20 p-3 text-xs text-muted-foreground">
                <div className="font-medium text-foreground">{selectedXml.tenNNT || "Đơn vị kê khai"}</div>
                <div className="mt-0.5 tabular-nums">
                  MST: {selectedXml.mst || "—"} · Kỳ {selectedXml.year} {selectedXml.period} · {selectedXml.submitStatus}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {report && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Kỳ đối chiếu" value={report.periodLabel} hint={`${report.xmlInfo.year} ${report.xmlInfo.period}`} />
            <StatCard
              label="Chỉ tiêu khớp"
              value={`${report.totals.matchCount} / ${report.rows.length}`}
              tone={report.totals.mismatchCount === 0 ? "ok" : "default"}
            />
            <StatCard
              label="Chỉ tiêu lệch (> 10đ)"
              value={report.totals.mismatchCount}
              tone={report.totals.mismatchCount > 0 ? "bad" : "ok"}
            />
            <StatCard
              label="Chênh lệch lớn nhất"
              value={`${money(report.totals.maxAbsDiff)} đ`}
              tone={report.totals.maxAbsDiff > 10 ? "bad" : "ok"}
            />
          </div>

          <div className="flex flex-col gap-2">
            {report.insights.map((ins) => (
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
              <CardTitle>Bảng đối chiếu chỉ tiêu 01/GTGT</CardTitle>
              <CardDescription>
                Chênh lệch = Số liệu Bảng kê (Sổ sách) − Số liệu Tờ khai XML ({report.xmlInfo.fileName}).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-hidden rounded-lg border">
                <Table sticky>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-24">Chỉ tiêu</TableHead>
                      <TableHead>Nội dung chỉ tiêu</TableHead>
                      <TableHead className="text-right">Theo Bảng kê</TableHead>
                      <TableHead className="text-right">Theo Tờ khai XML</TableHead>
                      <TableHead className="text-right">Chênh lệch</TableHead>
                      <TableHead className="w-32 text-right">Kết luận</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {report.rows.map((r) => (
                      <TableRow key={r.code} className={r.section === "summary" ? "bg-muted/30 font-medium" : undefined}>
                        <TableCell className="font-semibold tabular-nums">{r.code}</TableCell>
                        <TableCell className="whitespace-normal">
                          <div>{r.label}</div>
                          {r.note && <div className="text-xs text-muted-foreground">{r.note}</div>}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{money(r.ledgerVal)}</TableCell>
                        <TableCell className="text-right tabular-nums">{money(r.xmlVal)}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {r.diff === 0 ? "0" : (r.diff > 0 ? "+" : "") + money(r.diff)}
                        </TableCell>
                        <TableCell className="text-right">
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
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>

          {report.rateBreakdown.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Phân tích Bảng kê theo nhóm thuế suất</CardTitle>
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
                      {report.rateBreakdown.map((b, i) => (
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
