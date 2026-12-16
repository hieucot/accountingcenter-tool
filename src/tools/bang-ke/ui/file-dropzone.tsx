import { useRef, useState } from "react"
import { FileSpreadsheet, UploadCloud, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export function FileDropzone({
  title,
  hint,
  fileName,
  onFile,
  onClear,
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
      role="button"
      tabIndex={0}
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        const f = e.dataTransfer.files[0]
        if (f) onFile(f)
      }}
      onClick={() => ref.current?.click()}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault()
          ref.current?.click()
        }
      }}
      className={cn(
        "flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed p-4 text-center transition-colors hover:bg-muted/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none",
        over && "border-primary bg-primary/5",
        fileName && "border-solid border-border bg-muted/20"
      )}
    >
      <input
        ref={ref}
        type="file"
        accept=".xlsx,.xls"
        className="hidden"
        data-testid="file-input"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) onFile(f)
          e.target.value = ""
        }}
      />
      {fileName ? (
        <FileSpreadsheet className="size-5 text-emerald-600" />
      ) : (
        <UploadCloud className="size-5 text-muted-foreground" />
      )}
      <div className="text-sm font-medium">{title}</div>
      {fileName ? (
        <div className="flex max-w-full items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
          <span className="truncate">{fileName}</span>
          {onClear && (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="Bỏ file"
              onClick={(e) => {
                e.stopPropagation()
                onClear()
              }}
            >
              <X />
            </Button>
          )}
        </div>
      ) : (
        <div className="text-xs text-muted-foreground">{hint ?? "Chọn hoặc kéo thả file .xlsx"}</div>
      )}
    </div>
  )
}
