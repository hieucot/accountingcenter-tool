import { useState } from "react"
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Settings2 } from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { cn } from "@/lib/utils"
import { buildLedgerFile, readWorkbookRows, suggestCustomer, suggestPeriod } from "../engine/detect"
import { readMaspFile } from "../engine/hkd-sales"
import { schemaFor } from "../engine/schemas"
import type { Direction, Mode, Period } from "../engine/types"
import type { BangKeData } from "../state"
import { summarizeLedgerFile } from "./common"
import { FileDropzone } from "./file-dropzone"
import { remapAll } from "./step-mapping"

const modes: { key: Mode; label: string; desc: string }[] = [
  { key: "company", label: "Công ty", desc: "Bán ra & mua vào theo kỳ GTGT, rà soát HĐ thay thế" },
  { key: "hkd", label: "Hộ kinh doanh", desc: "Bán ra theo ngành TM/SX/DV/BĐS, mua vào GTGT" },
]

const PERIOD_TYPE_ITEMS = [
  { label: "Quý", value: "quarter" },
  { label: "Tháng", value: "month" },
]

const DEFAULT_CAT_ITEMS = [
  { label: "TM — Thương mại 1%", value: "TM" },
  { label: "SX — Sản xuất 3%", value: "SX" },
  { label: "DV — Dịch vụ 5%", value: "DV" },
]

export function StepUpload({ data, update }: { data: BangKeData; update: (p: Partial<BangKeData>) => void }) {
  const isCompany = data.mode === "company"
  const [showAdvancedHkd, setShowAdvancedHkd] = useState(false)

  async function load(direction: Direction, file: File) {
    try {
      const rows = await readWorkbookRows(file)
      const lf = buildLedgerFile(file.name, rows, schemaFor(data.mode, direction))
      const patch: Partial<BangKeData> = direction === "sales" ? { sales: lf } : { purchase: lf }
      if (isCompany) {
        const s = suggestPeriod(lf, data.period.type)
        if (s) {
          patch.period = s.period
          patch.periodHint = s.hint
        }
      }
      if (!data.customer.trim() || Boolean(data.customerHint)) {
        const c = suggestCustomer(lf, direction)
        if (c) {
          patch.customer = c.customer
          patch.customerHint = c.hint
        }
      }
      update({ ...patch, overrides: { ...data.overrides, [direction]: {} } })
      toast.success(
        `Đã nạp ${file.name} (${Math.max(0, rows.length - lf.headerRowIdx - 1).toLocaleString("vi-VN")} dòng)`
      )
    } catch (e) {
      toast.error("Không đọc được file: " + (e instanceof Error ? e.message : e))
    }
  }

  function handleModeChange(nextMode: Mode) {
    if (nextMode === data.mode) return
    const remapped = remapAll(data, nextMode)
    const patch: Partial<BangKeData> = {
      mode: nextMode,
      ...remapped,
      overrides: { sales: {}, purchase: {} },
      periodHint: "",
    }
    const refFile = remapped.sales ?? remapped.purchase
    if (nextMode === "company" && refFile) {
      const s = suggestPeriod(refFile, data.period.type)
      if (s) {
        patch.period = s.period
        patch.periodHint = s.hint
      }
    }
    update(patch)
  }

  const setPeriod = (p: Partial<Period>) => update({ period: { ...data.period, ...p }, periodHint: "" })

  const periodNumItems = Array.from({ length: data.period.type === "quarter" ? 4 : 12 }, (_, i) => ({
    label: String(i + 1),
    value: String(i + 1),
  }))

  const salesSummary = data.sales ? summarizeLedgerFile(data.sales, data.mode, "sales") : null
  const purchSummary = data.purchase ? summarizeLedgerFile(data.purchase, data.mode, "purchase") : null

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>1. Chế độ xử lý, kỳ kê khai &amp; khách hàng</CardTitle>
          <CardDescription>
            Chọn chế độ phù hợp để hệ thống áp dụng đúng chuẩn cột và quy tắc đối chiếu.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">Chế độ xử lý</span>
            <div className="grid gap-3 sm:grid-cols-2">
              {modes.map((m) => {
                const active = data.mode === m.key
                return (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => handleModeChange(m.key)}
                    className={cn(
                      "rounded-lg border p-3 text-left text-sm transition-colors",
                      active ? "border-primary bg-primary/5 ring-1 ring-primary/25" : "hover:bg-muted/50"
                    )}
                  >
                    <div className="font-medium">{m.label}</div>
                    <div className="mt-0.5 text-xs text-muted-foreground">{m.desc}</div>
                  </button>
                )
              })}
            </div>
          </div>

          <Separator />

          <div className="grid gap-4 md:grid-cols-2">
            <div className="flex flex-col gap-1.5 text-sm font-medium">
              <label className="flex flex-col gap-1.5">
                Tên khách hàng / HKD
                <Input
                  placeholder={isCompany ? "VD: Công ty TNHH ABC" : "VD: HKD Bánh Việt 70"}
                  value={data.customer}
                  onChange={(e) => update({ customer: e.target.value, customerHint: "" })}
                />
              </label>
              {data.customerHint && (
                <Badge variant="secondary" className="h-auto w-fit whitespace-normal py-1">
                  {data.customerHint}
                </Badge>
              )}
            </div>

            <div className="flex flex-col gap-1.5 text-sm font-medium">
              <span>
                Kỳ kê khai{" "}
                <span className="text-xs font-normal text-muted-foreground">
                  ({isCompany ? "phân loại HĐ thay thế theo kỳ" : "đặt tên Case và file"})
                </span>
              </span>
              <div className="grid grid-cols-3 gap-2">
                <Select
                  items={PERIOD_TYPE_ITEMS}
                  value={data.period.type}
                  onValueChange={(v) => v && setPeriod({ type: v as Period["type"], num: 1 })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {PERIOD_TYPE_ITEMS.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>

                <Select
                  items={periodNumItems}
                  value={String(data.period.num)}
                  onValueChange={(v) => v && setPeriod({ num: Number(v) })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {periodNumItems.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>

                <Input
                  type="number"
                  value={data.period.year}
                  onChange={(e) => setPeriod({ year: Number(e.target.value) || data.period.year })}
                />
              </div>
              {data.periodHint && (
                <Badge variant="secondary" className="h-auto w-fit whitespace-normal py-1">
                  {data.periodHint}
                </Badge>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>2. Dữ liệu từ Extool / taihoadon.online</CardTitle>
          <CardDescription>
            Nạp ít nhất 1 file Bán ra hoặc Mua vào. Tool tự nhận diện tiêu đề và cột ngay sau khi nạp.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-2">
            <FileDropzone
              title="Bảng kê Bán ra"
              fileName={data.sales?.fileName}
              onFile={(f) => load("sales", f)}
              onClear={() => update({ sales: null })}
            />
            {salesSummary && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/20 px-2.5 py-1.5 text-xs">
                <span className="text-muted-foreground">
                  {salesSummary.invoiceCount.toLocaleString("vi-VN")} HĐ · {salesSummary.dataRowCount.toLocaleString("vi-VN")} dòng
                </span>
                {salesSummary.missing.length > 0 ? (
                  <Badge variant="destructive">
                    <AlertTriangle /> Thiếu {salesSummary.missing.length} cột (chỉnh ở Bước 2)
                  </Badge>
                ) : (
                  <Badge variant="secondary">
                    <CheckCircle2 /> Đủ cột bắt buộc
                  </Badge>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <FileDropzone
              title="Bảng kê Mua vào"
              fileName={data.purchase?.fileName}
              onFile={(f) => load("purchase", f)}
              onClear={() => update({ purchase: null })}
            />
            {purchSummary && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/20 px-2.5 py-1.5 text-xs">
                <span className="text-muted-foreground">
                  {purchSummary.invoiceCount.toLocaleString("vi-VN")} HĐ · {purchSummary.dataRowCount.toLocaleString("vi-VN")} dòng
                </span>
                {purchSummary.missing.length > 0 ? (
                  <Badge variant="destructive">
                    <AlertTriangle /> Thiếu {purchSummary.missing.length} cột (chỉnh ở Bước 2)
                  </Badge>
                ) : (
                  <Badge variant="secondary">
                    <CheckCircle2 /> Đủ cột bắt buộc
                  </Badge>
                )}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {!isCompany && (
        <Card>
          <CardHeader>
            <CardTitle>3. Phân loại ngành nghề (HKD)</CardTitle>
            <CardDescription>
              Nạp danh mục MASP để tự áp tỷ lệ thuế 1% TM, 3% SX, 5% DV.
            </CardDescription>
            <CardAction>
              <Button variant="outline" size="sm" onClick={() => setShowAdvancedHkd((v) => !v)}>
                <Settings2 data-icon="inline-start" />
                Quy tắc nâng cao
                {showAdvancedHkd ? <ChevronUp data-icon="inline-end" /> : <ChevronDown data-icon="inline-end" />}
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <FileDropzone
              title="MASP.xlsx (Danh mục sản phẩm — tùy chọn)"
              hint="Đọc tỷ lệ thuế 1% TM, 3% SX, 5% DV…"
              fileName={
                data.maspFileName
                  ? `${data.maspFileName} (${Object.keys(data.masp.byCode).length + Object.keys(data.masp.byName).length} mục)`
                  : undefined
              }
              onFile={async (f) => {
                try {
                  update({ masp: await readMaspFile(f), maspFileName: f.name })
                  toast.success("Đã nạp MASP")
                } catch (e) {
                  toast.error("Không đọc được MASP: " + (e instanceof Error ? e.message : e))
                }
              }}
              onClear={() => update({ masp: { byCode: {}, byName: {}, rateMeta: {} }, maspFileName: "" })}
            />

            {showAdvancedHkd && (
              <>
                <Separator />
                <div className="grid gap-3 md:grid-cols-3">
                  <label className="flex flex-col gap-1.5 text-sm font-medium">
                    Tiền tố mã hàng tự sản xuất (SX 3%)
                    <Input
                      value={data.hkdConfig.sxPrefixes}
                      onChange={(e) => update({ hkdConfig: { ...data.hkdConfig, sxPrefixes: e.target.value } })}
                    />
                  </label>
                  <label className="flex flex-col gap-1.5 text-sm font-medium">
                    Từ khóa cho thuê / BĐS
                    <Input
                      value={data.hkdConfig.bdsKeywords}
                      onChange={(e) => update({ hkdConfig: { ...data.hkdConfig, bdsKeywords: e.target.value } })}
                    />
                  </label>
                  <div className="flex flex-col gap-1.5 text-sm font-medium">
                    <span>Ngành mặc định nếu không khớp</span>
                    <Select
                      items={DEFAULT_CAT_ITEMS}
                      value={data.hkdConfig.defaultCat}
                      onValueChange={(v) => v && update({ hkdConfig: { ...data.hkdConfig, defaultCat: v } })}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {DEFAULT_CAT_ITEMS.map((item) => (
                            <SelectItem key={item.value} value={item.value}>
                              {item.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  )
}
