import { useMemo, useState } from "react"
import { AlertTriangle, CheckCircle2, Download, Loader2, Search } from "lucide-react"
import { toast } from "sonner"

import { StatCard } from "@/components/stat-card"
import { CopyText, SortableHead, dateSortKey, useSort, type SortAccessors } from "@/components/data-table"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { buildHkdWorkbook, buildVatWorkbook, downloadBuffer } from "../engine/export-excel"
import { CAT_INFO } from "../engine/hkd-sales"
import { buildLog } from "../engine/log"
import type { Adjustment, Direction, HkdResult, VatResult } from "../engine/types"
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
  const [previewTab, setPreviewTab] = useState<"recon" | "detail" | "orig" | "adj">("recon")
  const [reconFilter, setReconFilter] = useState<"all" | "mismatch" | "ok">("all")
  const [query, setQuery] = useState("")
  const [limit, setLimit] = useState(PREVIEW_PAGE)

  const adjustmentsOf = (dir: Direction): Adjustment[] =>
    dir === "sales"
      ? (computed.hkd?.adjustments ?? computed.salesVat?.adjustments ?? [])
      : (computed.purchase?.adjustments ?? [])

  async function downloadOne(dir: Direction) {
    await new Promise((r) => setTimeout(r, 20))
    const log = buildLog({
      adjustments: adjustmentsOf(dir),
      overrides: data.overrides[dir],
      catOverrides: dir === "sales" ? data.catOverrides : {},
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
      toast.success(target === "both" ? "ÄÃ£ xuáº¥t 2 file Excel" : "ÄÃ£ xuáº¥t file Excel")
    } catch (e) {
      toast.error("Lá»—i xuáº¥t Excel: " + (e instanceof Error ? e.message : e))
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
    return activeVat.detailRows.filter((r) => matches(r.kyHieu, r.soHD, r.tenKH, r.mst, r.tenHang, r.ghiChu))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeVat, qNorm])

  const filteredOrigVat = useMemo(() => {
    if (!activeVat) return []
    return activeVat.origPeriodRows.filter((r) => matches(r.origPeriod, r.kyHieu, r.soHD, r.tenKH, r.tenHang))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeVat, qNorm])

  const filteredDetailHkd = useMemo(() => {
    if (!activeHkd) return []
    return activeHkd.detailRows.filter((r) => matches(r.kyHieu, r.soHD, r.khachHang, r.mst, r.tenHang, r.maNganh))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeHkd, qNorm])

  const filteredAdj = useMemo(
    () => activeAdjustments.filter((a) => matches(a.kyHieu, a.soHD, a.type, a.note)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeAdjustments, qNorm]
  )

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
          <AlertTitle>Lá»—i xá»­ lÃ½</AlertTitle>
          <AlertDescription>{computed.error}</AlertDescription>
        </Alert>
      )}

      {/* Bá»™ chuyá»ƒn BÃ¡n ra / Mua vÃ o khi náº¡p cáº£ 2 file */}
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
                BÃ¡n ra
                <Badge variant={salesMismatch ? "destructive" : "secondary"}>
                  {salesMismatch ? `${salesMismatch} lá»‡ch` : "Khá»›p"}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="purchase">
                Mua vÃ o
                <Badge variant={purchMismatch ? "destructive" : "secondary"}>
                  {purchMismatch ? `${purchMismatch} lá»‡ch` : "Khá»›p"}
                </Badge>
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <Button variant="outline" size="sm" onClick={() => download("both")} disabled={busy !== null}>
            {busy === "both" ? <Loader2 className="animate-spin" data-icon="inline-start" /> : <Download data-icon="inline-start" />}
            Táº£i cáº£ 2 file (.xlsx)
          </Button>
        </div>
      )}

      {/* Tá»•ng quan BÃ¡n ra HKD */}
      {activeHkd && hkdSummary && (
        <Card>
          <CardHeader>
            <CardTitle>Báº£ng kÃª BÃ¡n ra (Há»™ kinh doanh)</CardTitle>
            <CardDescription>
              {activeHkd.reconRows.length.toLocaleString("vi-VN")} hÃ³a Ä‘Æ¡n Â· {activeHkd.detailRows.length.toLocaleString("vi-VN")} dÃ²ng hÃ ng
            </CardDescription>
            <CardAction>
              <Button onClick={() => download("sales")} disabled={busy !== null}>
                {busy === "sales" ? <Loader2 className="animate-spin" data-icon="inline-start" /> : <Download data-icon="inline-start" />}
                Táº£i file BÃ¡n ra (.xlsx)
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Stat label="Tá»•ng doanh thu sau CK" value={money(hkdSummary.totalRev) + " Ä‘"} />
              <Stat label="Sá»‘ hÃ³a Ä‘Æ¡n / dÃ²ng" value={`${activeHkd.reconRows.length} / ${activeHkd.detailRows.length}`} />
              <Stat label="HÄ thay tháº¿ / Äang PH" value={`${activeHkd.counts.replaced} / ${activeHkd.counts.draft}`} />
              <Stat
                label="HÄ lá»‡ch sau xá»­ lÃ½"
                value={String(activeHkd.counts.mismatch)}
                tone={activeHkd.counts.mismatch ? "bad" : "ok"}
              />
            </div>

            <div className="overflow-hidden rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>MÃ£</TableHead>
                    <TableHead>NgÃ nh nghá»</TableHead>
                    <TableHead className="text-right">Sá»‘ dÃ²ng</TableHead>
                    <TableHead className="text-right">Doanh thu</TableHead>
                    <TableHead className="text-right">Tá»· lá»‡</TableHead>
                    <TableHead className="text-right">Thuáº¿ dá»± kiáº¿n</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {[...hkdSummary.byCat].map(([code, s]) => {
                    const meta = CAT_INFO[code] ?? { name: `NhÃ³m ngÃ nh ${code}`, rate: activeHkd.rateMeta[code] ?? null }
                    return (
                      <TableRow key={code}>
                        <TableCell className="font-semibold">{code}</TableCell>
                        <TableCell>{meta.name}</TableCell>
                        <TableCell className="text-right tabular-nums">{s.count.toLocaleString("vi-VN")}</TableCell>
                        <TableCell className="text-right tabular-nums">{money(s.rev)}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {meta.rate !== null ? (meta.rate * 100).toFixed(1) + "%" : "â€”"}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {meta.rate !== null ? money(s.rev * meta.rate) : "â€”"}
                        </TableCell>
                      </TableRow>
                    )
                  })}
                  <TableRow className="bg-muted/40 font-semibold">
                    <TableCell colSpan={3}>Tá»”NG Cá»˜NG</TableCell>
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

      {/* Tá»•ng quan VAT (BÃ¡n ra CÃ´ng ty / Mua vÃ o) */}
      {activeVat && (
        <Card>
          <CardHeader>
            <CardTitle>
              {activeDir === "sales"
                ? "Báº£ng kÃª BÃ¡n ra (CÃ´ng ty)"
                : `Báº£ng kÃª Mua vÃ o (${data.mode === "company" ? "CÃ´ng ty" : "HKD"})`}
            </CardTitle>
            <CardDescription>
              {activeVat.isCompany ? `Ká»³ ${activeVat.periodLabel}` : "Cháº¿ Ä‘á»™ HKD"} Â·{" "}
              {activeVat.reconRows.length.toLocaleString("vi-VN")} hÃ³a Ä‘Æ¡n Â·{" "}
              {activeVat.detailRows.length.toLocaleString("vi-VN")} dÃ²ng hÃ ng
            </CardDescription>
            <CardAction>
              <Button onClick={() => download(activeDir)} disabled={busy !== null}>
                {busy === activeDir ? <Loader2 className="animate-spin" data-icon="inline-start" /> : <Download data-icon="inline-start" />}
                Táº£i file {activeDir === "sales" ? "BÃ¡n ra" : "Mua vÃ o"} (.xlsx)
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Stat label="Tiá»n hÃ ng (ká»³ nÃ y)" value={money(activeVat.sums.outTH) + " Ä‘"} />
              <Stat label="Thuáº¿ GTGT (ká»³ nÃ y)" value={money(activeVat.sums.outTax) + " Ä‘"} />
              <Stat label="Tá»•ng thanh toÃ¡n" value={money(activeVat.sums.outTH + activeVat.sums.outTax) + " Ä‘"} />
              <Stat
                label="HÄ lá»‡ch header"
                value={String(activeVat.counts.mismatch)}
                tone={activeVat.counts.mismatch ? "bad" : "ok"}
              />
              <Stat label="Bá»‹ thay tháº¿ / Thay tháº¿" value={`${activeVat.counts.replaced} / ${activeVat.counts.replacing}`} />
              {activeVat.isCompany && (
                <Stat
                  label="ÄÆ°a vá» ká»³ gá»‘c"
                  value={`${activeVat.counts.outOfPeriod} HÄ (${money(activeVat.sums.origTH + activeVat.sums.origTax)} Ä‘)`}
                />
              )}
              <Stat label="Tá»± cÃ¢n chá»‰nh" value={`${activeVat.adjustments.length} láº§n`} />
              {(() => {
                const diff =
                  activeVat.sums.outTH +
                  activeVat.sums.outTax +
                  activeVat.sums.origTH +
                  activeVat.sums.origTax -
                  activeVat.sums.hdPay
                return (
                  <Stat
                    label="ChÃªnh lá»‡ch tá»•ng so vá»›i header"
                    value={money(diff) + " Ä‘"}
                    tone={Math.abs(diff) < 1 ? "ok" : "bad"}
                  />
                )
              })()}
            </div>

            {activeVat.counts.unknownRel > 0 && (
              <Alert>
                <AlertTriangle />
                <AlertTitle>CÃ²n {activeVat.counts.unknownRel} HÄ thay tháº¿ chÆ°a rÃµ ká»³ gá»‘c</AlertTitle>
                <AlertDescription>
                  Há»‡ thá»‘ng Ä‘ang táº¡m tÃ­nh cÃ¡c hÃ³a Ä‘Æ¡n nÃ y lÃ  "cÃ¹ng ká»³". Báº¡n cÃ³ thá»ƒ quay láº¡i BÆ°á»›c 2 Ä‘á»ƒ chá»n ká»³ chÃ­nh xÃ¡c.
                </AlertDescription>
              </Alert>
            )}

            {(() => {
              const largeRoundAdj = activeVat.adjustments.filter(
                (a) => a.type === "BÃ¹ lÃ m trÃ²n tiá»n hÃ ng" && Math.abs(a.amount) > 5
              )
              if (!largeRoundAdj.length) return null
              return (
                <Alert>
                  <AlertTriangle />
                  <AlertTitle>ÄÃ£ tá»± bÃ¹ tiá»n hÃ ng (&gt; 5Ä‘) cho {largeRoundAdj.length} hÃ³a Ä‘Æ¡n</AlertTitle>
                  <AlertDescription>
                    Tool Ä‘Ã£ tá»± Ä‘iá»u chá»‰nh dÃ²ng tiá»n hÃ ng lá»›n nháº¥t (trong ngÆ°á»¡ng â‰¤ 50.000Ä‘) Ä‘á»ƒ khá»›p Tá»•ng tiá»n chÆ°a thuáº¿. Xem chi tiáº¿t á»Ÿ tab Nháº­t kÃ½ cÃ¢n chá»‰nh.
                  </AlertDescription>
                </Alert>
              )
            })()}
          </CardContent>
        </Card>
      )}

      {/* Báº£ng xem trÆ°á»›c dá»¯ liá»‡u */}
      {(activeVat || activeHkd) && (
        <Card>
          <CardHeader>
            <CardTitle>Xem trÆ°á»›c dá»¯ liá»‡u trÆ°á»›c khi xuáº¥t Excel</CardTitle>
            <CardDescription>
              Kiá»ƒm tra nhanh tá»«ng hÃ³a Ä‘Æ¡n Ä‘á»‘i chiáº¿u, dÃ²ng hÃ ng chi tiáº¿t hoáº·c nháº­t kÃ½ cÃ¡c dÃ²ng Ä‘Ã£ Ä‘Æ°á»£c tá»± cÃ¢n chá»‰nh.
            </CardDescription>
            <CardAction className="w-full sm:w-72">
              <InputGroup>
                <InputGroupAddon>
                  <Search />
                </InputGroupAddon>
                <InputGroupInput
                  placeholder="TÃ¬m sá»‘ HÄ, kÃ½ hiá»‡u, khÃ¡ch hÃ ng, hÃ ng..."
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
                  <TabsTrigger value="recon">
                    Äá»‘i chiáº¿u HÄ
                    <Badge variant="secondary">
                      {activeVat ? filteredReconVat.length : filteredReconHkd.length}
                    </Badge>
                  </TabsTrigger>
                  <TabsTrigger value="detail">
                    Chi tiáº¿t dÃ²ng hÃ ng
                    <Badge variant="secondary">
                      {activeVat ? filteredDetailVat.length : filteredDetailHkd.length}
                    </Badge>
                  </TabsTrigger>
                  {activeVat && activeVat.origPeriodRows.length > 0 && (
                    <TabsTrigger value="orig">
                      KÃª khai ká»³ gá»‘c
                      <Badge variant="secondary">{filteredOrigVat.length}</Badge>
                    </TabsTrigger>
                  )}
                  <TabsTrigger value="adj">
                    Nháº­t kÃ½ cÃ¢n chá»‰nh
                    <Badge variant="secondary">{filteredAdj.length}</Badge>
                  </TabsTrigger>
                </TabsList>

                {effectivePreviewTab === "recon" && (
                  <div className="flex items-center gap-1">
                    {(
                      [
                        ["all", "Táº¥t cáº£"],
                        ["mismatch", "Chá»‰ HÄ lá»‡ch"],
                        ["ok", "ÄÃ£ khá»›p"],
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
              </div>

              {/* Tab 1: Äá»‘i chiáº¿u hÃ³a Ä‘Æ¡n */}
              <TabsContent value="recon">
                {activeVat ? (
                  <VatReconTable rows={filteredReconVat} limit={limit} onMore={() => setLimit(limit + PREVIEW_PAGE)} />
                ) : activeHkd ? (
                  <HkdReconTable rows={filteredReconHkd} limit={limit} onMore={() => setLimit(limit + PREVIEW_PAGE)} />
                ) : null}
              </TabsContent>

              {/* Tab 2: Chi tiáº¿t dÃ²ng hÃ ng */}
              <TabsContent value="detail">
                {activeVat ? (
                  <VatDetailTable rows={filteredDetailVat} limit={limit} onMore={() => setLimit(limit + PREVIEW_PAGE)} />
                ) : activeHkd ? (
                  <HkdDetailTable rows={filteredDetailHkd} limit={limit} onMore={() => setLimit(limit + PREVIEW_PAGE)} />
                ) : null}
              </TabsContent>

              {/* Tab: KÃª khai ká»³ gá»‘c (náº¿u cÃ³) */}
              {activeVat && activeVat.origPeriodRows.length > 0 && (
                <TabsContent value="orig">
                  <VatDetailTable rows={filteredOrigVat} showOrigPeriod limit={limit} onMore={() => setLimit(limit + PREVIEW_PAGE)} />
                </TabsContent>
              )}

              {/* Tab: Nháº­t kÃ½ cÃ¢n chá»‰nh */}
              <TabsContent value="adj">
                {filteredAdj.length === 0 ? (
                  <div className="rounded-md border border-dashed py-8 text-center text-sm text-muted-foreground">
                    KhÃ´ng cÃ³ Ä‘iá»u chá»‰nh tá»± Ä‘á»™ng nÃ o.
                  </div>
                ) : (
                  <>
                    <div className="overflow-hidden rounded-lg border">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="w-36">HÃ³a Ä‘Æ¡n</TableHead>
                            <TableHead className="w-48">Loáº¡i cÃ¢n chá»‰nh</TableHead>
                            <TableHead>Ná»™i dung</TableHead>
                            <TableHead className="w-32 text-right">Sá»‘ tiá»n</TableHead>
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
                          Hiá»‡n thÃªm ({filteredAdj.length - limit} dÃ²ng)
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
  sl: (d) => d.sl,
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
                <TableCell className="text-right tabular-nums">{d.sl.toLocaleString("vi-VN")}</TableCell>
                <TableCell className="text-right tabular-nums">{money(d.tt)}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {typeof d.tsLabel === "number" ? `${Math.round(d.tsLabel * 100)}%` : d.tsLabel || "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">{money(d.tax)}</TableCell>
                <TableCell className="max-w-48 truncate text-muted-foreground" title={d.ghiChu}>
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
