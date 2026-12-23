import { useMemo, useState } from "react"
import { AlertTriangle, CheckCircle2, Search, Sparkles } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { money } from "@/tools/bang-ke/ui/common"
import type { AnomalyType, DiscrepancyTrace, ReconcileRow } from "../engine/types"

const ANOMALY_LABELS: Record<AnomalyType, { label: string; variant: "destructive" | "secondary" | "outline" }> = {
  duplicate: { label: "Trùng HĐ", variant: "destructive" },
  out_of_period: { label: "Lệch kỳ", variant: "destructive" },
  status_flag: { label: "Thay thế / ĐC / Hủy", variant: "secondary" },
  tax_mismatch: { label: "Lệch tiền thuế", variant: "outline" },
}

export function DiscrepancyDialog({
  open,
  onOpenChange,
  periodLabel,
  row,
  trace,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  periodLabel: string
  row: ReconcileRow | null
  trace: DiscrepancyTrace | null
}) {
  const [search, setSearch] = useState("")

  const defaultTab = useMemo(() => {
    if (!trace) return "tier3"
    if (trace.tier1Matches.length > 0) return "tier1"
    if (trace.tier2Anomalies.length > 0) return "tier2"
    return "tier3"
  }, [trace])

  const filteredTier3 = useMemo(() => {
    if (!trace) return []
    const q = search.trim().toLowerCase()
    if (!q) return trace.tier3Invoices
    return trace.tier3Invoices.filter((inv) => {
      return (
        inv.soHD.toLowerCase().includes(q) ||
        inv.kyHieu.toLowerCase().includes(q) ||
        inv.mst.toLowerCase().includes(q) ||
        inv.tenKH.toLowerCase().includes(q) ||
        inv.tenHang.toLowerCase().includes(q) ||
        inv.ngayVN.toLowerCase().includes(q)
      )
    })
  }, [trace, search])

  if (!row || !trace) return null

  const diffSign = row.diff > 0 ? "+" : ""

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[88vh] flex-col sm:max-w-6xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <span>
              Truy vết hóa đơn {row.code} ({periodLabel})
            </span>
            <Badge variant={row.status === "mismatch" ? "destructive" : "secondary"}>
              {row.diff === 0 ? "Khớp" : `Chênh lệch ${diffSign}${money(row.diff)} đ`}
            </Badge>
          </DialogTitle>
          <DialogDescription>
            {row.label} — Bảng kê: {money(row.ledgerVal)} đ | Tờ khai: {money(row.xmlVal)} đ (
            {row.diff > 0 ? "Bảng kê cao hơn tờ khai" : row.diff < 0 ? "Bảng kê thấp hơn tờ khai" : "Khớp số liệu"})
          </DialogDescription>
        </DialogHeader>

        <Tabs key={`${periodLabel}-${row.code}`} defaultValue={defaultTab} className="flex min-h-0 flex-1 flex-col gap-3">
          <TabsList className="w-fit">
            <TabsTrigger value="tier1" className="gap-1.5">
              <Sparkles className="size-3.5" />
              <span>Khớp chính xác ({trace.tier1Matches.length})</span>
            </TabsTrigger>
            <TabsTrigger value="tier2" className="gap-1.5">
              <AlertTriangle className="size-3.5" />
              <span>HĐ bất thường ({trace.tier2Anomalies.length})</span>
            </TabsTrigger>
            <TabsTrigger value="tier3" className="gap-1.5">
              <span>Toàn bộ HĐ thuộc chỉ tiêu ({trace.tier3Invoices.length})</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="tier1" className="min-h-0 flex-1 overflow-y-auto">
            {trace.tier1Matches.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed py-10 text-center">
                <CheckCircle2 className="size-6 text-muted-foreground" />
                <div className="text-sm font-medium">Không có 1 hóa đơn hoặc cặp 2 hóa đơn nào khớp đúng mức chênh lệch</div>
                <div className="text-xs text-muted-foreground">
                  Chuyển sang tab HĐ bất thường hoặc Toàn bộ HĐ thuộc chỉ tiêu để rà soát tổ hợp nhiều hóa đơn hơn.
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {trace.tier1Matches.map((m, idx) => (
                  <div key={idx} className="rounded-lg border p-3">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={m.scope === "adjacent_period" ? "destructive" : "default"}>
                          {m.kind === "single"
                            ? m.scope === "adjacent_period"
                              ? `HĐ kỳ liền kề (${m.periodHint})`
                              : "Khớp 1 hóa đơn"
                            : "Khớp cặp 2 hóa đơn"}
                        </Badge>
                        <span className="text-sm font-medium">{m.explanation}</span>
                      </div>
                      <div className="text-xs font-medium tabular-nums text-muted-foreground">
                        Giá trị khớp: {money(m.matchedAmount)} đ (sai số {money(m.residual)} đ)
                      </div>
                    </div>

                    <div className="overflow-hidden rounded-md border">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="w-16">Dòng</TableHead>
                            <TableHead className="w-24">Ký hiệu</TableHead>
                            <TableHead className="w-24">Số HĐ</TableHead>
                            <TableHead className="w-28">Ngày HĐ</TableHead>
                            <TableHead className="w-32">MST</TableHead>
                            <TableHead>Đối tác</TableHead>
                            <TableHead className="text-right">Thành tiền</TableHead>
                            <TableHead className="w-16 text-center">TS</TableHead>
                            <TableHead className="text-right">Tiền thuế</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {m.invoices.map((inv) => (
                            <TableRow key={inv.id}>
                              <TableCell className="tabular-nums text-muted-foreground">{inv.rowNum}</TableCell>
                              <TableCell className="font-mono text-xs">{inv.kyHieu || "—"}</TableCell>
                              <TableCell className="font-semibold tabular-nums">{inv.soHD}</TableCell>
                              <TableCell className="tabular-nums">{inv.ngayVN || "—"}</TableCell>
                              <TableCell className="font-mono text-xs">{inv.mst || "—"}</TableCell>
                              <TableCell className="max-w-xs truncate" title={inv.tenKH}>
                                {inv.tenKH || "—"}
                              </TableCell>
                              <TableCell className="text-right tabular-nums">{money(inv.thanhTien)}</TableCell>
                              <TableCell className="text-center text-xs">{inv.thueSuat || "—"}</TableCell>
                              <TableCell className="text-right tabular-nums">{money(inv.tienThue)}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>

          <TabsContent value="tier2" className="min-h-0 flex-1 overflow-y-auto">
            {trace.tier2Anomalies.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed py-10 text-center">
                <CheckCircle2 className="size-6 text-muted-foreground" />
                <div className="text-sm font-medium">Không phát hiện hóa đơn bất thường trong nhóm chỉ tiêu này</div>
                <div className="text-xs text-muted-foreground">
                  Không có hóa đơn trùng số, sai kỳ, thay thế/điều chỉnh/hủy hoặc lệch công thức thuế suất.
                </div>
              </div>
            ) : (
              <div className="overflow-hidden rounded-lg border">
                <Table sticky>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-36">Loại cảnh báo</TableHead>
                      <TableHead className="w-16">Dòng</TableHead>
                      <TableHead className="w-24">Số HĐ</TableHead>
                      <TableHead className="w-28">Ngày HĐ</TableHead>
                      <TableHead className="w-32">MST</TableHead>
                      <TableHead>Đối tác</TableHead>
                      <TableHead className="text-right">Thành tiền</TableHead>
                      <TableHead className="text-right">Tiền thuế</TableHead>
                      <TableHead>Chi tiết bất thường</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {trace.tier2Anomalies.map((a, idx) => {
                      const meta = ANOMALY_LABELS[a.type]
                      return (
                        <TableRow key={`${a.invoice.id}-${a.type}-${idx}`}>
                          <TableCell>
                            <Badge variant={meta.variant}>{meta.label}</Badge>
                          </TableCell>
                          <TableCell className="tabular-nums text-muted-foreground">{a.invoice.rowNum}</TableCell>
                          <TableCell className="font-semibold tabular-nums">{a.invoice.soHD}</TableCell>
                          <TableCell className="tabular-nums">{a.invoice.ngayVN || "—"}</TableCell>
                          <TableCell className="font-mono text-xs">{a.invoice.mst || "—"}</TableCell>
                          <TableCell className="max-w-[180px] truncate" title={a.invoice.tenKH}>
                            {a.invoice.tenKH || "—"}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{money(a.invoice.thanhTien)}</TableCell>
                          <TableCell className="text-right tabular-nums">{money(a.invoice.tienThue)}</TableCell>
                          <TableCell className="whitespace-normal text-xs text-muted-foreground">{a.reason}</TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </TabsContent>

          <TabsContent value="tier3" className="flex min-h-0 flex-1 flex-col gap-2">
            <div className="relative max-w-sm">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Lọc theo số HĐ, MST, đối tác, ngày..."
                className="pl-8"
              />
            </div>

            <div className="min-h-0 flex-1 overflow-auto rounded-lg border">
              <Table sticky>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-16">Dòng</TableHead>
                    <TableHead className="w-24">Ký hiệu</TableHead>
                    <TableHead className="w-24">Số HĐ</TableHead>
                    <TableHead className="w-28">Ngày HĐ</TableHead>
                    <TableHead className="w-32">MST</TableHead>
                    <TableHead>Đối tác</TableHead>
                    <TableHead className="text-right">Thành tiền</TableHead>
                    <TableHead className="w-16 text-center">TS</TableHead>
                    <TableHead className="text-right">Tiền thuế</TableHead>
                    <TableHead>Ghi chú</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredTier3.map((inv) => (
                    <TableRow key={inv.id}>
                      <TableCell className="tabular-nums text-muted-foreground">{inv.rowNum}</TableCell>
                      <TableCell className="font-mono text-xs">{inv.kyHieu || "—"}</TableCell>
                      <TableCell className="font-semibold tabular-nums">{inv.soHD}</TableCell>
                      <TableCell className="tabular-nums">{inv.ngayVN || "—"}</TableCell>
                      <TableCell className="font-mono text-xs">{inv.mst || "—"}</TableCell>
                      <TableCell className="max-w-[200px] truncate" title={inv.tenKH}>
                        {inv.tenKH || "—"}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{money(inv.thanhTien)}</TableCell>
                      <TableCell className="text-center text-xs">{inv.thueSuat || "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">{money(inv.tienThue)}</TableCell>
                      <TableCell className="max-w-[180px] truncate text-xs text-muted-foreground" title={inv.ghiChu}>
                        {inv.ghiChu || "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                  {filteredTier3.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={10} className="py-8 text-center text-sm text-muted-foreground">
                        Không có hóa đơn nào phù hợp.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
