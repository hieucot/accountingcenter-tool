import { useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import { Search } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { TOOLS, getTool } from "@/registry/tools"
import { useCases } from "@/lib/case-storage"

export function CommandSearch() {
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const cases = useCases()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  const go = (to: string) => {
    setOpen(false)
    navigate(to)
  }

  return (
    <>
      <Button variant="outline" size="sm" className="w-56 justify-start text-muted-foreground" onClick={() => setOpen(true)}>
        <Search /> Tìm tool, case…
        <kbd className="ml-auto text-xs">Ctrl K</kbd>
      </Button>
      <CommandDialog open={open} onOpenChange={setOpen}>
        <Command>
        <CommandInput placeholder="Tìm tool hoặc case đã lưu…" />
        <CommandList>
          <CommandEmpty>Không tìm thấy kết quả.</CommandEmpty>
          <CommandGroup heading="Tool">
            {TOOLS.filter((t) => !t.disabled).map((t) => (
              <CommandItem key={t.id} value={`tool ${t.name}`} onSelect={() => go(`/tools/${t.id}`)}>
                <t.icon /> {t.name}
              </CommandItem>
            ))}
          </CommandGroup>
          {cases.length > 0 && (
            <CommandGroup heading="Case đã lưu">
              {cases.map((c) => (
                <CommandItem key={c.id} value={`case ${c.name} ${c.toolId}`} onSelect={() => go(`/tools/${c.toolId}?case=${c.id}`)}>
                  {c.name}
                  <span className="ml-auto text-xs text-muted-foreground">{getTool(c.toolId)?.name}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
        </CommandList>
        </Command>
      </CommandDialog>
    </>
  )
}
