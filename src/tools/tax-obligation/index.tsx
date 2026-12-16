import { useEffect, useMemo, useRef, useState } from "react"
import { useSearchParams } from "react-router-dom"
import {
  AlertTriangle,
  FileSpreadsheet,
  FileText,
  FolderArchive,
  FolderOpen,
  RotateCcw,
  UploadCloud,
} from "lucide-react"
import { toast } from "sonner"

import { CaseBar } from "@/components/shared/case-bar"
import { CopyText, SortableHead, useSort, type SortAccessors } from "@/components/shared/data-table"
import { PageHeader } from "@/components/layout/page-header"
import { StatCard } from "@/components/shared/stat-card"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardHeader } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { getCase, useCases, type ToolCase } from "@/lib/case-storage"
import { cn } from "@/lib/utils"
import { analyzeXmlContent, analyzeXmlFile, scanDirectory } from "@/tools/tax-xml/engine/parser"
import type { SerializedTaxRecord, TaxCaseData, TaxRecord } from "@/tools/tax-xml/engine/types"
import { formatMoney } from "@/tools/tax-xml/engine/utils"
import { aggregateTaxObligations } from "./engine/aggregator"
import { exportObligationWorkbook } from "./engine/export-obligation"
import {
  TAX_OBLIGATION_LABELS,
  type DeclarationObligationRow,
  type GntObligationRow,
  type TaxObligationCaseData,
} from "./engine/types"

function serializeRecords(records: TaxRecord[]): SerializedTaxRecord[] {
  return records.map((r) => ({
    id: r.id,
    relPath: r.relPath,
    oldName: r.oldName,
    newName: r.newName,
    category: r.category,
    status: r.status,
    note: r.note,
    summary: r.summary,
    meta: r.meta,
    checked: r.checked,
    rawXml: r.rawXml,
    isPdfOnly: r.isPdfOnly,
  }))
}

function hydrateRecords(list: SerializedTaxRecord[]): TaxRecord[] {
  return list.map((r) => {
    if (r.rawXml) {
      const reParsed = analyzeXmlContent(r.rawXml, r.oldName, { relPath: r.relPath })
      return { ...reParsed, id: r.id, newName: r.newName || reParsed.newName }
    }
    return {
      ...r,
      file: null,
      handle: null,
      parentDirHandle: null,
      companionPdfs: [],
    }
  })
}

const DECL_SORT: SortAccessors<DeclarationObligationRow> = {
  year: (d) => d.year,
  period: (d) => d.period,
  formCode: (d) => d.formCode,
  taxType: (d) => TAX_OBLIGATION_LABELS[d.taxType],
  submitStatus: (d) => d.submitStatus,
  submitDate: (d) => d.submitDate,
  payable: (d) => d.payable,
}

const GNT_SORT: SortAccessors<GntObligationRow> = {
  submitDate: (g) => g.submitDate,
  year: (g) => g.year,
  kyThue: (g) => g.kyThue,
  taxType: (g) => TAX_OBLIGATION_LABELS[g.taxType],
  maNdkt: (g) => g.maNdkt,
  amount: (g) => g.amount,
}

export default function TaxObligationTool() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [records, setRecords] = useState<TaxRecord[]>([])
  const [sourceLabel, setSourceLabel] = useState("Chưa nạp dữ liệu XML")
  const [yearFilter, setYearFilter] = useState("ALL")
  const [search, setSearch] = useState("")
  const [tab, setTab] = useState<"tax-type" | "by-year" | "declarations" | "gnt">("tax-type")
  const [dragOver, setDragOver] = useState(false)
  const [importCaseOpen, setImportCaseOpen] = useState(false)

  const [activeCaseId, setActiveCaseId] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const xmlCases = useCases("tax-xml") as ToolCase<TaxCaseData>[]

  useEffect(() => {
    const cid = searchParams.get("case")
    if (!cid || cid === activeCaseId) return
    getCase<TaxObligationCaseData>(cid).then((c) => {
      if (c && c.toolId === "tax-obligation") {
        setRecords(hydrateRecords(c.data.records ?? []))
        setSourceLabel(c.data.sourceLabel || c.name)
        setYearFilter(c.data.yearFilter || "ALL")
        setActiveCaseId(c.id)
        setDirty(false)
      }
    })
  }, [searchParams, activeCaseId])

  async function handlePickDir() {
    const picker = (window as Window & { showDirectoryPicker?: (o: { mode: string }) => Promise<FileSystemDirectoryHandle> })
      .showDirectoryPicker
    if (!picker) {
      toast.error("Trình duyệt không hỗ trợ chọn thư mục trực tiếp. Hãy dùng Chrome/Edge hoặc chọn nhiều file XML.")
      return
    }
    try {
      const dirHandle = await picker({ mode: "read" })
      const { xmls } = await scanDirectory(dirHandle, "", true)
      const analyzed: TaxRecord[] = []
      for (const item of xmls) {
        analyzed.push(await analyzeXmlFile(item.file, item.handle, item.parentDirHandle, item.relPath))
      }
      setRecords(analyzed)
      setSourceLabel(`Thư mục: ${dirHandle.name}`)
      setYearFilter("ALL")
      setDirty(true)
      toast.success(`Đã quét ${analyzed.length} file XML từ "${dirHandle.name}".`)
    } catch (err) {
      if ((err as Error).name !== "AbortError") toast.error("Lỗi mở thư mục: " + (err as Error).message)
    }
  }

  async function handleFileList(fileList: FileList) {
    const xmlFiles = Array.from(fileList).filter((f) => f.name.toLowerCase().endsWith(".xml"))
    if (!xmlFiles.length) {
      toast.error("Vui lòng chọn các file .xml (tờ khai hoặc giấy nộp tiền).")
      return
    }
    const analyzed: TaxRecord[] = []
    for (const f of xmlFiles) analyzed.push(await analyzeXmlFile(f, null, null, f.name))
    setRecords(analyzed)
    setSourceLabel(`${analyzed.length} file XML đã chọn`)
    setYearFilter("ALL")
    setDirty(true)
    toast.success(`Đã đọc ${analyzed.length} file XML.`)
  }

  function handleImportFromTaxXmlCase(c: ToolCase<TaxCaseData>) {
    const hydrated = hydrateRecords(c.data.records ?? [])
    setRecords(hydrated)
    setSourceLabel(`Case XML Thuế: ${c.name}`)
    setYearFilter("ALL")
    setDirty(true)
    setImportCaseOpen(false)
    toast.success(`Đã nạp ${hydrated.length} bản ghi từ Case "${c.name}".`)
  }

  const report = useMemo(() => aggregateTaxObligations(records, yearFilter), [records, yearFilter])

  const q = search.trim().toLowerCase()
  const filteredDecls = useMemo(() => {
    if (!q) return report.declarations
    return report.declarations.filter((d) =>
      `${d.year} ${d.period} ${d.formCode} ${d.submitStatus} ${d.fileName} ${d.note}`.toLowerCase().includes(q)
    )
  }, [report.declarations, q])

  const filteredGnt = useMemo(() => {
    if (!q) return report.gntRows
    return report.gntRows.filter((g) =>
      `${g.submitDate} ${g.year} ${g.kyThue} ${g.maNdkt} ${g.ndungNop} ${g.fileName}`.toLowerCase().includes(q)
    )
  }, [report.gntRows, q])

  const declSort = useSort(filteredDecls, DECL_SORT)
  const gntSort = useSort(filteredGnt, GNT_SORT)

  const defaultCaseName = useMemo(() => {
    const mst = report.company.mst || "DN"
    const yr = yearFilter === "ALL" ? (report.years[0] ?? "Đa kỳ") : yearFilter
    return `Nghĩa vụ thuế ${mst} - ${yr}`
  }, [report.company.mst, report.years, yearFilter])

  async function handleExport() {
    try {
      const name = await exportObligationWorkbook(report, yearFilter === "ALL" ? "Tất cả năm" : `Năm ${yearFilter}`)
      toast.success(`Đã xuất ${name}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Lỗi xuất Excel.")
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Tổng hợp Nghĩa vụ Thuế"
        description="Quét nhiều tờ khai (01/GTGT, 03/TNDN, 05/KK-TNCN, 05/QTT-TNCN, 01/MBAI) và Giấy nộp tiền XML để theo dõi phải nộp, đã nộp và còn nợ."
        actions={
          <>
            <Button onClick={handlePickDir}>
              <FolderOpen data-icon="inline-start" />
              Chọn thư mục XML
            </Button>
            <Button variant="outline" onClick={() => fileInputRef.current?.click()}>
              <FileText data-icon="inline-start" />
              Chọn file XML
            </Button>
            <Button variant="outline" disabled={!xmlCases.length} onClick={() => setImportCaseOpen(true)}>
              <FolderArchive data-icon="inline-start" />
              Nạp từ Case XML ({xmlCases.length})
            </Button>
            <Button variant="outline" disabled={!records.length} onClick={handleExport}>
              <FileSpreadsheet data-icon="inline-start" />
              Xuất Excel (.xlsx)
            </Button>
            <Button
              variant="ghost"
              disabled={!records.length}
              onClick={() => {
                setRecords([])
                setSourceLabel("Chưa nạp dữ liệu XML")
                setYearFilter("ALL")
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
        ref={fileInputRef}
        type="file"
        multiple
        accept=".xml"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) handleFileList(e.target.files)
          e.target.value = ""
        }}
      />

      <CaseBar<TaxObligationCaseData>
        toolId="tax-obligation"
        activeId={activeCaseId}
        dirty={dirty}
        defaultName={defaultCaseName}
        getData={() => ({ sourceLabel, yearFilter, records: serializeRecords(records) })}
        onLoad={(c) => {
          setRecords(hydrateRecords(c.data.records ?? []))
          setSourceLabel(c.data.sourceLabel || c.name)
          setYearFilter(c.data.yearFilter || "ALL")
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
          setRecords([])
          setSourceLabel("Chưa nạp dữ liệu XML")
          setYearFilter("ALL")
          setActiveCaseId(null)
          setDirty(false)
          setSearchParams({}, { replace: true })
        }}
      />

      {records.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3.5 py-2 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{report.company.tenNNT || sourceLabel}</span>
            {report.company.mst && (
              <Badge variant="outline">
                MST: <CopyText value={report.company.mst} label="MST" className="ml-1" />
              </Badge>
            )}
            <Badge variant="secondary">{sourceLabel}</Badge>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="xs"
              variant={yearFilter === "ALL" ? "default" : "outline"}
              onClick={() => setYearFilter("ALL")}
            >
              Tất cả năm
            </Button>
            {report.years.map((yr) => (
              <Button
                key={yr}
                size="xs"
                variant={yearFilter === yr ? "default" : "outline"}
                className="tabular-nums"
                onClick={() => setYearFilter(yr)}
              >
                {yr}
              </Button>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Tổng phải nộp (Tờ khai HL)"
          value={`${formatMoney(report.totals.payable)} đ`}
          hint={`${report.totals.effectiveDeclCount} tờ khai hiệu lực`}
        />
        <StatCard
          label="Tổng đã nộp (GNT)"
          value={`${formatMoney(report.totals.paid)} đ`}
          hint={`${report.totals.gntCount} dòng giấy nộp tiền`}
        />
        <StatCard
          label={report.totals.remaining >= 0 ? "Còn phải nộp" : "Đang nộp thừa"}
          value={`${formatMoney(Math.abs(report.totals.remaining))} đ`}
          tone={report.totals.remaining > 1000 ? "bad" : "ok"}
          hint={report.totals.remaining > 1000 ? "Cần kiểm tra GNT bổ sung" : "Đã cân đối / nộp đủ"}
        />
        <StatCard
          label="GTGT chuyển kỳ sau ([43])"
          value={`${formatMoney(report.totals.gtgtCarryForward)} đ`}
          hint="Theo tờ khai 01/GTGT mới nhất"
        />
      </div>

      {report.warnings.length > 0 && (
        <div className="flex flex-col gap-2">
          {report.warnings.map((w) => (
            <Alert key={w.id} variant={w.severity === "error" ? "destructive" : "default"}>
              <AlertTriangle />
              <AlertTitle>{w.title}</AlertTitle>
              <AlertDescription>{w.detail}</AlertDescription>
            </Alert>
          ))}
        </div>
      )}

      <Card
        onDragOver={(e) => {
          e.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragOver(false)
          if (e.dataTransfer.files.length) handleFileList(e.dataTransfer.files)
        }}
      >
        {!records.length ? (
          <CardContent className="p-6">
            <div
              onClick={() => fileInputRef.current?.click()}
              className={cn(
                "flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed p-12 text-center transition-colors hover:bg-muted/50",
                dragOver && "border-primary bg-muted"
              )}
            >
              <UploadCloud className="size-10 text-muted-foreground" />
              <div className="text-base font-semibold tracking-tight">
                Kéo thả toàn bộ file XML Tờ khai &amp; GNT vào đây
              </div>
              <p className="max-w-lg text-sm text-muted-foreground">
                Hoặc dùng <strong>Chọn thư mục XML</strong> để quét cả cây thư mục nhiều năm, hoặc nạp nhanh từ Case đã lưu của tool Quản lý XML Thuế.
              </p>
              <div className="mt-1 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    handlePickDir()
                  }}
                >
                  Chọn thư mục ngay
                </Button>
                {xmlCases.length > 0 && (
                  <Button
                    size="sm"
                    variant="secondary"
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      setImportCaseOpen(true)
                    }}
                  >
                    Nạp từ Case XML Thuế
                  </Button>
                )}
              </div>
            </div>
          </CardContent>
        ) : (
          <>
            <CardHeader className="border-b pb-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
                  <TabsList>
                    <TabsTrigger value="tax-type">
                      Theo sắc thuế <Badge variant="secondary">{report.byTaxType.length}</Badge>
                    </TabsTrigger>
                    <TabsTrigger value="by-year">
                      Theo năm <Badge variant="secondary">{report.byYear.length}</Badge>
                    </TabsTrigger>
                    <TabsTrigger value="declarations">
                      Tờ khai <Badge variant="secondary">{report.declarations.length}</Badge>
                    </TabsTrigger>
                    <TabsTrigger value="gnt">
                      Giấy nộp tiền <Badge variant="secondary">{report.gntRows.length}</Badge>
                    </TabsTrigger>
                  </TabsList>
                </Tabs>
                {(tab === "declarations" || tab === "gnt") && (
                  <CardAction>
                    <Input
                      className="w-64"
                      placeholder="Lọc kỳ, mẫu tờ khai, nội dung..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </CardAction>
                )}
              </div>
            </CardHeader>

            <CardContent className="pt-4">
              <Tabs value={tab}>
                <TabsContent value="tax-type">
                  <div className="overflow-hidden rounded-lg border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Sắc thuế</TableHead>
                          <TableHead className="text-right">Số tờ khai HL</TableHead>
                          <TableHead className="text-right">Số dòng GNT</TableHead>
                          <TableHead className="text-right">Phải nộp (Tờ khai)</TableHead>
                          <TableHead className="text-right">Đã nộp (GNT)</TableHead>
                          <TableHead className="text-right">Còn phải nộp / (Nộp thừa)</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {report.byTaxType.map((r) => (
                          <TableRow key={r.taxType}>
                            <TableCell className="font-medium">{r.label}</TableCell>
                            <TableCell className="text-right tabular-nums">{r.declCount}</TableCell>
                            <TableCell className="text-right tabular-nums">{r.gntCount}</TableCell>
                            <TableCell className="text-right tabular-nums">{formatMoney(r.payable)} đ</TableCell>
                            <TableCell className="text-right tabular-nums">{formatMoney(r.paid)} đ</TableCell>
                            <TableCell className="text-right tabular-nums">
                              {r.remaining > 1000 ? (
                                <Badge variant="destructive" className="tabular-nums">
                                  +{formatMoney(r.remaining)} đ
                                </Badge>
                              ) : r.remaining < -1000 ? (
                                <span className="font-medium text-emerald-600 dark:text-emerald-400">
                                  ({formatMoney(Math.abs(r.remaining))} đ)
                                </span>
                              ) : (
                                <span className="text-muted-foreground">0 đ</span>
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                        <TableRow className="bg-muted/40 font-semibold">
                          <TableCell>TỔNG CỘNG</TableCell>
                          <TableCell className="text-right tabular-nums">{report.totals.effectiveDeclCount}</TableCell>
                          <TableCell className="text-right tabular-nums">{report.totals.gntCount}</TableCell>
                          <TableCell className="text-right tabular-nums">{formatMoney(report.totals.payable)} đ</TableCell>
                          <TableCell className="text-right tabular-nums">{formatMoney(report.totals.paid)} đ</TableCell>
                          <TableCell className="text-right tabular-nums">
                            {report.totals.remaining < 0
                              ? `(${formatMoney(Math.abs(report.totals.remaining))} đ)`
                              : `${formatMoney(report.totals.remaining)} đ`}
                          </TableCell>
                        </TableRow>
                      </TableBody>
                    </Table>
                  </div>
                </TabsContent>

                <TabsContent value="by-year">
                  <div className="overflow-hidden rounded-lg border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Năm</TableHead>
                          <TableHead className="text-right">GTGT (TK / GNT)</TableHead>
                          <TableHead className="text-right">TNDN (TK / GNT)</TableHead>
                          <TableHead className="text-right">TNCN (TK / GNT)</TableHead>
                          <TableHead className="text-right">Khác (TK / GNT)</TableHead>
                          <TableHead className="text-right">Tổng phải nộp</TableHead>
                          <TableHead className="text-right">Tổng đã nộp</TableHead>
                          <TableHead className="text-right">Chênh lệch</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {report.byYear.map((y) => (
                          <TableRow key={y.year}>
                            <TableCell className="font-semibold tabular-nums">{y.year}</TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              <div>{formatMoney(y.gtgtPayable)} đ</div>
                              <div className="text-muted-foreground">GNT: {formatMoney(y.gtgtPaid)} đ</div>
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              <div>{formatMoney(y.tndnPayable)} đ</div>
                              <div className="text-muted-foreground">GNT: {formatMoney(y.tndnPaid)} đ</div>
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              <div>{formatMoney(y.tncnPayable)} đ</div>
                              <div className="text-muted-foreground">GNT: {formatMoney(y.tncnPaid)} đ</div>
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              <div>{formatMoney(y.otherPayable)} đ</div>
                              <div className="text-muted-foreground">GNT: {formatMoney(y.otherPaid)} đ</div>
                            </TableCell>
                            <TableCell className="text-right font-medium tabular-nums">
                              {formatMoney(y.totalPayable)} đ
                            </TableCell>
                            <TableCell className="text-right tabular-nums">{formatMoney(y.totalPaid)} đ</TableCell>
                            <TableCell className="text-right font-semibold tabular-nums">
                              {y.remaining > 1000 ? (
                                <Badge variant="destructive" className="tabular-nums">
                                  +{formatMoney(y.remaining)} đ
                                </Badge>
                              ) : y.remaining < -1000 ? (
                                <span className="text-emerald-600 dark:text-emerald-400">
                                  ({formatMoney(Math.abs(y.remaining))} đ)
                                </span>
                              ) : (
                                "0 đ"
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </TabsContent>

                <TabsContent value="declarations">
                  <div className="overflow-hidden rounded-lg border">
                    <Table sticky maxHeight="max-h-[60vh]">
                      <TableHeader>
                        <TableRow>
                          <SortableHead label="Năm" sortKey="year" sort={declSort.sort} onToggle={declSort.toggle} />
                          <SortableHead label="Kỳ" sortKey="period" sort={declSort.sort} onToggle={declSort.toggle} />
                          <SortableHead label="Mẫu tờ khai" sortKey="formCode" sort={declSort.sort} onToggle={declSort.toggle} />
                          <SortableHead label="Sắc thuế" sortKey="taxType" sort={declSort.sort} onToggle={declSort.toggle} />
                          <SortableHead label="Lần nộp" sortKey="submitStatus" sort={declSort.sort} onToggle={declSort.toggle} />
                          <SortableHead label="Ngày nộp" sortKey="submitDate" sort={declSort.sort} onToggle={declSort.toggle} />
                          <SortableHead label="Phải nộp" sortKey="payable" align="right" sort={declSort.sort} onToggle={declSort.toggle} />
                          <TableHead>Hiệu lực / Ghi chú</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {declSort.sorted.map((d) => (
                          <TableRow key={d.id} className={!d.effective ? "opacity-60" : undefined}>
                            <TableCell className="tabular-nums">{d.year}</TableCell>
                            <TableCell className="tabular-nums">{d.period}</TableCell>
                            <TableCell className="font-medium">{d.formCode}</TableCell>
                            <TableCell>{TAX_OBLIGATION_LABELS[d.taxType]}</TableCell>
                            <TableCell>{d.submitStatus}</TableCell>
                            <TableCell className="tabular-nums">{d.submitDate || "—"}</TableCell>
                            <TableCell className="text-right font-medium tabular-nums">
                              {formatMoney(d.payable)} đ
                            </TableCell>
                            <TableCell className="max-w-72 whitespace-normal">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Badge variant={d.effective ? "default" : "outline"}>
                                  {d.effective ? "Hiệu lực" : "Bị thay thế"}
                                </Badge>
                                <CopyText value={d.fileName} label="tên file" wrap className="text-xs text-muted-foreground" />
                              </div>
                              {d.note && <div className="mt-0.5 text-xs text-muted-foreground">{d.note}</div>}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </TabsContent>

                <TabsContent value="gnt">
                  <div className="overflow-hidden rounded-lg border">
                    <Table sticky maxHeight="max-h-[60vh]">
                      <TableHeader>
                        <TableRow>
                          <SortableHead label="Ngày nộp" sortKey="submitDate" sort={gntSort.sort} onToggle={gntSort.toggle} />
                          <SortableHead label="Năm" sortKey="year" sort={gntSort.sort} onToggle={gntSort.toggle} />
                          <SortableHead label="Kỳ thuế" sortKey="kyThue" sort={gntSort.sort} onToggle={gntSort.toggle} />
                          <SortableHead label="Sắc thuế" sortKey="taxType" sort={gntSort.sort} onToggle={gntSort.toggle} />
                          <SortableHead label="Mã NDKT" sortKey="maNdkt" sort={gntSort.sort} onToggle={gntSort.toggle} />
                          <TableHead>Nội dung nộp</TableHead>
                          <SortableHead label="Số tiền" sortKey="amount" align="right" sort={gntSort.sort} onToggle={gntSort.toggle} />
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {gntSort.sorted.map((g) => (
                          <TableRow key={g.id}>
                            <TableCell className="tabular-nums">{g.submitDate || "—"}</TableCell>
                            <TableCell className="tabular-nums">{g.year}</TableCell>
                            <TableCell className="tabular-nums">{g.kyThue || "—"}</TableCell>
                            <TableCell>
                              <Badge variant="outline">{TAX_OBLIGATION_LABELS[g.taxType]}</Badge>
                            </TableCell>
                            <TableCell className="tabular-nums">{g.maNdkt || "—"}</TableCell>
                            <TableCell className="max-w-72 whitespace-normal">
                              <div>{g.ndungNop}</div>
                              <div className="mt-0.5 text-xs text-muted-foreground">
                                <CopyText value={g.fileName} label="tên file" wrap />
                              </div>
                            </TableCell>
                            <TableCell className="text-right font-medium tabular-nums">
                              {formatMoney(g.amount)} đ
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </TabsContent>
              </Tabs>
            </CardContent>
          </>
        )}
      </Card>

      <Dialog open={importCaseOpen} onOpenChange={setImportCaseOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Nạp từ Case Quản lý XML Thuế</DialogTitle>
            <DialogDescription>
              Chọn một Case đã lưu ở tool Quản lý XML Thuế để tổng hợp ngay nghĩa vụ thuế mà không cần chọn lại thư mục.
            </DialogDescription>
          </DialogHeader>
          <div className="flex max-h-80 flex-col gap-2 overflow-y-auto">
            {xmlCases.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => handleImportFromTaxXmlCase(c)}
                className="flex items-center justify-between gap-3 rounded-lg border p-3 text-left transition-colors hover:bg-muted/60"
              >
                <div className="min-w-0">
                  <div className="truncate font-medium">{c.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {(c.data.records ?? []).length} file · Cập nhật {new Date(c.updatedAt).toLocaleString("vi-VN")}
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
