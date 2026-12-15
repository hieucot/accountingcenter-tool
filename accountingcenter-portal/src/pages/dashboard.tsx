import { useMemo, useState } from "react"
import { Link } from "react-router-dom"
import { Pin, PinOff } from "lucide-react"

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
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
        <p className="text-sm text-muted-foreground">Tất cả tool kế toán nội bộ tại một nơi.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card size="sm"><CardHeader><CardDescription>Tổng số tool</CardDescription><CardTitle className="text-2xl">{TOOLS.length}</CardTitle></CardHeader></Card>
        <Card size="sm"><CardHeader><CardDescription>Case đã lưu</CardDescription><CardTitle className="text-2xl">{cases.length}</CardTitle></CardHeader></Card>
        <Card size="sm"><CardHeader><CardDescription>Tool đã ghim</CardDescription><CardTitle className="text-2xl">{pinned.length}</CardTitle></CardHeader></Card>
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
          <Card key={t.id}>
            <CardHeader>
              <div className="flex items-start justify-between gap-2">
                <div className="flex size-10 items-center justify-center rounded-lg bg-muted"><t.icon className="size-5" /></div>
                <Button variant="ghost" size="icon-sm" onClick={() => toggle(t.id)} aria-label="Ghim">
                  {pinned.includes(t.id) ? <PinOff /> : <Pin />}
                </Button>
              </div>
              <CardTitle>{t.name}</CardTitle>
              <CardDescription>{t.description}</CardDescription>
            </CardHeader>
            <CardContent className="flex gap-2">
              <Badge variant={t.status === "active" ? "default" : "secondary"}>{STATUS_LABELS[t.status]}</Badge>
              <Badge variant="outline">{CATEGORY_LABELS[t.category]}</Badge>
              <Badge variant="outline">v{t.version}</Badge>
            </CardContent>
            <CardFooter>
              <Button nativeButton={false} render={<Link to={`/tools/${t.id}`} />}>Mở tool</Button>
            </CardFooter>
          </Card>
        ))}
        {!tools.length && <p className="text-sm text-muted-foreground">Không có tool phù hợp.</p>}
      </div>

      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Case gần đây</h2>
        {cases.length === 0 ? (
          <p className="text-sm text-muted-foreground">Chưa có case nào được lưu.</p>
        ) : (
          <div className="grid gap-2">
            {cases.slice(0, 6).map((c) => (
              <Link key={c.id} to={`/tools/${c.toolId}?case=${c.id}`} className="flex items-center justify-between rounded-lg border p-3 text-sm hover:bg-muted">
                <span className="font-medium">{c.name}</span>
                <span className="text-muted-foreground">{getTool(c.toolId)?.name} · {new Date(c.updatedAt).toLocaleString("vi-VN")}</span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
