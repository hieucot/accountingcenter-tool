import { NavLink, useLocation } from "react-router-dom"
import { Calculator, LayoutDashboard, FolderArchive, Pin } from "lucide-react"

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar"
import { CATEGORY_LABELS, TOOLS, type ToolCategory } from "@/registry/tools"
import { usePinnedTools } from "@/lib/case-storage"
import { ThemeToggle } from "@/components/theme-toggle"

function NavItem({ to, icon: Icon, label, pinned }: { to: string; icon: React.ElementType; label: string; pinned?: boolean }) {
  const { pathname } = useLocation()
  const active = to === "/" ? pathname === "/" : pathname.startsWith(to)
  return (
    <SidebarMenuItem>
      <SidebarMenuButton isActive={active} tooltip={label} render={<NavLink to={to} />}>
        <Icon />
        <span>{label}</span>
        {pinned && <Pin className="ml-auto size-3 opacity-50" />}
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}

export function AppSidebar() {
  const { pinned } = usePinnedTools()
  const categories = Object.keys(CATEGORY_LABELS) as ToolCategory[]

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <div className="flex items-center gap-2 px-2 py-1.5">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Calculator className="size-4" />
          </div>
          <div className="grid leading-tight group-data-[collapsible=icon]:hidden">
            <span className="text-sm font-semibold">Accounting Center</span>
            <span className="text-xs text-muted-foreground">Tool nội bộ</span>
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Tổng quan</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <NavItem to="/" icon={LayoutDashboard} label="Dashboard" />
              <NavItem to="/cases" icon={FolderArchive} label="Quản lý Case" />
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        {categories.map((cat) => {
          const tools = TOOLS.filter((t) => t.category === cat)
          if (!tools.length) return null
          return (
            <SidebarGroup key={cat}>
              <SidebarGroupLabel>{CATEGORY_LABELS[cat]}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {tools.map((t) => (
                    <NavItem key={t.id} to={`/tools/${t.id}`} icon={t.icon} label={t.name} pinned={pinned.includes(t.id)} />
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          )
        })}
      </SidebarContent>
      <SidebarFooter>
        <ThemeToggle />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
