import { useMemo, useState } from "react"
import { AlertTriangle, CheckCircle2, Download, Loader2, Search } from "lucide-react"
import { toast } from "sonner"

import { StatCard } from "@/components/shared/stat-card"
import { CopyText, SortableHead, dateSortKey, useSort, type SortAccessors } from "@/components/shared/data-table"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { buildHkdWorkbook, buildVatWorkbook, downloadBuffer } from "../engine/export-excel"
import { CAT_INFO } from "../engine/hkd-sales"
import { buildLog } from "../engine/log"
import type { Adjustment, Direction, Finding, HkdResult, VatResult } from "../engine/types"
import { fmtDateVN } from "../engine/utils"
import type { BangKeData, Computed } from "../state"
import { money } from "./common"

const PREVIEW_PAGE = 100

function Stat({ label, value, tone }: { label: string; value: string; tone?: "ok" | "bad" }) {
  return <StatCard label={label} value={value} tone={tone} size="compact" />
}

function outName(file: string | undefined, suffix: string) {
  const m = file?.match(/(\d{10,14})/)
  return `${m ? m[1] + "_" : ""}${suffix}.xlsx`
}

export function StepResult({ data, computed }: { data: BangKeData; computed: Computed }) {
  const hasSales = Boolean(computed.hkd || computed.salesVat)
  const hasPurch = Boolean(computed.purchase)
  const [selectedDir, setSelectedDir] = useState<Direction>(hasSales ? "sales" : "purchase")
  const activeDir: Direction =
    selectedDir === "sales" && !hasSales ? "purchase" : selectedDir === "purchase" && !hasPurch ? "sales" : selectedDir

  const [busy, setBusy] = useState<string | null>(null)
  const [pendingDownload, setPendingDownload] = useState<Direction | "both" | null>(null)
  const [previewTab, setPreviewTab] = useState<"review" | "recon" | "detail" | "orig" | "adj">("review")
  const [reconFilter, setReconFilter] = useState<"all" | "mismatch" | "ok">("all")
  const [detailFilter, setDetailFilter] = useState<"all" | "noted">("all")
  const [query, setQuery] = useState("")
  const [limit, setLimit] = useState(PREVIEW_PAGE)

  const adjustmentsOf = (dir: Direction): Adjustment[] =>
    dir === "sales"
      ? (computed.hkd?.adjustments ?? computed.salesVat?.adjustments ?? [])
      : (computed.purchase?.adjustments ?? [])

  const findingsOf = (dir: Direction): Finding[] =>
    dir === "sales"
      ? (computed.hkd?.findings ?? computed.salesVat?.findings ?? [])
      : (computed.purchase?.findings ?? [])

  const warningsOf = (target: Direction | "both"): Finding[] => {
    const list = target === "both" ? [...findingsOf("sales"), ...findingsOf("purchase")] : findingsOf(target)
    return list.filter((f) => f.severity === "error" || f.severity === "warn")
  }

  function requestDownload(target: Direction | "both") {
    if (warningsOf(target).length > 0) {
      setPendingDownload(target)
      return
    }
    void download(target)
  }

  async function downloadOne(dir: Direction) {
    await new Promise((r) => setTimeout(r, 20))
    const log = buildLog({
      adjustments: adjustmentsOf(dir),
      overrides: data.overrides[dir],
      catOverrides: dir === "sales" ? data.catOverrides : {},
      findings: findingsOf(dir),
    })
    if (dir === "sales" && computed.hkd) {
      downloadBuffer(
        await buildHkdWorkbook(computed.hkd, data.masp, log),
        outName(data.sales?.fileName, "Bang_ke_chi_tiet_ban_ra")
      )
    } else {
      const res = dir === "sales" ? computed.salesVat : computed.purchase
      const file = dir === "sales" ? data.sales : data.purchase
      if (res && file) {
        downloadBuffer(
          await buildVatWorkbook(res, file.hdr, log),
          outName(file.fileName, dir === "sales" ? "Bang_ke_chi_tiet_ban_ra" : "Bang_ke_chi_tiet_mua_vao")
        )
      }
    }
  }

  async function download(target: Direction | "both") {
    setBusy(target)
    try {
      if (target === "both") {
        if (hasSales) await downloadOne("sales")
        if (hasPurch) await downloadOne("purchase")
      } else {
        await downloadOne(target)
      }
      toast.success(target === "both" ? "Đã xuất 2 file Excel" : "Đã xuất file Excel")
    } catch (e) {
      toast.error("Lỗi xuất Excel: " + (e instanceof Error ? e.message : e))
    } finally {
      setBusy(null)
    }
  }

  const activeHkd: HkdResult | null = activeDir === "sales" ? computed.hkd : null
  const activeVat: VatResult | null = activeDir === "sales" ? computed.salesVat : computed.purchase

  const salesMismatch = computed.hkd?.counts.mismatch ?? computed.salesVat?.counts.mismatch ?? 0
  const purchMismatch = computed.purchase?.counts.mismatch ?? 0

  const qNorm = query.trim().toLowerCase()
  const matches = (...parts: (string | number | undefined)[]) =>
    !qNorm || parts.some((p) => String(p ?? "").toLowerCase().includes(qNorm))

  const activeAdjustments = adjustmentsOf(activeDir)

  const filteredReconVat = useMemo(() => {
    if (!activeVat) return []
    return activeVat.reconRows.filter((r) => {
      const isDiff = r.diffTH !== 0 || r.diffTax !== 0 || r.diffPay !== 0
      if (reconFilter === "mismatch" && !isDiff) return false
      if (reconFilter === "ok" && isDiff) return false
      return matches(r.kyHieu, r.soHD, r.tenDoiTac, r.trangThai)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeVat, reconFilter, qNorm])

  const filteredReconHkd = useMemo(() => {
    if (!activeHkd) return []
    return activeHkd.reconRows.filter((r) => {
      const isDiff = r.diff !== 0
      if (reconFilter === "mismatch" && !isDiff) return false
      if (reconFilter === "ok" && isDiff) return false
      return matches(r.kyHieu, r.soHD, r.tinhChat, r.status)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeHkd, reconFilter, qNorm])

  const filteredDetailVat = useMemo(() => {
    if (!activeVat) return []
    return activeVat.detailRows.filter((r) => {
      if (detailFilter === "noted" && !r.ghiChu.trim()) return false
      return matches(r.kyHieu, r.soHD, r.tenKH, r.mst, r.tenHang, r.ghiChu)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeVat, detailFilter, qNorm])

  const filteredOrigVat = useMemo(() => {
    if (!activeVat) return []
    return activeVat.origPeriodRows.filter((r) => matches(r.origPeriod, r.kyHieu, r.soHD, r.tenKH, r.tenHang))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeVat, qNorm])

  const filteredDetailHkd = useMemo(() => {
    if (!activeHkd) return []
    return activeHkd.detailRows.filter((r) => {
      if (detailFilter === "noted" && !r.ghiChu.trim()) return false
      return matches(r.kyHieu, r.soHD, r.khachHang, r.mst, r.tenHang, r.maNganh, r.ghiChu)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeHkd, detailFilter, qNorm])

  const filteredAdj = useMemo(
    () => activeAdjustments.filter((a) => matches(a.kyHieu, a.soHD, a.type, a.note)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeAdjustments, qNorm]
  )

  const activeFindings = useMemo(() => {
    const list = findingsOf(activeDir)
    const order = { error: 0, warn: 1, info: 2 }
    return [...list]
      .filter((f) => matches(f.kyHieu, f.soHD, f.title, f.detail, f.targetPeriodLabel))
      .sort((a, b) => order[a.severity] - order[b.severity])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [computed, activeDir, qNorm])

  const vatReview = useMemo(() => {
    if (!activeVat) return null
    const curSumByKey = new Map<string, { tt: number; tax: number; hasRow: boolean; note: string }>()
    for (const d of activeVat.detailRows) {
      const k = `${d.kyHieu}||${d.soHD}`
      const cur = curSumByKey.get(k) ?? { tt: 0, tax: 0, hasRow: false, note: "" }
      cur.tt += d.tt
      cur.tax += d.tax
      cur.hasRow = true
      if (!cur.note && d.ghiChu) cur.note = d.ghiChu
      curSumByKey.set(k, cur)
    }
    const origSumByKey = new Map<string, { tt: number; tax: number; period: string }>()
    for (const d of activeVat.origPeriodRows) {
      const k = `${d.kyHieu}||${d.soHD}`
      const cur = origSumByKey.get(k) ?? { tt: 0, tax: 0, period: d.origPeriod ?? "" }
      cur.tt += d.tt
      cur.tax += d.tax
      origSumByKey.set(k, cur)
    }

    const stats = { normal: 0, replaceDiff: 0, replaceSame: 0, replaced: 0, cancelled: 0, adjusted: 0 }
    const specialRows: {
      recon: VatReconRow
      curHasRow: boolean
      curTT: number
      curTax: number
      origTT: number
      origTax: number
      origPeriod: string
      handling: string
      note: string
    }[] = []

    for (const r of activeVat.reconRows) {
      const st = r.trangThai.toLowerCase()
      if (r.trangThai === "Hóa đơn gốc") {
        stats.normal++
        continue
      }
      if (st.includes("thay thế khác kỳ")) stats.replaceDiff++
      else if (st.includes("bị thay thế")) stats.replaced++
      else if (st.includes("thay thế")) stats.replaceSame++
      else if (st.includes("hủy")) stats.cancelled++
      else if (st.includes("điều chỉnh")) stats.adjusted++

      if (!matches(r.kyHieu, r.soHD, r.tenDoiTac, r.trangThai)) continue
      const k = `${r.kyHieu}||${r.soHD}`
      const cur = curSumByKey.get(k)
      const orig = origSumByKey.get(k)
      let handling = "Giữ số kỳ này"
      if (orig && cur?.hasRow && cur.tt === 0 && cur.tax === 0) {
        handling = `Kỳ này ghi 0đ · Chuyển ${orig.period || "kỳ gốc"}`
      } else if (orig) {
        handling = `Chuyển ${orig.period || "kỳ gốc"}`
      } else if (cur && cur.tt === 0 && cur.tax === 0) {
        handling = "Ghi nhận 0đ kỳ này"
      }
      specialRows.push({
        recon: r,
        curHasRow: Boolean(cur?.hasRow),
        curTT: cur?.tt ?? 0,
        curTax: cur?.tax ?? 0,
        origTT: orig?.tt ?? 0,
        origTax: orig?.tax ?? 0,
        origPeriod: orig?.period ?? "",
        handling,
        note: cur?.note || r.trangThai,
      })
    }
    return { stats, specialRows }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeVat, qNorm])

  const reviewBadgeCount =
    (vatReview?.specialRows.length ?? 0) +
    activeFindings.filter((f) => f.severity === "error" || f.severity === "warn").length

  const hkdSummary = useMemo(() => {
    if (!activeHkd) return null
    const totalRev = activeHkd.detailRows.reduce((s, r) => s + r.thanhTien, 0)
    const byCat = new Map<string, { count: number; rev: number }>()
    for (const d of activeHkd.detailRows) {
      if (!d.maNganh) continue
      const c = byCat.get(d.maNganh) ?? { count: 0, rev: 0 }
      c.count++
      c.rev += d.thanhTien
      byCat.set(d.maNganh, c)
    }
    return { totalRev, byCat }
  }, [activeHkd])

  const effectivePreviewTab = previewTab === "orig" && !(activeVat && activeVat.origPeriodRows.length > 0) ? "recon" : previewTab

  return (
    <div className="flex flex-col gap-4">
      {computed.error && (
        <Alert variant="destructive">
          <AlertTriangle />
          <AlertTitle>Lỗi xử lý</AlertTitle>
          <AlertDescription>{computed.error}</AlertDescription>
        </Alert>
      )}

      {/* Bộ chuyển Bán ra / Mua vào khi nạp cả 2 file */}
      {hasSales && hasPurch && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Tabs
            value={activeDir}
            onValueChange={(v) => {
              setSelectedDir(v as Direction)
              setLimit(PREVIEW_PAGE)
            }}
          >
            <TabsList>
              <TabsTrigger value="sales">
                Bán ra
                <Badge variant={salesMismatch ? "destructive" : "secondary"}>
                  {salesMismatch ? `${salesMismatch} lệch` : "Khớp"}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="purchase">
                Mua vào
                <Badge variant={purchMismatch ? "destructive" : "secondary"}>
                  {purchMismatch ? `${purchMismatch} lệch` : "Khớp"}
                </Badge>
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <Button variant="outline" size="sm" onClick={() => requestDownload("both")} disabled={busy !== null}>
            {busy === "both" ? <Loader2 className="animate-spin" data-icon="inline-start" /> : <Download data-icon="inline-start" />}
            Tải cả 2 file (.xlsx)
          </Button>
        </div>
      )}

      {/* Tổng quan Bán ra HKD */}
      {activeHkd && hkdSummary && (
        <Card>
          <CardHeader>
            <CardTitle>Bảng kê Bán ra (Hộ kinh doanh)</CardTitle>
            <CardDescription>
              {activeHkd.reconRows.length.toLocaleString("vi-VN")} hóa đơn · {activeHkd.detailRows.length.toLocaleString("vi-VN")} dòng hàng
            </CardDescription>
            <CardAction>
              <Button onClick={() => requestDownload("sales")} disabled={busy !== null}>
                {busy === "sales" ? <Loader2 className="animate-spin" data-icon="inline-start" /> : <Download data-icon="inline-start" />}
                Tải file Bán ra (.xlsx)
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Stat label="Tổng doanh thu sau CK" value={money(hkdSummary.totalRev) + " đ"} />
              <Stat label="Số hóa đơn / dòng" value={`${activeHkd.reconRows.length} / ${activeHkd.detailRows.length}`} />
              <Stat label="HĐ thay thế / Đang PH" value={`${activeHkd.counts.replaced} / ${activeHkd.counts.draft}`} />
              <Stat
                label="HĐ lệch sau xử lý"
                value={String(activeHkd.counts.mismatch)}
                tone={activeHkd.counts.mismatch ? "bad" : "ok"}
              />
            </div>

            <div className="overflow-hidden rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Mã</TableHead>
                    <TableHead>Ngành nghề</TableHead>
                    <TableHead className="text-right">Số dòng</TableHead>
                    <TableHead className="text-right">Doanh thu</TableHead>
                    <TableHead className="text-right">Tỷ lệ</TableHead>
                    <TableHead className="text-right">Thuế dự kiến</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {[...hkdSummary.byCat].map(([code, s]) => {
                    const meta = CAT_INFO[code] ?? { name: `Nhóm ngành ${code}`, rate: activeHkd.rateMeta[code] ?? null }
                    return (
                      <TableRow key={code}>
                        <TableCell className="font-semibold">{code}</TableCell>
                        <TableCell>{meta.name}</TableCell>
                        <TableCell className="text-right tabular-nums">{s.count.toLocaleString("vi-VN")}</TableCell>
                        <TableCell className="text-right tabular-nums">{money(s.rev)}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {meta.rate !== null ? (meta.rate * 100).toFixed(1) + "%" : "—"}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {meta.rate !== null ? money(s.rev * meta.rate) : "—"}
                        </TableCell>
                      </TableRow>
                    )
                  })}
                  <TableRow className="bg-muted/40 font-semibold">
                    <TableCell colSpan={3}>TỔNG CỘNG</TableCell>
                    <TableCell className="text-right tabular-nums">{money(hkdSummary.totalRev)}</TableCell>
                    <TableCell />
                    <TableCell className="text-right tabular-nums">
                      {money(
                        [...hkdSummary.byCat].reduce(
                          (s, [c, v]) => s + v.rev * ((CAT_INFO[c]?.rate ?? activeHkd.rateMeta[c]) ?? 0),
                          0
                        )
                      )}
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Tổng quan VAT (Bán ra Công ty / Mua vào) */}
      {activeVat && (
        <Card>
          <CardHeader>
            <CardTitle>
              {activeDir === "sales"
                ? "Bảng kê Bán ra (Công ty)"
                : `Bảng kê Mua vào (${data.mode === "company" ? "Công ty" : "HKD"})`}
            </CardTitle>
            <CardDescription>
              {activeVat.isCompany ? `Kỳ ${activeVat.periodLabel}` : "Chế độ HKD"} ·{" "}
              {activeVat.reconRows.length.toLocaleString("vi-VN")} hóa đơn ·{" "}
              {activeVat.detailRows.length.toLocaleString("vi-VN")} dòng hàng
            </CardDescription>
            <CardAction>
              <Button onClick={() => requestDownload(activeDir)} disabled={busy !== null}>
                {busy === activeDir ? <Loader2 className="animate-spin" data-icon="inline-start" /> : <Download data-icon="inline-start" />}
                Tải file {activeDir === "sales" ? "Bán ra" : "Mua vào"} (.xlsx)
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Stat label="Tiền hàng (kỳ này)" value={money(activeVat.sums.outTH) + " đ"} />
              <Stat label="Thuế GTGT (kỳ này)" value={money(activeVat.sums.outTax) + " đ"} />
              <Stat label="Tổng thanh toán" value={money(activeVat.sums.outTH + activeVat.sums.outTax) + " đ"} />
              <Stat
                label="HĐ lệch header"
                value={String(activeVat.counts.mismatch)}
                tone={activeVat.counts.mismatch ? "bad" : "ok"}
              />
              <Stat label="Bị thay thế / Thay thế" value={`${activeVat.counts.replaced} / ${activeVat.counts.replacing}`} />
              {activeVat.isCompany && (
                <Stat
                  label="Đưa về kỳ gốc"
                  value={`${activeVat.counts.outOfPeriod} HĐ (${money(activeVat.sums.origTH + activeVat.sums.origTax)} đ)`}
                />
              )}
              <Stat label="Tự cân chỉnh" value={`${activeVat.adjustments.length} lần`} />
              {(() => {
                const diff =
                  activeVat.sums.outTH +
                  activeVat.sums.outTax +
                  activeVat.sums.origTH +
                  activeVat.sums.origTax -
                  activeVat.sums.hdPay
                return (
                  <Stat
                    label="Chênh lệch tổng so với header"
                    value={money(diff) + " đ"}
                    tone={Math.abs(diff) < 1 ? "ok" : "bad"}
                  />
                )
              })()}
            </div>

            {activeVat.counts.unknownRel > 0 && (
              <Alert>
                <AlertTriangle />
                <AlertTitle>Còn {activeVat.counts.unknownRel} HĐ thay thế chưa rõ kỳ gốc</AlertTitle>
                <AlertDescription>
                  Hệ thống đang tạm tính các hóa đơn này là "cùng kỳ". Bạn có thể quay lại Bước 2 để chọn kỳ chính xác.
                </AlertDescription>
              </Alert>
            )}

            {(() => {
              const largeRoundAdj = activeVat.adjustments.filter(
                (a) => a.type === "Bù làm tròn tiền hàng" && Math.abs(a.amount) > 5
              )
              if (!largeRoundAdj.length) return null
              return (
                <Alert>
                  <AlertTriangle />
                  <AlertTitle>Đã tự bù tiền hàng (&gt; 5đ) cho {largeRoundAdj.length} hóa đơn</AlertTitle>
                  <AlertDescription>
                    Tool đã tự điều chỉnh dòng tiền hàng lớn nhất (trong ngưỡng ≤ 50.000đ) để khớp Tổng tiền chưa thuế. Xem chi tiết ở tab Nhật ký cân chỉnh.
                  </AlertDescription>
                </Alert>
              )
            })()}

            {(() => {
              const warns = warningsOf(activeDir)
              if (!warns.length) return null
              const errCount = warns.filter((f) => f.severity === "error").length
              const warnCount = warns.filter((f) => f.severity === "warn").length
              return (
                <Alert variant={errCount > 0 ? "destructive" : "default"}>
                  <AlertTriangle />
                  <AlertTitle>
                    Phát hiện {errCount > 0 ? `${errCount} lỗi` : ""}
                    {errCount > 0 && warnCount > 0 ? " và " : ""}
                    {warnCount > 0 ? `${warnCount} cảnh báo dữ liệu thô` : ""}
                  </AlertTitle>
                  <AlertDescription className="flex flex-col gap-1">
                    <span>
                      Vui lòng kiểm tra lại hóa đơn PDF gốc trước khi kê khai. Chi tiết cũng được ghi trong sheet Nhật ký xử lý và tô màu trong file Excel tải về.
                    </span>
                    <ul className="list-disc pl-4 text-xs">
                      {warns.slice(0, 5).map((f) => (
                        <li key={f.id}>
                          <strong>{f.kyHieu || f.soHD ? `${f.kyHieu ?? ""}/${f.soHD ?? ""}` : "Hệ thống"}:</strong> {f.title} ({f.detail})
                        </li>
                      ))}
                      {warns.length > 5 && <li>... và {warns.length - 5} cảnh báo khác (xem đầy đủ ở tab Rà soát bên dưới hoặc trong file Excel).</li>}
                    </ul>
                  </AlertDescription>
                </Alert>
              )
            })()}
          </CardContent>
        </Card>
      )}

      {/* Bảng xem trước dữ liệu */}
      {(activeVat || activeHkd) && (
        <Card>
          <CardHeader>
            <CardTitle>Xem trước dữ liệu trước khi xuất Excel</CardTitle>
            <CardDescription>
              Kiểm tra nhanh từng hóa đơn đối chiếu, dòng hàng chi tiết hoặc nhật ký các dòng đã được tự cân chỉnh.
            </CardDescription>
            <CardAction className="w-full sm:w-72">
              <InputGroup>
                <InputGroupAddon>
                  <Search />
                </InputGroupAddon>
                <InputGroupInput
                  placeholder="Tìm số HĐ, ký hiệu, khách hàng, hàng..."
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value)
                    setLimit(PREVIEW_PAGE)
                  }}
                />
              </InputGroup>
            </CardAction>
          </CardHeader>

          <CardContent>
            <Tabs
              value={effectivePreviewTab}
              onValueChange={(v) => {
                setPreviewTab(v as typeof previewTab)
                setLimit(PREVIEW_PAGE)
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
                <TabsList>
                  <TabsTrigger value="review">
                    Rà soát (Review)
                    <Badge variant={reviewBadgeCount > 0 ? "default" : "secondary"}>{reviewBadgeCount}</Badge>
                  </TabsTrigger>
                  <TabsTrigger value="recon">
                    Đối chiếu HĐ
                    <Badge variant="secondary">
                      {activeVat ? filteredReconVat.length : filteredReconHkd.length}
                    </Badge>
                  </TabsTrigger>
                  <TabsTrigger value="detail">
                    Chi tiết dòng hàng
                    <Badge variant="secondary">
                      {activeVat ? filteredDetailVat.length : filteredDetailHkd.length}
                    </Badge>
                  </TabsTrigger>
                  {activeVat && activeVat.origPeriodRows.length > 0 && (
                    <TabsTrigger value="orig">
                      Kê khai kỳ gốc
                      <Badge variant="secondary">{filteredOrigVat.length}</Badge>
                    </TabsTrigger>
                  )}
                  <TabsTrigger value="adj">
                    Nhật ký cân chỉnh
                    <Badge variant="secondary">{filteredAdj.length}</Badge>
                  </TabsTrigger>
                </TabsList>

                {effectivePreviewTab === "recon" && (
                  <div className="flex items-center gap-1">
                    {(
                      [
                        ["all", "Tất cả"],
                        ["mismatch", "Chỉ HĐ lệch"],
                        ["ok", "Đã khớp"],
                      ] as const
                    ).map(([k, lbl]) => (
                      <Button
                        key={k}
                        size="xs"
                        variant={reconFilter === k ? "default" : "outline"}
                        onClick={() => {
                          setReconFilter(k)
                          setLimit(PREVIEW_PAGE)
                        }}
                      >
                        {lbl}
                      </Button>
                    ))}
                  </div>
                )}

                {effectivePreviewTab === "detail" && (
                  <div className="flex items-center gap-1">
                    {(
                      [
                        ["all", "Tất cả dòng"],
                        ["noted", "Có ghi chú / Trạng thái ĐB"],
                      ] as const
                    ).map(([k, lbl]) => (
                      <Button
                        key={k}
                        size="xs"
                        variant={detailFilter === k ? "default" : "outline"}
                        onClick={() => {
                          setDetailFilter(k)
                          setLimit(PREVIEW_PAGE)
                        }}
                      >
                        {lbl}
                      </Button>
                    ))}
                  </div>
                )}
              </div>

              {/* Tab 0: Rà soát (Review) bước 3 */}
              <TabsContent value="review">
                <div className="flex flex-col gap-4">
                  {vatReview && (
                    <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 px-3 py-2 text-xs">
                      <span className="font-medium text-foreground">Trạng thái hóa đơn:</span>
                      <Badge variant="secondary">HĐ gốc: {vatReview.stats.normal}</Badge>
                      {vatReview.stats.replaceSame > 0 && (
                        <Badge variant="outline">Thay thế cùng kỳ: {vatReview.stats.replaceSame}</Badge>
                      )}
                      {vatReview.stats.replaceDiff > 0 && (
                        <Badge variant="default">Thay thế khác kỳ: {vatReview.stats.replaceDiff}</Badge>
                      )}
                      {vatReview.stats.replaced > 0 && (
                        <Badge variant="outline">Bị thay thế: {vatReview.stats.replaced}</Badge>
                      )}
                      {vatReview.stats.cancelled > 0 && (
                        <Badge variant="outline">Hủy / Xóa bỏ: {vatReview.stats.cancelled}</Badge>
                      )}
                      {vatReview.stats.adjusted > 0 && (
                        <Badge variant="outline">Điều chỉnh: {vatReview.stats.adjusted}</Badge>
                      )}
                    </div>
                  )}

                  {vatReview && (
                    <div className="flex flex-col gap-2">
                      <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Hóa đơn có trạng thái đặc biệt ({vatReview.specialRows.length})
                      </div>
                      {vatReview.specialRows.length === 0 ? (
                        <EmptyPreview text="Tất cả hóa đơn đều là hóa đơn gốc bình thường." />
                      ) : (
                        <div className="overflow-hidden rounded-lg border">
                          <Table sticky>
                            <TableHeader>
                              <TableRow>
                                <TableHead>Hóa đơn</TableHead>
                                <TableHead>Ngày</TableHead>
                                <TableHead>Đối tác</TableHead>
                                <TableHead>Trạng thái / Ghi chú</TableHead>
                                <TableHead className="text-right">Kỳ này (TT / Thuế)</TableHead>
                                <TableHead className="text-right">Kỳ gốc (TT / Thuế)</TableHead>
                                <TableHead>Cách xử lý</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {vatReview.specialRows.slice(0, limit).map((item, i) => (
                                <TableRow key={`${item.recon.kyHieu}-${item.recon.soHD}-${i}`}>
                                  <TableCell>
                                    <InvoiceCell kyHieu={item.recon.kyHieu} soHD={item.recon.soHD} />
                                  </TableCell>
                                  <TableCell className="tabular-nums">{fmtDateVN(item.recon.ngay) || "—"}</TableCell>
                                  <TableCell className="max-w-44 truncate" title={item.recon.tenDoiTac}>
                                    {item.recon.tenDoiTac || "—"}
                                  </TableCell>
                                  <TableCell className="max-w-72 whitespace-normal text-xs">
                                    <div className="font-medium text-foreground">{item.recon.trangThai}</div>
                                    {item.note !== item.recon.trangThai && (
                                      <div className="text-muted-foreground">{item.note}</div>
                                    )}
                                  </TableCell>
                                  <TableCell className="text-right tabular-nums text-xs">
                                    {item.curHasRow ? `${money(item.curTT)} / ${money(item.curTax)}` : "—"}
                                  </TableCell>
                                  <TableCell className="text-right tabular-nums text-xs">
                                    {item.origPeriod ? `${money(item.origTT)} / ${money(item.origTax)}` : "—"}
                                  </TableCell>
                                  <TableCell>
                                    <Badge variant={item.origPeriod ? "default" : "secondary"} className="whitespace-nowrap">
                                      {item.handling}
                                    </Badge>
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex flex-col gap-2">
                    <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Cảnh báo & ghi nhận rà soát ({activeFindings.length})
                    </div>
                    {activeFindings.length === 0 ? (
                      <EmptyPreview text="Không có cảnh báo hay ghi nhận bất thường nào." />
                    ) : (
                      <div className="overflow-hidden rounded-lg border">
                        <Table sticky>
                          <TableHeader>
                            <TableRow>
                              <TableHead className="w-24">Mức độ</TableHead>
                              <TableHead className="w-36">Hóa đơn</TableHead>
                              <TableHead className="w-24">Ngày</TableHead>
                              <TableHead>Nội dung rà soát</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {activeFindings.slice(0, limit).map((f) => (
                              <TableRow key={f.id}>
                                <TableCell>
                                  <Badge
                                    variant={
                                      f.severity === "error"
                                        ? "destructive"
                                        : f.severity === "warn"
                                          ? "default"
                                          : "secondary"
                                    }
                                  >
                                    {f.severity === "error" ? "Lỗi" : f.severity === "warn" ? "Cảnh báo" : "Thông tin"}
                                  </Badge>
                                </TableCell>
                                <TableCell className="font-medium tabular-nums">
                                  {f.kyHieu || f.soHD ? `${f.kyHieu ?? ""} / ${f.soHD ?? ""}` : "Hệ thống"}
                                </TableCell>
                                <TableCell className="tabular-nums">{fmtDateVN(f.ngay) || "—"}</TableCell>
                                <TableCell className="whitespace-normal text-xs">
                                  <div className="font-medium text-foreground">{f.title}</div>
                                  <div className="text-muted-foreground">{f.detail}</div>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    )}
                  </div>
                </div>
              </TabsContent>

              {/* Tab 1: Đối chiếu hóa đơn */}
              <TabsContent value="recon">
                {activeVat ? (
                  <VatReconTable rows={filteredReconVat} limit={limit} onMore={() => setLimit(limit + PREVIEW_PAGE)} />
                ) : activeHkd ? (
                  <HkdReconTable rows={filteredReconHkd} limit={limit} onMore={() => setLimit(limit + PREVIEW_PAGE)} />
                ) : null}
              </TabsContent>

              {/* Tab 2: Chi tiết dòng hàng */}
              <TabsContent value="detail">
                {activeVat ? (
                  <VatDetailTable rows={filteredDetailVat} limit={limit} onMore={() => setLimit(limit + PREVIEW_PAGE)} />
                ) : activeHkd ? (
                  <HkdDetailTable rows={filteredDetailHkd} limit={limit} onMore={() => setLimit(limit + PREVIEW_PAGE)} />
                ) : null}
              </TabsContent>

              {/* Tab: Kê khai kỳ gốc (nếu có) */}
              {activeVat && activeVat.origPeriodRows.length > 0 && (
                <TabsContent value="orig">
                  <VatDetailTable rows={filteredOrigVat} showOrigPeriod limit={limit} onMore={() => setLimit(limit + PREVIEW_PAGE)} />
                </TabsContent>
              )}

              {/* Tab: Nhật ký cân chỉnh */}
              <TabsContent value="adj">
                {filteredAdj.length === 0 ? (
                  <div className="rounded-md border border-dashed py-8 text-center text-sm text-muted-foreground">
                    Không có điều chỉnh tự động nào.
                  </div>
                ) : (
                  <>
                    <div className="overflow-hidden rounded-lg border">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="w-36">Hóa đơn</TableHead>
                            <TableHead className="w-48">Loại cân chỉnh</TableHead>
                            <TableHead>Nội dung</TableHead>
                            <TableHead className="w-32 text-right">Số tiền</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {filteredAdj.slice(0, limit).map((a, i) => (
                            <TableRow key={i}>
                              <TableCell className="font-medium tabular-nums">
                                {a.kyHieu} / {a.soHD}
                              </TableCell>
                              <TableCell>
                                <Badge variant="outline">{a.type}</Badge>
                              </TableCell>
                              <TableCell className="whitespace-normal">{a.note}</TableCell>
                              <TableCell className="text-right tabular-nums">{money(a.amount)}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                    {filteredAdj.length > limit && (
                      <div className="pt-3 text-center">
                        <Button variant="outline" size="sm" onClick={() => setLimit(limit + PREVIEW_PAGE)}>
                          Hiện thêm ({filteredAdj.length - limit} dòng)
                        </Button>
                      </div>
                    )}
                  </>
                )}
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      )}

      <Dialog open={pendingDownload !== null} onOpenChange={(open) => !open && setPendingDownload(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="size-5 text-amber-600" />
              Cảnh báo dữ liệu thô trước khi tải file
            </DialogTitle>
            <DialogDescription>
              File dữ liệu có chứa lỗi đối chiếu hoặc cảnh báo bất thường. Bạn nên kiểm tra lại hóa đơn PDF gốc trước khi sử dụng để kê khai.
            </DialogDescription>
          </DialogHeader>
          {pendingDownload && (() => {
            const warns = warningsOf(pendingDownload)
            return (
              <div className="max-h-64 overflow-y-auto rounded-md border bg-muted/30 p-3 text-xs">
                <ul className="flex list-disc flex-col gap-1.5 pl-4">
                  {warns.slice(0, 10).map((f) => (
                    <li key={f.id}>
                      <span className={f.severity === "error" ? "font-semibold text-destructive" : "font-semibold text-amber-700"}>
                        [{f.severity === "error" ? "LỖI" : "LƯU Ý"}] {f.kyHieu || f.soHD ? `${f.kyHieu ?? ""}/${f.soHD ?? ""}` : ""}
                      </span>{" "}
                      {f.title} — <span className="text-muted-foreground">{f.detail}</span>
                    </li>
                  ))}
                  {warns.length > 10 && <li className="text-muted-foreground">... và {warns.length - 10} cảnh báo khác (được ghi đầy đủ trong sheet Nhật ký xử lý).</li>}
                </ul>
              </div>
            )
          })()}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPendingDownload(null)}>
              Hủy để kiểm tra lại
            </Button>
            <Button
              onClick={() => {
                const t = pendingDownload
                setPendingDownload(null)
                if (t) void download(t)
              }}
            >
              Vẫn tải xuống Excel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

type VatReconRow = VatResult["reconRows"][number]
type HkdReconRow = HkdResult["reconRows"][number]
type VatDetailRow = VatResult["detailRows"][number]
type HkdDetailRow = HkdResult["detailRows"][number]

const invoiceKey = (r: { kyHieu: string | number; soHD: string | number }) => `${r.kyHieu} ${r.soHD}`

const VAT_RECON_SORT: SortAccessors<VatReconRow> = {
  hoaDon: invoiceKey,
  ngay: (r) => dateSortKey(r.ngay),
  doiTac: (r) => r.tenDoiTac,
  trangThai: (r) => r.trangThai,
  outTH: (r) => r.outTH,
  outTax: (r) => r.outTax,
  outPay: (r) => r.outPay,
  diffPay: (r) => Math.abs(r.diffTH) + Math.abs(r.diffTax) + Math.abs(r.diffPay),
}

const HKD_RECON_SORT: SortAccessors<HkdReconRow> = {
  hoaDon: invoiceKey,
  ngay: (r) => dateSortKey(r.ngay),
  tinhChat: (r) => r.tinhChat,
  rawTotal: (r) => r.rawTotal,
  outTotal: (r) => r.outTotal,
  diff: (r) => Math.abs(r.diff),
  status: (r) => r.status,
}

const VAT_DETAIL_SORT: SortAccessors<VatDetailRow> = {
  origPeriod: (d) => d.origPeriod,
  hoaDon: invoiceKey,
  ngay: (d) => dateSortKey(d.ngay),
  tenKH: (d) => d.tenKH,
  tenHang: (d) => d.tenHang,
  sl: (d) => (typeof d.sl === "number" ? d.sl : -1),
  tt: (d) => d.tt,
  tax: (d) => d.tax,
  ghiChu: (d) => d.ghiChu,
}

const HKD_DETAIL_SORT: SortAccessors<HkdDetailRow> = {
  hoaDon: invoiceKey,
  ngay: (d) => dateSortKey(d.ngay),
  khachHang: (d) => d.khachHang,
  tenHang: (d) => d.tenHang,
  sl: (d) => d.sl,
  thanhTien: (d) => d.thanhTien,
  maNganh: (d) => d.maNganh,
  ghiChu: (d) => d.ghiChu,
}

function EmptyPreview({ text }: { text: string }) {
  return <div className="rounded-md border border-dashed py-8 text-center text-sm text-muted-foreground">{text}</div>
}

function MoreButton({ shown, total, unit, onMore }: { shown: number; total: number; unit: string; onMore: () => void }) {
  if (total <= shown) return null
  return (
    <div className="pt-3 text-center">
      <Button variant="outline" size="sm" onClick={onMore}>
        Hiện thêm ({total - shown} {unit})
      </Button>
    </div>
  )
}

function InvoiceCell({ kyHieu, soHD }: { kyHieu: string | number; soHD: string | number }) {
  return (
    <CopyText value={String(soHD)} label="số HĐ" className="font-medium">
      {kyHieu} / {soHD}
    </CopyText>
  )
}

function VatReconTable({
  rows,
  limit,
  onMore,
}: {
  rows: VatResult["reconRows"]
  limit: number
  onMore: () => void
}) {
  const { sorted, sort, toggle } = useSort(rows, VAT_RECON_SORT)
  if (!rows.length) return <EmptyPreview text="Không có hóa đơn phù hợp bộ lọc." />
  const head = { sort, onToggle: toggle }
  return (
    <>
      <div className="overflow-hidden rounded-lg border">
        <Table sticky>
          <TableHeader>
            <TableRow>
              <SortableHead label="Hóa đơn" sortKey="hoaDon" {...head} />
              <SortableHead label="Ngày" sortKey="ngay" {...head} />
              <SortableHead label="Đối tác" sortKey="doiTac" {...head} />
              <SortableHead label="Trạng thái" sortKey="trangThai" {...head} />
              <SortableHead label="Tiền hàng (CT)" sortKey="outTH" align="right" {...head} />
              <SortableHead label="Thuế (CT)" sortKey="outTax" align="right" {...head} />
              <SortableHead label="Tổng TT (CT)" sortKey="outPay" align="right" {...head} />
              <SortableHead label="Lệch TT" sortKey="diffPay" align="right" {...head} />
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.slice(0, limit).map((r, i) => {
              const bad = r.diffTH !== 0 || r.diffTax !== 0 || r.diffPay !== 0
              return (
                <TableRow key={`${r.kyHieu}-${r.soHD}-${i}`}>
                  <TableCell>
                    <InvoiceCell kyHieu={r.kyHieu} soHD={r.soHD} />
                  </TableCell>
                  <TableCell className="tabular-nums">{fmtDateVN(r.ngay) || "—"}</TableCell>
                  <TableCell className="max-w-56 truncate" title={r.tenDoiTac}>
                    {r.tenDoiTac || "—"}
                  </TableCell>
                  <TableCell className="whitespace-normal text-muted-foreground">{r.trangThai}</TableCell>
                  <TableCell className="text-right tabular-nums">{money(r.outTH)}</TableCell>
                  <TableCell className="text-right tabular-nums">{money(r.outTax)}</TableCell>
                  <TableCell className="text-right tabular-nums">{money(r.outPay)}</TableCell>
                  <TableCell className="text-right">
                    {bad ? (
                      <Badge variant="destructive" className="tabular-nums">
                        {money(r.diffPay)}
                      </Badge>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="size-3.5" /> Khớp
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>
      <MoreButton shown={limit} total={sorted.length} unit="hóa đơn" onMore={onMore} />
    </>
  )
}

function HkdReconTable({
  rows,
  limit,
  onMore,
}: {
  rows: HkdResult["reconRows"]
  limit: number
  onMore: () => void
}) {
  const { sorted, sort, toggle } = useSort(rows, HKD_RECON_SORT)
  if (!rows.length) return <EmptyPreview text="Không có hóa đơn phù hợp bộ lọc." />
  const head = { sort, onToggle: toggle }
  return (
    <>
      <div className="overflow-hidden rounded-lg border">
        <Table sticky>
          <TableHeader>
            <TableRow>
              <SortableHead label="Hóa đơn" sortKey="hoaDon" {...head} />
              <SortableHead label="Ngày" sortKey="ngay" {...head} />
              <SortableHead label="Tính chất" sortKey="tinhChat" {...head} />
              <SortableHead label="Thành tiền gốc" sortKey="rawTotal" align="right" {...head} />
              <SortableHead label="Sau xử lý" sortKey="outTotal" align="right" {...head} />
              <SortableHead label="Chênh lệch" sortKey="diff" align="right" {...head} />
              <SortableHead label="Trạng thái" sortKey="status" {...head} />
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.slice(0, limit).map((r, i) => (
              <TableRow key={`${r.kyHieu}-${r.soHD}-${i}`}>
                <TableCell>
                  <InvoiceCell kyHieu={r.kyHieu} soHD={r.soHD} />
                </TableCell>
                <TableCell className="tabular-nums">{fmtDateVN(r.ngay) || "—"}</TableCell>
                <TableCell>{r.tinhChat}</TableCell>
                <TableCell className="text-right tabular-nums">{money(r.rawTotal)}</TableCell>
                <TableCell className="text-right tabular-nums">{money(r.outTotal)}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {r.diff !== 0 ? (
                    <Badge variant="destructive" className="tabular-nums">{money(r.diff)}</Badge>
                  ) : (
                    <span className="text-muted-foreground">0</span>
                  )}
                </TableCell>
                <TableCell className="text-muted-foreground">{r.status}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <MoreButton shown={limit} total={sorted.length} unit="hóa đơn" onMore={onMore} />
    </>
  )
}

function VatDetailTable({
  rows,
  showOrigPeriod,
  limit,
  onMore,
}: {
  rows: VatResult["detailRows"]
  showOrigPeriod?: boolean
  limit: number
  onMore: () => void
}) {
  const { sorted, sort, toggle } = useSort(rows, VAT_DETAIL_SORT)
  if (!rows.length) return <EmptyPreview text="Không có dòng hàng phù hợp." />
  const head = { sort, onToggle: toggle }
  return (
    <>
      <div className="overflow-hidden rounded-lg border">
        <Table sticky>
          <TableHeader>
            <TableRow>
              {showOrigPeriod && <SortableHead label="Kỳ gốc" sortKey="origPeriod" {...head} />}
              <SortableHead label="Hóa đơn" sortKey="hoaDon" {...head} />
              <SortableHead label="Ngày" sortKey="ngay" {...head} />
              <SortableHead label="Đối tác" sortKey="tenKH" {...head} />
              <SortableHead label="Tên hàng hóa, dịch vụ" sortKey="tenHang" {...head} />
              <SortableHead label="SL" sortKey="sl" align="right" {...head} />
              <SortableHead label="Thành tiền" sortKey="tt" align="right" {...head} />
              <TableHead className="text-right">Thuế suất</TableHead>
              <SortableHead label="Tiền thuế" sortKey="tax" align="right" {...head} />
              <SortableHead label="Ghi chú" sortKey="ghiChu" {...head} />
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.slice(0, limit).map((d, i) => (
              <TableRow key={i}>
                {showOrigPeriod && <TableCell>{d.origPeriod}</TableCell>}
                <TableCell>
                  <InvoiceCell kyHieu={d.kyHieu} soHD={d.soHD} />
                </TableCell>
                <TableCell className="tabular-nums">{fmtDateVN(d.ngay) || "—"}</TableCell>
                <TableCell className="max-w-44 truncate" title={d.tenKH}>
                  {d.tenKH || "—"}
                </TableCell>
                <TableCell className="max-w-60 truncate" title={d.tenHang}>
                  {d.tenHang || "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">{typeof d.sl === "number" ? d.sl.toLocaleString("vi-VN") : "—"}</TableCell>
                <TableCell className="text-right tabular-nums">{money(d.tt)}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {typeof d.tsLabel === "number" ? `${Math.round(d.tsLabel * 100)}%` : d.tsLabel || "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">{money(d.tax)}</TableCell>
                <TableCell className="max-w-72 whitespace-normal text-xs text-muted-foreground" title={d.ghiChu}>
                  {d.ghiChu || "—"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <MoreButton shown={limit} total={sorted.length} unit="dòng" onMore={onMore} />
    </>
  )
}

function HkdDetailTable({
  rows,
  limit,
  onMore,
}: {
  rows: HkdResult["detailRows"]
  limit: number
  onMore: () => void
}) {
  const { sorted, sort, toggle } = useSort(rows, HKD_DETAIL_SORT)
  if (!rows.length) return <EmptyPreview text="Không có dòng hàng phù hợp." />
  const head = { sort, onToggle: toggle }
  return (
    <>
      <div className="overflow-hidden rounded-lg border">
        <Table sticky>
          <TableHeader>
            <TableRow>
              <SortableHead label="Hóa đơn" sortKey="hoaDon" {...head} />
              <SortableHead label="Ngày" sortKey="ngay" {...head} />
              <SortableHead label="Khách hàng" sortKey="khachHang" {...head} />
              <SortableHead label="Tên hàng" sortKey="tenHang" {...head} />
              <SortableHead label="SL" sortKey="sl" align="right" {...head} />
              <SortableHead label="Thành tiền" sortKey="thanhTien" align="right" {...head} />
              <SortableHead label="Ngành" sortKey="maNganh" {...head} />
              <SortableHead label="Ghi chú" sortKey="ghiChu" {...head} />
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.slice(0, limit).map((d, i) => (
              <TableRow key={i}>
                <TableCell>
                  <InvoiceCell kyHieu={d.kyHieu} soHD={d.soHD} />
                </TableCell>
                <TableCell className="tabular-nums">{fmtDateVN(d.ngay) || "—"}</TableCell>
                <TableCell className="max-w-44 truncate" title={d.khachHang}>
                  {d.khachHang || "—"}
                </TableCell>
                <TableCell className="max-w-60 truncate" title={d.tenHang}>
                  {d.tenHang || "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">{d.sl.toLocaleString("vi-VN")}</TableCell>
                <TableCell className="text-right tabular-nums">{money(d.thanhTien)}</TableCell>
                <TableCell>{d.maNganh ? <Badge variant="outline">{d.maNganh}</Badge> : "—"}</TableCell>
                <TableCell className="max-w-44 truncate text-muted-foreground" title={d.ghiChu}>
                  {d.ghiChu || "—"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <MoreButton shown={limit} total={sorted.length} unit="dòng" onMore={onMore} />
    </>
  )
}
