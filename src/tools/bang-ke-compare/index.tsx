import { useMemo, useState } from "react"
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FolderArchive,
  GitCompareArrows,
  Loader2,
  RotateCcw,
  Search,
} from "lucide-react"
import { toast } from "sonner"

import { PageHeader } from "@/components/layout/page-header"
import { CopyText } from "@/components/shared/data-table"
import { StatCard } from "@/components/shared/stat-card"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useCases, type ToolCase } from "@/lib/case-storage"
import { cn } from "@/lib/utils"
import { downloadBuffer } from "@/tools/bang-ke/engine/export-excel"
import { compute, type BangKeData } from "@/tools/bang-ke/state"
import { FileDropzone } from "@/tools/bang-ke/ui/file-dropzone"
import { compareSide } from "./engine/compare"
import { buildCompareWorkbookBuffer } from "./engine/export-compare"
import { formatDateVN, itemsFromBangKeComputed, parseWorkbookForCompare } from "./engine/parse"
import type {
  CompareDirection,
  CompareInvoiceRow,
  CompareLineItem,
  CompareStatus,
  ParsedUserWorkbook,
} from "./engine/types"

const fmtMoney = (n: number) => Math.round(n).toLocaleString("vi-VN")

const fmtSigned = (n: number) => {
  const r = Math.round(n)
  if (r === 0) return "0"
  return `${r > 0 ? "+" : ""}${r.toLocaleString("vi-VN")}`
}

const STATUS_BADGE: Record<
  CompareStatus,
  { label: string; variant: "default" | "secondary" | "destructive" | "outline"; className?: string }
> = {
  MATCH: {
    label: "Khớp",
    variant: "secondary",
    className:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  },
  DIFF_AMOUNT: {
    label: "Lệch tiền",
    variant: "destructive",
  },
  DIFF_META: {
    label: "Cảnh báo TT",
    variant: "outline",
    className:
      "border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
  },
  ONLY_USER: {
    label: "Chỉ có file bạn",
    variant: "outline",
    className:
      "border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300",
  },
  ONLY_TOOL: {
    label: "Chỉ có file tool",
    variant: "outline",
    className:
      "border-violet-300 bg-violet-50 text-violet-700 dark:border-violet-800 dark:bg-violet-950/60 dark:text-violet-300",
  },
}

const NONE_VAL = "__none__"
type FilterTab = "ALL" | "ISSUES" | "MATCH"

export default function BangKeCompareTool() {
  const bangKeCases = useCases("bang-ke") as ToolCase<BangKeData>[]

  // Bên A: File Excel của người dùng (gộp BAN RA & MUA VAO)
  const [userWb, setUserWb] = useState<ParsedUserWorkbook | null>(null)
  const [userSalesSheet, setUserSalesSheet] = useState<string>("")
  const [userPurchaseSheet, setUserPurchaseSheet] = useState<string>("")

  // Bên B: Dữ liệu từ tool bang-ke (Case đã lưu hoặc kéo thả file Excel xuất từ tool)
  const [toolSourceMode, setToolSourceMode] = useState<"case" | "excel">("case")
  const [selectedCaseId, setSelectedCaseId] = useState<string>("")
  const [toolSalesFile, setToolSalesFile] = useState<{ name: string; items: CompareLineItem[] } | null>(null)
  const [toolPurchaseFile, setToolPurchaseFile] = useState<{ name: string; items: CompareLineItem[] } | null>(null)

  // Giao diện kết quả
  const [activeDir, setActiveDir] = useState<CompareDirection>("sales")
  const [filterTab, setFilterTab] = useState<FilterTab>("ALL")
  const [search, setSearch] = useState("")
  const [detailRow, setDetailRow] = useState<CompareInvoiceRow | null>(null)
  const [exporting, setExporting] = useState(false)

  async function handleUserFile(file: File) {
    try {
      const parsed = parseWorkbookForCompare(await file.arrayBuffer(), file.name)
      if (!parsed.sheetNames.length) {
        toast.error("Không tìm thấy sheet bảng kê hợp lệ (cần có cột Số hóa đơn và Thành tiền).")
        return
      }
      setUserWb(parsed)
      setUserSalesSheet(parsed.salesSheetName || "")
      setUserPurchaseSheet(parsed.purchaseSheetName || "")
      const parts = [
        parsed.salesSheetName ? `Bán ra: ${parsed.salesSheetName}` : "Chưa có Bán ra",
        parsed.purchaseSheetName ? `Mua vào: ${parsed.purchaseSheetName}` : "Chưa có Mua vào",
      ]
      toast.success(`Đã đọc "${file.name}" (${parts.join(", ")}).`)
    } catch (err) {
      toast.error("Lỗi đọc file Excel: " + (err instanceof Error ? err.message : String(err)))
    }
  }

  async function handleToolExcelFile(file: File, dir: CompareDirection) {
    try {
      const parsed = parseWorkbookForCompare(await file.arrayBuffer(), file.name)
      const targetName =
        (dir === "sales" ? parsed.salesSheetName : parsed.purchaseSheetName) ||
        parsed.sheetNames[0]
      if (!targetName || !parsed.sheets[targetName]) {
        toast.error("Không tìm thấy dữ liệu hóa đơn trong file Excel đã chọn.")
        return
      }
      const items = parsed.sheets[targetName].items
      if (dir === "sales") {
        setToolSalesFile({ name: file.name, items })
      } else {
        setToolPurchaseFile({ name: file.name, items })
      }
      toast.success(`Đã nạp ${dir === "sales" ? "Bán ra" : "Mua vào"} từ "${file.name}" (${items.length} dòng).`)
    } catch (err) {
      toast.error("Lỗi đọc file Excel tool: " + (err instanceof Error ? err.message : String(err)))
    }
  }

  const selectedCase = useMemo(
    () => bangKeCases.find((c) => c.id === selectedCaseId) ?? null,
    [bangKeCases, selectedCaseId]
  )

  const toolItemsFromCase = useMemo(() => {
    if (!selectedCase) return { sales: null, purchase: null }
    const comp = compute(selectedCase.data)
    return itemsFromBangKeComputed(comp)
  }, [selectedCase])

  const userSalesItems = userWb && userSalesSheet ? userWb.sheets[userSalesSheet]?.items ?? null : null
  const userPurchaseItems = userWb && userPurchaseSheet ? userWb.sheets[userPurchaseSheet]?.items ?? null : null

  const toolSalesItems = toolSourceMode === "case" ? toolItemsFromCase.sales : toolSalesFile?.items ?? null
  const toolPurchaseItems = toolSourceMode === "case" ? toolItemsFromCase.purchase : toolPurchaseFile?.items ?? null

  const salesResult = useMemo(() => {
    if (!userSalesItems || !toolSalesItems) return null
    return compareSide("sales", userSalesItems, toolSalesItems)
  }, [userSalesItems, toolSalesItems])

  const purchaseResult = useMemo(() => {
    if (!userPurchaseItems || !toolPurchaseItems) return null
    return compareSide("purchase", userPurchaseItems, toolPurchaseItems)
  }, [userPurchaseItems, toolPurchaseItems])

  const currentDir: CompareDirection =
    activeDir === "sales" && !salesResult && purchaseResult
      ? "purchase"
      : activeDir === "purchase" && !purchaseResult && salesResult
        ? "sales"
        : activeDir

  const activeResult = currentDir === "sales" ? salesResult : purchaseResult

  const activeIssueCount = activeResult
    ? activeResult.diffAmountCount + activeResult.diffMetaCount + activeResult.onlyUserCount + activeResult.onlyToolCount
    : 0

  const filteredRows = useMemo(() => {
    if (!activeResult) return []
    const q = search.trim().toLowerCase()
    return activeResult.rows.filter((r) => {
      if (filterTab === "ISSUES" && r.status === "MATCH") return false
      if (filterTab === "MATCH" && r.status !== "MATCH") return false
      if (!q) return true
      const inv = r.user || r.tool
      const hay = `${inv?.kyHieu || ""} ${inv?.soHD || ""} ${inv?.mst || ""} ${inv?.tenKH || ""} ${r.warnings.join(" ")}`.toLowerCase()
      return hay.includes(q)
    })
  }, [activeResult, filterTab, search])

  const salesIssueCount = salesResult
    ? salesResult.diffAmountCount + salesResult.diffMetaCount + salesResult.onlyUserCount + salesResult.onlyToolCount
    : 0
  const purchaseIssueCount = purchaseResult
    ? purchaseResult.diffAmountCount + purchaseResult.diffMetaCount + purchaseResult.onlyUserCount + purchaseResult.onlyToolCount
    : 0

  const userSalesSelectItems = useMemo(
    () => [
      { label: "Không so sánh Bán ra", value: NONE_VAL },
      ...(userWb?.sheetNames.map((sn) => ({
        label: `${sn} (${userWb.sheets[sn].items.length} dòng)`,
        value: sn,
      })) ?? []),
    ],
    [userWb]
  )

  const userPurchaseSelectItems = useMemo(
    () => [
      { label: "Không so sánh Mua vào", value: NONE_VAL },
      ...(userWb?.sheetNames.map((sn) => ({
        label: `${sn} (${userWb.sheets[sn].items.length} dòng)`,
        value: sn,
      })) ?? []),
    ],
    [userWb]
  )

  const caseSelectItems = useMemo(
    () => [
      { label: `Chọn Case Bảng kê đã lưu (${bangKeCases.length})`, value: NONE_VAL },
      ...bangKeCases.map((c) => ({
        label: `${c.name} (${new Date(c.updatedAt).toLocaleDateString("vi-VN")})`,
        value: c.id,
      })),
    ],
    [bangKeCases]
  )

  async function handleExportExcel() {
    if (!salesResult && !purchaseResult) return
    setExporting(true)
    try {
      const toolLabel =
        toolSourceMode === "case"
          ? `Case: ${selectedCase?.name || ""}`
          : [toolSalesFile?.name, toolPurchaseFile?.name].filter(Boolean).join(" / ")
      const buf = await buildCompareWorkbookBuffer({
        sales: salesResult,
        purchase: purchaseResult,
        userFileName: userWb?.fileName,
        toolLabel,
      })
      const dateTag = new Date().toISOString().slice(0, 10)
      downloadBuffer(buf, `Bao_cao_so_sanh_bang_ke_${dateTag}.xlsx`)
      toast.success("Đã xuất báo cáo so sánh Excel.")
    } catch (err) {
      toast.error("Lỗi xuất Excel: " + (err instanceof Error ? err.message : String(err)))
    } finally {
      setExporting(false)
    }
  }

  function handleReset() {
    setUserWb(null)
    setUserSalesSheet("")
    setUserPurchaseSheet("")
    setSelectedCaseId("")
    setToolSalesFile(null)
    setToolPurchaseFile(null)
    setFilterTab("ALL")
    setSearch("")
    toast.success("Đã làm mới dữ liệu so sánh.")
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="So sánh Bảng kê"
        description="Đối chiếu nhanh bảng kê Bán ra và Mua vào giữa file của bạn với dữ liệu xử lý từ tool Bảng kê."
        actions={
          <>
            <Button
              disabled={(!salesResult && !purchaseResult) || exporting}
              onClick={handleExportExcel}
            >
              {exporting ? <Loader2 className="animate-spin" data-icon="inline-start" /> : <Download data-icon="inline-start" />}
              Xuất báo cáo Excel
            </Button>
            <Button
              variant="outline"
              disabled={!userWb && !selectedCaseId && !toolSalesFile && !toolPurchaseFile}
              onClick={handleReset}
            >
              <RotateCcw data-icon="inline-start" /> Làm mới
            </Button>
          </>
        }
      />

      {/* 2-side input (compact descriptions) */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Bên A: Bảng kê của bạn */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileSpreadsheet className="size-4 text-primary" />
              1. Bảng kê của bạn
            </CardTitle>
            <CardDescription>File Excel gộp sheet BAN RA và MUA VAO.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <FileDropzone
              title={userWb ? "File bảng kê của bạn" : "Kéo thả hoặc chọn file Excel"}
              hint="Hỗ trợ .xlsx, .xls"
              fileName={userWb?.fileName}
              onFile={(f) => void handleUserFile(f)}
              onClear={
                userWb
                  ? () => {
                      setUserWb(null)
                      setUserSalesSheet("")
                      setUserPurchaseSheet("")
                    }
                  : undefined
              }
            />

            {userWb && (
              <div className="grid gap-3 pt-1 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">Sheet Bán ra</span>
                  <Select
                    items={userSalesSelectItems}
                    value={userSalesSheet || NONE_VAL}
                    onValueChange={(v) => setUserSalesSheet(!v || v === NONE_VAL ? "" : v)}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {userSalesSelectItems.map((it) => (
                          <SelectItem key={it.value} value={it.value}>
                            {it.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-muted-foreground">Sheet Mua vào</span>
                  <Select
                    items={userPurchaseSelectItems}
                    value={userPurchaseSheet || NONE_VAL}
                    onValueChange={(v) => setUserPurchaseSheet(!v || v === NONE_VAL ? "" : v)}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {userPurchaseSelectItems.map((it) => (
                          <SelectItem key={it.value} value={it.value}>
                            {it.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Bên B: Bảng kê từ tool */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <GitCompareArrows className="size-4 text-primary" />
              2. Bảng kê xử lý từ tool
            </CardTitle>
            <CardDescription>Chọn Case đã lưu hoặc kéo thả file Excel xuất từ tool.</CardDescription>
            <CardAction>
              <Tabs value={toolSourceMode} onValueChange={(v) => setToolSourceMode(v as "case" | "excel")}>
                <TabsList>
                  <TabsTrigger value="case">
                    <FolderArchive className="size-4" /> Case đã lưu
                  </TabsTrigger>
                  <TabsTrigger value="excel">
                    <FileSpreadsheet className="size-4" /> File Excel rời
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            </CardAction>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {toolSourceMode === "case" ? (
              <div className="flex flex-col gap-3">
                <Select
                  items={caseSelectItems}
                  value={selectedCaseId || NONE_VAL}
                  onValueChange={(v) => setSelectedCaseId(!v || v === NONE_VAL ? "" : v)}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {caseSelectItems.map((it) => (
                        <SelectItem key={it.value} value={it.value}>
                          {it.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>

                {selectedCase ? (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/20 p-3">
                    <Badge variant={toolItemsFromCase.sales ? "secondary" : "outline"}>
                      Bán ra: {toolItemsFromCase.sales ? `${toolItemsFromCase.sales.length.toLocaleString("vi-VN")} dòng` : "Không có"}
                    </Badge>
                    <Badge variant={toolItemsFromCase.purchase ? "secondary" : "outline"}>
                      Mua vào: {toolItemsFromCase.purchase ? `${toolItemsFromCase.purchase.length.toLocaleString("vi-VN")} dòng` : "Không có"}
                    </Badge>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {bangKeCases.length === 0
                      ? "Chưa có Case nào được lưu. Chuyển sang tab File Excel rời để kéo thả trực tiếp."
                      : "Chọn một Case để lấy tự động cả Bán ra và Mua vào."}
                  </p>
                )}
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <FileDropzone
                  title="Bảng kê Bán ra"
                  hint={toolSalesFile ? undefined : "Kéo thả file .xlsx"}
                  fileName={toolSalesFile ? `${toolSalesFile.name} (${toolSalesFile.items.length} dòng)` : undefined}
                  onFile={(f) => void handleToolExcelFile(f, "sales")}
                  onClear={toolSalesFile ? () => setToolSalesFile(null) : undefined}
                />
                <FileDropzone
                  title="Bảng kê Mua vào"
                  hint={toolPurchaseFile ? undefined : "Kéo thả file .xlsx"}
                  fileName={toolPurchaseFile ? `${toolPurchaseFile.name} (${toolPurchaseFile.items.length} dòng)` : undefined}
                  onFile={(f) => void handleToolExcelFile(f, "purchase")}
                  onClear={toolPurchaseFile ? () => setToolPurchaseFile(null) : undefined}
                />
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Results */}
      {!salesResult && !purchaseResult ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-12 text-center text-muted-foreground">
            <GitCompareArrows className="size-8 opacity-40" />
            <div className="text-sm font-medium text-foreground">Chưa đủ dữ liệu để đối chiếu</div>
            <p className="max-w-md text-sm">
              Nạp file bảng kê của bạn bên trái và chọn Case hoặc kéo thả file từ tool bên phải để xem kết quả tự động.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          {/* Direction switch + match mode */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Tabs
              value={currentDir}
              onValueChange={(v) => {
                setActiveDir(v as CompareDirection)
                setFilterTab("ALL")
              }}
            >
              <TabsList>
                <TabsTrigger value="sales" disabled={!salesResult}>
                  Bán ra
                  {salesResult && (
                    <Badge variant={salesIssueCount > 0 ? "destructive" : "secondary"}>
                      {salesIssueCount > 0 ? `${salesIssueCount} cần kiểm tra` : "Khớp"}
                    </Badge>
                  )}
                </TabsTrigger>
                <TabsTrigger value="purchase" disabled={!purchaseResult}>
                  Mua vào
                  {purchaseResult && (
                    <Badge variant={purchaseIssueCount > 0 ? "destructive" : "secondary"}>
                      {purchaseIssueCount > 0 ? `${purchaseIssueCount} cần kiểm tra` : "Khớp"}
                    </Badge>
                  )}
                </TabsTrigger>
              </TabsList>
            </Tabs>

            {activeResult && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <span>Khóa ghép:</span>
                <Badge variant="outline">
                  {activeResult.matchMode === "KY_HIEU_SO_HD" ? "Ký hiệu + Số hóa đơn" : "MST + Số hóa đơn"}
                </Badge>
              </div>
            )}
          </div>

          {activeResult && (
            <>
              {/* 3-second verdict banner */}
              {activeIssueCount === 0 ? (
                <Alert className="border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
                  <CheckCircle2 className="text-emerald-600 dark:text-emerald-400" />
                  <AlertTitle>Khớp 100% ({activeResult.matchCount} hóa đơn)</AlertTitle>
                  <AlertDescription className="text-emerald-800/90 dark:text-emerald-300/90">
                    Không phát sinh chênh lệch tiền hàng, thuế GTGT hay thông tin giữa hai bảng kê.
                  </AlertDescription>
                </Alert>
              ) : (
                <Alert variant={activeResult.diffAmountCount > 0 || activeResult.onlyUserCount > 0 || activeResult.onlyToolCount > 0 ? "destructive" : "default"}>
                  <AlertTriangle />
                  <AlertTitle>
                    Cần kiểm tra {activeIssueCount} hóa đơn ({activeResult.matchCount} hóa đơn còn lại đã khớp)
                  </AlertTitle>
                  <AlertDescription>
                    Các hóa đơn có lệch tiền, thiếu, thừa hoặc cảnh báo thông tin đã được đẩy lên đầu bảng. Bấm trực tiếp vào từng dòng để soi chi tiết hàng hóa.
                  </AlertDescription>
                </Alert>
              )}

              {/* 3 clean summary cards */}
              <div className="grid gap-3 sm:grid-cols-3">
                <StatCard
                  label="Chênh lệch Thành tiền"
                  value={`${fmtSigned(activeResult.diffTT)} đ`}
                  hint={`Bạn: ${fmtMoney(activeResult.userTT)} đ / Tool: ${fmtMoney(activeResult.toolTT)} đ`}
                  tone={activeResult.diffTT === 0 ? "ok" : "bad"}
                />
                <StatCard
                  label="Chênh lệch Thuế GTGT"
                  value={`${fmtSigned(activeResult.diffTax)} đ`}
                  hint={`Bạn: ${fmtMoney(activeResult.userTax)} đ / Tool: ${fmtMoney(activeResult.toolTax)} đ`}
                  tone={activeResult.diffTax === 0 ? "ok" : "bad"}
                />
                <StatCard
                  label="Hóa đơn cần kiểm tra"
                  value={`${activeIssueCount} / ${activeResult.rows.length}`}
                  hint={`Lệch tiền: ${activeResult.diffAmountCount}, thiếu/thừa: ${activeResult.onlyUserCount + activeResult.onlyToolCount}, cảnh báo: ${activeResult.diffMetaCount}`}
                  tone={activeIssueCount === 0 ? "ok" : "bad"}
                />
              </div>

              {/* Clean Table Card */}
              <Card>
                <CardHeader className="border-b">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <Tabs value={filterTab} onValueChange={(v) => setFilterTab(v as FilterTab)}>
                      <TabsList>
                        <TabsTrigger value="ALL">
                          Tất cả
                          <Badge variant="secondary">{activeResult.rows.length}</Badge>
                        </TabsTrigger>
                        <TabsTrigger value="ISSUES">
                          Cần kiểm tra
                          <Badge variant={activeIssueCount > 0 ? "destructive" : "secondary"}>
                            {activeIssueCount}
                          </Badge>
                        </TabsTrigger>
                        <TabsTrigger value="MATCH">
                          Đã khớp
                          <Badge variant="secondary">{activeResult.matchCount}</Badge>
                        </TabsTrigger>
                      </TabsList>
                    </Tabs>

                    <InputGroup className="w-full sm:w-72">
                      <InputGroupAddon>
                        <Search />
                      </InputGroupAddon>
                      <InputGroupInput
                        placeholder="Tìm số HĐ, ký hiệu, MST, tên KH..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                    </InputGroup>
                  </div>
                </CardHeader>

                <CardContent className="p-0">
                  <Table sticky maxHeight="max-h-[60vh]">
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-40">Trạng thái</TableHead>
                        <TableHead className="w-32">Hóa đơn</TableHead>
                        <TableHead className="w-28">Ngày HĐ</TableHead>
                        <TableHead className="min-w-48">Khách hàng / NCC</TableHead>
                        <TableHead className="text-right">Lệch Tiền hàng</TableHead>
                        <TableHead className="text-right">Lệch Thuế GTGT</TableHead>
                        <TableHead className="w-10" />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredRows.map((r) => {
                        const inv = r.user || r.tool
                        const badge = STATUS_BADGE[r.status]
                        const isIssue = r.status !== "MATCH"
                        return (
                          <TableRow
                            key={r.id}
                            onClick={() => setDetailRow(r)}
                            className={cn(
                              "cursor-pointer transition-colors hover:bg-muted/50",
                              r.status === "DIFF_AMOUNT" && "bg-destructive/[0.03]"
                            )}
                          >
                            <TableCell>
                              <div className="flex flex-col items-start gap-1">
                                <Badge variant={badge.variant} className={badge.className}>
                                  {badge.label}
                                </Badge>
                                {r.warnings.length > 0 && (
                                  <span className="max-w-52 whitespace-normal text-xs leading-snug text-amber-700 dark:text-amber-400">
                                    {r.warnings.join(", ")}
                                  </span>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="tabular-nums" onClick={(e) => e.stopPropagation()}>
                              <div className="font-medium">
                                <CopyText value={inv?.soHD || ""} label="số hóa đơn">
                                  {inv?.soHD || "—"}
                                </CopyText>
                              </div>
                              {inv?.kyHieu && <div className="text-xs text-muted-foreground">{inv.kyHieu}</div>}
                            </TableCell>
                            <TableCell className="tabular-nums">
                              <div>{formatDateVN(r.user?.ngay || r.tool?.ngay || "") || "—"}</div>
                              {r.user?.ngay && r.tool?.ngay && r.tool.ngay !== r.user.ngay && (
                                <div className="text-xs text-amber-600 dark:text-amber-400">
                                  Tool: {formatDateVN(r.tool.ngay)}
                                </div>
                              )}
                            </TableCell>
                            <TableCell className="max-w-64 whitespace-normal">
                              <div className="line-clamp-2 font-medium">{inv?.tenKH || "—"}</div>
                              {inv?.mst && (
                                <div className="mt-0.5 text-xs text-muted-foreground">MST: {inv.mst}</div>
                              )}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              <div
                                className={cn(
                                  "font-semibold",
                                  r.diffTT !== 0 ? "text-destructive" : "text-emerald-600 dark:text-emerald-400"
                                )}
                              >
                                {fmtSigned(r.diffTT)}
                              </div>
                              <div className="text-xs text-muted-foreground">
                                {r.diffTT !== 0 || isIssue
                                  ? `${r.user ? fmtMoney(r.user.thanhTien) : "—"} / ${r.tool ? fmtMoney(r.tool.thanhTien) : "—"}`
                                  : fmtMoney(r.user?.thanhTien ?? 0)}
                              </div>
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              <div
                                className={cn(
                                  "font-semibold",
                                  r.diffTax !== 0 ? "text-destructive" : "text-emerald-600 dark:text-emerald-400"
                                )}
                              >
                                {fmtSigned(r.diffTax)}
                              </div>
                              <div className="text-xs text-muted-foreground">
                                {r.diffTax !== 0 || isIssue
                                  ? `${r.user ? fmtMoney(r.user.tienThue) : "—"} / ${r.tool ? fmtMoney(r.tool.tienThue) : "—"}`
                                  : fmtMoney(r.user?.tienThue ?? 0)}
                              </div>
                            </TableCell>
                            <TableCell className="text-right text-muted-foreground">
                              <ChevronRight className="ml-auto size-4" />
                            </TableCell>
                          </TableRow>
                        )
                      })}
                      {!filteredRows.length && (
                        <TableRow>
                          <TableCell colSpan={7} className="py-8 text-center text-sm text-muted-foreground">
                            {activeResult.rows.length > 0 && filterTab === "ISSUES" ? (
                              <span className="inline-flex items-center gap-1.5 text-emerald-600">
                                <CheckCircle2 className="size-4" /> Không có hóa đơn nào cần kiểm tra!
                              </span>
                            ) : (
                              "Không có hóa đơn nào khớp từ khóa tìm kiếm."
                            )}
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </>
          )}
        </div>
      )}

      {/* Detail Drill-down Dialog */}
      <Dialog open={Boolean(detailRow)} onOpenChange={(o) => !o && setDetailRow(null)}>
        <DialogContent className="max-h-[90vh] w-[calc(100%-2rem)] overflow-y-auto sm:max-w-6xl">
          {detailRow && (
            <>
              <DialogHeader className="pr-8">
                <DialogTitle className="flex flex-wrap items-center gap-2 text-lg">
                  <span>
                    Chi tiết đối chiếu hóa đơn{" "}
                    {(detailRow.user || detailRow.tool)?.kyHieu
                      ? `${(detailRow.user || detailRow.tool)?.kyHieu} / `
                      : ""}
                    Số {(detailRow.user || detailRow.tool)?.soHD}
                  </span>
                  <Badge
                    variant={STATUS_BADGE[detailRow.status].variant}
                    className={STATUS_BADGE[detailRow.status].className}
                  >
                    {STATUS_BADGE[detailRow.status].label}
                  </Badge>
                </DialogTitle>
                <DialogDescription className="flex flex-wrap items-center gap-2 pt-0.5">
                  <span className="font-medium text-foreground">
                    {(detailRow.user || detailRow.tool)?.tenKH || "—"}
                  </span>
                  {(detailRow.user || detailRow.tool)?.mst && (
                    <>
                      <Separator orientation="vertical" className="h-3.5" />
                      <span>MST: {(detailRow.user || detailRow.tool)?.mst}</span>
                    </>
                  )}
                  <Separator orientation="vertical" className="h-3.5" />
                  <span>
                    Ngày HĐ (Bạn): <strong className="text-foreground">{detailRow.user?.ngay ? formatDateVN(detailRow.user.ngay) : "—"}</strong>
                  </span>
                  <Separator orientation="vertical" className="h-3.5" />
                  <span>
                    Ngày HĐ (Tool): <strong className="text-foreground">{detailRow.tool?.ngay ? formatDateVN(detailRow.tool.ngay) : "—"}</strong>
                  </span>
                </DialogDescription>
              </DialogHeader>

              {/* Summary KPI comparison */}
              <div className="grid gap-3 sm:grid-cols-3">
                <StatCard
                  size="compact"
                  label="Chênh lệch Thành tiền"
                  value={`${fmtSigned(detailRow.diffTT)} đ`}
                  hint={`Bạn: ${fmtMoney(detailRow.user?.thanhTien ?? 0)} đ / Tool: ${fmtMoney(detailRow.tool?.thanhTien ?? 0)} đ`}
                  tone={detailRow.diffTT === 0 ? "ok" : "bad"}
                />
                <StatCard
                  size="compact"
                  label="Chênh lệch Thuế GTGT"
                  value={`${fmtSigned(detailRow.diffTax)} đ`}
                  hint={`Bạn: ${fmtMoney(detailRow.user?.tienThue ?? 0)} đ / Tool: ${fmtMoney(detailRow.tool?.tienThue ?? 0)} đ`}
                  tone={detailRow.diffTax === 0 ? "ok" : "bad"}
                />
                <StatCard
                  size="compact"
                  label="Chênh lệch Tổng thanh toán"
                  value={`${fmtSigned(detailRow.diffPay)} đ`}
                  hint={`Bạn: ${fmtMoney(detailRow.user?.tongTT ?? 0)} đ / Tool: ${fmtMoney(detailRow.tool?.tongTT ?? 0)} đ`}
                  tone={detailRow.diffPay === 0 ? "ok" : "bad"}
                />
              </div>

              {detailRow.warnings.length > 0 && (
                <Alert>
                  <AlertTriangle />
                  <AlertTitle>Cảnh báo đối chiếu</AlertTitle>
                  <AlertDescription>{detailRow.warnings.join("; ")}</AlertDescription>
                </Alert>
              )}

              <Separator />

              <div className="flex flex-col gap-5">
                <DetailItemsPanel
                  title="Bảng kê của bạn (Bên A)"
                  items={detailRow.user?.items ?? []}
                  emptyText="Không có hóa đơn này trong file bảng kê của bạn."
                  totalTT={detailRow.user?.thanhTien ?? 0}
                  totalTax={detailRow.user?.tienThue ?? 0}
                  totalPay={detailRow.user?.tongTT ?? 0}
                />

                <DetailItemsPanel
                  title="Bảng kê từ tool (Bên B)"
                  items={detailRow.tool?.items ?? []}
                  emptyText="Không có hóa đơn này trong bảng kê từ tool."
                  totalTT={detailRow.tool?.thanhTien ?? 0}
                  totalTax={detailRow.tool?.tienThue ?? 0}
                  totalPay={detailRow.tool?.tongTT ?? 0}
                />
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

function DetailItemsPanel({
  title,
  items,
  emptyText,
  totalTT,
  totalTax,
  totalPay,
}: {
  title: string
  items: CompareLineItem[]
  emptyText: string
  totalTT: number
  totalTax: number
  totalPay: number
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <span>{title}</span>
          <Badge variant="secondary">{items.length} dòng</Badge>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground tabular-nums">
          <span>
            TT: <strong className="text-foreground">{fmtMoney(totalTT)}</strong>
          </span>
          <Separator orientation="vertical" className="h-3.5" />
          <span>
            Thuế: <strong className="text-foreground">{fmtMoney(totalTax)}</strong>
          </span>
          <Separator orientation="vertical" className="h-3.5" />
          <span>
            Tổng: <strong className="text-foreground">{fmtMoney(totalPay)}</strong>
          </span>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-16 text-center">Dòng</TableHead>
              <TableHead className="min-w-56">Tên hàng hóa, dịch vụ</TableHead>
              <TableHead className="w-16 text-center">ĐVT</TableHead>
              <TableHead className="w-20 text-right">SL</TableHead>
              <TableHead className="w-28 text-right">Đơn giá</TableHead>
              <TableHead className="w-28 text-right">Thành tiền</TableHead>
              <TableHead className="w-20 text-center">Thuế suất</TableHead>
              <TableHead className="w-28 text-right">Thuế GTGT</TableHead>
              <TableHead className="w-28 text-right">Tổng TT</TableHead>
              <TableHead className="min-w-36">Ghi chú</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((it, i) => (
              <TableRow key={i}>
                <TableCell className="text-center text-muted-foreground tabular-nums">
                  {it.rowNum}
                </TableCell>
                <TableCell className="whitespace-normal font-medium">
                  {it.tenHang || "—"}
                </TableCell>
                <TableCell className="text-center text-muted-foreground">
                  {it.dvt || "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {it.sl.toLocaleString("vi-VN")}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {fmtMoney(it.donGia)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {fmtMoney(it.thanhTien)}
                </TableCell>
                <TableCell className="text-center">
                  {it.thueSuat ? <Badge variant="outline">{it.thueSuat}</Badge> : "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {fmtMoney(it.tienThue)}
                </TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {fmtMoney(it.tongTT)}
                </TableCell>
                <TableCell className="whitespace-normal text-muted-foreground">
                  {it.ghiChu || "—"}
                </TableCell>
              </TableRow>
            ))}
            {!items.length && (
              <TableRow>
                <TableCell colSpan={10} className="py-6 text-center text-muted-foreground">
                  {emptyText}
                </TableCell>
              </TableRow>
            )}
            {items.length > 0 && (
              <TableRow className="bg-muted/40 font-semibold">
                <TableCell colSpan={5} className="text-right">
                  TỔNG CỘNG
                </TableCell>
                <TableCell className="text-right tabular-nums">{fmtMoney(totalTT)}</TableCell>
                <TableCell />
                <TableCell className="text-right tabular-nums">{fmtMoney(totalTax)}</TableCell>
                <TableCell className="text-right tabular-nums">{fmtMoney(totalPay)}</TableCell>
                <TableCell />
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
