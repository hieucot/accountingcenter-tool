import { useEffect, useState } from "react"
import { useSearchParams } from "react-router-dom"
import { ArrowLeft, ArrowRight, Check } from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { getCase, type ToolCase } from "@/lib/case-storage"
import { cn } from "@/lib/utils"
import { missingRequired } from "./engine/detect"
import { schemaFor } from "./engine/schemas"
import { caseTitle, newBangKe, useComputed, type BangKeData } from "./state"
import { CaseBar } from "@/components/case-bar"
import { StepMapping } from "./ui/step-mapping"
import { StepResult } from "./ui/step-result"
import { StepReview } from "./ui/step-review"
import { StepUpload } from "./ui/step-upload"

const STEPS = [
  { title: "1. Nạp file & Kỳ", desc: "Chọn chế độ, kỳ và file Extool" },
  { title: "2. Ánh xạ cột", desc: "Kiểm tra cột tự nhận diện" },
  { title: "3. Rà soát cảnh báo", desc: "Xử lý HĐ thay thế, ngành nghề" },
  { title: "4. Kết quả & Xuất Excel", desc: "Đối chiếu và tải file" },
]

export default function BangKeTool() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [data, setData] = useState<BangKeData>(newBangKe)
  const [activeCaseId, setActiveCaseId] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)

  // Nạp Case từ URL (?case=...) nếu có
  useEffect(() => {
    const cid = searchParams.get("case")
    if (!cid || cid === activeCaseId) return
    getCase<BangKeData>(cid).then((c) => {
      if (c && c.toolId === "bang-ke") {
        setData(c.data)
        setActiveCaseId(c.id)
        setDirty(false)
      }
    })
  }, [searchParams, activeCaseId])

  const update = (patch: Partial<BangKeData>) => {
    setData((prev) => ({ ...prev, ...patch }))
    setDirty(true)
  }

  const hasFile = Boolean(data.sales || data.purchase)
  const missingSales = data.sales ? missingRequired(schemaFor(data.mode, "sales"), data.sales.mapping) : []
  const missingPurch = data.purchase ? missingRequired(schemaFor(data.mode, "purchase"), data.purchase.mapping) : []
  const hasMissingCols = missingSales.length > 0 || missingPurch.length > 0

  const computed = useComputed(data, hasFile && !hasMissingCols && data.step >= 2)
  const todoCount = computed
    ? computed.findings.filter((f) =>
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
      return
    }
    update({ step: target })
  }

  function handleLoadCase(c: ToolCase<BangKeData>) {
    setData(c.data)
    setActiveCaseId(c.id)
    setDirty(false)
    setSearchParams({ case: c.id }, { replace: true })
    toast.success(`Đã mở Case "${c.name}"`)
  }

  function handleSavedCase(c: ToolCase<BangKeData>) {
    setActiveCaseId(c.id)
    setDirty(false)
    setSearchParams({ case: c.id }, { replace: true })
  }

  function handleNewCase() {
    setData(newBangKe())
    setActiveCaseId(null)
    setDirty(false)
    setSearchParams({}, { replace: true })
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Xử lý Bảng Kê Hóa Đơn</h1>
          <p className="text-sm text-muted-foreground">
            Quy đổi file Extool / taihoadon.online sang bảng kê chuẩn, rà soát HĐ thay thế &amp; lệch tiền.
          </p>
        </div>
      </div>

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

      {/* Stepper */}
      <div className="grid gap-2 sm:grid-cols-4">
        {STEPS.map((s, idx) => {
          const active = data.step === idx
          const done = data.step > idx
          return (
            <button
              key={s.title}
              type="button"
              onClick={() => goStep(idx)}
              className={cn(
                "flex flex-col gap-0.5 rounded-xl border p-3 text-left transition-colors",
                active ? "border-primary bg-primary/5" : "hover:bg-muted/50",
                done && "border-emerald-500/40"
              )}
            >
              <div className="flex items-center justify-between gap-2 text-sm font-medium">
                <span>{s.title}</span>
                {done && <Check className="size-4 text-emerald-600" />}
                {idx === 2 && computed && todoCount > 0 && (
                  <Badge variant="destructive" className="h-5 px-1.5 text-xs">
                    {todoCount}
                  </Badge>
                )}
              </div>
              <span className="text-xs text-muted-foreground">{s.desc}</span>
            </button>
          )
        })}
      </div>

      {/* Step Content */}
      {data.step === 0 && <StepUpload data={data} update={update} />}
      {data.step === 1 && <StepMapping data={data} update={update} />}
      {data.step === 2 && computed && <StepReview data={data} computed={computed} update={update} />}
      {data.step === 3 && computed && <StepResult data={data} computed={computed} />}

      {/* Footer Nav */}
      <div className="flex items-center justify-between border-t pt-4">
        <Button variant="outline" disabled={data.step === 0} onClick={() => goStep(data.step - 1)}>
          <ArrowLeft /> Quay lại
        </Button>
        {data.step < 3 && (
          <Button onClick={() => goStep(data.step + 1)}>
            Tiếp tục <ArrowRight />
          </Button>
        )}
      </div>
    </div>
  )
}
