import type { ReactNode } from "react"

import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { cn } from "@/lib/utils"

interface StatCardProps {
  label: string
  value: ReactNode
  hint?: ReactNode
  tone?: "default" | "ok" | "bad"
  size?: "default" | "compact"
  className?: string
}

export function StatCard({ label, value, hint, tone = "default", size = "default", className }: StatCardProps) {
  return (
    <Card size="sm" className={className}>
      <CardHeader className="gap-1">
        <CardDescription className="text-xs font-medium">{label}</CardDescription>
        <CardTitle
          className={cn(
            "leading-tight font-semibold tracking-tight tabular-nums",
            size === "compact" ? "text-lg" : "text-2xl",
            tone === "bad" && "text-destructive",
            tone === "ok" && "text-emerald-600 dark:text-emerald-400"
          )}
        >
          {value}
        </CardTitle>
        {hint && <CardDescription className="truncate text-xs tabular-nums">{hint}</CardDescription>}
      </CardHeader>
    </Card>
  )
}
