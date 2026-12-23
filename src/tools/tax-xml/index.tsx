import { useEffect, useMemo, useRef, useState } from "react"
import { useSearchParams } from "react-router-dom"
import JSZip from "jszip"
import {
  BookOpen,
  Check,
  ChevronDown,
  Download,
  FileArchive,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  FolderUp,
  Loader2,
  RotateCcw,
  UploadCloud,
} from "lucide-react"
import { toast } from "sonner"

import { CaseBar } from "@/components/shared/case-bar"
import { PageHeader } from "@/components/layout/page-header"
import { StatCard } from "@/components/shared/stat-card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { getCase, type ToolCase } from "@/lib/case-storage"
import { cn } from "@/lib/utils"
import { buildGntSummaryWorkbookBuffer } from "./engine/export-gnt-summary"
import { buildTongHopExcelForRecords, mergeExcelAndExport } from "./engine/export-tong-hop"
import {
  ensureItaxInitialized,
  getItaxStatus,
  loadManualItaxFromFiles,
  loadManualItaxFromZip,
  resetItaxToBuiltin,
  subscribeItaxStatus,
  type ItaxStatus,
} from "./engine/itax-xslt"
import { allocateUniqueArchivePath, getArchiveDir } from "./engine/organize"
import {
  analyzeXmlFile,
  hasPendingRename,
  mergeTaxRecords,
  resolveCollisions,
  scanDirectory,
} from "./engine/parser"
import { generateTextPdfBlob } from "./engine/pdf-export"
import type { CompanionPdf, GntMeta, GntStatusFilter, SerializedTaxRecord, TaxCaseData, TaxFilter, TaxRecord } from "./engine/types"
import { downloadBlob, formatMoney, getStem } from "./engine/utils"
import { PreviewDialog } from "./ui/preview-dialog"
import { TaxTable } from "./ui/tax-table"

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
  return list.map((r) => ({
    ...r,
    file: r.rawXml ? new File([r.rawXml], r.oldName, { type: "text/xml" }) : null,
    handle: null,
    parentDirHandle: null,
    companionPdfs: [],
  }))
}

export default function TaxXmlTool() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [records, setRecords] = useState<TaxRecord[]>([])
  const [folderLabel, setFolderLabel] = useState("Chưa chọn thư mục")
  const [filter, setFilter] = useState<TaxFilter>("ALL")
  const [gntStatusFilter, setGntStatusFilter] = useState<GntStatusFilter>("ALL")
  const [search, setSearch] = useState("")
  const [recursive, setRecursive] = useState(true)
  const [itaxStatus, setItaxStatus] = useState<ItaxStatus>(() => getItaxStatus())
  const [previewRec, setPreviewRec] = useState<TaxRecord | null>(null)
  const [busyBatch, setBusyBatch] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState(false)

  const [activeCaseId, setActiveCaseId] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const itaxInputRef = useRef<HTMLInputElement>(null)
  const itaxZipInputRef = useRef<HTMLInputElement>(null)
  const mergeInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const unsub = subscribeItaxStatus(setItaxStatus)
    ensureItaxInitialized().then((st) => {
      setItaxStatus(st)
      if (!st.ready && st.error) {
        toast.error(`Không nạp được bộ mẫu iTaxViewer: ${st.error}`)
      }
    })
    return unsub
  }, [])

  useEffect(() => {
    const cid = searchParams.get("case")
    if (!cid || cid === activeCaseId) return
    getCase<TaxCaseData>(cid).then((c) => {
      if (c && c.toolId === "tax-xml") {
        setRecords(hydrateRecords(c.data.records))
        setFolderLabel(c.data.folderLabel || "Case đã lưu")
        setActiveCaseId(c.id)
        setDirty(false)
      }
    })
  }, [searchParams, activeCaseId])

  const updateRecords = (updater: (prev: TaxRecord[]) => TaxRecord[]) => {
    setRecords(updater)
    setDirty(true)
  }

  async function handlePickDir() {
    const picker = (window as Window & { showDirectoryPicker?: (o: { mode: string }) => Promise<FileSystemDirectoryHandle> })
      .showDirectoryPicker
    if (!picker) {
      toast.error("Trình duyệt không hỗ trợ chọn thư mục trực tiếp. Hãy dùng Chrome/Edge hoặc kéo thả file.")
      return
    }
    try {
      const dirHandle = await picker({ mode: "read" })
      const { xmls, pdfs } = await scanDirectory(dirHandle, "", recursive)
      const analyzed: TaxRecord[] = []
      for (const item of xmls) {
        analyzed.push(await analyzeXmlFile(item.file, item.handle, item.parentDirHandle, item.relPath))
      }
      const hadExisting = records.length > 0
      const { merged, addedCount, skippedDupCount, attachedPdfCount } = await mergeTaxRecords(records, analyzed, pdfs)
      setRecords(merged)
      setFolderLabel(hadExisting ? `Nhiều nguồn (${merged.length} hồ sơ)` : `Thư mục: ${dirHandle.name}`)
      setDirty(true)
      if (hadExisting) {
        const parts: string[] = []
        if (addedCount > 0) parts.push(`Đã thêm ${addedCount} hồ sơ mới từ '${dirHandle.name}'`)
        if (attachedPdfCount > 0) parts.push(`ghép thêm ${attachedPdfCount} PDF đi kèm`)
        if (skippedDupCount > 0) parts.push(`bỏ qua ${skippedDupCount} file trùng`)
        toast.success(parts.length ? `${parts.join(", ")}.` : `Không có hồ sơ mới nào từ '${dirHandle.name}'.`)
      } else {
        const tbCount = merged.filter((r) => r.category === "TB").length
        toast.success(
          `Đã quét ${merged.length} hồ sơ${tbCount ? ` (gồm ${tbCount} Thông báo)` : ""}${attachedPdfCount ? ` và ${attachedPdfCount} PDF đi kèm` : ""} từ '${dirHandle.name}'.`
        )
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") toast.error("Lỗi mở thư mục: " + (err as Error).message)
    }
  }

  async function handleFileList(fileList: FileList) {
    const allFiles = Array.from(fileList)
    const xmlFiles = allFiles.filter((f) => f.name.toLowerCase().endsWith(".xml"))
    const pdfItems: CompanionPdf[] = allFiles
      .filter((f) => f.name.toLowerCase().endsWith(".pdf"))
      .map((f) => ({ file: f, handle: null, parentDirHandle: null, relPath: f.name }))
    if (!xmlFiles.length && !pdfItems.length) {
      toast.error("Vui lòng chọn các file .xml hoặc .pdf")
      return
    }
    const analyzed: TaxRecord[] = []
    for (const f of xmlFiles) analyzed.push(await analyzeXmlFile(f, null, null, f.name))
    const hadExisting = records.length > 0
    const { merged, addedCount, skippedDupCount, attachedPdfCount } = await mergeTaxRecords(records, analyzed, pdfItems)
    setRecords(merged)
    setFolderLabel(hadExisting ? `Nhiều nguồn (${merged.length} hồ sơ)` : "Chế độ file rời")
    setDirty(true)
    if (addedCount === 0 && attachedPdfCount === 0 && skippedDupCount === 0 && pdfItems.length > 0) {
      toast.warning("Không nhận diện được Thông báo CQT trong các file PDF đã chọn (có thể là PDF scan ảnh không có lớp chữ).")
      return
    }
    if (hadExisting) {
      const parts: string[] = []
      if (addedCount > 0) parts.push(`Đã thêm ${addedCount} hồ sơ mới`)
      if (attachedPdfCount > 0) parts.push(`ghép thêm ${attachedPdfCount} PDF đi kèm`)
      if (skippedDupCount > 0) parts.push(`bỏ qua ${skippedDupCount} file trùng`)
      toast.success(parts.length ? `${parts.join(", ")}.` : "Tất cả file đã có sẵn trong hồ sơ.")
    } else {
      const tbCount = merged.filter((r) => r.category === "TB").length
      toast.success(
        `Đã tải ${merged.length} hồ sơ${tbCount ? ` (gồm ${tbCount} Thông báo)` : ""}${attachedPdfCount ? ` và ${attachedPdfCount} PDF đi kèm` : ""}.`
      )
    }
  }

  async function handleItaxDir(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || [])
    e.target.value = ""
    if (!files.length) return
    try {
      toast.info("Đang đọc và lưu bộ mẫu iTaxViewer...")
      const st = await loadManualItaxFromFiles(files)
      toast.success(`Đã nạp & ghi nhớ bộ mẫu thủ công (${st.fileCount} file)!`)
    } catch {
      toast.error("Chưa thấy DMucTKhai.xml trong thư mục đã chọn.")
    }
  }

  async function handleItaxZip(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    try {
      toast.info("Đang giải nén bộ mẫu iTaxViewer từ .zip...")
      const st = await loadManualItaxFromZip(file)
      toast.success(`Đã nạp & ghi nhớ bộ mẫu thủ công (${st.fileCount} file)!`)
    } catch {
      toast.error("File .zip không hợp lệ hoặc thiếu DMucTKhai.xml.")
    }
  }

  async function handleResetItax() {
    try {
      toast.info("Đang khôi phục bộ mẫu iTaxViewer mặc định của hệ thống...")
      const st = await resetItaxToBuiltin()
      toast.success(`Đã khôi phục bộ mẫu hệ thống (${st.fileCount} file).`)
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  async function handleDownloadRenamed() {
    const targets = records.filter((r) => r.checked && r.category !== "ERR")
    if (!targets.length) return
    const zip = new JSZip()
    const usedPaths = new Set<string>()
    let fileCount = 0
    let pdfCreated = 0
    let pdfFailed = 0

    const xmlNeedPdf = targets.filter((r) => !r.isPdfOnly && !(r.companionPdfs && r.companionPdfs.length > 0))
    let pdfIdx = 0

    try {
      for (const rec of targets) {
        const dir = getArchiveDir(rec)
        const mainPath = allocateUniqueArchivePath(usedPaths, dir, rec.newName)
        zip.file(mainPath, rec.file || rec.rawXml)
        fileCount++

        const newStem = getStem(rec.newName)
        if (rec.companionPdfs?.length) {
          rec.companionPdfs.forEach((pdf, i) => {
            const pdfName = i === 0 ? `${newStem}.pdf` : `${newStem}_${i + 1}.pdf`
            const pdfPath = allocateUniqueArchivePath(usedPaths, dir, pdfName)
            zip.file(pdfPath, pdf.file)
            fileCount++
          })
        } else if (!rec.isPdfOnly) {
          pdfIdx++
          setBusyBatch(`Đang xuất PDF (${pdfIdx}/${xmlNeedPdf.length})...`)
          try {
            const pdfBlob = await generateTextPdfBlob(rec)
            const pdfPath = allocateUniqueArchivePath(usedPaths, dir, `${newStem}.pdf`)
            zip.file(pdfPath, pdfBlob)
            fileCount++
            pdfCreated++
          } catch {
            pdfFailed++
          }
        }
      }

      const summaryAdded: string[] = []
      const dateTag = new Date().toISOString().slice(0, 10)

      // File Excel tổng hợp tờ khai trong TO_KHAI/
      const hasGtgt = targets.some((r) => r.category === "TK" && r.meta?.formCode === "01-GTGT" && r.meta?.gtgt)
      if (hasGtgt) {
        setBusyBatch("Đang tạo Excel tổng hợp tờ khai...")
        try {
          const th = await buildTongHopExcelForRecords(targets)
          zip.file(`TO_KHAI/${th.outName}`, th.buffer)
          summaryAdded.push(`TO_KHAI/${th.outName}`)
        } catch {
          // bỏ qua nếu không tạo được tổng hợp tờ khai
        }
      }

      // File Excel tổng hợp Giấy nộp thuế trong GNT/
      const hasGnt = targets.some((r) => r.category === "GNT")
      if (hasGnt) {
        setBusyBatch("Đang tạo Excel tổng hợp GNT...")
        try {
          const gntSum = await buildGntSummaryWorkbookBuffer(targets)
          const gntExcelName = `Tong_hop_GNT_${dateTag}.xlsx`
          zip.file(`GNT/${gntExcelName}`, gntSum.buffer)
          summaryAdded.push(`GNT/${gntExcelName}`)
        } catch {
          // bỏ qua nếu không tạo được tổng hợp GNT
        }
      }

      setBusyBatch("Đang đóng gói .zip...")
      const blob = await zip.generateAsync({ type: "blob" })
      downloadBlob(blob, `Ho_So_Thue_Da_Doi_Ten_${dateTag}.zip`)
      toast.success(
        `Đã đóng gói ${fileCount} file (gồm ${pdfCreated} PDF tạo mới${pdfFailed ? `, lỗi ${pdfFailed} PDF` : ""})${summaryAdded.length ? ` + ${summaryAdded.length} file Excel tổng hợp` : ""}.`
      )
    } finally {
      setBusyBatch(null)
    }
  }

  async function handleDownloadTongHopExcel() {
    const checkedGtgt = records.filter((r) => r.checked && r.category === "TK" && r.meta?.formCode === "01-GTGT" && r.meta?.gtgt)
    const targets = checkedGtgt.length
      ? checkedGtgt
      : records.filter((r) => r.category === "TK" && r.meta?.formCode === "01-GTGT" && r.meta?.gtgt)
    if (!targets.length) {
      toast.error("Không có tờ khai 01/GTGT nào để xuất Excel tổng hợp.")
      return
    }
    setBusyBatch("Đang xuất Excel tổng hợp tờ khai...")
    try {
      const res = await buildTongHopExcelForRecords(targets)
      downloadBlob(new Blob([res.buffer], { type: res.mime }), res.outName)
      toast.success(`Đã xuất ${res.outName} (${res.count} tờ khai 01/GTGT).`)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusyBatch(null)
    }
  }

  async function handleDownloadGntExcel() {
    const checkedGnt = records.filter((r) => r.checked && r.category === "GNT")
    const targets = checkedGnt.length ? checkedGnt : records.filter((r) => r.category === "GNT")
    if (!targets.length) {
      toast.error("Không có Giấy nộp thuế (GNT) nào để xuất Excel.")
      return
    }
    setBusyBatch("Đang xuất Excel tổng hợp GNT...")
    try {
      const res = await buildGntSummaryWorkbookBuffer(targets)
      const dateTag = new Date().toISOString().slice(0, 10)
      const outName = `Tong_hop_GNT_${dateTag}.xlsx`
      downloadBlob(
        new Blob([res.buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
        outName
      )
      toast.success(`Đã xuất ${outName} (${res.gntCount} GNT — tổng thành công ${formatMoney(res.totalAmount)} đ).`)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusyBatch(null)
    }
  }

  function handleExportCsv() {
    const lines = [["Loai", "ThuMucDich", "DuongDanCu", "TenCu", "TenMoi", "PdfDiKem", "ThongTin", "TrangThai"].join(",")]
    for (const r of records) {
      const pdfNames = (r.companionPdfs || []).map((p) => p.file.name).join("; ")
      lines.push(
        [r.category, getArchiveDir(r), r.relPath, r.oldName, r.newName, pdfNames, r.summary, r.status]
          .map((v) => `"${String(v || "").replace(/"/g, '""')}"`)
          .join(",")
      )
    }
    downloadBlob(new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }), `Bang_Doi_Chieu_XML_${new Date().toISOString().slice(0, 10)}.csv`)
  }

  function handleExportBat() {
    const cmds = ["@echo off", "chcp 65001 >nul"]
    for (const r of records) {
      if (r.checked && hasPendingRename(r)) {
        const srcPath = (r.relPath || r.oldName).replace(/\//g, "\\")
        if (r.oldName !== r.newName) cmds.push(`ren "${srcPath}" "${r.newName}"`)
        const newStem = getStem(r.newName)
        ;(r.companionPdfs || []).forEach((pdf, i) => {
          const newPdfName = i === 0 ? `${newStem}.pdf` : `${newStem}_${i + 1}.pdf`
          if (pdf.file.name !== newPdfName) {
            const pdfSrc = (pdf.relPath || pdf.file.name).replace(/\//g, "\\")
            cmds.push(`ren "${pdfSrc}" "${newPdfName}"`)
          }
        })
      }
    }
    cmds.push("echo Da doi ten xong!", "pause")
    downloadBlob(new Blob([cmds.join("\r\n")], { type: "text/plain;charset=utf-8" }), "Doi_Ten_XML.bat")
    toast.success("Đã tải Doi_Ten_XML.bat — đặt vào thư mục chứa hồ sơ rồi nhấp đúp để đổi tên hàng loạt không bị hỏi xác nhận.")
  }

  const stats = useMemo(() => {
    const gnt = records.filter((r) => r.category === "GNT")
    const gntStatusOf = (r: TaxRecord) => (r.meta as Partial<GntMeta>)?.gntStatus || "THANH_CONG"
    const gntSuccess = gnt.filter((r) => gntStatusOf(r) === "THANH_CONG")
    const gntFailed = gnt.filter((r) => gntStatusOf(r) === "KHONG_THANH_CONG").length
    const gntUnconfirmed = gnt.filter((r) => gntStatusOf(r) === "CHUA_XAC_NHAN").length
    const gntSum = gntSuccess.reduce((s, r) => s + ((r.meta as Partial<GntMeta>).tongTien || 0), 0)
    const tkOnly = records.filter((r) => r.category === "TK").length
    const tb = records.filter((r) => r.category === "TB").length
    const pending = records.filter((r) => hasPendingRename(r)).length
    const err = records.filter((r) => r.category === "ERR").length
    const gtgtCount = records.filter((r) => r.category === "TK" && r.meta?.formCode === "01-GTGT" && r.meta?.gtgt).length
    return {
      gntCount: gnt.length,
      gntSuccess: gntSuccess.length,
      gntFailed,
      gntUnconfirmed,
      gntSum,
      tkOnly,
      tb,
      tk: tkOnly + tb,
      pending,
      err,
      gtgtCount,
    }
  }, [records])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return records.filter((r) => {
      if (filter === "GNT") {
        if (r.category !== "GNT") return false
        const st = (r.meta as Partial<GntMeta>)?.gntStatus || "THANH_CONG"
        if (gntStatusFilter !== "ALL" && st !== gntStatusFilter) return false
      }
      if (filter === "TK" && r.category !== "TK") return false
      if (filter === "TB" && r.category !== "TB") return false
      if (!q) return true
      return `${r.oldName} ${r.newName} ${r.summary} ${r.meta?.mst || ""} ${r.meta?.gntStatusNote || ""}`.toLowerCase().includes(q)
    })
  }, [records, filter, gntStatusFilter, search])

  const checkedCount = records.filter((r) => r.checked).length
  const allChecked = filtered.length > 0 && filtered.every((r) => r.category === "ERR" || r.checked)

  const defaultCaseName = useMemo(() => {
    const first = records.find((r) => r.meta?.mst || r.meta?.tenNNT)
    if (first?.meta?.mst) return `${first.meta.mst} - ${records.length} hồ sơ`
    return `Hồ sơ thuế (${records.length} file)`
  }, [records])

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Quản lý XML Thuế"
        description={
          <>
            Đổi tên Giấy nộp thuế (
            <code className="rounded bg-muted px-1.5 py-0.5 text-xs font-medium text-foreground">
              Ngày_GNT_Loại_TiềnTắt
            </code>
            ), Tờ khai eTax/HTKK &amp; Xuất PDF chuẩn A4.
          </>
        }
        actions={
          <>
            <Button onClick={handlePickDir}>
              <FolderOpen /> {records.length > 0 ? "Thêm thư mục" : "Chọn thư mục"}
            </Button>
            <Button variant="outline" onClick={() => fileInputRef.current?.click()}>
              <FileText /> {records.length > 0 ? "Thêm file XML / PDF" : "Chọn file XML / PDF"}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button variant={itaxStatus.ready ? "secondary" : "outline"} disabled={itaxStatus.loading}>
                    {itaxStatus.loading ? (
                      <Loader2 className="animate-spin" />
                    ) : itaxStatus.ready ? (
                      <Check />
                    ) : (
                      <BookOpen />
                    )}
                    {itaxStatus.loading
                      ? "Đang nạp mẫu iTax..."
                      : itaxStatus.ready
                        ? itaxStatus.source === "manual"
                          ? `Mẫu iTax: Thủ công (${itaxStatus.fileCount.toLocaleString("vi-VN")})`
                          : `Mẫu iTax: Hệ thống (${itaxStatus.fileCount.toLocaleString("vi-VN")})`
                        : itaxStatus.error
                          ? "Mẫu iTax: Lỗi nạp"
                          : "Nạp mẫu iTaxViewer"}
                    <ChevronDown className="size-3.5 opacity-70" />
                  </Button>
                }
              />
              <DropdownMenuContent align="end">
                {itaxStatus.error && (
                  <>
                    <div className="max-w-64 px-2 py-1.5 text-xs text-destructive">
                      {itaxStatus.error}
                    </div>
                    <DropdownMenuSeparator />
                  </>
                )}
                <DropdownMenuItem onClick={() => itaxInputRef.current?.click()}>
                  <FolderUp /> Nạp đè từ thư mục iTaxViewer...
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => itaxZipInputRef.current?.click()}>
                  <FileArchive /> Nạp đè từ file .zip...
                </DropdownMenuItem>
                {(itaxStatus.source === "manual" || !itaxStatus.ready) && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={handleResetItax}>
                      <RotateCcw /> Khôi phục mẫu mặc định
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
            <Button
              variant="ghost"
              disabled={!records.length}
              onClick={() => {
                setRecords([])
                setFolderLabel("Chưa chọn thư mục")
                setDirty(false)
                toast.success("Đã làm mới danh sách.")
              }}
            >
              <RotateCcw /> Bắt đầu lại
            </Button>
          </>
        }
      />

      <input
        ref={fileInputRef} type="file" multiple accept=".xml,.pdf" className="hidden"
        onChange={(e) => { if (e.target.files?.length) handleFileList(e.target.files); e.target.value = "" }}
      />
      <input
        ref={itaxInputRef} type="file" multiple className="hidden"
        {...({ webkitdirectory: "" } as React.InputHTMLAttributes<HTMLInputElement>)}
        onChange={handleItaxDir}
      />
      <input
        ref={itaxZipInputRef} type="file" accept=".zip" className="hidden"
        onChange={handleItaxZip}
      />
      <input
        ref={mergeInputRef} type="file" accept=".xlsx,.xlsm" className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ""
          if (!f) return
          try {
            const res = await mergeExcelAndExport(f, records)
            toast.success(`Đã gộp ${res.oldCount} dòng cũ + ${res.newAdded} tờ khai mới (${res.total} bản ghi).`)
          } catch (err) {
            toast.error((err as Error).message)
          }
        }}
      />

      <CaseBar<TaxCaseData>
        toolId="tax-xml"
        activeId={activeCaseId}
        dirty={dirty}
        defaultName={defaultCaseName}
        getData={() => ({ folderLabel, records: serializeRecords(records) })}
        onLoad={(c: ToolCase<TaxCaseData>) => {
          setRecords(hydrateRecords(c.data.records))
          setFolderLabel(c.data.folderLabel || c.name)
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
          setFolderLabel("Chưa chọn thư mục")
          setActiveCaseId(null)
          setDirty(false)
          setSearchParams({}, { replace: true })
        }}
      />

      {/* Stats */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Tổng số hồ sơ" value={records.length} hint={folderLabel} />
        <StatCard
          label="Giấy nộp thuế (GNT)"
          value={stats.gntCount}
          hint={`Thành công: ${formatMoney(stats.gntSum)} đ${stats.gntFailed ? ` | ${stats.gntFailed} lỗi` : ""}${stats.gntUnconfirmed ? ` | ${stats.gntUnconfirmed} chưa XN` : ""}`}
          tone={stats.gntFailed > 0 ? "bad" : "default"}
        />
        <StatCard label="Tờ khai & Thông báo" value={stats.tk} hint={`${stats.tkOnly} Tờ khai | ${stats.tb} Thông báo`} />
        <StatCard
          label="Cần đổi tên / Lỗi"
          value={stats.pending}
          hint={`${stats.err} file lỗi HTML/XML`}
          tone={stats.err > 0 ? "bad" : "default"}
        />
      </div>

      {/* Main Workspace Card */}
      <Card
        className={cn(dragOver && records.length > 0 && "ring-2 ring-primary/50")}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragOver(false)
          if (e.dataTransfer.files.length) handleFileList(e.dataTransfer.files)
        }}
      >
        <CardHeader className="flex flex-col gap-3 border-b pb-4 sm:flex-row sm:items-center sm:justify-between">
          <Tabs value={filter} onValueChange={(v) => setFilter(v as TaxFilter)}>
            <TabsList>
              <TabsTrigger value="ALL">Tất cả <Badge variant="secondary" className="ml-1">{records.length}</Badge></TabsTrigger>
              <TabsTrigger value="GNT">Giấy nộp thuế <Badge variant="secondary" className="ml-1">{stats.gntCount}</Badge></TabsTrigger>
              <TabsTrigger value="TK">Tờ khai <Badge variant="secondary" className="ml-1">{stats.tkOnly}</Badge></TabsTrigger>
              <TabsTrigger value="TB">Thông báo <Badge variant="secondary" className="ml-1">{stats.tb}</Badge></TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="flex flex-wrap items-center gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
              <Checkbox checked={recursive} onCheckedChange={(v) => setRecursive(Boolean(v))} />
              Quét thư mục con
            </label>
            <Input
              placeholder="Tìm tên file, loại thuế, MST..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-64"
            />
          </div>
        </CardHeader>

        {filter === "GNT" && stats.gntCount > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b bg-muted/30 px-4 py-2.5 text-xs">
            <span className="font-medium text-muted-foreground">Trạng thái GNT:</span>
            {([
              { key: "ALL", label: "Tất cả", count: stats.gntCount },
              { key: "THANH_CONG", label: "Thành công", count: stats.gntSuccess },
              { key: "KHONG_THANH_CONG", label: "Không thành công", count: stats.gntFailed },
              { key: "CHUA_XAC_NHAN", label: "Chưa xác nhận", count: stats.gntUnconfirmed },
            ] as const).map((item) => (
              <Button
                key={item.key}
                type="button"
                size="sm"
                variant={gntStatusFilter === item.key ? "default" : "outline"}
                className="h-7 px-2.5 text-xs"
                onClick={() => setGntStatusFilter(item.key)}
              >
                {item.label}
                <Badge
                  variant={gntStatusFilter === item.key ? "secondary" : item.key === "KHONG_THANH_CONG" && item.count > 0 ? "destructive" : "secondary"}
                  className="ml-1.5 px-1.5 py-0 text-[10px]"
                >
                  {item.count}
                </Badge>
              </Button>
            ))}
          </div>
        )}

        <CardContent className="p-0">
          {!records.length ? (
            <div
              onClick={() => fileInputRef.current?.click()}
              className={cn(
                "m-4 flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed p-12 text-center transition-colors hover:bg-muted/50",
                dragOver && "border-primary bg-muted"
              )}
            >
              <UploadCloud className="size-10 text-muted-foreground" />
              <div className="text-base font-semibold tracking-tight">Kéo thả file XML / PDF vào đây hoặc chọn thư mục</div>
              <p className="max-w-lg text-sm text-muted-foreground">
                Chọn thư mục hoặc kéo thả file để xem trước A4 và tải gói .zip đã đổi tên, phân thư mục kèm PDF &amp; Excel tổng hợp.
              </p>
              <Button size="sm" variant="outline" type="button" onClick={(e) => { e.stopPropagation(); handlePickDir() }}>
                Mở thư mục ngay
              </Button>
            </div>
          ) : (
            <>
              <TaxTable
                records={filtered}
                allChecked={allChecked}
                onToggleAll={(checked) => {
                  const visibleIds = new Set(filtered.filter((r) => r.category !== "ERR").map((r) => r.id))
                  updateRecords((prev) => prev.map((r) => (visibleIds.has(r.id) ? { ...r, checked } : r)))
                }}
                onToggleRow={(id, checked) =>
                  updateRecords((prev) => prev.map((r) => (r.id === id ? { ...r, checked } : r)))
                }
                onChangeName={(id, val) =>
                  updateRecords((prev) =>
                    prev.map((r) => {
                      if (r.id !== id) return r
                      const nextName = val.trim() || r.oldName
                      const status = r.oldName === nextName ? "DA_CHUAN" : "DOI_TEN"
                      return { ...r, newName: nextName, status, checked: status === "DOI_TEN" }
                    })
                  )
                }
                onPreview={(rec) => setPreviewRec(rec)}
                onRemove={(id) => {
                  const target = records.find((r) => r.id === id)
                  updateRecords((prev) => {
                    const next = prev.filter((r) => r.id !== id)
                    resolveCollisions(next)
                    return next
                  })
                  if (target) toast.success(`Đã xóa '${target.oldName}' khỏi hồ sơ.`)
                }}
              />

              <div className="flex flex-wrap items-center justify-between gap-3 border-t p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Button disabled={!checkedCount || busyBatch !== null} onClick={handleDownloadRenamed}>
                    {busyBatch ? <Loader2 className="animate-spin" /> : <Download />}
                    {busyBatch ?? `Tải về file đã đổi tên + PDF (${checkedCount})`}
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={busyBatch !== null || (stats.gtgtCount === 0 && stats.gntCount === 0)}
                        >
                          <FileSpreadsheet /> Tải Excel tổng hợp
                          <ChevronDown className="size-3.5 opacity-70" />
                        </Button>
                      }
                    />
                    <DropdownMenuContent align="start">
                      <DropdownMenuItem disabled={stats.gtgtCount === 0} onClick={handleDownloadTongHopExcel}>
                        <FileSpreadsheet /> Tổng hợp Tờ khai 01/GTGT (.xlsm)
                        <Badge variant="secondary" className="ml-auto">{stats.gtgtCount}</Badge>
                      </DropdownMenuItem>
                      <DropdownMenuItem disabled={stats.gntCount === 0} onClick={handleDownloadGntExcel}>
                        <FileSpreadsheet /> Tổng hợp Giấy nộp thuế (.xlsx)
                        <Badge variant="secondary" className="ml-auto">{stats.gntCount}</Badge>
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <Button variant="outline" size="sm" onClick={() => mergeInputRef.current?.click()}>
                    Cập nhật từ Excel cũ (.xlsm/.xlsx)
                  </Button>
                  <Button variant="outline" size="sm" onClick={handleExportCsv}>
                    Xuất CSV
                  </Button>
                  <Button variant="outline" size="sm" onClick={handleExportBat}>
                    Tải .bat
                  </Button>
                </div>
                <span className="text-xs text-muted-foreground">Dữ liệu xử lý hoàn toàn offline trên trình duyệt.</span>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <PreviewDialog record={previewRec} onClose={() => setPreviewRec(null)} />
    </div>
  )
}
