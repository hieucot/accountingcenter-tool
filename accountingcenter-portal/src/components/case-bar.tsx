import { useRef, useState } from "react"
import { Download, FilePlus2, FolderOpen, Pencil, Save, Trash2, Upload } from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import {
  deleteCase,
  exportCaseJson,
  importCaseJson,
  renameCase,
  saveCase,
  useCases,
  type ToolCase,
} from "@/lib/case-storage"
import { cn } from "@/lib/utils"

interface CaseBarProps<T> {
  toolId: string
  activeId: string | null
  dirty: boolean
  defaultName: string
  getData: () => T
  onLoad: (c: ToolCase<T>) => void
  onSaved: (c: ToolCase<T>) => void
  onNew: () => void
}

export function CaseBar<T>({
  toolId,
  activeId,
  dirty,
  defaultName,
  getData,
  onLoad,
  onSaved,
  onNew,
}: CaseBarProps<T>) {
  const cases = useCases(toolId)
  const active = cases.find((c) => c.id === activeId) ?? null
  const [nameDialog, setNameDialog] = useState<"save-as" | "rename" | null>(null)
  const [nameInput, setNameInput] = useState("")
  const importRef = useRef<HTMLInputElement>(null)

  async function handleSave() {
    const name = active?.name || defaultName
    const saved = await saveCase(toolId, name, getData(), active?.id)
    onSaved(saved)
    toast.success(`Đã lưu Case "${saved.name}"`)
  }

  function openDialog(mode: "save-as" | "rename") {
    setNameInput(active?.name || defaultName)
    setNameDialog(mode)
  }

  async function handleDialogSubmit(e: React.FormEvent) {
    e.preventDefault()
    const trimmed = nameInput.trim()
    if (!trimmed) return
    if (nameDialog === "save-as") {
      const saved = await saveCase(toolId, trimmed, getData())
      onSaved(saved)
      toast.success(`Đã lưu Case mới "${saved.name}"`)
    } else if (nameDialog === "rename" && active) {
      await renameCase(active.id, trimmed)
      toast.success("Đã đổi tên Case")
    }
    setNameDialog(null)
  }

  async function handleDelete() {
    if (!active) return
    if (!confirm(`Xóa Case "${active.name}"?`)) return
    await deleteCase(active.id)
    onNew()
    toast.success("Đã xóa Case")
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    try {
      const imported = await importCaseJson(toolId, file)
      onLoad(imported as ToolCase<T>)
      toast.success(`Đã nhập Case "${imported.name}"`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không đọc được file Case")
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3">
        <div className="flex items-center gap-2 text-sm font-medium">
          <FolderOpen className="size-4 text-muted-foreground" />
          <span className="hidden sm:inline">Case:</span>
        </div>
        <div className="w-56 sm:w-64">
          <select
            value={activeId ?? ""}
            onChange={(e) => {
              const val = e.target.value
              if (!val) {
                onNew()
                return
              }
              const found = cases.find((c) => c.id === val)
              if (found) onLoad(found as ToolCase<T>)
            }}
            className={cn(
              "h-8 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            )}
          >
            <option value="">— Phiên làm việc mới —</option>
            {cases.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {dirty && (
          <Badge variant="secondary" className="text-amber-600 dark:text-amber-400">
            Chưa lưu
          </Badge>
        )}

        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <Button size="sm" onClick={handleSave}>
            <Save /> {active ? "Lưu" : "Lưu Case"}
          </Button>
          <Button size="sm" variant="outline" onClick={() => openDialog("save-as")}>
            Lưu bản mới
          </Button>
          <Button size="sm" variant="outline" onClick={onNew} title="Tạo phiên mới">
            <FilePlus2 /> Mới
          </Button>
          {active && (
            <>
              <Button size="icon-sm" variant="ghost" aria-label="Đổi tên" onClick={() => openDialog("rename")}>
                <Pencil />
              </Button>
              <Button size="icon-sm" variant="ghost" aria-label="Export JSON" onClick={() => exportCaseJson(active)}>
                <Download />
              </Button>
              <Button size="icon-sm" variant="ghost" aria-label="Xóa Case" onClick={handleDelete}>
                <Trash2 />
              </Button>
            </>
          )}
          <Button size="icon-sm" variant="ghost" aria-label="Import JSON" onClick={() => importRef.current?.click()}>
            <Upload />
          </Button>
          <input ref={importRef} type="file" accept=".json" className="hidden" onChange={handleImport} />
        </div>
      </div>

      <Dialog open={nameDialog !== null} onOpenChange={(o) => !o && setNameDialog(null)}>
        <DialogContent>
          <form onSubmit={handleDialogSubmit}>
            <DialogHeader>
              <DialogTitle>{nameDialog === "save-as" ? "Lưu thành Case mới" : "Đổi tên Case"}</DialogTitle>
              <DialogDescription>Đặt tên dễ nhớ theo khách hàng và kỳ kê khai.</DialogDescription>
            </DialogHeader>
            <div className="py-4">
              <Input
                autoFocus
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="VD: Công ty ABC - Quý 4/2026"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setNameDialog(null)}>
                Hủy
              </Button>
              <Button type="submit">Xác nhận</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
