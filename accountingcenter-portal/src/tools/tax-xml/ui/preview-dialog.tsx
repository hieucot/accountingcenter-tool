import { useEffect, useState } from "react"
import { Download, Loader2, Printer } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { renderRecordA4HtmlAsync } from "../engine/itax-xslt"
import { generateTextPdfBlob } from "../engine/pdf-export"
import type { TaxRecord } from "../engine/types"
import { downloadBlob, getStem } from "../engine/utils"

const A4_STYLES = `
  .a4-sheet-host { font-family: "Times New Roman", Times, serif; color: #000; background: #fff; padding: 14mm 15mm; border-radius: 6px; box-shadow: 0 4px 20px rgba(0,0,0,.15); font-size: 12px; line-height: 1.4; }
  .a4-sheet-host table.a4-table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  .a4-sheet-host table.a4-table th, .a4-sheet-host table.a4-table td { border: 1px solid #1e293b; padding: 3px 5px; vertical-align: top; }
  .a4-sheet-host table.a4-table th { background: #f8fafc; font-weight: 700; text-align: center; }
  .a4-sheet-host .text-center { text-align: center; }
  .a4-sheet-host .text-right { text-align: right; }
  .a4-sheet-host .mono { font-family: ui-monospace, monospace; }
`

export function PreviewDialog({
  record,
  onClose,
}: {
  record: TaxRecord | null
  onClose: () => void
}) {
  const [loading, setLoading] = useState(false)
  const [busyPdf, setBusyPdf] = useState(false)
  const [html, setHtml] = useState("")
  const [landscape, setLandscape] = useState(false)
  const [pdfUrl, setPdfUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!record) {
      setHtml("")
      setPdfUrl(null)
      return
    }
    if (record.isPdfOnly && record.file) {
      const url = URL.createObjectURL(record.file)
      setPdfUrl(url)
      return () => URL.revokeObjectURL(url)
    }
    setPdfUrl(null)
    setLoading(true)
    renderRecordA4HtmlAsync(record)
      .then((res) => {
        setHtml(res.html)
        setLandscape(res.landscape)
        if (res.error) toast.error(`Lỗi XSLT: ${res.error}`)
      })
      .finally(() => setLoading(false))
  }, [record])

  async function handleDownloadTextPdf() {
    if (!record) return
    setBusyPdf(true)
    try {
      const blob = await generateTextPdfBlob(record)
      downloadBlob(blob, `${getStem(record.newName)}.pdf`)
      toast.success(`Đã xuất PDF: ${getStem(record.newName)}.pdf`)
    } catch (err) {
      toast.error("Lỗi xuất PDF: " + (err instanceof Error ? err.message : String(err)))
    } finally {
      setBusyPdf(false)
    }
  }

  function handlePrint() {
    const win = window.open("", "_blank", "width=1024,height=768")
    if (!win) {
      toast.error("Trình duyệt đã chặn cửa sổ in. Hãy cho phép popup.")
      return
    }
    win.document.write(`<!DOCTYPE html><html><head><title>${record?.newName ?? "In"}</title><style>
      @page { size: A4 ${landscape ? "landscape" : "portrait"}; margin: 10mm; }
      body { margin: 0; background: #fff; }
      ${A4_STYLES}
      .a4-sheet-host { box-shadow: none; padding: 0; }
    </style></head><body><div class="a4-sheet-host">${html}</div></body></html>`)
    win.document.close()
    win.focus()
    setTimeout(() => win.print(), 250)
  }

  return (
    <Dialog open={record !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex h-[90vh] w-[95vw] max-w-5xl flex-col gap-0 p-0">
        <DialogHeader className="flex-row items-center justify-between gap-2 border-b px-4 py-3">
          <DialogTitle className="truncate text-base">{record?.newName}</DialogTitle>
          <div className="flex items-center gap-2 pr-6">
            {!pdfUrl && (
              <>
                <Button size="sm" onClick={handleDownloadTextPdf} disabled={loading || busyPdf}>
                  {busyPdf ? <Loader2 className="animate-spin" /> : <Download />}
                  Tải PDF (Text)
                </Button>
                <Button size="sm" variant="outline" onClick={handlePrint} disabled={loading}>
                  <Printer /> In / Lưu PDF chuẩn
                </Button>
              </>
            )}
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-auto bg-muted/60 p-4">
          {pdfUrl ? (
            <iframe src={pdfUrl} title={record?.newName} className="h-full w-full rounded border bg-white" />
          ) : loading ? (
            <div className="flex h-64 items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Đang kết xuất mẫu A4...
            </div>
          ) : (
            <>
              <style>{A4_STYLES}</style>
              <div
                className="a4-sheet-host mx-auto"
                style={{ maxWidth: landscape ? "297mm" : "210mm" }}
                dangerouslySetInnerHTML={{ __html: html }}
              />
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
