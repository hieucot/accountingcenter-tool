import { useEffect } from "react"
import { Link, Outlet, useLocation } from "react-router-dom"

import { AppSidebar } from "@/components/layout/app-sidebar"
import { CommandSearch } from "@/components/layout/command-search"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Separator } from "@/components/ui/separator"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"
import { TooltipProvider } from "@/components/ui/tooltip"
import { getTool } from "@/registry/tools"

const APP_TITLE = "Accounting Center Tools"

function usePageLabel() {
  const { pathname } = useLocation()
  const toolId = pathname.startsWith("/tools/") ? pathname.split("/")[2] : null
  return toolId ? getTool(toolId)?.name ?? null : pathname === "/cases" ? "Quản lý Case" : null
}

function Crumbs({ label }: { label: string | null }) {
  return (
    <Breadcrumb>
      <BreadcrumbList>
        <BreadcrumbItem>
          {label ? <BreadcrumbLink render={<Link to="/" />}>Dashboard</BreadcrumbLink> : <BreadcrumbPage>Dashboard</BreadcrumbPage>}
        </BreadcrumbItem>
        {label && (
          <>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage className="font-medium">{label}</BreadcrumbPage>
            </BreadcrumbItem>
          </>
        )}
      </BreadcrumbList>
    </Breadcrumb>
  )
}

export function AppLayout() {
  const label = usePageLabel()

  useEffect(() => {
    document.title = label ? `${label} — ${APP_TITLE}` : APP_TITLE
  }, [label])

  return (
    <TooltipProvider>
      <SidebarProvider>
        <AppSidebar />
        <SidebarInset className="min-w-0">
          <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/80">
            <SidebarTrigger />
            <Separator orientation="vertical" className="h-4" />
            <Crumbs label={label} />
            <div className="ml-auto">
              <CommandSearch />
            </div>
          </header>
          <main className="flex-1 p-4 md:p-6">
            <Outlet />
          </main>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  )
}
