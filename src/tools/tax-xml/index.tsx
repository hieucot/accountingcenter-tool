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
import { exportTongHopFromRecords, mergeExcelAndExport } from "./engine/export-tong-hop"
import {
  ensureItaxInitialized,
  getItaxStatus,
  loadManualItaxFromFiles,
  loadManualItaxFromZip,
  resetItaxToBuiltin,
  subscribeItaxStatus,
  type ItaxStatus,
} from "./engine/itax-xslt"
import {
  analyzeXmlFile,
  attachCompanionPdfs,
  hasPendingRename,
  renameHandle,
  resolveCollisions,
  scanDirectory,
} from "./engine/parser"
import { generateTextPdfBlob } from "./engine/pdf-export"
import type { CompanionPdf, GntMeta, SerializedTaxRecord, TaxCaseData, TaxFilter, TaxRecord } from "./engine/types"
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
  const [hasDirHandle, setHasDirHandle] = useState(false)
  const [filter, setFilter] = useState<TaxFilter>("ALL")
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
        setHasDirHandle(false)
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
      const dirHandle = await picker({ mode: "readwrite" })
      const { xmls, pdfs } = await scanDirectory(dirHandle, "", recursive)
      const analyzed: TaxRecord[] = []
      for (const item of xmls) {
        analyzed.push(await analyzeXmlFile(item.file, item.handle, item.parentDirHandle, item.relPath))
      }
      await attachCompanionPdfs(analyzed, pdfs)
      resolveCollisions(analyzed)
      setRecords(analyzed)
      setFolderLabel(`Thư mục: ${dirHandle.name}`)
      setHasDirHandle(true)
      setDirty(true)
      const totalPdf = analyzed.reduce((s, r) => s + (r.companionPdfs?.length || 0), 0)
      const tbCount = analyzed.filter((r) => r.category === "TB").length
      toast.success(
        `Đã quét ${analyzed.length} hồ sơ${tbCount ? ` (gồm ${tbCount} Thông báo)` : ""}${totalPdf ? ` và ${totalPdf} PDF đi kèm` : ""} từ "${dirHandle.name}".`
      )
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
    await attachCompanionPdfs(analyzed, pdfItems)
    resolveCollisions(analyzed)
    setRecords(analyzed)
    setFolderLabel("Chế độ file rời")
    setHasDirHandle(false)
    setDirty(true)
    const tbCount = analyzed.filter((r) => r.category === "TB").length
    const totalPdf = analyzed.reduce((s, r) => s + (r.companionPdfs?.length || 0), 0)
    if (!analyzed.length && pdfItems.length) {
      toast.warning("Không nhận diện được Thông báo CQT trong các file PDF đã chọn (có thể là PDF scan ảnh không có lớp chữ).")
    } else {
      toast.success(
        `Đã tải ${analyzed.length} hồ sơ${tbCount ? ` (gồm ${tbCount} Thông báo)` : ""}${totalPdf ? ` và ${totalPdf} PDF đi kèm` : ""}.`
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

  async function handleExecuteRename() {
    const targets = records.filter((r) => r.checked && hasPendingRename(r) && r.handle)
    if (!targets.length) return
    let success = 0, pdfSuccess = 0, failed = 0
    const next = [...records]
    for (const rec of targets) {
      try {
        if (rec.oldName !== rec.newName && rec.handle && rec.parentDirHandle) {
          rec.handle = await renameHandle(rec.handle, rec.parentDirHandle, rec.oldName, rec.newName)
          rec.oldName = rec.newName
          success++
        }
        const newStem = getStem(rec.newName)
        if (rec.companionPdfs?.length) {
          for (let i = 0; i < rec.companionPdfs.length; i++) {
            const pdf = rec.companionPdfs[i]
            if (!pdf.handle || !pdf.parentDirHandle) continue
            const newPdfName = i === 0 ? `${newStem}.pdf` : `${newStem}_${i + 1}.pdf`
            if (pdf.file.name !== newPdfName) {
              pdf.handle = await renameHandle(pdf.handle, pdf.parentDirHandle, pdf.file.name, newPdfName)
              pdf.file = await pdf.handle.getFile()
              pdfSuccess++
            }
          }
        }
        rec.status = "DA_DOI"
        rec.checked = false
      } catch (err) {
        failed++
        rec.note = "Lỗi: " + (err as Error).message
      }
    }
    setRecords(next)
    setDirty(true)
    toast.success(`Hoàn tất: Đã đổi tên ${success} XML + ${pdfSuccess} PDF${failed ? `, lỗi ${failed} file` : ""}.`)
  }

  async function handleDownloadRenamed() {
    const targets = records.filter((r) => r.checked && r.category !== "ERR")
    if (!targets.length) return
    const filesToExport: { name: string; content: File | string }[] = []
    for (const rec of targets) {
      filesToExport.push({ name: rec.newName, content: rec.file || rec.rawXml })
      const newStem = getStem(rec.newName)
      ;(rec.companionPdfs || []).forEach((pdf, i) => {
        filesToExport.push({ name: i === 0 ? `${newStem}.pdf` : `${newStem}_${i + 1}.pdf`, content: pdf.file })
      })
    }
    if (filesToExport.length === 1) {
      const f = filesToExport[0]
      downloadBlob(typeof f.content === "string" ? new Blob([f.content], { type: "text/xml" }) : f.content, f.name)
      toast.success(`Đã tải về: ${f.name}`)
      return
    }
    const zip = new JSZip()
    for (const item of filesToExport) zip.file(item.name, item.content)
    const blob = await zip.generateAsync({ type: "blob" })
    downloadBlob(blob, `Ho_So_Thue_Da_Doi_Ten_${new Date().toISOString().slice(0, 10)}.zip`)
    toast.success(`Đã đóng gói & tải về ${filesToExport.length} file (.zip).`)
  }

  async function handleBatchPdf() {
    const targets = records.filter((r) => r.checked && r.category !== "ERR" && !r.isPdfOnly)
    if (!targets.length) return
    const zip = !hasDirHandle ? new JSZip() : null
    let created = 0, skipped = 0, failed = 0
    for (let i = 0; i < targets.length; i++) {
      const rec = targets[i]
      setBusyBatch(`Đang xuất PDF (${i + 1}/${targets.length})`)
      const pdfName = `${getStem(rec.newName)}.pdf`
      if (hasDirHandle && rec.parentDirHandle) {
        try {
          await rec.parentDirHandle.getFileHandle(pdfName, { create: false })
          skipped++
          continue
        } catch {
          // not found -> create
        }
      }
      try {
        const pdfBlob = await generateTextPdfBlob(rec)
        if (hasDirHandle && rec.parentDirHandle) {
          const fh = await rec.parentDirHandle.getFileHandle(pdfName, { create: true })
          const writable = await fh.createWritable()
          await writable.write(pdfBlob)
          await writable.close()
        } else if (zip) {
          zip.file(pdfName, pdfBlob)
        }
        created++
      } catch {
        failed++
      }
    }
    if (!hasDirHandle && zip && created > 0) {
      const zipBlob = await zip.generateAsync({ type: "blob" })
      downloadBlob(zipBlob, `Ho_So_Thue_PDF_${new Date().toISOString().slice(0, 10)}.zip`)
    }
    setBusyBatch(null)
    toast.success(
      `Xuất PDF hàng loạt: ${created} file (${hasDirHandle ? "đã lưu vào thư mục" : "đã đóng gói .zip"})${skipped ? `, bỏ qua ${skipped}` : ""}${failed ? `, lỗi ${failed}` : ""}.`
    )
  }

  function handleExportCsv() {
    const lines = [["Loai", "DuongDanCu", "TenCu", "TenMoi", "PdfDiKem", "ThongTin", "TrangThai"].join(",")]
    for (const r of records) {
      const pdfNames = (r.companionPdfs || []).map((p) => p.file.name).join("; ")
      lines.push(
        [r.category, r.relPath, r.oldName, r.newName, pdfNames, r.summary, r.status]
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
    const gntSum = gnt.reduce((s, r) => s + ((r.meta as Partial<GntMeta>).tongTien || 0), 0)
    const tkOnly = records.filter((r) => r.category === "TK").length
    const tb = records.filter((r) => r.category === "TB").length
    const pending = records.filter((r) => hasPendingRename(r)).length
    const err = records.filter((r) => r.category === "ERR").length
    const gtgtCount = records.filter((r) => r.category === "TK" && r.meta?.formCode === "01-GTGT" && r.meta?.gtgt).length
    return { gntCount: gnt.length, gntSum, tkOnly, tb, tk: tkOnly + tb, pending, err, gtgtCount }
  }, [records])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return records.filter((r) => {
      if (filter === "GNT" && r.category !== "GNT") return false
      if (filter === "TK" && r.category !== "TK") return false
      if (filter === "TB" && r.category !== "TB") return false
      if (!q) return true
      return `${r.oldName} ${r.newName} ${r.summary} ${r.meta?.mst || ""}`.toLowerCase().includes(q)
    })
  }, [records, filter, search])

  const checkedCount = records.filter((r) => r.checked).length
  const directRenameCount = records.filter((r) => r.checked && hasPendingRename(r) && r.handle).length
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
              <FolderOpen /> Chọn thư mục (Đổi tên trực tiếp)
            </Button>
            <Button variant="outline" onClick={() => fileInputRef.current?.click()}>
              <FileText /> Chọn file XML / PDF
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
                setHasDirHandle(false)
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
          setHasDirHandle(false)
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
          setHasDirHandle(false)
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
          hint={`Tổng tiền: ${formatMoney(stats.gntSum)} đ`}
        />
        <StatCard label="Tờ khai & Thông báo" value={stats.tk} hint={`${stats.tkOnly} Tờ khai • ${stats.tb} Thông báo`} />
        <StatCard
          label="Cần đổi tên / Lỗi"
          value={stats.pending}
          hint={`${stats.err} file lỗi HTML/XML`}
          tone={stats.err > 0 ? "bad" : "default"}
        />
      </div>

      {/* Main Workspace Card */}
      <Card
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
                Dùng <strong className="font-medium text-foreground">Chọn thư mục</strong> (Chrome / Edge) để đổi tên trực tiếp trên ổ cứng, hoặc kéo thả file để xem trước, xuất PDF và tải script đổi tên.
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
                onToggleAll={(checked) =>
                  updateRecords((prev) => prev.map((r) => (r.category === "ERR" ? r : { ...r, checked })))
                }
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
              />

              <div className="flex flex-wrap items-center justify-between gap-3 border-t p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Button disabled={!directRenameCount} onClick={handleExecuteRename}>
                    Đổi tên trực tiếp ({directRenameCount})
                  </Button>
                  <Button variant="outline" disabled={!checkedCount} onClick={handleDownloadRenamed}>
                    <Download /> Tải về file đã đổi tên ({checkedCount})
                  </Button>
                  <Button variant="secondary" size="sm" disabled={!checkedCount || busyBatch !== null} onClick={handleBatchPdf}>
                    {busyBatch ? <Loader2 className="animate-spin" /> : null}
                    {busyBatch ?? `Xuất PDF hàng loạt (${checkedCount})`}
                  </Button>
                  <Button
                    variant="outline" size="sm" disabled={!stats.gtgtCount}
                    onClick={async () => {
                      try {
                        const res = await exportTongHopFromRecords(records)
                        toast.success(`Đã xuất ${res.outName} (${res.count} bản ghi, năm ${res.defaultYear}).`)
                      } catch (err) {
                        toast.error((err as Error).message)
                      }
                    }}
                  >
                    <FileSpreadsheet /> Xuất Tổng hợp tờ khai (.xlsm)
                  </Button>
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
