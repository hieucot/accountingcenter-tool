import { useEffect, useState } from "react"
import { Plus, Trash2 } from "lucide-react"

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
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { formatNumber, standardizeContractDesc } from "../engine/formatters"
import type { InvoiceItem, InvoiceLineItem } from "../engine/types"

interface EditDossierDialogProps {
  open: boolean
  item: InvoiceItem | null
  onOpenChange: (open: boolean) => void
  onSave: (updated: InvoiceItem) => void
}

export function EditDossierDialog({ open, item, onOpenChange, onSave }: EditDossierDialogProps) {
  const [form, setForm] = useState<InvoiceItem | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setForm(item ? structuredClone(item) : null)
    setError(null)
  }, [item, open])

  if (!form) return null
  const current = form
  const lineItems = current.lineItems ?? []
  const hasMultiLines = lineItems.length > 0

  function updateLine(idx: number, patch: Partial<InvoiceLineItem>) {
    const next = [...lineItems]
    const merged = { ...next[idx], ...patch }
    if (patch.quantity !== undefined || patch.unitPrice !== undefined) {
      merged.amount = (Number(merged.quantity) || 0) * (Number(merged.unitPrice) || 0)
    }
    next[idx] = merged
    setForm({ ...current, lineItems: next })
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault()
    const finalDesc = standardizeContractDesc(current.contractTypeDesc || "")
    if (current.isCompany) {
      const cName = (current.companyName || current.name || "").trim().toUpperCase()
      if (!cName) {
        setError("Vui lòng nhập Tên Công ty / Tổ chức.")
        return
      }
      onSave({
        ...current,
        name: cName,
        companyName: cName,
        contractTypeDesc: finalDesc,
        companyTaxCode: (current.companyTaxCode || current.cccd).trim(),
        companyAddress: (current.companyAddress || current.address).trim(),
      })
    } else {
      if (!current.name.trim()) {
        setError("Vui lòng nhập họ tên người mua hàng.")
        return
      }
      onSave({
        ...current,
        name: current.name.trim().toUpperCase(),
        contractTypeDesc: finalDesc,
      })
    }
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] flex-col gap-0 p-0 sm:max-w-3xl">
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle>Chỉnh sửa hồ sơ #{current.stt}</DialogTitle>
          <DialogDescription>Cập nhật thông tin khách hàng và các dòng phí dịch vụ công chứng.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSave} className="flex flex-1 flex-col gap-4 overflow-y-auto px-6 py-4">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              STT hóa đơn
              <Input
                type="number"
                min={1}
                className="tabular-nums"
                value={current.stt}
                onChange={(e) => setForm({ ...current, stt: Number(e.target.value) || 1 })}
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Ngày lập (DD/MM/YYYY)
              <Input
                className="tabular-nums"
                value={current.date}
                onChange={(e) => setForm({ ...current, date: e.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Thuế suất GTGT (%)
              <Input
                type="number"
                min={0}
                className="tabular-nums"
                value={current.vatRate}
                onChange={(e) => setForm({ ...current, vatRate: Number(e.target.value) || 0 })}
              />
            </label>
          </div>

          <Tabs
            value={current.isCompany ? "company" : "individual"}
            onValueChange={(v) => setForm({ ...current, isCompany: v === "company" })}
          >
            <TabsList>
              <TabsTrigger value="individual">Cá nhân</TabsTrigger>
              <TabsTrigger value="company">Công ty</TabsTrigger>
            </TabsList>
          </Tabs>

          {current.isCompany ? (
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="flex flex-col gap-1.5 text-sm font-medium sm:col-span-2">
                Tên Công ty *
                <Input
                  value={current.companyName || current.name}
                  onChange={(e) => {
                    const upper = e.target.value.toUpperCase()
                    setForm({ ...current, companyName: upper, name: upper })
                  }}
                />
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Mã số thuế *
                <Input
                  className="tabular-nums"
                  value={current.companyTaxCode || current.cccd}
                  onChange={(e) => {
                    const val = e.target.value.trim()
                    setForm({ ...current, companyTaxCode: val, cccd: val })
                  }}
                />
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium sm:col-span-3">
                Địa chỉ trụ sở *
                <Input
                  value={current.companyAddress || current.address}
                  onChange={(e) => setForm({ ...current, companyAddress: e.target.value, address: e.target.value })}
                />
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium sm:col-span-3">
                Người đại diện mua hàng
                <Input
                  value={current.buyerPersonName || ""}
                  onChange={(e) => setForm({ ...current, buyerPersonName: e.target.value.toUpperCase() })}
                />
              </label>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="flex flex-col gap-1.5 text-sm font-medium sm:col-span-2">
                Họ tên người mua hàng *
                <Input
                  value={current.name}
                  onChange={(e) => setForm({ ...current, name: e.target.value.toUpperCase() })}
                />
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Số CCCD *
                <Input
                  className="tabular-nums"
                  value={current.cccd}
                  onChange={(e) => setForm({ ...current, cccd: e.target.value })}
                />
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium sm:col-span-3">
                Địa chỉ thường trú *
                <Input
                  value={current.address}
                  onChange={(e) => setForm({ ...current, address: e.target.value })}
                />
              </label>
            </div>
          )}

          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Nội dung hàng hóa / dịch vụ *
            <Textarea
              rows={3}
              value={current.contractTypeDesc}
              onChange={(e) => setForm({ ...current, contractTypeDesc: e.target.value })}
            />
          </label>

          <Separator />

          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold">Biểu phí chi tiết</span>
            {!hasMultiLines ? (
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() =>
                  setForm({
                    ...current,
                    lineItems: [
                      {
                        id: `l1-${Date.now()}`,
                        description: current.contractTypeDesc || "Phí công chứng",
                        unit: "Bộ",
                        quantity: 1,
                        unitPrice: current.notaryFee || 0,
                        amount: current.notaryFee || 0,
                      },
                      {
                        id: `l2-${Date.now()}`,
                        description: "Thù lao",
                        unit: "Bộ",
                        quantity: current.serviceFeeQty || 1,
                        unitPrice: current.serviceFee || 0,
                        amount: (current.serviceFeeQty || 1) * (current.serviceFee || 0),
                        isServiceFee: true,
                      },
                    ],
                  })
                }
              >
                Chuyển sang nhiều dòng
              </Button>
            ) : (
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() =>
                    setForm({
                      ...current,
                      lineItems: [
                        ...lineItems,
                        {
                          id: `l-${Date.now()}`,
                          description: "Phí công chứng dịch vụ",
                          unit: "Bộ",
                          quantity: 1,
                          unitPrice: 50000,
                          amount: 50000,
                        },
                      ],
                    })
                  }
                >
                  <Plus data-icon="inline-start" /> Thêm dòng
                </Button>
                <Button type="button" size="xs" variant="ghost" onClick={() => setForm({ ...current, lineItems: [] })}>
                  Về 2 dòng chuẩn
                </Button>
              </div>
            )}
          </div>

          {!hasMultiLines ? (
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Phí công chứng (đ)
                <Input
                  type="number"
                  min={0}
                  step={10000}
                  className="tabular-nums"
                  value={current.notaryFee}
                  onChange={(e) => setForm({ ...current, notaryFee: Number(e.target.value) || 0 })}
                />
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Thù lao (đơn giá)
                <Input
                  type="number"
                  min={0}
                  step={10000}
                  className="tabular-nums"
                  value={current.serviceFee}
                  onChange={(e) => setForm({ ...current, serviceFee: Number(e.target.value) || 0 })}
                />
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                SL thù lao
                <Input
                  type="number"
                  min={1}
                  className="tabular-nums"
                  value={current.serviceFeeQty ?? 1}
                  onChange={(e) => setForm({ ...current, serviceFeeQty: Math.max(1, Number(e.target.value) || 1) })}
                />
              </label>
            </div>
          ) : (
            <div className="overflow-hidden rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-[220px] px-2">Nội dung</TableHead>
                    <TableHead className="w-[72px] min-w-[72px] px-2 text-right">SL</TableHead>
                    <TableHead className="w-[128px] min-w-[128px] px-2 text-right">Đơn giá</TableHead>
                    <TableHead className="w-[110px] min-w-[110px] px-2 text-right">Thành tiền</TableHead>
                    <TableHead className="w-10 px-2 text-right" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lineItems.map((line, idx) => (
                    <TableRow key={line.id}>
                      <TableCell className="px-2 py-2 align-top whitespace-normal">
                        <Textarea
                          rows={2}
                          className="min-h-8 resize-y py-1.5 text-sm leading-snug"
                          value={line.description}
                          onChange={(e) => updateLine(idx, { description: e.target.value })}
                        />
                      </TableCell>
                      <TableCell className="px-2 py-2 align-top">
                        <Input
                          type="number"
                          min={1}
                          className="h-8 px-2 text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                          value={line.quantity}
                          onChange={(e) => updateLine(idx, { quantity: Number(e.target.value) || 0 })}
                        />
                      </TableCell>
                      <TableCell className="px-2 py-2 align-top">
                        <Input
                          type="number"
                          min={0}
                          step={10000}
                          className="h-8 px-2 text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                          value={line.unitPrice}
                          onChange={(e) => updateLine(idx, { unitPrice: Number(e.target.value) || 0 })}
                        />
                      </TableCell>
                      <TableCell className="px-2 py-2 pt-3 text-right font-medium tabular-nums whitespace-nowrap">
                        {formatNumber(line.amount)}
                      </TableCell>
                      <TableCell className="px-2 py-2 pt-2.5 text-right">
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="ghost"
                          aria-label="Xóa dòng"
                          onClick={() => setForm({ ...current, lineItems: lineItems.filter((_, i) => i !== idx) })}
                        >
                          <Trash2 />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          <DialogFooter className="border-t pt-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Hủy
            </Button>
            <Button type="submit">Lưu thay đổi</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
