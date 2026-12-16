import { createStore, del, get, set, entries } from "idb-keyval"
import { useCallback, useEffect, useState } from "react"

/** Một "Case" = một phiên làm việc đã lưu của 1 tool (độc lập theo từng tool). */
export interface ToolCase<T = unknown> {
  id: string
  toolId: string
  name: string
  createdAt: number
  updatedAt: number
  data: T
}

const store = createStore("accounting-center", "cases")
const CHANGE_EVENT = "cases-changed"
const notify = () => window.dispatchEvent(new Event(CHANGE_EVENT))

export async function listCases(toolId?: string): Promise<ToolCase[]> {
  const all = (await entries(store)).map(([, v]) => v as ToolCase)
  return all
    .filter((c) => !toolId || c.toolId === toolId)
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function saveCase<T>(
  toolId: string,
  name: string,
  data: T,
  id?: string
): Promise<ToolCase<T>> {
  const existing = id ? ((await get(id, store)) as ToolCase<T> | undefined) : undefined
  const now = Date.now()
  const c: ToolCase<T> = {
    id: existing?.id ?? crypto.randomUUID(),
    toolId,
    name,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    data,
  }
  await set(c.id, c, store)
  notify()
  return c
}

export async function getCase<T>(id: string) {
  return (await get(id, store)) as ToolCase<T> | undefined
}

export async function deleteCase(id: string) {
  await del(id, store)
  notify()
}

export async function renameCase(id: string, name: string) {
  const c = (await get(id, store)) as ToolCase | undefined
  if (c) {
    await set(id, { ...c, name, updatedAt: Date.now() }, store)
    notify()
  }
}

export function exportCaseJson(c: ToolCase) {
  const blob = new Blob([JSON.stringify(c, null, 2)], { type: "application/json" })
  const a = document.createElement("a")
  a.href = URL.createObjectURL(blob)
  a.download = `${c.toolId}_${c.name.replace(/[^\w-]+/g, "_")}.json`
  a.click()
  URL.revokeObjectURL(a.href)
}

export async function importCaseJson(toolId: string, file: File) {
  const parsed = JSON.parse(await file.text()) as ToolCase
  if (parsed.toolId !== toolId) throw new Error("File Case không thuộc tool này")
  return saveCase(toolId, parsed.name, parsed.data)
}

/** Hook danh sách case (tự cập nhật khi có thay đổi). Bỏ toolId để lấy tất cả. */
export function useCases(toolId?: string) {
  const [cases, setCases] = useState<ToolCase[]>([])
  const refresh = useCallback(() => {
    listCases(toolId).then(setCases)
  }, [toolId])
  useEffect(() => {
    refresh()
    window.addEventListener(CHANGE_EVENT, refresh)
    return () => window.removeEventListener(CHANGE_EVENT, refresh)
  }, [refresh])
  return cases
}

// ---- Pinned tools (localStorage) ----
const PIN_KEY = "pinned-tools"
export function usePinnedTools() {
  const [pinned, setPinned] = useState<string[]>(() =>
    JSON.parse(localStorage.getItem(PIN_KEY) ?? "[]")
  )
  const toggle = (id: string) =>
    setPinned((p) => {
      const next = p.includes(id) ? p.filter((x) => x !== id) : [...p, id]
      localStorage.setItem(PIN_KEY, JSON.stringify(next))
      return next
    })
  return { pinned, toggle }
}
