import { useMemo, useState } from "react"
import { Link } from "react-router-dom"
import { Lock, Pin, PinOff } from "lucide-react"

import { PageHeader } from "@/components/layout/page-header"
import { PeriodOverview } from "@/components/shared/period-overview"
import { StatCard } from "@/components/shared/stat-card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { CATEGORY_LABELS, STATUS_LABELS, TOOLS, getTool, type ToolCategory } from "@/registry/tools"
import { useCases, usePinnedTools } from "@/lib/case-storage"

type Filter = "all" | "pinned" | ToolCategory

export default function Dashboard() {
  const [q, setQ] = useState("")
  const [filter, setFilter] = useState<Filter>("all")
  const { pinned, toggle } = usePinnedTools()
  const cases = useCases()

  const tools = useMemo(
    () =>
      TOOLS.filter((t) => {
        if (filter === "pinned" && !pinned.includes(t.id)) return false
        if (filter !== "all" && filter !== "pinned" && t.category !== filter) return false
        return (t.name + t.description).toLowerCase().includes(q.toLowerCase())
      }).sort((a, b) => Number(pinned.includes(b.id)) - Number(pinned.includes(a.id))),
    [q, filter, pinned]
  )

  const filters: { key: Filter; label: string }[] = [
    { key: "all", label: "Tất cả" },
    { key: "pinned", label: "Đã ghim" },
    ...(Object.keys(CATEGORY_LABELS) as ToolCategory[]).map((k) => ({ key: k, label: CATEGORY_LABELS[k] })),
  ]

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <PageHeader
        title="Dashboard"
        description="Tất cả công cụ kế toán nội bộ của Accounting Center tại một nơi."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Tổng số tool" value={TOOLS.length} />
        <StatCard label="Case đã lưu" value={cases.length} />
        <StatCard label="Tool đã ghim" value={pinned.length} />
      </div>

      <div className="flex flex-col gap-3">
        <Input placeholder="Tìm tool…" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-sm" />
        <div className="flex flex-wrap gap-2">
          {filters.map((f) => (
            <Button key={f.key} size="sm" variant={filter === f.key ? "default" : "outline"} onClick={() => setFilter(f.key)}>
              {f.label}
            </Button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {tools.map((t) => (
          <Card key={t.id} className={t.disabled ? "opacity-60" : undefined}>
            <CardHeader>
              <div className="flex items-start justify-between gap-2">
                <div className="flex size-10 items-center justify-center rounded-lg bg-muted"><t.icon className="size-5" /></div>
                {!t.disabled && (
                  <Button variant="ghost" size="icon-sm" onClick={() => toggle(t.id)} aria-label="Ghim">
                    {pinned.includes(t.id) ? <PinOff /> : <Pin />}
                  </Button>
                )}
              </div>
              <CardTitle>{t.name}</CardTitle>
              <CardDescription>{t.description}</CardDescription>
            </CardHeader>
            <CardContent className="flex gap-2">
              {t.disabled ? (
                <Badge variant="secondary">Tạm khóa</Badge>
              ) : (
                <Badge variant={t.status === "active" ? "default" : "secondary"}>{STATUS_LABELS[t.status]}</Badge>
              )}
              <Badge variant="outline">{CATEGORY_LABELS[t.category]}</Badge>
              <Badge variant="outline">v{t.version}</Badge>
            </CardContent>
            <CardFooter>
              {t.disabled ? (
                <Button variant="outline" disabled>
                  <Lock /> Tạm khóa
                </Button>
              ) : (
                <Button nativeButton={false} render={<Link to={`/tools/${t.id}`} />}>Mở tool</Button>
              )}
            </CardFooter>
          </Card>
        ))}
        {!tools.length && <p className="text-sm text-muted-foreground">Không có tool phù hợp.</p>}
      </div>

      <PeriodOverview />

      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold tracking-tight">Case gần đây</h2>
        {cases.length === 0 ? (
          <p className="text-sm text-muted-foreground">Chưa có case nào được lưu.</p>
        ) : (
          <div className="grid gap-2">
            {cases.slice(0, 6).map((c) => (
              <Link key={c.id} to={`/tools/${c.toolId}?case=${c.id}`} className="flex items-center justify-between gap-4 rounded-lg border px-3.5 py-2.5 text-sm transition-colors hover:bg-muted/60">
                <span className="truncate font-medium">{c.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {getTool(c.toolId)?.name} · {new Date(c.updatedAt).toLocaleString("vi-VN")}
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
