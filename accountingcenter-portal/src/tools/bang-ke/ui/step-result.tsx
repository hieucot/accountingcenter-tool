import { useState } from "react"
import { Download, Loader2 } from "lucide-react"
import { toast } from "sonner"

import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { buildHkdWorkbook, buildVatWorkbook, downloadBuffer } from "../engine/export-excel"
import { CAT_INFO } from "../engine/hkd-sales"
import { buildLog } from "../engine/log"
import type { Adjustment, Direction, VatResult } from "../engine/types"
import type { BangKeData, Computed } from "../state"
import { money } from "./common"

function Stat({ label, value, tone }: { label: string; value: string; tone?: "ok" | "bad" }) {
  return (
    <div className="rounded-lg border p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-lg font-semibold ${tone === "bad" ? "text-destructive" : tone === "ok" ? "text-emerald-600" : ""}`}>{value}</div>
    </div>
  )
}

function outName(file: string | undefined, suffix: string) {
  const m = file?.match(/(\d{10,14})/)
  return `${m ? m[1] + "_" : ""}${suffix}.xlsx`
}

export function StepResult({ data, computed }: { data: BangKeData; computed: Computed }) {
  const [busy, setBusy] = useState<string | null>(null)

  const adjustmentsOf = (dir: Direction): Adjustment[] =>
    dir === "sales" ? (computed.hkd?.adjustments ?? computed.salesVat?.adjustments ?? []) : (computed.purchase?.adjustments ?? [])

  async function download(dir: Direction) {
    setBusy(dir)
    try {
      await new Promise((r) => setTimeout(r, 30))
      const log = buildLog({
        adjustments: adjustmentsOf(dir),
        overrides: data.overrides[dir],
        catOverrides: dir === "sales" ? data.catOverrides : {},
      })
      if (dir === "sales" && computed.hkd) {
        downloadBuffer(await buildHkdWorkbook(computed.hkd, data.masp, log), outName(data.sales?.fileName, "Bang_ke_chi_tiet_ban_ra"))
      } else {
        const res = dir === "sales" ? computed.salesVat : computed.purchase
        const file = dir === "sales" ? data.sales : data.purchase
        if (res && file) {
          downloadBuffer(await buildVatWorkbook(res, file.hdr, log), outName(file.fileName, dir === "sales" ? "Bang_ke_chi_tiet_ban_ra" : "Bang_ke_chi_tiet_mua_vao"))
        }
      }
      toast.success("Đã xuất file Excel")
    } catch (e) {
      toast.error("Lỗi xuất Excel: " + (e instanceof Error ? e.message : e))
    } finally {
      setBusy(null)
    }
  }

  const vatCard = (title: string, res: VatResult, dir: Direction) => {
    const diff = res.sums.outTH + res.sums.outTax + res.sums.origTH + res.sums.origTax - res.sums.hdPay
    return (
      <Card>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{res.isCompany ? `Kỳ ${res.periodLabel}` : "HKD"} · {res.reconRows.length.toLocaleString("vi-VN")} hóa đơn</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Tiền hàng (kỳ này)" value={money(res.sums.outTH) + " đ"} />
            <Stat label="Thuế GTGT (kỳ này)" value={money(res.sums.outTax) + " đ"} />
            <Stat label="Tổng thanh toán" value={money(res.sums.outTH + res.sums.outTax) + " đ"} />
            <Stat label="HĐ lệch header" value={String(res.counts.mismatch)} tone={res.counts.mismatch ? "bad" : "ok"} />
            <Stat label="Bị thay thế / Thay thế" value={`${res.counts.replaced} / ${res.counts.replacing}`} />
            {res.isCompany && <Stat label="Đưa về kỳ gốc" value={`${res.counts.outOfPeriod} HĐ (${money(res.sums.origTH + res.sums.origTax)} đ)`} />}
            <Stat label="Tự cân chỉnh" value={`${res.adjustments.length} lần`} />
            <Stat label="Chênh lệch tổng so với header" value={money(diff) + " đ"} tone={Math.abs(diff) < 1 ? "ok" : "bad"} />
          </div>
          {res.counts.unknownRel > 0 && (
            <Alert className="border-amber-500/50 bg-amber-500/10 p-3 text-sm">
              Còn {res.counts.unknownRel} HĐ thay thế chưa rõ kỳ gốc — đang tạm tính "cùng kỳ". Quay lại bước 3 để quyết định.
            </Alert>
          )}
          <div><Button onClick={() => download(dir)} disabled={busy !== null}>{busy === dir ? <Loader2 className="animate-spin" /> : <Download />} Tải file {dir === "sales" ? "Bán ra" : "Mua vào"} (.xlsx)</Button></div>
        </CardContent>
      </Card>
    )
  }

  const hkd = computed.hkd
  const totalRev = hkd ? hkd.detailRows.reduce((s, r) => s + r.thanhTien, 0) : 0
  const byCat = new Map<string, { count: number; rev: number }>()
  if (hkd) for (const d of hkd.detailRows) {
    if (!d.maNganh) continue
    const c = byCat.get(d.maNganh) ?? { count: 0, rev: 0 }
    c.count++
    c.rev += d.thanhTien
    byCat.set(d.maNganh, c)
  }

  const allAdj = [...adjustmentsOf("sales").map((a) => ({ ...a, dir: "Bán ra" })), ...adjustmentsOf("purchase").map((a) => ({ ...a, dir: "Mua vào" }))]

  return (
    <div className="flex flex-col gap-4">
      {computed.error && <Alert variant="destructive" className="p-3 text-sm">Lỗi xử lý: {computed.error}</Alert>}
      {hkd && (
        <Card>
          <CardHeader>
            <CardTitle>Bán ra HKD — theo ngành nghề</CardTitle>
            <CardDescription>{hkd.reconRows.length.toLocaleString("vi-VN")} hóa đơn · {hkd.detailRows.length.toLocaleString("vi-VN")} dòng · {hkd.counts.mismatch} HĐ lệch</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Table>
              <TableHeader>
                <TableRow><TableHead>Mã</TableHead><TableHead>Ngành</TableHead><TableHead className="text-right">Số dòng</TableHead><TableHead className="text-right">Doanh thu</TableHead><TableHead className="text-right">Tỷ lệ</TableHead><TableHead className="text-right">Thuế dự kiến</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {[...byCat].map(([code, s]) => {
                  const meta = CAT_INFO[code] ?? { name: `Nhóm ngành ${code}`, rate: hkd.rateMeta[code] ?? null }
                  return (
                    <TableRow key={code}>
                      <TableCell className="font-semibold">{code}</TableCell>
                      <TableCell>{meta.name}</TableCell>
                      <TableCell className="text-right">{s.count.toLocaleString("vi-VN")}</TableCell>
                      <TableCell className="text-right">{money(s.rev)}</TableCell>
                      <TableCell className="text-right">{meta.rate !== null ? (meta.rate * 100).toFixed(1) + "%" : "—"}</TableCell>
                      <TableCell className="text-right">{meta.rate !== null ? money(s.rev * meta.rate) : "—"}</TableCell>
                    </TableRow>
                  )
                })}
                <TableRow className="font-semibold">
                  <TableCell colSpan={3}>TỔNG</TableCell>
                  <TableCell className="text-right">{money(totalRev)}</TableCell>
                  <TableCell />
                  <TableCell className="text-right">
                    {money([...byCat].reduce((s, [c, v]) => s + v.rev * ((CAT_INFO[c]?.rate ?? hkd.rateMeta[c]) ?? 0), 0))}
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
            <div><Button onClick={() => download("sales")} disabled={busy !== null}>{busy === "sales" ? <Loader2 className="animate-spin" /> : <Download />} Tải file Bán ra (.xlsx)</Button></div>
          </CardContent>
        </Card>
      )}
      {computed.salesVat && vatCard("Bảng kê Bán ra (Công ty)", computed.salesVat, "sales")}
      {computed.purchase && vatCard(`Bảng kê Mua vào (${data.mode === "company" ? "Công ty" : "HKD"})`, computed.purchase, "purchase")}

      {allAdj.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Danh sách đã tự cân chỉnh ({allAdj.length})</CardTitle>
            <CardDescription>Tool đã tự sửa các số liệu sau để khớp header. Toàn bộ được ghi vào sheet "Nhật ký xử lý" khi xuất Excel.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="max-h-80 overflow-auto">
              <Table>
                <TableHeader>
                  <TableRow><TableHead>Nguồn</TableHead><TableHead>Hóa đơn</TableHead><TableHead>Loại</TableHead><TableHead>Nội dung</TableHead><TableHead className="text-right">Số tiền</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {allAdj.slice(0, 500).map((a, i) => (
                    <TableRow key={i}>
                      <TableCell>{a.dir}</TableCell>
                      <TableCell>{a.kyHieu} / {a.soHD}</TableCell>
                      <TableCell>{a.type}</TableCell>
                      <TableCell className="whitespace-normal">{a.note}</TableCell>
                      <TableCell className="text-right">{money(a.amount)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
