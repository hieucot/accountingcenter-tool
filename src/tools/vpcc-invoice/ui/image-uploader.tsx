import { useRef, useState } from "react"
import {
  Copy,
  FileText,
  Loader2,
  RotateCcw,
  Sparkles,
  Trash2,
  UploadCloud,
  ZoomIn,
  ZoomOut,
} from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Separator } from "@/components/ui/separator"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import { extractFullTextFromImage } from "../engine/gemini-ocr"

export type ApplyFieldTarget = "name" | "cccd" | "address" | "contractTypeDesc"

interface ImageUploaderProps {
  imagePreview: string | null
  rawBase64: string | null
  imageMime: string
  geminiApiKey: string
  isProcessing: boolean
  statusMessage: string
  onImageSelected: (source: File | Blob) => void
  onClearImage: () => void
  onExtractTrigger: () => void
  onApplyToField: (field: ApplyFieldTarget, text: string) => void
  onRequireKey: () => void
}

export function ImageUploader({
  imagePreview,
  rawBase64,
  imageMime,
  geminiApiKey,
  isProcessing,
  statusMessage,
  onImageSelected,
  onClearImage,
  onExtractTrigger,
  onApplyToField,
  onRequireKey,
}: ImageUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragOver, setDragOver] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [textOpen, setTextOpen] = useState(false)
  const [loadingText, setLoadingText] = useState(false)
  const [fullText, setFullText] = useState("")
  const [selectedSnippet, setSelectedSnippet] = useState("")

  function handleFile(file: File | undefined) {
    if (!file) return
    if (!file.type.startsWith("image/")) {
      toast.error("Vui lòng chọn tệp hình ảnh (.jpg, .png, .webp).")
      return
    }
    setZoom(1)
    setFullText("")
    onImageSelected(file)
  }

  async function handleOpenFullText() {
    if (!rawBase64) return
    if (!geminiApiKey.trim()) {
      onRequireKey()
      return
    }
    setTextOpen(true)
    if (fullText) return
    setLoadingText(true)
    try {
      const txt = await extractFullTextFromImage({
        apiKey: geminiApiKey,
        base64: rawBase64,
        mimeType: imageMime,
      })
      setFullText(txt)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể đọc văn bản từ ảnh.")
    } finally {
      setLoadingText(false)
    }
  }

  function applyText(field: ApplyFieldTarget) {
    const val = (selectedSnippet || fullText).trim()
    if (!val) {
      toast.error("Hãy bôi đen đoạn văn bản cần gán trước.")
      return
    }
    onApplyToField(field, val)
    toast.success("Đã gán văn bản vào biểu mẫu")
  }

  return (
    <>
      <Card className="flex h-full flex-col">
        <CardHeader>
          <CardTitle>1. Ảnh Hợp đồng / CCCD</CardTitle>
          <CardDescription>Kéo thả, chọn file hoặc nhấn Ctrl+V để dán ảnh chụp màn hình.</CardDescription>
          {imagePreview && (
            <CardAction className="flex items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                aria-label="Thu nhỏ"
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
              >
                <ZoomOut />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                aria-label="Phóng to"
                onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
              >
                <ZoomIn />
              </Button>
              <Button type="button" variant="outline" size="icon-sm" aria-label="Đặt lại tỷ lệ" onClick={() => setZoom(1)}>
                <RotateCcw />
              </Button>
              <Button type="button" variant="ghost" size="icon-sm" aria-label="Xóa ảnh" onClick={onClearImage}>
                <Trash2 />
              </Button>
            </CardAction>
          )}
        </CardHeader>

        <CardContent className="flex flex-1 flex-col gap-3">
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              handleFile(e.target.files?.[0])
              e.target.value = ""
            }}
          />

          {!imagePreview ? (
            <div
              role="button"
              tabIndex={0}
              onClick={() => inputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault()
                  inputRef.current?.click()
                }
              }}
              onDragOver={(e) => {
                e.preventDefault()
                setDragOver(true)
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDragOver(false)
                handleFile(e.dataTransfer.files?.[0])
              }}
              className={cn(
                "flex min-h-80 flex-1 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-6 text-center transition-colors hover:bg-muted/50",
                dragOver && "border-primary bg-muted"
              )}
            >
              <UploadCloud className="size-10 text-muted-foreground" />
              <div className="text-base font-semibold tracking-tight">Dán ảnh (Ctrl+V) hoặc chọn file</div>
              <p className="max-w-xs text-sm text-muted-foreground">
                Hỗ trợ ảnh chụp hợp đồng công chứng, CCCD, giấy chứng nhận (JPG, PNG, WEBP).
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={(e) => {
                  e.stopPropagation()
                  inputRef.current?.click()
                }}
              >
                Chọn ảnh từ máy
              </Button>
            </div>
          ) : (
            <>
              <div className="relative flex min-h-80 max-h-[480px] flex-1 items-center justify-center overflow-auto rounded-lg border bg-muted/30 p-2">
                <img
                  src={imagePreview}
                  alt="Ảnh hồ sơ công chứng"
                  style={{ transform: `scale(${zoom})`, transformOrigin: "center" }}
                  className="max-h-full max-w-full rounded object-contain transition-transform"
                />
                {isProcessing && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background/80 p-4 text-center backdrop-blur-xs">
                    <Loader2 className="size-6 animate-spin text-foreground" />
                    <span className="text-sm font-medium">{statusMessage || "Đang bóc tách bằng Gemini AI..."}</span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" size="sm" onClick={onExtractTrigger} disabled={isProcessing}>
                  {isProcessing ? <Loader2 className="animate-spin" data-icon="inline-start" /> : <Sparkles data-icon="inline-start" />}
                  Bóc tách lại AI
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={handleOpenFullText} disabled={isProcessing}>
                  <FileText data-icon="inline-start" />
                  Đọc toàn văn bản
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={() => inputRef.current?.click()}>
                  Đổi ảnh khác
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Dialog open={textOpen} onOpenChange={setTextOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Văn bản nhận diện từ ảnh</DialogTitle>
            <DialogDescription>
              Bôi đen đoạn chữ cần dùng bên dưới rồi bấm nút để gán nhanh vào biểu mẫu hồ sơ.
            </DialogDescription>
          </DialogHeader>

          {loadingText ? (
            <div className="flex h-48 items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Đang đọc toàn bộ chữ trong ảnh...
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <Textarea
                rows={12}
                value={fullText}
                onChange={(e) => setFullText(e.target.value)}
                onSelect={(e) => {
                  const el = e.currentTarget
                  const sel = el.value.slice(el.selectionStart, el.selectionEnd).trim()
                  setSelectedSnippet(sel)
                }}
              />
              <Separator />
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  {selectedSnippet ? "Đang chọn đoạn chữ — Gán vào:" : "Gán toàn bộ hoặc bôi đen để chọn:"}
                </span>
                <Button type="button" size="xs" variant="outline" onClick={() => applyText("name")}>
                  Họ tên / Công ty
                </Button>
                <Button type="button" size="xs" variant="outline" onClick={() => applyText("cccd")}>
                  CCCD / MST
                </Button>
                <Button type="button" size="xs" variant="outline" onClick={() => applyText("address")}>
                  Địa chỉ
                </Button>
                <Button type="button" size="xs" variant="outline" onClick={() => applyText("contractTypeDesc")}>
                  Nội dung HĐ
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  className="ml-auto"
                  onClick={() => {
                    const txt = (selectedSnippet || fullText).trim()
                    if (txt) {
                      navigator.clipboard.writeText(txt)
                      toast.success("Đã sao chép văn bản")
                    }
                  }}
                >
                  <Copy data-icon="inline-start" />
                  Sao chép
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
