import { Plus, Search, Trash2, Copy, ListPlus, Send } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { calculateVAT, formatNumber, formatVND } from "../engine/formatters"
import type { CandidateParty, InvoiceLineItem } from "../engine/types"

const NOTARY_FEE_PRESETS = [50000, 100000, 200000, 350000, 500000, 800000, 1000000, 1500000]
const VAT_PRESETS = [8, 10, 0]

export interface DossierFormProps {
  name: string
  setName: (v: string) => void
  cccd: string
  setCccd: (v: string) => void
  address: string
  setAddress: (v: string) => void
  contractTypeDesc: string
  setContractTypeDesc: (v: string) => void
  notaryFee: number
  setNotaryFee: (v: number) => void
  serviceFee: number
  setServiceFee: (v: number) => void
  serviceFeeQty: number
  setServiceFeeQty: (v: number) => void
  vatRate: number
  setVatRate: (v: number) => void
  lineItems: InvoiceLineItem[]
  setLineItems: (items: InvoiceLineItem[]) => void
  isCompany: boolean
  setIsCompany: (v: boolean) => void
  companyName: string
  setCompanyName: (v: string) => void
  companyTaxCode: string
  setCompanyTaxCode: (v: string) => void
  companyAddress: string
  setCompanyAddress: (v: string) => void
  hasExtractedData: boolean
  hasImage: boolean
  isProcessing: boolean
  candidateParties: CandidateParty[]
  onSelectCandidate: (c: CandidateParty) => void
  onReExtractByName: (targetName: string) => void
  onAddDossier: () => void
}

export function DossierForm({
  name,
  setName,
  cccd,
  setCccd,
  address,
  setAddress,
  contractTypeDesc,
  setContractTypeDesc,
  notaryFee,
  setNotaryFee,
  serviceFee,
  setServiceFee,
  serviceFeeQty,
  setServiceFeeQty,
  vatRate,
  setVatRate,
  lineItems,
  setLineItems,
  isCompany,
  setIsCompany,
  companyName,
  setCompanyName,
  companyTaxCode,
  setCompanyTaxCode,
  companyAddress,
  setCompanyAddress,
  hasExtractedData,
  hasImage,
  isProcessing,
  candidateParties,
  onSelectCandidate,
  onReExtractByName,
  onAddDossier,
}: DossierFormProps) {
  const hasMultiLines = lineItems.length > 0

  const subTotal = hasMultiLines
    ? lineItems.reduce((sum, item) => sum + (Number(item.amount) || (Number(item.quantity) || 1) * (Number(item.unitPrice) || 0)), 0)
    : (Number(notaryFee) || 0) + (Number(serviceFee) || 0) * (Number(serviceFeeQty) || 1)

  const vatAmount = calculateVAT(subTotal, Number(vatRate) || 0)
  const grandTotal = subTotal + vatAmount

  function switchMode(next: "individual" | "company") {
    const nextIsCompany = next === "company"
    setIsCompany(nextIsCompany)
    if (nextIsCompany) {
      if (!companyName && name) setCompanyName(name)
      if (!companyTaxCode && cccd) setCompanyTaxCode(cccd)
      if (!companyAddress && address) setCompanyAddress(address)
    } else {
      if (!name && companyName) setName(companyName)
      if (!cccd && companyTaxCode) setCccd(companyTaxCode)
      if (!address && companyAddress) setAddress(companyAddress)
    }
  }

  function enableMultiLines() {
    setLineItems([
      {
        id: `line-1-${Date.now()}`,
        description: contractTypeDesc || "Phí công chứng Hợp đồng",
        unit: "Bộ",
        quantity: 1,
        unitPrice: notaryFee || 50000,
        amount: notaryFee || 50000,
      },
      {
        id: `line-2-${Date.now()}`,
        description: "Thù lao",
        unit: "Bộ",
        quantity: serviceFeeQty || 1,
        unitPrice: serviceFee || 200000,
        amount: (serviceFeeQty || 1) * (serviceFee || 200000),
        isServiceFee: true,
      },
    ])
  }

  function addLineItem(isService = false) {
    const unitPrice = isService ? serviceFee || 200000 : 50000
    setLineItems([
      ...lineItems,
      {
        id: `line-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        description: isService ? "Thù lao" : contractTypeDesc || "Phí công chứng dịch vụ",
        unit: "Bộ",
        quantity: 1,
        unitPrice,
        amount: unitPrice,
        isServiceFee: isService,
      },
    ])
  }

  function updateLine(index: number, patch: Partial<InvoiceLineItem>) {
    const next = [...lineItems]
    const merged = { ...next[index], ...patch }
    if (patch.quantity !== undefined || patch.unitPrice !== undefined) {
      merged.amount = (Number(merged.quantity) || 0) * (Number(merged.unitPrice) || 0)
    }
    next[index] = merged
    setLineItems(next)
  }

  function duplicateLine(index: number) {
    const cloned: InvoiceLineItem = {
      ...lineItems[index],
      id: `line-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    }
    const next = [...lineItems]
    next.splice(index + 1, 0, cloned)
    setLineItems(next)
  }

  function removeLine(index: number) {
    setLineItems(lineItems.filter((_, i) => i !== index))
  }

  return (
    <Card className="flex h-full flex-col">
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle>2. Thông tin hồ sơ &amp; Biểu phí</CardTitle>
          <Badge variant={hasExtractedData ? "default" : "secondary"}>
            {hasExtractedData ? "Đã bóc tách AI" : "Nhập / Dán ảnh"}
          </Badge>
        </div>
        <CardDescription>Kiểm tra thông tin khách hàng và phí dịch vụ trước khi thêm vào hàng đợi.</CardDescription>
        <CardAction>
          <Tabs value={isCompany ? "company" : "individual"} onValueChange={(v) => switchMode(v as "individual" | "company")}>
            <TabsList>
              <TabsTrigger value="individual">Cá nhân</TabsTrigger>
              <TabsTrigger value="company">Công ty</TabsTrigger>
            </TabsList>
          </Tabs>
        </CardAction>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col gap-4">
        {!isCompany && candidateParties.length > 0 && (
          <div className="flex flex-col gap-1.5 rounded-lg border bg-muted/30 p-2.5">
            <span className="text-xs font-medium text-muted-foreground">
              Chọn người xuất hóa đơn ({candidateParties.length} bên trong hợp đồng):
            </span>
            <div className="flex flex-wrap gap-1.5">
              {candidateParties.map((p, idx) => (
                <Button
                  key={`${p.name}-${idx}`}
                  type="button"
                  size="xs"
                  variant={name.trim().toUpperCase() === p.name.trim().toUpperCase() ? "default" : "outline"}
                  onClick={() => onSelectCandidate(p)}
                >
                  {p.name}
                  {p.role ? ` · ${p.role}` : ""}
                </Button>
              ))}
            </div>
          </div>
        )}

        {isCompany ? (
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1.5 text-sm font-medium sm:col-span-2">
              Tên Công ty / Tổ chức *
              <Input
                value={companyName}
                onChange={(e) => {
                  const upper = e.target.value.toUpperCase()
                  setCompanyName(upper)
                  setName(upper)
                }}
                placeholder="VD: CÔNG TY TNHH ĐẦU TƯ PHÁT TRIỂN KIM ĐIỀN"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Mã số thuế *
              <Input
                className="tabular-nums"
                value={companyTaxCode}
                onChange={(e) => {
                  const val = e.target.value.trim()
                  setCompanyTaxCode(val)
                  setCccd(val)
                }}
                placeholder="VD: 3603772530"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium sm:col-span-3">
              Địa chỉ trụ sở (Cột D) *
              <Input
                value={companyAddress}
                onChange={(e) => {
                  setCompanyAddress(e.target.value)
                  setAddress(e.target.value)
                }}
                placeholder="VD: Số 12 Đường 3/2, Phường 12, Quận 10, TP. Hồ Chí Minh"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium sm:col-span-3">
              Người đại diện mua hàng (tùy chọn — Cột F)
              <Input
                value={name !== companyName ? name : ""}
                onChange={(e) => setName(e.target.value.toUpperCase())}
                placeholder="VD: NGUYỄN VĂN A"
              />
            </label>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="vpcc-buyer-name" className="text-sm font-medium">
                  Họ tên người mua hàng *
                </label>
                {hasImage && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    disabled={isProcessing || !name.trim()}
                    onClick={() => onReExtractByName(name.trim())}
                  >
                    <Search data-icon="inline-start" />
                    Tìm lại theo tên
                  </Button>
                )}
              </div>
              <Input
                id="vpcc-buyer-name"
                value={name}
                onChange={(e) => setName(e.target.value.toUpperCase())}
                placeholder="VD: NGUYỄN HOÀNG LUÂN"
              />
            </div>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Số CCCD (12 số) *
              <Input
                className="tabular-nums"
                value={cccd}
                onChange={(e) => setCccd(e.target.value)}
                placeholder="079090001234"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium sm:col-span-3">
              Địa chỉ thường trú *
              <Input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="VD: Tổ 14, ấp Xóm Gốc, phường Long Thành, tỉnh Đồng Nai"
              />
            </label>
          </div>
        )}

        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Nội dung hàng hóa / dịch vụ công chứng (Cột L) *
          <Textarea
            rows={3}
            value={contractTypeDesc}
            onChange={(e) => setContractTypeDesc(e.target.value)}
            placeholder="Phí công chứng Hợp đồng chuyển nhượng quyền sử dụng đất giữa ..."
          />
        </label>

        <Separator />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-semibold">Biểu phí &amp; Thuế GTGT</span>
          {!hasMultiLines ? (
            <Button type="button" variant="outline" size="xs" onClick={enableMultiLines}>
              <ListPlus data-icon="inline-start" />
              Chế độ nhiều dòng
            </Button>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              <Button type="button" variant="outline" size="xs" onClick={() => addLineItem(false)}>
                <Plus data-icon="inline-start" /> Thêm dòng phí
              </Button>
              <Button type="button" variant="outline" size="xs" onClick={() => addLineItem(true)}>
                <Plus data-icon="inline-start" /> Thêm thù lao
              </Button>
              <Button type="button" variant="ghost" size="xs" onClick={() => setLineItems([])}>
                Về 2 dòng chuẩn
              </Button>
            </div>
          )}
        </div>

        {!hasMultiLines ? (
          <div className="flex flex-col gap-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Phí công chứng (đ)
                <Input
                  type="number"
                  min={0}
                  step={10000}
                  className="tabular-nums"
                  value={notaryFee}
                  onChange={(e) => setNotaryFee(Number(e.target.value) || 0)}
                />
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Thù lao (đơn giá)
                <Input
                  type="number"
                  min={0}
                  step={10000}
                  className="tabular-nums"
                  value={serviceFee}
                  onChange={(e) => setServiceFee(Number(e.target.value) || 0)}
                />
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                SL thù lao
                <Input
                  type="number"
                  min={1}
                  className="tabular-nums"
                  value={serviceFeeQty}
                  onChange={(e) => setServiceFeeQty(Math.max(1, Number(e.target.value) || 1))}
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-muted-foreground">Mức phí nhanh:</span>
              {NOTARY_FEE_PRESETS.map((val) => (
                <Button
                  key={val}
                  type="button"
                  size="xs"
                  variant={notaryFee === val ? "default" : "outline"}
                  className="tabular-nums"
                  onClick={() => setNotaryFee(val)}
                >
                  {formatNumber(val)}
                </Button>
              ))}
            </div>
          </div>
        ) : (
          <div className="overflow-hidden rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="min-w-[220px] px-2">Nội dung dòng hàng</TableHead>
                  <TableHead className="w-[72px] min-w-[72px] px-2 text-right">SL</TableHead>
                  <TableHead className="w-[128px] min-w-[128px] px-2 text-right">Đơn giá</TableHead>
                  <TableHead className="w-[110px] min-w-[110px] px-2 text-right">Thành tiền</TableHead>
                  <TableHead className="w-[68px] min-w-[68px] px-2 text-right">Thao tác</TableHead>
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
                      <div className="inline-flex items-center justify-end gap-0.5">
                        <Button type="button" size="icon-xs" variant="ghost" aria-label="Nhân bản dòng" onClick={() => duplicateLine(idx)}>
                          <Copy />
                        </Button>
                        <Button type="button" size="icon-xs" variant="ghost" aria-label="Xóa dòng" onClick={() => removeLine(idx)}>
                          <Trash2 />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 p-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">Thuế suất GTGT:</span>
            {VAT_PRESETS.map((rate) => (
              <Button
                key={rate}
                type="button"
                size="xs"
                variant={vatRate === rate ? "default" : "outline"}
                className="tabular-nums"
                onClick={() => setVatRate(rate)}
              >
                {rate}%
              </Button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-sm tabular-nums">
            <span className="text-muted-foreground">
              Chưa VAT: <strong className="font-semibold text-foreground">{formatVND(subTotal)}</strong>
            </span>
            <span className="text-muted-foreground">
              VAT ({vatRate}%): <strong className="font-semibold text-foreground">{formatVND(vatAmount)}</strong>
            </span>
            <span className="text-muted-foreground">
              Tổng cộng: <strong className="font-semibold text-foreground">{formatVND(grandTotal)}</strong>
            </span>
          </div>
        </div>

        <Button type="button" className="mt-auto w-full" onClick={onAddDossier}>
          <Send data-icon="inline-start" />
          Thêm vào hàng đợi hóa đơn
        </Button>
      </CardContent>
    </Card>
  )
}
