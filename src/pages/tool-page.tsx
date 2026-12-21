import { Suspense } from "react"
import { Navigate, useParams } from "react-router-dom"

import { Skeleton } from "@/components/ui/skeleton"
import { getTool } from "@/registry/tools"

export default function ToolPage() {
  const { toolId = "" } = useParams()
  const tool = getTool(toolId)
  if (!tool || tool.disabled) return <Navigate to="/" replace />
  const Tool = tool.component
  return (
    <div className="mx-auto max-w-7xl">
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <Tool />
      </Suspense>
    </div>
  )
}
