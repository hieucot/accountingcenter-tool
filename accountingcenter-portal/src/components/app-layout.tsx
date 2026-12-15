import { Link, Outlet, useLocation } from "react-router-dom"

import { AppSidebar } from "@/components/app-sidebar"
import { CommandSearch } from "@/components/command-search"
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

function Crumbs() {
  const { pathname } = useLocation()
  const toolId = pathname.startsWith("/tools/") ? pathname.split("/")[2] : null
  const label = toolId ? getTool(toolId)?.name : pathname === "/cases" ? "Quản lý Case" : null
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
              <BreadcrumbPage>{label}</BreadcrumbPage>
            </BreadcrumbItem>
          </>
        )}
      </BreadcrumbList>
    </Breadcrumb>
  )
}

export function AppLayout() {
  return (
    <TooltipProvider>
      <SidebarProvider>
        <AppSidebar />
        <SidebarInset>
          <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
            <SidebarTrigger />
            <Separator orientation="vertical" className="h-4" />
            <Crumbs />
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
