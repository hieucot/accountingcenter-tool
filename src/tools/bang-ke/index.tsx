import { useEffect, useRef, useState } from "react"
import { useSearchParams } from "react-router-dom"
import { ArrowLeft, ArrowRight, Check } from "lucide-react"
import { toast } from "sonner"

import { CaseBar } from "@/components/shared/case-bar"
import { PageHeader } from "@/components/layout/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { getCase, type ToolCase } from "@/lib/case-storage"
import { cn } from "@/lib/utils"
import { missingRequired } from "./engine/detect"
import { periodLabel } from "./engine/period"
import { schemaFor } from "./engine/schemas"
import { caseTitle, newBangKe, useComputed, type BangKeData } from "./state"
import { StepResult } from "./ui/step-result"
import { StepReview } from "./ui/step-review"
import { StepUpload } from "./ui/step-upload"

const STEPS = [
  { title: "1. Nạp file & Thiết lập", desc: "Chế độ, kỳ kê khai và file nguồn" },
  { title: "2. Rà soát & Xử lý", desc: "Ánh xạ cột, HĐ thay thế, ngành nghề" },
  { title: "3. Kết quả & Xuất Excel", desc: "Đối chiếu, xem trước và tải file" },
]

export default function BangKeTool() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [data, setData] = useState<BangKeData>(newBangKe)
  const [activeCaseId, setActiveCaseId] = useState<string | null>(null)
  const activeCaseIdRef = useRef<string | null>(null)
  const [dirty, setDirty] = useState(false)

  // Nạp Case từ URL (?case=...) chỉ khi tham số URL thay đổi (tránh race khi bấm Case mới)
  const urlCaseId = searchParams.get("case")
  useEffect(() => {
    if (!urlCaseId || urlCaseId === activeCaseIdRef.current) return
    let cancelled = false
    getCase<BangKeData>(urlCaseId).then((c) => {
      if (cancelled) return
      if (c && c.toolId === "bang-ke") {
        activeCaseIdRef.current = c.id
        setData({ ...c.data, step: Math.min(Math.max(c.data.step ?? 0, 0), 2) })
        setActiveCaseId(c.id)
        setDirty(false)
      }
    })
    return () => {
      cancelled = true
    }
  }, [urlCaseId])

  const update = (patch: Partial<BangKeData>) => {
    setData((prev) => ({ ...prev, ...patch }))
    setDirty(true)
  }

  const step = Math.min(Math.max(data.step ?? 0, 0), 2)
  const hasFile = Boolean(data.sales || data.purchase)
  const missingSales = data.sales ? missingRequired(schemaFor(data.mode, "sales"), data.sales.mapping) : []
  const missingPurch = data.purchase ? missingRequired(schemaFor(data.mode, "purchase"), data.purchase.mapping) : []
  const hasMissingCols = missingSales.length > 0 || missingPurch.length > 0

  const computed = useComputed(data, hasFile && !hasMissingCols && step >= 1)
  const todoCount = computed
    ? computed.findings.filter(
        (f) =>
          f.needsDecision &&
          (f.kind === "replace-period"
            ? !data.overrides[f.direction]?.[f.invKey!]
            : f.kind === "category"
              ? !data.catOverrides[f.productKey!]
              : true)
      ).length
    : 0

  function goStep(target: number) {
    if (target >= 1 && !hasFile) {
      toast.error("Vui lòng nạp ít nhất 1 file Bán ra hoặc Mua vào trước.")
      return
    }
    if (target >= 2 && hasMissingCols) {
      toast.error("Vẫn còn cột bắt buộc chưa được ánh xạ ở Bước 2.")
      update({ step: 1 })
      return
    }
    update({ step: Math.min(Math.max(target, 0), 2) })
  }

  function handleLoadCase(c: ToolCase<BangKeData>) {
    activeCaseIdRef.current = c.id
    setData({ ...c.data, step: Math.min(Math.max(c.data.step ?? 0, 0), 2) })
    setActiveCaseId(c.id)
    setDirty(false)
    setSearchParams({ case: c.id }, { replace: true })
    toast.success(`Đã mở Case "${c.name}"`)
  }

  function handleSavedCase(c: ToolCase<BangKeData>) {
    activeCaseIdRef.current = c.id
    setActiveCaseId(c.id)
    setDirty(false)
    setSearchParams({ case: c.id }, { replace: true })
  }

  function handleNewCase() {
    activeCaseIdRef.current = null
    setData(newBangKe())
    setActiveCaseId(null)
    setDirty(false)
    if (searchParams.has("case")) {
      const next = new URLSearchParams(searchParams)
      next.delete("case")
      setSearchParams(next, { replace: true })
    }
    toast.success("Đã tạo phiên làm việc mới")
  }

  const salesCount = data.sales ? Math.max(0, data.sales.rawRows.length - data.sales.headerRowIdx - 1) : 0
  const purchCount = data.purchase ? Math.max(0, data.purchase.rawRows.length - data.purchase.headerRowIdx - 1) : 0

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Xử lý Bảng Kê Hóa Đơn"
        description="Quy đổi file Extool / taihoadon.online sang bảng kê chuẩn, rà soát HĐ thay thế & lệch tiền."
      />

      <CaseBar<BangKeData>
        toolId="bang-ke"
        activeId={activeCaseId}
        dirty={dirty}
        defaultName={caseTitle(data)}
        getData={() => data}
        onLoad={handleLoadCase}
        onSaved={handleSavedCase}
        onNew={handleNewCase}
      />

      {/* Stepper 3 bước */}
      <div className="grid gap-2 sm:grid-cols-3">
        {STEPS.map((s, idx) => {
          const active = step === idx
          const done = step > idx
          return (
            <button
              key={s.title}
              type="button"
              onClick={() => goStep(idx)}
              className={cn(
                "flex flex-col gap-0.5 rounded-lg border p-3 text-left transition-colors",
                active ? "border-primary bg-primary/5" : "hover:bg-muted/50",
                done && "border-emerald-500/40"
              )}
            >
              <div className="flex items-center justify-between gap-2 text-sm font-semibold">
                <span>{s.title}</span>
                <span className="flex items-center gap-1">
                  {idx === 1 && hasFile && hasMissingCols && (
                    <Badge variant="destructive">Thiếu cột</Badge>
                  )}
                  {idx === 1 && computed && todoCount > 0 && (
                    <Badge variant="destructive">{todoCount}</Badge>
                  )}
                  {done && <Check className="size-4 text-emerald-600" />}
                </span>
              </div>
              <span className="text-xs text-muted-foreground">{s.desc}</span>
            </button>
          )
        })}
      </div>

      {/* Thanh tóm tắt ngữ cảnh luôn hiển thị */}
      {(hasFile || data.customer.trim()) && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 px-3 py-2 text-xs">
          <span className="font-medium text-foreground">{data.customer.trim() || "Khách hàng chưa đặt tên"}</span>
          <Separator orientation="vertical" className="h-3.5" />
          <Badge variant="outline">{data.mode === "company" ? "Công ty (GTGT)" : "Hộ kinh doanh"}</Badge>
          <Badge variant="secondary">{periodLabel(data.period)}</Badge>
          {data.sales && (
            <Badge variant="outline">Bán ra: {salesCount.toLocaleString("vi-VN")} dòng</Badge>
          )}
          {data.purchase && (
            <Badge variant="outline">Mua vào: {purchCount.toLocaleString("vi-VN")} dòng</Badge>
          )}
          <div className="ml-auto flex items-center gap-1.5">
            {hasMissingCols ? (
              <Badge variant="destructive">Còn thiếu cột bắt buộc</Badge>
            ) : computed && todoCount > 0 ? (
              <Badge variant="default">Cần quyết định: {todoCount}</Badge>
            ) : hasFile ? (
              <Badge variant="secondary">Sẵn sàng xuất</Badge>
            ) : null}
          </div>
        </div>
      )}

      {/* Nội dung bước */}
      {step === 0 && <StepUpload data={data} update={update} />}
      {step === 1 && (
        <StepReview
          data={data}
          computed={computed}
          hasMissingCols={hasMissingCols}
          update={update}
          onGoResult={() => goStep(2)}
        />
      )}
      {step === 2 && computed && <StepResult data={data} computed={computed} />}

      {/* Điều hướng dưới trang */}
      <Separator />
      <div className="flex items-center justify-between">
        <Button variant="outline" disabled={step === 0} onClick={() => goStep(step - 1)}>
          <ArrowLeft data-icon="inline-start" /> Quay lại
        </Button>
        {step < 2 && (
          <Button onClick={() => goStep(step + 1)}>
            {step === 0 ? "Tiếp tục rà soát" : "Xem kết quả & Xuất Excel"}
            <ArrowRight data-icon="inline-end" />
          </Button>
        )}
      </div>
    </div>
  )
}
