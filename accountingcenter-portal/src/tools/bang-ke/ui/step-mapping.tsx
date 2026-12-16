import { useState } from "react"
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Columns3 } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { cn } from "@/lib/utils"
import { remapLedgerFile, missingRequired } from "../engine/detect"
import { schemaFor } from "../engine/schemas"
import type { Direction, LedgerFile } from "../engine/types"
import type { BangKeData } from "../state"
import { NativeSelect } from "./common"

function FileMapper({
  title,
  direction,
  file,
  data,
  onChange,
}: {
  title: string
  direction: Direction
  file: LedgerFile
  data: BangKeData
  onChange: (f: LedgerFile) => void
}) {
  const schema = schemaFor(data.mode, direction)
  const missing = missingRequired(schema, file.mapping)
  const requiredFields = schema.filter((f) => f.required)
  const optionalFields = schema.filter((f) => !f.required)

  const renderField = (f: (typeof schema)[number]) => {
    const v = file.mapping[f.key] ?? -1
    const bad = f.required && v < 0
    return (
      <label
        key={f.key}
        className={cn(
          "flex flex-col gap-1.5 rounded-md border p-2.5 text-sm",
          bad ? "border-destructive bg-destructive/5" : "bg-background"
        )}
      >
        <span className="text-xs font-medium text-muted-foreground">
          {f.label}
          {f.required && <span className="text-destructive"> *</span>}
        </span>
        <NativeSelect
          value={v}
          aria-invalid={bad || undefined}
          onChange={(e) => onChange({ ...file, mapping: { ...file.mapping, [f.key]: Number(e.target.value) } })}
        >
          <option value={-1}>— Không có / Bỏ qua —</option>
          {file.hdr.map((h, i) => (
            <option key={i} value={i}>
              [{i + 1}] {h || "(Cột trống)"}
            </option>
          ))}
        </NativeSelect>
      </label>
    )
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-muted/20 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">{title}</span>
          <Badge variant="outline">{file.fileName}</Badge>
          <span className="text-xs text-muted-foreground">
            Dòng tiêu đề {file.headerRowIdx + 1} · {file.hdr.length} cột
          </span>
        </div>
        {missing.length ? (
          <Badge variant="destructive">
            <AlertTriangle /> Thiếu {missing.length} cột bắt buộc
          </Badge>
        ) : (
          <Badge variant="secondary">
            <CheckCircle2 /> Đã đủ cột bắt buộc
          </Badge>
        )}
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{requiredFields.map(renderField)}</div>

      {optionalFields.length > 0 && (
        <details className="group">
          <summary className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground">
            Cột tùy chọn ({optionalFields.filter((f) => (file.mapping[f.key] ?? -1) >= 0).length}/{optionalFields.length} đã nhận diện)
          </summary>
          <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{optionalFields.map(renderField)}</div>
        </details>
      )}
    </div>
  )
}

export function ColumnMappingSection({
  data,
  update,
}: {
  data: BangKeData
  update: (p: Partial<BangKeData>) => void
}) {
  const missingSales = data.sales ? missingRequired(schemaFor(data.mode, "sales"), data.sales.mapping) : []
  const missingPurch = data.purchase ? missingRequired(schemaFor(data.mode, "purchase"), data.purchase.mapping) : []
  const hasMissing = missingSales.length > 0 || missingPurch.length > 0
  const [manualOpen, setManualOpen] = useState(false)
  const open = hasMissing || manualOpen

  return (
    <Card size="sm" className={cn(hasMissing && "ring-destructive/60")}>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Columns3 className="size-4 text-muted-foreground" />
          <CardTitle>Ánh xạ cột dữ liệu</CardTitle>
          {hasMissing ? (
            <Badge variant="destructive">
              <AlertTriangle /> Thiếu {missingSales.length + missingPurch.length} cột bắt buộc
            </Badge>
          ) : (
            <Badge variant="secondary">
              <CheckCircle2 /> Đã tự nhận diện đủ cột
            </Badge>
          )}
        </div>
        <CardDescription>
          {hasMissing
            ? "Chọn đúng cột tương ứng trong file Excel để tool có thể tính toán đối chiếu."
            : "Tool đã tự khớp toàn bộ cột bắt buộc. Chỉ cần mở khi bạn muốn kiểm tra hoặc đổi cột."}
        </CardDescription>
        {!hasMissing && (
          <CardAction>
            <Button variant="outline" size="sm" onClick={() => setManualOpen((v) => !v)}>
              {open ? (
                <>
                  Thu gọn <ChevronUp data-icon="inline-end" />
                </>
              ) : (
                <>
                  Chỉnh ánh xạ cột <ChevronDown data-icon="inline-end" />
                </>
              )}
            </Button>
          </CardAction>
        )}
      </CardHeader>

      {open && (
        <>
          <Separator />
          <CardContent className="flex flex-col gap-3 pt-1">
            {data.sales && (
              <FileMapper
                title="Bảng kê Bán ra"
                direction="sales"
                file={data.sales}
                data={data}
                onChange={(f) => update({ sales: f })}
              />
            )}
            {data.purchase && (
              <FileMapper
                title="Bảng kê Mua vào"
                direction="purchase"
                file={data.purchase}
                data={data}
                onChange={(f) => update({ purchase: f })}
              />
            )}
          </CardContent>
        </>
      )}
    </Card>
  )
}

export function remapAll(data: BangKeData, mode = data.mode): Partial<BangKeData> {
  return {
    sales: data.sales ? remapLedgerFile(data.sales, schemaFor(mode, "sales")) : null,
    purchase: data.purchase ? remapLedgerFile(data.purchase, schemaFor(mode, "purchase")) : null,
  }
}
