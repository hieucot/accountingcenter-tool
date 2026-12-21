import { Link, NavLink, useLocation } from "react-router-dom"
import { LayoutDashboard, FolderArchive, Lock, Pin } from "lucide-react"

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
import { ThemeToggle } from "@/components/layout/theme-toggle"

function NavItem({
  to,
  icon: Icon,
  label,
  pinned,
  disabled,
}: {
  to: string
  icon: React.ElementType
  label: string
  pinned?: boolean
  disabled?: boolean
}) {
  const { pathname } = useLocation()
  const active =
    !disabled && (to === "/" ? pathname === "/" : pathname === to || pathname.startsWith(`${to}/`))
  if (disabled) {
    return (
      <SidebarMenuItem>
        <SidebarMenuButton
          disabled
          aria-disabled="true"
          tooltip={`${label} (Tạm khóa)`}
          className="cursor-not-allowed opacity-50 hover:bg-transparent"
        >
          <Icon />
          <span>{label}</span>
          <Lock className="ml-auto size-3 opacity-60" />
        </SidebarMenuButton>
      </SidebarMenuItem>
    )
  }
  return (
    <SidebarMenuItem>
      {active && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-1.5 left-0 z-10 w-0.5 rounded-full bg-brand group-data-[collapsible=icon]:hidden"
        />
      )}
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
      <SidebarHeader className="h-14 justify-center border-b border-sidebar-border/70 px-2 py-0">
        <Link
          to="/"
          className="flex items-center gap-2.5 rounded-lg px-1.5 py-1 transition-colors hover:bg-sidebar-accent group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0"
        >
          <img
            src="/logo.png"
            alt="Accounting Center"
            className="size-8 shrink-0 rounded-md object-cover ring-1 ring-black/10 dark:ring-white/15"
          />
          <div className="grid min-w-0 leading-tight group-data-[collapsible=icon]:hidden">
            <span className="truncate text-sm font-semibold tracking-tight text-sidebar-foreground">
              Accounting Center Tools
            </span>
            <span className="truncate text-xs text-muted-foreground">Công cụ nội bộ</span>
          </div>
        </Link>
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
                    <NavItem
                      key={t.id}
                      to={`/tools/${t.id}`}
                      icon={t.icon}
                      label={t.name}
                      pinned={pinned.includes(t.id)}
                      disabled={t.disabled}
                    />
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
