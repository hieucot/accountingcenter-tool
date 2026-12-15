import { useRef, useState } from "react"
import { FileSpreadsheet, UploadCloud, X } from "lucide-react"

import { cn } from "@/lib/utils"

export function FileDropzone({
  title, hint, fileName, onFile, onClear,
}: {
  title: string
  hint?: string
  fileName?: string
  onFile: (f: File) => void
  onClear?: () => void
}) {
  const ref = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setOver(true) }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        const f = e.dataTransfer.files[0]
        if (f) onFile(f)
      }}
      onClick={() => ref.current?.click()}
      className={cn(
        "flex cursor-pointer flex-col items-center gap-1 rounded-xl border-2 border-dashed p-5 text-center transition-colors hover:bg-muted/50",
        over && "border-primary bg-muted",
        fileName && "border-solid bg-muted/30"
      )}
    >
      <input
        ref={ref} type="file" accept=".xlsx,.xls" className="hidden" data-testid="file-input"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) onFile(f)
          e.target.value = ""
        }}
      />
      {fileName ? <FileSpreadsheet className="size-6 text-emerald-600" /> : <UploadCloud className="size-6 text-muted-foreground" />}
      <div className="text-sm font-medium">{title}</div>
      {fileName ? (
        <div className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-400">
          {fileName}
          {onClear && (
            <button type="button" aria-label="Bỏ file" onClick={(e) => { e.stopPropagation(); onClear() }} className="rounded p-0.5 hover:bg-muted">
              <X className="size-3.5" />
            </button>
          )}
        </div>
      ) : (
        <div className="text-xs text-muted-foreground">{hint ?? "Chọn hoặc kéo thả file .xlsx"}</div>
      )}
    </div>
  )
}
