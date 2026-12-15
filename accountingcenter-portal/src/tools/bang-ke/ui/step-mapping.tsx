import { AlertTriangle, CheckCircle2 } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { remapLedgerFile, missingRequired } from "../engine/detect"
import { schemaFor } from "../engine/schemas"
import type { Direction, LedgerFile } from "../engine/types"
import type { BangKeData } from "../state"
import { NativeSelect } from "./common"

function Mapper({
  title, direction, file, data, onChange,
}: {
  title: string
  direction: Direction
  file: LedgerFile
  data: BangKeData
  onChange: (f: LedgerFile) => void
}) {
  const schema = schemaFor(data.mode, direction)
  const missing = missingRequired(schema, file.mapping)
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle>{title}</CardTitle>
          <Badge variant="outline">{file.fileName}</Badge>
          {missing.length ? (
            <Badge variant="destructive"><AlertTriangle /> Thiếu {missing.length} cột bắt buộc</Badge>
          ) : (
            <Badge variant="secondary"><CheckCircle2 /> Đã nhận diện đủ cột</Badge>
          )}
        </div>
        <CardDescription>
          Dòng tiêu đề: dòng {file.headerRowIdx + 1} · {file.hdr.length} cột. Chọn lại nếu tool nhận diện sai.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {schema.map((f) => {
            const v = file.mapping[f.key] ?? -1
            const bad = f.required && v < 0
            return (
              <label key={f.key} className={`flex flex-col gap-1 rounded-lg border p-2 text-xs ${bad ? "border-destructive bg-destructive/5" : ""}`}>
                <span className="font-medium">{f.label}{f.required ? " *" : ""}</span>
                <NativeSelect
                  value={v}
                  onChange={(e) => onChange({ ...file, mapping: { ...file.mapping, [f.key]: Number(e.target.value) } })}
                >
                  <option value={-1}>— Không có / Bỏ qua —</option>
                  {file.hdr.map((h, i) => (
                    <option key={i} value={i}>[{i + 1}] {h || "(Cột trống)"}</option>
                  ))}
                </NativeSelect>
              </label>
            )
          })}
        </div>
      </CardContent>
    </Card>
  )
}

export function StepMapping({ data, update }: { data: BangKeData; update: (p: Partial<BangKeData>) => void }) {
  return (
    <div className="flex flex-col gap-4">
      {data.sales && (
        <Mapper title="Bảng kê Bán ra" direction="sales" file={data.sales} data={data} onChange={(f) => update({ sales: f })} />
      )}
      {data.purchase && (
        <Mapper title="Bảng kê Mua vào" direction="purchase" file={data.purchase} data={data} onChange={(f) => update({ purchase: f })} />
      )}
      {!data.sales && !data.purchase && <p className="text-sm text-muted-foreground">Chưa nạp file nào ở bước 1.</p>}
    </div>
  )
}

export function remapAll(data: BangKeData): Partial<BangKeData> {
  return {
    sales: data.sales ? remapLedgerFile(data.sales, schemaFor(data.mode, "sales")) : null,
    purchase: data.purchase ? remapLedgerFile(data.purchase, schemaFor(data.mode, "purchase")) : null,
  }
}
