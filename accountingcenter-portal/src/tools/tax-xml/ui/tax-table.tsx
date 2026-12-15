import { Eye, FileText } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { hasPendingRename } from "../engine/parser"
import type { TaxRecord } from "../engine/types"

const STATUS_MAP: Record<TaxRecord["status"], { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  DOI_TEN: { label: "Cần đổi tên", variant: "default" },
  DA_CHUAN: { label: "Đã chuẩn", variant: "secondary" },
  DA_DOI: { label: "Đã đổi", variant: "outline" },
  LOI_HTML: { label: "Lỗi HTML", variant: "destructive" },
  LOI_XML: { label: "Lỗi XML", variant: "destructive" },
}

export function TaxTable({
  records,
  allChecked,
  onToggleAll,
  onToggleRow,
  onChangeName,
  onPreview,
}: {
  records: TaxRecord[]
  allChecked: boolean
  onToggleAll: (checked: boolean) => void
  onToggleRow: (id: string, checked: boolean) => void
  onChangeName: (id: string, newName: string) => void
  onPreview: (rec: TaxRecord) => void
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-10">
            <Checkbox checked={allChecked} onCheckedChange={(v) => onToggleAll(Boolean(v))} aria-label="Chọn tất cả" />
          </TableHead>
          <TableHead className="w-20">Loại</TableHead>
          <TableHead>Tên hiện tại</TableHead>
          <TableHead className="min-w-72">Tên mới đề xuất (có thể sửa tay)</TableHead>
          <TableHead>Thông tin trích xuất</TableHead>
          <TableHead className="w-28">Trạng thái</TableHead>
          <TableHead className="w-28 text-right">Thao tác</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {records.map((rec) => {
          const st = STATUS_MAP[rec.status]
          const pdfCount = rec.companionPdfs?.length ?? 0
          return (
            <TableRow key={rec.id}>
              <TableCell>
                <Checkbox
                  checked={rec.checked}
                  disabled={rec.category === "ERR"}
                  onCheckedChange={(v) => onToggleRow(rec.id, Boolean(v))}
                />
              </TableCell>
              <TableCell>
                <Badge variant={rec.category === "ERR" ? "destructive" : rec.category === "GNT" ? "default" : "secondary"}>
                  {rec.category}
                </Badge>
              </TableCell>
              <TableCell className="max-w-56 whitespace-normal font-mono text-xs">
                <div className="break-all">{rec.oldName}</div>
                {rec.relPath !== rec.oldName && (
                  <div className="text-[11px] text-muted-foreground">{rec.relPath}</div>
                )}
              </TableCell>
              <TableCell>
                {rec.category === "ERR" ? (
                  <span className="text-xs text-destructive">{rec.note}</span>
                ) : (
                  <div className="flex flex-col gap-1">
                    <Input
                      className="h-8 font-mono text-xs"
                      value={rec.newName}
                      onChange={(e) => onChangeName(rec.id, e.target.value)}
                    />
                    {pdfCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                        <FileText className="size-3" /> +{pdfCount} PDF đi kèm
                        {hasPendingRename(rec) ? " (sẽ đổi tên cùng)" : ""}
                      </span>
                    )}
                  </div>
                )}
              </TableCell>
              <TableCell className="max-w-64 whitespace-normal text-xs text-muted-foreground">
                {rec.summary}
              </TableCell>
              <TableCell>
                <Badge variant={st.variant}>{st.label}</Badge>
              </TableCell>
              <TableCell className="text-right">
                {rec.category !== "ERR" && (
                  <Button size="sm" variant="outline" onClick={() => onPreview(rec)}>
                    <Eye /> Xem
                  </Button>
                )}
              </TableCell>
            </TableRow>
          )
        })}
        {!records.length && (
          <TableRow>
            <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">
              Không có file nào khớp bộ lọc.
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  )
}
