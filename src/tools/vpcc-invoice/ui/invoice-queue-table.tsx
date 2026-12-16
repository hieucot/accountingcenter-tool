import { useEffect, useMemo, useState } from "react"
import { Copy, Download, Eye, Layers, Pencil, Search, Trash2 } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { CopyText, SortableHead, useSort, type SortAccessors } from "@/components/shared/data-table"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { calculateVAT, formatNumber } from "../engine/formatters"
import type { InvoiceItem } from "../engine/types"

interface InvoiceQueueTableProps {
  items: InvoiceItem[]
  onEdit: (item: InvoiceItem) => void
  onDelete: (id: string) => void
  onDeleteMultiple: (ids: string[]) => void
  onDuplicate: (item: InvoiceItem) => void
  onClearAll: () => void
  onExportExcel: (targetItems?: InvoiceItem[]) => void
  onOpenPreview: (targetItems?: InvoiceItem[]) => void
}

function calcPreVat(item: InvoiceItem): number {
  if (item.lineItems && item.lineItems.length > 0) {
    return item.lineItems.reduce(
      (s, l) => s + (l.amount ?? (l.quantity ?? 1) * (l.unitPrice ?? 0)),
      0
    )
  }
  return (item.notaryFee || 0) + (item.serviceFee || 0) * (item.serviceFeeQty ?? 1)
}

function lineCountOf(item: InvoiceItem): number {
  return item.lineItems && item.lineItems.length > 0 ? item.lineItems.length : 2
}

/** "DD/MM/YYYY" -> YYYYMMDD để sắp xếp đúng thứ tự thời gian. */
function dateKey(d: string): number | null {
  const m = d.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  return m ? Number(m[3]) * 10000 + Number(m[2]) * 100 + Number(m[1]) : null
}

const QUEUE_SORT: SortAccessors<InvoiceItem> = {
  stt: (it) => it.stt,
  date: (it) => dateKey(it.date),
  name: (it) => (it.isCompany ? it.companyName || it.name : it.name),
  code: (it) => (it.isCompany ? it.companyTaxCode || it.cccd : it.cccd),
  desc: (it) => it.contractTypeDesc,
  preVat: (it) => calcPreVat(it),
  total: (it) => calcPreVat(it) + calculateVAT(calcPreVat(it), it.vatRate ?? 8),
}

export function InvoiceQueueTable({
  items,
  onEdit,
  onDelete,
  onDeleteMultiple,
  onDuplicate,
  onClearAll,
  onExportExcel,
  onOpenPreview,
}: InvoiceQueueTableProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [search, setSearch] = useState("")
  const [showTwoLineMode, setShowTwoLineMode] = useState(false)

  useEffect(() => {
    setSelectedIds((prev) => prev.filter((id) => items.some((it) => it.id === id)))
  }, [items])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return items
    return items.filter(
      (it) =>
        it.name.toLowerCase().includes(q) ||
        it.cccd.toLowerCase().includes(q) ||
        it.address.toLowerCase().includes(q) ||
        it.contractTypeDesc.toLowerCase().includes(q) ||
        it.date.toLowerCase().includes(q) ||
        (it.companyName && it.companyName.toLowerCase().includes(q)) ||
        (it.companyTaxCode && it.companyTaxCode.toLowerCase().includes(q))
    )
  }, [items, search])
  const { sorted, sort, toggle } = useSort(filtered, QUEUE_SORT)
  const head = { sort, onToggle: toggle }

  const totalExcelRows = useMemo(() => items.reduce((s, it) => s + lineCountOf(it), 0), [items])
  const selectedItems = useMemo(() => items.filter((it) => selectedIds.includes(it.id)), [items, selectedIds])
  const selectedCount = selectedItems.length

  const filteredIds = filtered.map((it) => it.id)
  const allChecked = filteredIds.length > 0 && filteredIds.every((id) => selectedIds.includes(id))

  function toggleAll(checked: boolean) {
    if (checked) {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...filteredIds])))
    } else {
      setSelectedIds((prev) => prev.filter((id) => !filteredIds.includes(id)))
    }
  }

  function toggleOne(id: string, checked: boolean) {
    setSelectedIds((prev) => (checked ? [...prev, id] : prev.filter((x) => x !== id)))
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle>Hàng đợi Hóa đơn ({items.length} hồ sơ)</CardTitle>
          <Badge variant="secondary" className="tabular-nums">
            {totalExcelRows} dòng Excel
          </Badge>
          {selectedCount > 0 && (
            <Badge variant="default" className="tabular-nums">
              Đã chọn {selectedCount}
            </Badge>
          )}
        </div>
        <CardDescription>
          Tích chọn từng hồ sơ để xem trước hoặc xuất Excel MISA meInvoice (.xlsx) theo lô.
        </CardDescription>
        <CardAction className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={showTwoLineMode ? "secondary" : "outline"}
            size="sm"
            onClick={() => setShowTwoLineMode((v) => !v)}
          >
            <Layers data-icon="inline-start" />
            {showTwoLineMode ? "Chế độ gộp" : "Xem chi tiết dòng"}
          </Button>

          {selectedCount > 0 ? (
            <>
              <Button type="button" variant="outline" size="sm" onClick={() => onOpenPreview(selectedItems)}>
                <Eye data-icon="inline-start" />
                Xem trước ({selectedCount})
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  if (confirm(`Xóa ${selectedCount} hồ sơ đã chọn khỏi hàng đợi?`)) {
                    onDeleteMultiple(selectedIds)
                  }
                }}
              >
                <Trash2 data-icon="inline-start" />
                Xóa ({selectedCount})
              </Button>
              <Button type="button" size="sm" onClick={() => onExportExcel(selectedItems)}>
                <Download data-icon="inline-start" />
                Xuất Excel ({selectedCount})
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setSelectedIds([])}>
                Bỏ chọn
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={items.length === 0}
                onClick={() => onOpenPreview(items)}
              >
                <Eye data-icon="inline-start" />
                Xem trước mẫu
              </Button>
              {items.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    if (confirm(`Xóa toàn bộ ${items.length} hồ sơ trong hàng đợi?`)) {
                      onClearAll()
                    }
                  }}
                >
                  <Trash2 data-icon="inline-start" />
                  Xóa tất cả
                </Button>
              )}
              <Button type="button" size="sm" disabled={items.length === 0} onClick={() => onExportExcel(items)}>
                <Download data-icon="inline-start" />
                Xuất Excel (.xlsx)
              </Button>
            </>
          )}
        </CardAction>
      </CardHeader>

      <CardContent className="flex flex-col gap-3">
        <InputGroup className="max-w-md">
          <InputGroupAddon>
            <Search />
          </InputGroupAddon>
          <InputGroupInput
            placeholder="Tìm theo tên khách hàng, CCCD, MST, nội dung..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </InputGroup>

        {filtered.length === 0 ? (
          <div className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">
            {items.length === 0
              ? "Chưa có hồ sơ nào trong hàng đợi. Dán ảnh hợp đồng hoặc nhập biểu mẫu ở trên để thêm."
              : "Không tìm thấy hồ sơ khớp từ khóa."}
          </div>
        ) : (
          <div className="overflow-hidden rounded-lg border">
            <Table sticky maxHeight="max-h-[60vh]">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <Checkbox
                      checked={allChecked}
                      onCheckedChange={(v) => toggleAll(Boolean(v))}
                      aria-label="Chọn tất cả hồ sơ"
                    />
                  </TableHead>
                  <SortableHead label="STT" sortKey="stt" className="w-16" {...head} />
                  <SortableHead label="Ngày lập" sortKey="date" className="w-28" {...head} />
                  <SortableHead label="Khách hàng / Công ty" sortKey="name" {...head} />
                  <SortableHead label="CCCD / MST" sortKey="code" {...head} />
                  <SortableHead label="Nội dung dịch vụ" sortKey="desc" {...head} />
                  <SortableHead label="Chưa VAT" sortKey="preVat" align="right" {...head} />
                  <SortableHead label="Tổng gồm VAT" sortKey="total" align="right" {...head} />
                  <TableHead className="w-28 text-right">Thao tác</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sorted.map((item) => {
                  const preVat = calcPreVat(item)
                  const vat = calculateVAT(preVat, item.vatRate ?? 8)
                  const total = preVat + vat
                  const isChecked = selectedIds.includes(item.id)
                  const lines =
                    item.lineItems && item.lineItems.length > 0
                      ? item.lineItems.map((l) => ({ desc: l.description, amt: l.amount }))
                      : [
                          { desc: item.contractTypeDesc, amt: item.notaryFee || 0 },
                          { desc: "Thù lao", amt: (item.serviceFee || 0) * (item.serviceFeeQty ?? 1) },
                        ]

                  return (
                    <TableRow key={item.id} data-state={isChecked ? "selected" : undefined}>
                      <TableCell>
                        <Checkbox
                          checked={isChecked}
                          onCheckedChange={(v) => toggleOne(item.id, Boolean(v))}
                          aria-label={`Chọn hồ sơ ${item.name}`}
                        />
                      </TableCell>
                      <TableCell className="font-medium tabular-nums">#{item.stt}</TableCell>
                      <TableCell className="tabular-nums">{item.date}</TableCell>
                      <TableCell className="max-w-56 whitespace-normal">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium">{item.isCompany ? item.companyName || item.name : item.name}</span>
                          {item.isCompany && <Badge variant="secondary">Công ty</Badge>}
                        </div>
                        <div className="mt-0.5 truncate text-xs text-muted-foreground" title={item.address}>
                          {item.address}
                        </div>
                      </TableCell>
                      <TableCell>
                        <CopyText
                          value={item.isCompany ? item.companyTaxCode || item.cccd : item.cccd}
                          label={item.isCompany ? "MST" : "CCCD"}
                        />
                      </TableCell>
                      <TableCell className="max-w-72 whitespace-normal">
                        {showTwoLineMode ? (
                          <div className="flex flex-col gap-1">
                            {lines.map((l, i) => (
                              <div key={i} className="flex items-baseline justify-between gap-2 text-xs">
                                <span className="text-foreground">{l.desc}</span>
                                <span className="shrink-0 font-medium tabular-nums text-muted-foreground">
                                  {formatNumber(l.amt)} đ
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="line-clamp-2" title={item.contractTypeDesc}>
                            {item.contractTypeDesc}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{formatNumber(preVat)} đ</TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">
                        {formatNumber(total)} đ
                        <div className="text-xs font-normal text-muted-foreground">VAT {item.vatRate ?? 8}%</div>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button type="button" size="icon-xs" variant="ghost" aria-label="Sửa" onClick={() => onEdit(item)}>
                          <Pencil />
                        </Button>
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="ghost"
                          aria-label="Nhân bản"
                          onClick={() => onDuplicate(item)}
                        >
                          <Copy />
                        </Button>
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="ghost"
                          aria-label="Xóa"
                          onClick={() => onDelete(item.id)}
                        >
                          <Trash2 />
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
