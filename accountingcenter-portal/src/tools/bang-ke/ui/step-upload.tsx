import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { buildLedgerFile, readWorkbookRows, suggestPeriod } from "../engine/detect"
import { readMaspFile } from "../engine/hkd-sales"
import { schemaFor } from "../engine/schemas"
import type { Direction, Mode, Period } from "../engine/types"
import type { BangKeData } from "../state"
import { NativeSelect } from "./common"
import { FileDropzone } from "./file-dropzone"

const modes: { key: Mode; label: string; desc: string }[] = [
  { key: "hkd", label: "Hộ kinh doanh", desc: "Bán ra theo ngành TM/SX/DV/BĐS, mua vào" },
  { key: "company", label: "Công ty", desc: "Bán ra / mua vào theo kỳ GTGT, xử lý HĐ thay thế" },
]

export function StepUpload({ data, update }: { data: BangKeData; update: (p: Partial<BangKeData>) => void }) {
  const isCompany = data.mode === "company"

  async function load(direction: Direction, file: File) {
    try {
      const rows = await readWorkbookRows(file)
      const lf = buildLedgerFile(file.name, rows, schemaFor(data.mode, direction))
      const patch: Partial<BangKeData> = direction === "sales" ? { sales: lf } : { purchase: lf }
      if (isCompany) {
        const s = suggestPeriod(lf, data.period.type)
        if (s) { patch.period = s.period; patch.periodHint = s.hint }
      }
      update({ ...patch, overrides: { ...data.overrides, [direction]: {} } })
      toast.success(`Đã nạp ${file.name} (${Math.max(0, rows.length - lf.headerRowIdx - 1).toLocaleString("vi-VN")} dòng)`)
    } catch (e) {
      toast.error("Không đọc được file: " + (e instanceof Error ? e.message : e))
    }
  }

  const setPeriod = (p: Partial<Period>) => update({ period: { ...data.period, ...p }, periodHint: "" })
  const rowCount = (n?: number) => (n === undefined ? "" : `${n.toLocaleString("vi-VN")} dòng`)

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>1. Khách hàng, chế độ &amp; kỳ kê khai</CardTitle>
          <CardDescription>
            Chọn khách hàng và chế độ trước để tool áp dụng đúng cấu trúc cột khi nạp file.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid gap-4 md:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Tên khách hàng / HKD
              <Input
                placeholder="VD: HKD Bánh Việt 70"
                value={data.customer}
                onChange={(e) => update({ customer: e.target.value })}
              />
            </label>

            <div className="flex flex-col gap-1.5 text-sm font-medium">
              <span>
                Kỳ kê khai{" "}
                <span className="font-normal text-xs text-muted-foreground">
                  ({isCompany ? "phân loại HĐ thay thế theo kỳ" : "đặt tên Case và file"})
                </span>
              </span>
              <div className="grid grid-cols-3 gap-2">
                <NativeSelect
                  value={data.period.type}
                  onChange={(e) => setPeriod({ type: e.target.value as Period["type"], num: 1 })}
                >
                  <option value="quarter">Quý</option>
                  <option value="month">Tháng</option>
                </NativeSelect>
                <NativeSelect value={data.period.num} onChange={(e) => setPeriod({ num: Number(e.target.value) })}>
                  {Array.from({ length: data.period.type === "quarter" ? 4 : 12 }, (_, i) => (
                    <option key={i + 1} value={i + 1}>{i + 1}</option>
                  ))}
                </NativeSelect>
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

          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Chế độ xử lý</span>
            <div className="grid gap-3 sm:grid-cols-2">
              {modes.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => update({ mode: m.key, sales: null, purchase: null, overrides: { sales: {}, purchase: {} }, periodHint: "" })}
                  className={`rounded-lg border p-3 text-left text-sm transition-colors ${
                    data.mode === m.key ? "border-primary bg-primary/5 ring-1 ring-primary/30" : "hover:bg-muted/50"
                  }`}
                >
                  <div className="font-medium">{m.label}</div>
                  <div className="text-xs text-muted-foreground">{m.desc}</div>
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Lưu ý: Đổi chế độ sẽ yêu cầu nạp lại file vì cấu trúc cột khác nhau.
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>2. Dữ liệu từ Extool / taihoadon.online</CardTitle>
          <CardDescription>Tool tự tìm dòng tiêu đề và nhận diện cột, bạn kiểm tra lại ở bước 2.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2">
          <div className="flex flex-col gap-1">
            <FileDropzone
              title="Bảng kê Bán ra" fileName={data.sales?.fileName}
              onFile={(f) => load("sales", f)} onClear={() => update({ sales: null })}
            />
            {data.sales && <span className="text-xs text-muted-foreground">{rowCount(data.sales.rawRows.length - data.sales.headerRowIdx - 1)}</span>}
          </div>
          <div className="flex flex-col gap-1">
            <FileDropzone
              title="Bảng kê Mua vào" fileName={data.purchase?.fileName}
              onFile={(f) => load("purchase", f)} onClear={() => update({ purchase: null })}
            />
            {data.purchase && <span className="text-xs text-muted-foreground">{rowCount(data.purchase.rawRows.length - data.purchase.headerRowIdx - 1)}</span>}
          </div>
        </CardContent>
      </Card>

      {!isCompany && (
        <Card>
          <CardHeader>
            <CardTitle>3. Phân loại ngành nghề (HKD)</CardTitle>
            <CardDescription>Danh mục MASP và quy tắc dưới đây được lưu riêng cho khách hàng này.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <FileDropzone
              title="MASP.xlsx (Danh mục sản phẩm — tùy chọn)" hint="Đọc tỷ lệ thuế 1% TM, 3% SX, 5% DV…"
              fileName={data.maspFileName ? `${data.maspFileName} (${Object.keys(data.masp.byCode).length + Object.keys(data.masp.byName).length} mục)` : undefined}
              onFile={async (f) => {
                try {
                  update({ masp: await readMaspFile(f), maspFileName: f.name })
                  toast.success("Đã nạp MASP")
                } catch (e) { toast.error("Không đọc được MASP: " + (e instanceof Error ? e.message : e)) }
              }}
              onClear={() => update({ masp: { byCode: {}, byName: {}, rateMeta: {} }, maspFileName: "" })}
            />
            <div className="grid gap-3 md:grid-cols-3">
              <label className="flex flex-col gap-1 text-sm">
                Tiền tố mã hàng tự sản xuất (SX 3%)
                <Input value={data.hkdConfig.sxPrefixes} onChange={(e) => update({ hkdConfig: { ...data.hkdConfig, sxPrefixes: e.target.value } })} />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                Từ khóa cho thuê / BĐS
                <Input value={data.hkdConfig.bdsKeywords} onChange={(e) => update({ hkdConfig: { ...data.hkdConfig, bdsKeywords: e.target.value } })} />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                Ngành mặc định nếu không khớp
                <NativeSelect value={data.hkdConfig.defaultCat} onChange={(e) => update({ hkdConfig: { ...data.hkdConfig, defaultCat: e.target.value } })}>
                  <option value="TM">TM — Thương mại 1%</option>
                  <option value="SX">SX — Sản xuất 3%</option>
                  <option value="DV">DV — Dịch vụ 5%</option>
                </NativeSelect>
              </label>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
