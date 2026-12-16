import { Construction } from "lucide-react"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

export function ToolPlaceholder({ name, source }: { name: string; source: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Construction className="size-5" /> {name}
        </CardTitle>
        <CardDescription>Tool đang được migrate sang React + shadcn/ui.</CardDescription>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        Mã nguồn tham chiếu:{" "}
        <code className="rounded bg-muted px-1.5 py-0.5 text-xs font-medium text-foreground">{source}</code>
      </CardContent>
    </Card>
  )
}
