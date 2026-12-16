import { Download } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { generateMisaTwoLineData } from "../engine/excel-export"
import { formatNumber } from "../engine/formatters"
import type { InvoiceItem } from "../engine/types"

interface ExcelPreviewDialogProps {
  open: boolean
  items: InvoiceItem[]
  onOpenChange: (open: boolean) => void
  onExport: (items: InvoiceItem[]) => void
}

export function ExcelPreviewDialog({ open, items, onOpenChange, onExport }: ExcelPreviewDialogProps) {
  const rows = generateMisaTwoLineData(items)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[88vh] w-[95vw] max-w-6xl flex-col gap-0 p-0 sm:max-w-6xl">
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle>
            Xem trước File Excel MISA meInvoice ({items.length} hồ sơ · {rows.length} dòng)
          </DialogTitle>
          <DialogDescription>
            Định dạng đúng 16 cột chuẩn nhập hàng loạt vào MISA meInvoice (tổng tiền thuế đặt tại dòng đầu tiên của mỗi hóa đơn).
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-auto p-4">
          <div className="overflow-hidden rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>STT (*)</TableHead>
                  <TableHead>Ngày HĐ</TableHead>
                  <TableHead>Tên khách hàng</TableHead>
                  <TableHead>Địa chỉ</TableHead>
                  <TableHead>MST</TableHead>
                  <TableHead>Người mua hàng</TableHead>
                  <TableHead>CCCD</TableHead>
                  <TableHead>HTTT</TableHead>
                  <TableHead className="text-right">VAT (%)</TableHead>
                  <TableHead className="text-right">Tiền thuế GTGT</TableHead>
                  <TableHead>Tên hàng hóa / dịch vụ (*)</TableHead>
                  <TableHead>ĐVT</TableHead>
                  <TableHead className="text-right">SL</TableHead>
                  <TableHead className="text-right">Đơn giá</TableHead>
                  <TableHead className="text-right">Thành tiền</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r, idx) => {
                  const isLine2 = r.tenHangHoaDichVu === "Thù lao"
                  return (
                    <TableRow key={idx} className={isLine2 ? "bg-muted/30" : undefined}>
                      <TableCell className="font-medium tabular-nums">{r.stt}</TableCell>
                      <TableCell className="tabular-nums">{r.ngayHoaDon}</TableCell>
                      <TableCell className="max-w-44 truncate" title={r.tenKhachHang}>
                        {r.tenKhachHang}
                      </TableCell>
                      <TableCell className="max-w-52 truncate" title={r.diaChi}>
                        {r.diaChi}
                      </TableCell>
                      <TableCell className="tabular-nums">{r.maSoThue}</TableCell>
                      <TableCell className="font-medium">{r.nguoiMuaHang}</TableCell>
                      <TableCell className="tabular-nums">{r.cccd}</TableCell>
                      <TableCell>{r.hinhThucTT}</TableCell>
                      <TableCell className="text-right tabular-nums">{r.thueSuat !== "" ? `${r.thueSuat}%` : ""}</TableCell>
                      <TableCell className="text-right font-medium tabular-nums">
                        {r.tienThueGTGT !== "" ? formatNumber(r.tienThueGTGT) : ""}
                      </TableCell>
                      <TableCell className="max-w-64 whitespace-normal">
                        <div className="flex items-start gap-1.5">
                          <Badge variant={isLine2 ? "secondary" : "outline"}>
                            {isLine2 ? "Dòng 2" : "Dòng 1"}
                          </Badge>
                          <span>{r.tenHangHoaDichVu}</span>
                        </div>
                      </TableCell>
                      <TableCell>{r.dvt}</TableCell>
                      <TableCell className="text-right tabular-nums">{r.soLuong}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatNumber(r.donGia)}</TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">{formatNumber(r.thanhTien)}</TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        </div>

        <DialogFooter className="border-t px-6 py-4">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Đóng
          </Button>
          <Button type="button" disabled={items.length === 0} onClick={() => onExport(items)}>
            <Download data-icon="inline-start" />
            Tải file Excel MISA (.xlsx)
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
