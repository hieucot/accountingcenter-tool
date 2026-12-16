import { useEffect, useState } from "react"
import { AlertTriangle, Download, Loader2, Maximize2, Minimize2, Printer, X, ZoomIn, ZoomOut } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { renderRecordA4HtmlAsync } from "../engine/itax-xslt"
import { generateTextPdfBlob } from "../engine/pdf-export"
import type { TaxRecord } from "../engine/types"
import { downloadBlob, getStem } from "../engine/utils"

const ZOOM_LEVELS = [75, 90, 100, 115, 125, 150] as const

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
  const [xsltWarning, setXsltWarning] = useState<string | null>(null)
  const [pdfUrl, setPdfUrl] = useState<string | null>(null)
  const [fullscreen, setFullscreen] = useState(false)
  const [zoom, setZoom] = useState<number>(100)

  useEffect(() => {
    setXsltWarning(null)
    setZoom(100)
    setFullscreen(false)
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
        setXsltWarning(res.xsltWarning ?? null)
        if (res.error) toast.error(`Lỗi XSLT: ${res.error}`)
      })
      .finally(() => setLoading(false))
  }, [record])

  const zoomIndex = ZOOM_LEVELS.indexOf(zoom as (typeof ZOOM_LEVELS)[number])
  const canZoomOut = zoomIndex > 0
  const canZoomIn = zoomIndex >= 0 && zoomIndex < ZOOM_LEVELS.length - 1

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
      <DialogContent
        showCloseButton={false}
        className={cn(
          "flex flex-col gap-0 p-0",
          fullscreen
            ? "h-[98vh] w-[98vw] max-w-none sm:max-w-[98vw]"
            : landscape
              ? "h-[92vh] w-[96vw] max-w-none sm:max-w-[96vw] xl:max-w-7xl"
              : "h-[92vh] w-[96vw] max-w-none sm:max-w-[92vw] lg:max-w-5xl"
        )}
      >
        <DialogHeader className="flex-row items-center justify-between gap-2 border-b px-4 py-3">
          <DialogTitle className="min-w-0 truncate">{record?.newName}</DialogTitle>
          <div className="flex shrink-0 items-center gap-1.5">
            {!pdfUrl && (
              <>
                <div className="mr-1 hidden items-center rounded-md border bg-muted/40 p-0.5 sm:flex">
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    title="Thu nhỏ"
                    disabled={loading || !canZoomOut}
                    onClick={() => canZoomOut && setZoom(ZOOM_LEVELS[zoomIndex - 1])}
                  >
                    <ZoomOut className="size-4" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs tabular-nums"
                    title="Đặt lại 100%"
                    disabled={loading}
                    onClick={() => setZoom(100)}
                  >
                    {zoom}%
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    title="Phóng to"
                    disabled={loading || !canZoomIn}
                    onClick={() => canZoomIn && setZoom(ZOOM_LEVELS[zoomIndex + 1])}
                  >
                    <ZoomIn className="size-4" />
                  </Button>
                </div>
                <Button size="sm" onClick={handleDownloadTextPdf} disabled={loading || busyPdf}>
                  {busyPdf ? <Loader2 className="animate-spin" /> : <Download />}
                  Tải PDF (Text)
                </Button>
                <Button size="sm" variant="outline" onClick={handlePrint} disabled={loading}>
                  <Printer /> In / Lưu PDF chuẩn
                </Button>
              </>
            )}
            <Button
              size="icon-sm"
              variant="ghost"
              title={fullscreen ? "Thu gọn cửa sổ" : "Phóng to toàn màn hình"}
              onClick={() => setFullscreen((v) => !v)}
            >
              {fullscreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
            </Button>
            <Button size="icon-sm" variant="ghost" title="Đóng" onClick={onClose}>
              <X className="size-4" />
              <span className="sr-only">Đóng</span>
            </Button>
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
              {xsltWarning && (
                <div
                  className="mx-auto mb-3 flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200"
                  style={{ maxWidth: landscape ? "297mm" : "210mm" }}
                >
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>
                    Đang hiển thị bản xem A4 dự phòng (không khớp mẫu XSLT iTaxViewer: {xsltWarning})
                  </span>
                </div>
              )}
              <style>{A4_STYLES}</style>
              <div
                className="a4-sheet-host mx-auto"
                style={{ maxWidth: landscape ? "297mm" : "210mm", zoom: zoom / 100 }}
                dangerouslySetInnerHTML={{ __html: html }}
              />
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
