import { Moon, Sun } from "lucide-react"

import { Button } from "@/components/ui/button"
import { useTheme } from "@/components/layout/theme-provider"

export function ThemeToggle() {
  const { theme, setTheme } = useTheme()
  const dark = theme === "dark"
  return (
    <Button variant="ghost" size="sm" className="justify-start" onClick={() => setTheme(dark ? "light" : "dark")}>
      {dark ? <Sun /> : <Moon />}
      <span className="group-data-[collapsible=icon]:hidden">{dark ? "Giao diện sáng" : "Giao diện tối"}</span>
    </Button>
  )
}
