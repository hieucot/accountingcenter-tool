import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useSearchParams } from "react-router-dom"
import { Eye, KeyRound } from "lucide-react"
import { toast } from "sonner"

import { CaseBar } from "@/components/shared/case-bar"
import { PageHeader } from "@/components/layout/page-header"
import { StatCard } from "@/components/shared/stat-card"
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { getCase, type ToolCase } from "@/lib/case-storage"
import { exportInvoicesToExcel } from "./engine/excel-export"
import {
  calculateVAT,
  cleanAddress,
  cleanPersonName,
  formatVND,
  getTodayFormatted,
  standardizeContractDesc,
} from "./engine/formatters"
import { extractDossierFromImage } from "./engine/gemini-ocr"
import { optimizeImageForOcr } from "./engine/image-optimizer"
import type { CandidateParty, InvoiceItem, InvoiceLineItem, VpccCaseData } from "./engine/types"
import { DossierForm } from "./ui/dossier-form"
import { EditDossierDialog } from "./ui/edit-dossier-dialog"
import { ExcelPreviewDialog } from "./ui/excel-preview-dialog"
import { GEMINI_KEY_STORAGE, GeminiKeyDialog } from "./ui/gemini-key-dialog"
import { ImageUploader, type ApplyFieldTarget } from "./ui/image-uploader"
import { InvoiceQueueTable } from "./ui/invoice-queue-table"

function calcPreVat(item: InvoiceItem): number {
  if (item.lineItems && item.lineItems.length > 0) {
    return item.lineItems.reduce(
      (s, l) => s + (l.amount ?? (l.quantity ?? 1) * (l.unitPrice ?? 0)),
      0
    )
  }
  return (item.notaryFee || 0) + (item.serviceFee || 0) * (item.serviceFeeQty ?? 1)
}

export default function VpccInvoiceTool() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [items, setItems] = useState<InvoiceItem[]>([])
  const [activeCaseId, setActiveCaseId] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)

  // Form states
  const [name, setName] = useState("")
  const [cccd, setCccd] = useState("")
  const [address, setAddress] = useState("")
  const [contractTypeDesc, setContractTypeDesc] = useState("")
  const [isCompany, setIsCompany] = useState(false)
  const [companyName, setCompanyName] = useState("")
  const [companyTaxCode, setCompanyTaxCode] = useState("")
  const [companyAddress, setCompanyAddress] = useState("")
  const [notaryFee, setNotaryFee] = useState(500000)
  const [serviceFee, setServiceFee] = useState(200000)
  const [serviceFeeQty, setServiceFeeQty] = useState(1)
  const [vatRate, setVatRate] = useState(8)
  const [lineItems, setLineItems] = useState<InvoiceLineItem[]>([])

  // Gemini API Key
  const [geminiApiKey, setGeminiApiKey] = useState<string>(() => {
    try {
      return localStorage.getItem(GEMINI_KEY_STORAGE) || ""
    } catch {
      return ""
    }
  })

  // Image & OCR state
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [rawBase64, setRawBase64] = useState<string | null>(null)
  const [imageMime, setImageMime] = useState("image/jpeg")
  const [isProcessing, setIsProcessing] = useState(false)
  const [statusMessage, setStatusMessage] = useState("")
  const [hasExtractedData, setHasExtractedData] = useState(false)
  const [candidateParties, setCandidateParties] = useState<CandidateParty[]>([])
  const ocrAbortRef = useRef<AbortController | null>(null)
  const lastPasteRef = useRef(0)

  // Dialogs
  const [keyDialogOpen, setKeyDialogOpen] = useState(false)
  const [editItem, setEditItem] = useState<InvoiceItem | null>(null)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewItems, setPreviewItems] = useState<InvoiceItem[]>([])

  // Load Case from URL (?case=...)
  const urlCaseId = searchParams.get("case")
  const activeCaseIdRef = useRef<string | null>(null)

  useEffect(() => {
    if (!urlCaseId || urlCaseId === activeCaseIdRef.current) return
    let cancelled = false
    getCase<VpccCaseData>(urlCaseId).then((c) => {
      if (cancelled) return
      if (c && c.toolId === "vpcc-invoice") {
        setItems(c.data.items ?? [])
        activeCaseIdRef.current = c.id
        setActiveCaseId(c.id)
        setDirty(false)
      }
    })
    return () => {
      cancelled = true
    }
  }, [urlCaseId])

  const resetDossierForm = useCallback(() => {
    setName("")
    setCccd("")
    setAddress("")
    setCompanyName("")
    setCompanyTaxCode("")
    setCompanyAddress("")
    setContractTypeDesc("")
    setServiceFeeQty(1)
    setLineItems([])
    setImagePreview(null)
    setRawBase64(null)
    setHasExtractedData(false)
    setCandidateParties([])
  }, [])

  const updateItems = (updater: (prev: InvoiceItem[]) => InvoiceItem[]) => {
    setItems(updater)
    setDirty(true)
  }

  function handleSaveGeminiKey(key: string) {
    setGeminiApiKey(key)
    try {
      if (key) localStorage.setItem(GEMINI_KEY_STORAGE, key)
      else localStorage.removeItem(GEMINI_KEY_STORAGE)
      toast.success(key ? "Đã lưu Gemini API Key." : "Đã xóa Gemini API Key.")
    } catch {
      toast.error("Không thể lưu API Key vào trình duyệt.")
    }
  }

  const runOcrExtraction = useCallback(
    async (base64Data: string, mime: string, customBuyerHint?: string) => {
      if (!geminiApiKey.trim()) {
        toast.error("Vui lòng nhập Gemini API Key trước khi bóc tách hồ sơ.")
        setKeyDialogOpen(true)
        return
      }

      if (ocrAbortRef.current) ocrAbortRef.current.abort()
      const controller = new AbortController()
      ocrAbortRef.current = controller

      const effectiveHint =
        customBuyerHint !== undefined
          ? customBuyerHint.trim()
          : isCompany
            ? companyName.trim()
            : name.trim()

      const startMs = Date.now()
      const updateStatus = () => {
        const sec = ((Date.now() - startMs) / 1000).toFixed(1)
        setStatusMessage(
          effectiveHint
            ? `Đang tìm CCCD & địa chỉ của "${effectiveHint}" (${sec}s)...`
            : `AI đang phân tích hợp đồng / CCCD (${sec}s)...`
        )
      }
      setIsProcessing(true)
      updateStatus()
      const timer = setInterval(updateStatus, 250)

      try {
        const ext = await extractDossierFromImage({
          apiKey: geminiApiKey,
          base64: base64Data,
          mimeType: mime,
          buyerNameHint: effectiveHint || undefined,
          signal: controller.signal,
        })

        const extractedName = (ext.name || "").trim()
        const extractedCode = (ext.cccd || "").trim()
        const extractedAddr = (ext.address || "").trim()
        const extractedCoName = (ext.companyName || "").trim()
        const extractedCoTax = (ext.companyTaxCode || "").trim()
        const extractedCoAddr = (ext.companyAddress || "").trim()
        const extractedBuyerPerson = (ext.buyerPersonName || "").trim()

        const upperName = extractedName.toUpperCase()
        const looksLikeCompany =
          Boolean(ext.isCompany) ||
          Boolean(extractedCoName) ||
          upperName.includes("CÔNG TY") ||
          upperName.includes("TNHH") ||
          upperName.includes("CỔ PHẦN") ||
          upperName.includes("DOANH NGHIỆP") ||
          upperName.includes("CHI NHÁNH")

        const shouldBeCompany = isCompany || (looksLikeCompany && !name.trim())

        if (shouldBeCompany) {
          setIsCompany(true)
          const finalCName = extractedCoName || (looksLikeCompany ? extractedName : "") || companyName
          const finalCTax = extractedCoTax || (looksLikeCompany ? extractedCode : "") || companyTaxCode
          const finalCAddr = extractedCoAddr || (looksLikeCompany ? extractedAddr : "") || companyAddress
          const finalBPerson = extractedBuyerPerson || (!looksLikeCompany ? extractedName : "") || name

          if (finalCName) setCompanyName(finalCName.toUpperCase())
          if (finalCTax) setCompanyTaxCode(finalCTax)
          if (finalCAddr) setCompanyAddress(cleanAddress(finalCAddr))
          if (finalBPerson) setName(cleanPersonName(finalBPerson))
          if (!looksLikeCompany && extractedCode) setCccd(extractedCode)
          if (!looksLikeCompany && extractedAddr) setAddress(cleanAddress(extractedAddr))
        } else {
          setIsCompany(false)
          if (extractedName) setName(cleanPersonName(extractedName))
          if (extractedCode) setCccd(extractedCode)
          if (extractedAddr) setAddress(cleanAddress(extractedAddr))
        }

        if (ext.contract_type_desc) {
          setContractTypeDesc(standardizeContractDesc(ext.contract_type_desc))
        }

        if (ext.lineItems && ext.lineItems.length > 0) {
          setLineItems(
            ext.lineItems.map((l, idx) => ({
              id: `line-${idx}-${Date.now()}`,
              description: l.description || "Dịch vụ công chứng",
              unit: l.unit || "Bộ",
              quantity: Number(l.quantity) || 1,
              unitPrice: Number(l.unitPrice) || Number(l.amount) || 0,
              amount: Number(l.amount) || (Number(l.quantity) || 1) * (Number(l.unitPrice) || 0),
              isServiceFee: Boolean(l.isServiceFee),
            }))
          )
        } else {
          setLineItems([])
        }

        setCandidateParties(ext.candidateParties ?? [])
        setHasExtractedData(true)

        const sec = ((Date.now() - startMs) / 1000).toFixed(1)
        toast.success(
          effectiveHint
            ? `Đã tìm thấy thông tin của "${effectiveHint}" (${sec}s)`
            : `Đã bóc tách hồ sơ thành công (${sec}s)`
        )
      } catch (err) {
        if ((err as Error).name === "AbortError") return
        toast.error(err instanceof Error ? err.message : "Lỗi bóc tách AI. Vui lòng nhập thủ công.")
      } finally {
        clearInterval(timer)
        if (ocrAbortRef.current === controller) {
          setIsProcessing(false)
          setStatusMessage("")
        }
      }
    },
    [geminiApiKey, isCompany, companyName, companyTaxCode, companyAddress, name]
  )

  const handleImageSelected = useCallback(
    async (source: File | Blob) => {
      if (!geminiApiKey.trim()) {
        toast.error("Vui lòng cấu hình Gemini API Key trước khi bóc tách.")
        setKeyDialogOpen(true)
        return
      }

      setIsProcessing(true)
      setStatusMessage("Đang nén & tối ưu ảnh...")
      try {
        const optimized = await optimizeImageForOcr(source, 1200, 0.82)
        setImagePreview(optimized.dataUrl)
        setRawBase64(optimized.base64)
        setImageMime(optimized.mimeType)
        await runOcrExtraction(optimized.base64, optimized.mimeType)
      } catch (err) {
        setIsProcessing(false)
        setStatusMessage("")
        toast.error(err instanceof Error ? err.message : "Không thể xử lý hình ảnh.")
      }
    },
    [geminiApiKey, runOcrExtraction]
  )

  // Global Ctrl+V / Cmd+V paste listener
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const active = document.activeElement
      if (
        active?.tagName === "INPUT" ||
        active?.tagName === "TEXTAREA" ||
        active?.getAttribute("contenteditable") === "true"
      ) {
        return
      }
      const clipItems = e.clipboardData?.items
      if (!clipItems) return
      const now = Date.now()
      if (now - lastPasteRef.current < 600) return

      for (const item of clipItems) {
        if (item.type.includes("image")) {
          e.preventDefault()
          const blob = item.getAsFile()
          if (blob) {
            lastPasteRef.current = now
            toast.info("Đã nhận ảnh từ Clipboard")
            handleImageSelected(blob)
          }
          break
        }
      }
    }
    window.addEventListener("paste", onPaste)
    return () => window.removeEventListener("paste", onPaste)
  }, [handleImageSelected])

  function handleApplyTextToField(field: ApplyFieldTarget, text: string) {
    const trimmed = text.trim()
    if (field === "name") {
      if (isCompany) {
        if (!companyName) setCompanyName(trimmed.toUpperCase())
        else setName(trimmed.toUpperCase())
      } else {
        setName(trimmed.toUpperCase())
      }
    } else if (field === "cccd") {
      if (isCompany) {
        setCompanyTaxCode(trimmed)
      } else {
        const digits = trimmed.replace(/\D/g, "")
        setCccd(digits || trimmed)
      }
    } else if (field === "address") {
      if (isCompany) setCompanyAddress(trimmed)
      else setAddress(trimmed)
    } else if (field === "contractTypeDesc") {
      setContractTypeDesc(trimmed)
    }
    setHasExtractedData(true)
  }

  function handleAddDossier() {
    const activeCompanyName = companyName.trim().toUpperCase()
    const activePersonName = name.trim().toUpperCase()
    const finalCompanyName = isCompany ? activeCompanyName || activePersonName : ""
    const finalDisplayName = isCompany ? finalCompanyName : activePersonName
    const activeCode = isCompany ? companyTaxCode.trim() || cccd.trim() : cccd.trim()
    const activeAddress = isCompany ? companyAddress.trim() || address.trim() : address.trim()

    if (isCompany) {
      if (!finalCompanyName) return toast.error("Vui lòng nhập Tên Công ty / Tổ chức.")
      if (!activeCode) return toast.error("Vui lòng nhập Mã số thuế công ty.")
      if (!activeAddress) return toast.error("Vui lòng nhập Địa chỉ trụ sở công ty.")
    } else {
      if (!activePersonName) return toast.error("Vui lòng nhập họ tên người mua hàng.")
      if (!activeCode) return toast.error("Vui lòng nhập số CCCD.")
      if (!activeAddress) return toast.error("Vui lòng nhập địa chỉ thường trú.")
    }
    if (!contractTypeDesc.trim()) {
      return toast.error("Vui lòng nhập nội dung hàng hóa / dịch vụ công chứng.")
    }

    const newItem: InvoiceItem = {
      id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      stt: items.length + 1,
      date: getTodayFormatted(),
      name: finalDisplayName,
      cccd: activeCode,
      address: activeAddress,
      contractTypeDesc: standardizeContractDesc(contractTypeDesc.trim()),
      notaryFee: Number(notaryFee) || 0,
      serviceFee: Number(serviceFee) || 0,
      serviceFeeQty: Number(serviceFeeQty) || 1,
      vatRate: Number(vatRate) || 0,
      createdAt: Date.now(),
      isCompany,
      companyName: isCompany ? finalCompanyName : undefined,
      companyTaxCode: isCompany ? activeCode : undefined,
      companyAddress: isCompany ? activeAddress : undefined,
      buyerPersonName: isCompany ? activePersonName || undefined : undefined,
      lineItems: lineItems.length > 0 ? lineItems : undefined,
    }

    updateItems((prev) => [newItem, ...prev])
    toast.success(`Đã thêm "${finalDisplayName}" vào hàng đợi.`)

    // Reset form for next dossier
    resetDossierForm()
  }

  function handleExportExcel(targetItems?: InvoiceItem[]) {
    const target = targetItems && targetItems.length > 0 ? targetItems : items
    try {
      exportInvoicesToExcel(target)
      toast.success(`Đã xuất ${target.length} hồ sơ ra file Excel MISA meInvoice!`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Lỗi xuất file Excel.")
    }
  }

  const stats = useMemo(() => {
    let excelRows = 0
    let preVat = 0
    let vat = 0
    for (const it of items) {
      excelRows += it.lineItems && it.lineItems.length > 0 ? it.lineItems.length : 2
      const p = calcPreVat(it)
      preVat += p
      vat += calculateVAT(p, it.vatRate ?? 8)
    }
    return { count: items.length, excelRows, preVat, grandTotal: preVat + vat }
  }, [items])

  const defaultCaseName = useMemo(() => {
    const today = getTodayFormatted()
    if (!items.length) return `Hồ sơ VPCC - ${today}`
    return `VPCC ${items.length} hóa đơn - ${today}`
  }, [items.length])

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="VPCC Invoice OCR"
        description="Nhận dạng hợp đồng công chứng / CCCD bằng Gemini AI, chỉnh sửa hồ sơ và xuất Excel chuẩn MISA meInvoice."
        actions={
          <>
            <Button variant="outline" onClick={() => setKeyDialogOpen(true)}>
              <KeyRound data-icon="inline-start" />
              Gemini Key
              <Badge variant={geminiApiKey ? "secondary" : "destructive"} className="ml-1">
                {geminiApiKey ? "Đã lưu" : "Chưa có"}
              </Badge>
            </Button>
            <Button
              variant="outline"
              disabled={!items.length}
              onClick={() => {
                setPreviewItems(items)
                setPreviewOpen(true)
              }}
            >
              <Eye data-icon="inline-start" />
              Xem trước MISA ({items.length})
            </Button>
          </>
        }
      />

      <CaseBar<VpccCaseData>
        toolId="vpcc-invoice"
        activeId={activeCaseId}
        dirty={dirty}
        defaultName={defaultCaseName}
        getData={() => ({ items })}
        onLoad={(c: ToolCase<VpccCaseData>) => {
          setItems(c.data.items ?? [])
          activeCaseIdRef.current = c.id
          setActiveCaseId(c.id)
          setDirty(false)
          setSearchParams({ case: c.id }, { replace: true })
          toast.success(`Đã mở Case "${c.name}"`)
        }}
        onSaved={(c) => {
          activeCaseIdRef.current = c.id
          setActiveCaseId(c.id)
          setDirty(false)
          setSearchParams({ case: c.id }, { replace: true })
        }}
        onNew={() => {
          activeCaseIdRef.current = null
          setItems([])
          setActiveCaseId(null)
          setDirty(false)
          resetDossierForm()
          setSearchParams({}, { replace: true })
          toast.info("Đã tạo phiên làm việc mới.")
        }}
      />

      {!geminiApiKey.trim() && (
        <Alert>
          <KeyRound />
          <AlertTitle>Chưa cấu hình Gemini API Key</AlertTitle>
          <AlertDescription>
            Bạn vẫn có thể nhập hồ sơ thủ công và xuất Excel, hoặc nhập Gemini API Key cá nhân để bật nhận dạng ảnh tự động.
          </AlertDescription>
          <AlertAction>
            <Button size="sm" onClick={() => setKeyDialogOpen(true)}>
              Nhập Gemini Key
            </Button>
          </AlertAction>
        </Alert>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Hồ sơ trong hàng đợi" value={stats.count} />
        <StatCard label="Dòng Excel MISA" value={stats.excelRows} />
        <StatCard label="Tổng chưa VAT" value={formatVND(stats.preVat)} />
        <StatCard label="Tổng gồm VAT" value={formatVND(stats.grandTotal)} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,4fr)_minmax(0,6fr)]">
        <ImageUploader
          imagePreview={imagePreview}
          rawBase64={rawBase64}
          imageMime={imageMime}
          geminiApiKey={geminiApiKey}
          isProcessing={isProcessing}
          statusMessage={statusMessage}
          onImageSelected={handleImageSelected}
          onClearImage={() => {
            setImagePreview(null)
            setRawBase64(null)
            setHasExtractedData(false)
            setCandidateParties([])
          }}
          onExtractTrigger={() => {
            if (rawBase64) runOcrExtraction(rawBase64, imageMime)
          }}
          onApplyToField={handleApplyTextToField}
          onRequireKey={() => setKeyDialogOpen(true)}
        />

        <DossierForm
          name={name}
          setName={setName}
          cccd={cccd}
          setCccd={setCccd}
          address={address}
          setAddress={setAddress}
          contractTypeDesc={contractTypeDesc}
          setContractTypeDesc={setContractTypeDesc}
          notaryFee={notaryFee}
          setNotaryFee={setNotaryFee}
          serviceFee={serviceFee}
          setServiceFee={setServiceFee}
          serviceFeeQty={serviceFeeQty}
          setServiceFeeQty={setServiceFeeQty}
          vatRate={vatRate}
          setVatRate={setVatRate}
          lineItems={lineItems}
          setLineItems={setLineItems}
          isCompany={isCompany}
          setIsCompany={setIsCompany}
          companyName={companyName}
          setCompanyName={setCompanyName}
          companyTaxCode={companyTaxCode}
          setCompanyTaxCode={setCompanyTaxCode}
          companyAddress={companyAddress}
          setCompanyAddress={setCompanyAddress}
          hasExtractedData={hasExtractedData}
          hasImage={Boolean(rawBase64)}
          isProcessing={isProcessing}
          candidateParties={candidateParties}
          onSelectCandidate={(p) => {
            setIsCompany(false)
            const cleanName = cleanPersonName(p.name)
            const cleanAddr = cleanAddress(p.address || "")
            setName(cleanName)
            if (p.cccd) setCccd(p.cccd.trim())
            if (cleanAddr) setAddress(cleanAddr)
            toast.info(`Đã chọn người xuất hóa đơn: ${cleanName}`)
          }}
          onReExtractByName={(targetName) => {
            if (rawBase64) runOcrExtraction(rawBase64, imageMime, targetName)
          }}
          onAddDossier={handleAddDossier}
        />
      </div>

      <InvoiceQueueTable
        items={items}
        onEdit={(item) => setEditItem(item)}
        onDelete={(id) => {
          updateItems((prev) => prev.filter((it) => it.id !== id).map((it, idx) => ({ ...it, stt: idx + 1 })))
          toast.info("Đã xóa hồ sơ khỏi hàng đợi.")
        }}
        onDeleteMultiple={(ids) => {
          updateItems((prev) => prev.filter((it) => !ids.includes(it.id)).map((it, idx) => ({ ...it, stt: idx + 1 })))
          toast.info(`Đã xóa ${ids.length} hồ sơ đã chọn.`)
        }}
        onDuplicate={(item) => {
          const clone: InvoiceItem = {
            ...item,
            id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
            stt: items.length + 1,
            createdAt: Date.now(),
          }
          updateItems((prev) => [clone, ...prev])
          toast.success("Đã nhân bản hồ sơ.")
        }}
        onClearAll={() => {
          updateItems(() => [])
          toast.info("Đã xóa toàn bộ hàng đợi.")
        }}
        onExportExcel={handleExportExcel}
        onOpenPreview={(target) => {
          setPreviewItems(target && target.length > 0 ? target : items)
          setPreviewOpen(true)
        }}
      />

      <GeminiKeyDialog
        open={keyDialogOpen}
        onOpenChange={setKeyDialogOpen}
        apiKey={geminiApiKey}
        onSaveKey={handleSaveGeminiKey}
      />

      <EditDossierDialog
        open={editItem !== null}
        item={editItem}
        onOpenChange={(o) => !o && setEditItem(null)}
        onSave={(updated) => {
          updateItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)))
          setEditItem(null)
          toast.success("Đã cập nhật hồ sơ.")
        }}
      />

      <ExcelPreviewDialog
        open={previewOpen}
        items={previewItems}
        onOpenChange={setPreviewOpen}
        onExport={handleExportExcel}
      />
    </div>
  )
}
