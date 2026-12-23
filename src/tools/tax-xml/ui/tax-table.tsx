import { Eye, FileText, Trash2 } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { CopyText, SortableHead, useSort, type SortAccessors } from "@/components/shared/data-table"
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

const TAX_SORT: SortAccessors<TaxRecord> = {
  category: (r) => r.category,
  oldName: (r) => r.oldName,
  summary: (r) => r.summary,
  status: (r) => STATUS_MAP[r.status].label,
}

const GNT_STATUS_BADGE: Record<
  "THANH_CONG" | "KHONG_THANH_CONG" | "CHUA_XAC_NHAN",
  { label: string; variant: "default" | "secondary" | "destructive" | "outline"; className?: string }
> = {
  THANH_CONG: {
    label: "Thành công",
    variant: "secondary",
    className: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  },
  KHONG_THANH_CONG: {
    label: "Không thành công",
    variant: "destructive",
  },
  CHUA_XAC_NHAN: {
    label: "Chưa xác nhận",
    variant: "outline",
    className: "border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
  },
}

function formatSummaryDatesVN(summary: string): string {
  return String(summary || "").replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, "$3/$2/$1")
}

export function TaxTable({
  records,
  allChecked,
  onToggleAll,
  onToggleRow,
  onChangeName,
  onPreview,
  onRemove,
}: {
  records: TaxRecord[]
  allChecked: boolean
  onToggleAll: (checked: boolean) => void
  onToggleRow: (id: string, checked: boolean) => void
  onChangeName: (id: string, newName: string) => void
  onPreview: (rec: TaxRecord) => void
  onRemove: (id: string) => void
}) {
  const { sorted, sort, toggle } = useSort(records, TAX_SORT)
  const head = { sort, onToggle: toggle }
  return (
    <Table sticky maxHeight="max-h-[65vh]">
      <TableHeader>
        <TableRow>
          <TableHead className="w-10">
            <Checkbox checked={allChecked} onCheckedChange={(v) => onToggleAll(Boolean(v))} aria-label="Chọn tất cả" />
          </TableHead>
          <SortableHead label="Loại" sortKey="category" className="w-20" {...head} />
          <SortableHead label="Tên hiện tại" sortKey="oldName" {...head} />
          <TableHead className="min-w-72">Tên mới đề xuất (có thể sửa tay)</TableHead>
          <SortableHead label="Thông tin trích xuất" sortKey="summary" {...head} />
          <SortableHead label="Trạng thái" sortKey="status" className="w-36" {...head} />
          <TableHead className="w-32 text-right">Thao tác</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {sorted.map((rec) => {
          const st = STATUS_MAP[rec.status]
          const pdfCount = rec.companionPdfs?.length ?? 0
          const gntSt = rec.category === "GNT" ? GNT_STATUS_BADGE[rec.meta?.gntStatus || "THANH_CONG"] : null
          const gntNote = rec.category === "GNT" ? rec.meta?.gntStatusNote : ""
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
              <TableCell className="max-w-56 whitespace-normal tabular-nums">
                <CopyText value={rec.oldName} label="tên file" wrap className="font-medium">
                  {rec.oldName}
                </CopyText>
                {rec.relPath !== rec.oldName && (
                  <div className="mt-0.5 break-all text-xs text-muted-foreground">{rec.relPath}</div>
                )}
              </TableCell>
              <TableCell>
                {rec.category === "ERR" ? (
                  <span className="text-sm text-destructive">{rec.note}</span>
                ) : (
                  <div className="flex flex-col gap-1">
                    <Input
                      className="h-8 text-sm tabular-nums"
                      value={rec.newName}
                      onChange={(e) => onChangeName(rec.id, e.target.value)}
                    />
                    {pdfCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <FileText className="size-3" /> +{pdfCount} PDF đi kèm
                        {hasPendingRename(rec) ? " (sẽ đổi tên cùng)" : ""}
                      </span>
                    )}
                  </div>
                )}
              </TableCell>
              <TableCell className="max-w-64 whitespace-normal text-muted-foreground">
                {formatSummaryDatesVN(rec.summary)}
                {rec.meta?.mst && (
                  <div className="mt-1 text-xs">
                    <CopyText value={String(rec.meta.mst)} label="MST">
                      MST {String(rec.meta.mst)}
                    </CopyText>
                  </div>
                )}
              </TableCell>
              <TableCell>
                <div className="flex flex-col items-start gap-1">
                  <Badge variant={st.variant}>{st.label}</Badge>
                  {gntSt && (
                    <Badge variant={gntSt.variant} className={gntSt.className} title={gntNote || undefined}>
                      {gntSt.label}
                    </Badge>
                  )}
                  {rec.category === "GNT" && rec.meta?.gntStatus === "KHONG_THANH_CONG" && gntNote && (
                    <span className="max-w-44 text-xs leading-snug text-destructive">{gntNote}</span>
                  )}
                </div>
              </TableCell>
              <TableCell className="text-right">
                <div className="inline-flex items-center justify-end gap-1">
                  {rec.category !== "ERR" && (
                    <Button size="sm" variant="outline" onClick={() => onPreview(rec)}>
                      <Eye /> Xem
                    </Button>
                  )}
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    className="text-muted-foreground hover:text-destructive"
                    title="Xóa file khỏi hồ sơ"
                    aria-label={`Xóa ${rec.oldName} khỏi hồ sơ`}
                    onClick={() => onRemove(rec.id)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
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
