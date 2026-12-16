import { useEffect, useState } from "react"
import { CheckCircle2, Eye, EyeOff, KeyRound, Loader2, Trash2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import { validateGeminiKey } from "../engine/gemini-ocr"

export const GEMINI_KEY_STORAGE = "vpcc_gemini_api_key_v1"

interface GeminiKeyDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  apiKey: string
  onSaveKey: (newKey: string) => void
}

export function GeminiKeyDialog({ open, onOpenChange, apiKey, onSaveKey }: GeminiKeyDialogProps) {
  const [value, setValue] = useState(apiKey)
  const [showKey, setShowKey] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null)

  useEffect(() => {
    if (open) {
      setValue(apiKey)
      setTestResult(null)
    }
  }, [open, apiKey])

  async function handleTest() {
    setTesting(true)
    setTestResult(null)
    const res = await validateGeminiKey(value)
    setTestResult({ ok: res.ok, message: res.message })
    setTesting(false)
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault()
    const trimmed = value.trim()
    if (!trimmed) {
      setTestResult({ ok: false, message: "Vui lòng nhập API Key hợp lệ trước khi lưu." })
      return
    }
    onSaveKey(trimmed)
    onOpenChange(false)
  }

  function handleClear() {
    setValue("")
    onSaveKey("")
    setTestResult({ ok: true, message: "Đã xóa Gemini API Key đã lưu." })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={handleSave} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="size-4 text-muted-foreground" />
              Cấu hình Gemini API Key
            </DialogTitle>
            <DialogDescription>
              Khóa API được lưu cục bộ trên trình duyệt của bạn và gửi trực tiếp tới Google Gemini API khi bóc tách ảnh.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-2">
            <label htmlFor="vpcc-gemini-key" className="text-sm font-medium">
              Gemini API Key
            </label>
            <InputGroup>
              <InputGroupInput
                id="vpcc-gemini-key"
                type={showKey ? "text" : "password"}
                value={value}
                onChange={(e) => {
                  setValue(e.target.value)
                  setTestResult(null)
                }}
                placeholder="AIzaSy..."
                autoFocus
              />
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  type="button"
                  size="icon-xs"
                  aria-label={showKey ? "Ẩn API Key" : "Hiện API Key"}
                  onClick={() => setShowKey((s) => !s)}
                >
                  {showKey ? <EyeOff /> : <Eye />}
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
            <p className="text-xs text-muted-foreground">
              Lấy API Key miễn phí tại{" "}
              <a
                href="https://aistudio.google.com/app/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-foreground underline underline-offset-4"
              >
                Google AI Studio
              </a>
              .
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={handleTest} disabled={testing || !value.trim()}>
              {testing && <Loader2 className="animate-spin" data-icon="inline-start" />}
              {testing ? "Đang kiểm tra..." : "Kiểm tra API Key"}
            </Button>
            {apiKey && (
              <Button type="button" variant="ghost" size="sm" onClick={handleClear}>
                <Trash2 data-icon="inline-start" />
                Xóa khóa đã lưu
              </Button>
            )}
          </div>

          {testResult && (
            <Alert variant={testResult.ok ? "default" : "destructive"}>
              {testResult.ok && <CheckCircle2 />}
              <AlertDescription>{testResult.message}</AlertDescription>
            </Alert>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Đóng
            </Button>
            <Button type="submit" disabled={!value.trim()}>
              Lưu API Key
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
