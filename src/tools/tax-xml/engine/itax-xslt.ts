import JSZip from "jszip"

import { renderRecordA4Html } from "./a4-renderer"
import type { TaxRecord } from "./types"
import { escHtml, getTagText, parseCompactDateTimeFull } from "./utils"

export interface A4Section {
  html: string
  landscape: boolean
}

export interface A4RenderResult {
  html: string
  landscape: boolean
  sections: A4Section[]
  error?: string
  xsltWarning?: string
}

export interface ItaxEntry {
  path: string
  content: string
}

export type ItaxSource = "builtin" | "manual"

export const ITAX_CACHE_SCHEMA_VERSION = 2

export interface ItaxMeta {
  source: ItaxSource
  schemaVersion?: number
  signature?: string
  fileCount: number
  updatedAt: string
}

export interface ItaxStatus {
  ready: boolean
  loading: boolean
  source: ItaxSource | null
  fileCount: number
  error: string | null
}

const ITAX_DB_NAME = "tk_itax_cache_v1"
const ITAX_STORE = "files"
const ITAX_META_KEY = "tk_itax_meta_v1"

let itaxDataReady = false
let itaxSource: ItaxSource | null = null
let itaxFileCount = 0
let initPromise: Promise<ItaxStatus> | null = null
const statusListeners = new Set<(s: ItaxStatus) => void>()
const itaxFileMap = new Map<string, string>()
let itaxCatalogDoc: Document | null = null
let itaxTbaoCatalogDoc: Document | null = null
let itaxCssText = ""
const xsltCache = new Map<string, { doc: Document; envs: Record<string, (...a: unknown[]) => unknown>[] }>()

export function isItaxReady() {
  return itaxDataReady
}

export function getItaxStatus(loading = false, error: string | null = null): ItaxStatus {
  return {
    ready: itaxDataReady,
    loading,
    source: itaxSource,
    fileCount: itaxFileCount,
    error,
  }
}

export function subscribeItaxStatus(listener: (s: ItaxStatus) => void): () => void {
  statusListeners.add(listener)
  return () => statusListeners.delete(listener)
}

function notifyItaxStatus(status: ItaxStatus) {
  for (const fn of statusListeners) fn(status)
}

function getBuiltinZipUrl(): string {
  const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL || "/"
  return `${base.endsWith("/") ? base : `${base}/`}itax-templates.zip`
}

export function loadItaxMeta(): ItaxMeta | null {
  try {
    const raw = window.localStorage?.getItem(ITAX_META_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<ItaxMeta>
    if (parsed.source !== "builtin" && parsed.source !== "manual") return null
    return {
      source: parsed.source,
      schemaVersion: typeof parsed.schemaVersion === "number" ? parsed.schemaVersion : undefined,
      signature: typeof parsed.signature === "string" ? parsed.signature : undefined,
      fileCount: typeof parsed.fileCount === "number" ? parsed.fileCount : 0,
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : "",
    }
  } catch {
    return null
  }
}

function saveItaxMeta(meta: ItaxMeta): void {
  try {
    window.localStorage?.setItem(ITAX_META_KEY, JSON.stringify(meta))
  } catch {
    // ignore storage quota errors
  }
}

export function computeZipSignature(headers: Pick<Headers, "get">): string {
  const etag = headers.get("etag") || ""
  const lastMod = headers.get("last-modified") || ""
  const len = headers.get("content-length") || ""
  if (!etag && !lastMod && !len) return ""
  return `${etag}|${lastMod}|${len}`
}

export function isBuiltinCacheStale(cachedMeta: ItaxMeta | null, remoteSig: string): boolean {
  if (!cachedMeta || cachedMeta.source !== "builtin") return false
  if (!remoteSig) return false
  return cachedMeta.signature !== remoteSig
}

/** Kiểm tra bộ mẫu iTaxViewer đã có đủ DMucTKhai.xml và ít nhất một file XSLT. */
export function hasValidXsltTemplates(entries: Pick<ItaxEntry, "path">[]): boolean {
  let hasCatalog = false
  let hasXslt = false
  for (const e of entries) {
    const p = e.path.toLowerCase()
    if (p === "dmuctkhai.xml") hasCatalog = true
    else if (/\.(xsl|xslt)$/.test(p)) hasXslt = true
    if (hasCatalog && hasXslt) return true
  }
  return false
}

/** Chuẩn hóa danh sách entry từ zip hoặc thư mục theo vị trí DMucTKhai.xml. */
export function normalizeItaxEntries(rawEntries: ItaxEntry[]): ItaxEntry[] {
  const cleaned = rawEntries
    .map((e) => ({
      path: e.path.replace(/\\/g, "/").replace(/^\/+/, "").toLowerCase(),
      content: e.content,
    }))
    .filter((e) => /\.(xml|xsl|xslt|css)$/.test(e.path))

  const dmucCandidates = cleaned.filter((e) => e.path === "dmuctkhai.xml" || e.path.endsWith("/dmuctkhai.xml"))
  const nonBackup = dmucCandidates.filter((e) => !/(^|\/)(back_?up|old|bak)\//i.test(e.path))
  const candidates = nonBackup.length ? nonBackup : dmucCandidates

  let bestPrefix = ""
  if (candidates.length) {
    const scored = candidates.map((cand) => {
      const pfx = cand.path.includes("/") ? cand.path.slice(0, cand.path.lastIndexOf("/") + 1) : ""
      let xsltCount = 0
      let totalCount = 0
      for (const item of cleaned) {
        if (pfx && !item.path.startsWith(pfx)) continue
        totalCount++
        if (/\.(xsl|xslt)$/.test(item.path)) xsltCount++
      }
      const depth = pfx ? pfx.split("/").filter(Boolean).length : 0
      return { prefix: pfx, xsltCount, totalCount, depth }
    })
    scored.sort((a, b) => b.xsltCount - a.xsltCount || b.totalCount - a.totalCount || a.depth - b.depth)
    bestPrefix = scored[0].prefix
  }

  const out: ItaxEntry[] = []
  for (const item of cleaned) {
    let p = item.path
    if (bestPrefix) {
      if (!p.startsWith(bestPrefix)) continue
      p = p.slice(bestPrefix.length)
    } else if (p.startsWith("data/")) {
      p = p.slice(5)
    }
    if (p) out.push({ path: p, content: item.content })
  }
  return out
}

export async function extractItaxEntriesFromZip(data: ArrayBuffer | Blob | Uint8Array): Promise<ItaxEntry[]> {
  const zip = await JSZip.loadAsync(data)
  const raw: ItaxEntry[] = []
  const tasks: Promise<void>[] = []
  zip.forEach((relPath, entry) => {
    if (entry.dir) return
    if (!/\.(xml|xsl|xslt|css)$/i.test(relPath)) return
    tasks.push(
      entry.async("string").then((content) => {
        raw.push({ path: relPath, content })
      })
    )
  })
  await Promise.all(tasks)
  return normalizeItaxEntries(raw)
}

function openItaxDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) return reject(new Error("No IndexedDB"))
    const req = indexedDB.open(ITAX_DB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(ITAX_STORE)) db.createObjectStore(ITAX_STORE, { keyPath: "path" })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export async function saveItaxCacheToDb(entries: ItaxEntry[], meta?: ItaxMeta): Promise<void> {
  try {
    const db = await openItaxDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(ITAX_STORE, "readwrite")
      const store = tx.objectStore(ITAX_STORE)
      store.clear()
      for (const item of entries) store.put(item)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    db.close()
    if (meta) saveItaxMeta(meta)
  } catch (e) {
    console.warn("Cannot save iTax cache to IndexedDB:", e)
  }
}

export async function loadItaxCacheFromDb(): Promise<ItaxEntry[]> {
  try {
    const db = await openItaxDb()
    const rows = await new Promise<ItaxEntry[]>((resolve, reject) => {
      const tx = db.transaction(ITAX_STORE, "readonly")
      const req = tx.objectStore(ITAX_STORE).getAll()
      req.onsuccess = () => resolve((req.result as ItaxEntry[]) || [])
      req.onerror = () => reject(req.error)
    })
    db.close()
    return rows
  } catch {
    return []
  }
}

async function readItaxText(relPath: string): Promise<string> {
  if (!itaxDataReady) return ""
  const clean = relPath.replace(/\\/g, "/").replace(/^data\//i, "").replace(/^\/+/, "").toLowerCase()
  const content = itaxFileMap.get(clean)
  if (content === undefined) throw new Error("Không tìm thấy file trong bộ mẫu iTaxViewer: " + clean)
  return content
}

function resolveRelPath(baseFile: string, href: string): string {
  const baseParts = baseFile.replace(/\\/g, "/").split("/")
  baseParts.pop()
  for (const seg of href.replace(/\\/g, "/").split("/")) {
    if (!seg || seg === ".") continue
    if (seg === "..") baseParts.pop()
    else baseParts.push(seg)
  }
  return baseParts.join("/")
}

function makeXsltArg(val: string) {
  const s = val == null ? "" : String(val)
  const obj = new String(s) as String & { nextNode: () => unknown }
  let used = false
  obj.nextNode = function () {
    if (used) return null
    used = true
    return {
      hasChildNodes: () => s.length > 0,
      childNodes: s.length > 0 ? [{ nodeValue: s }] : [],
      text: s,
      nodeValue: s,
    }
  }
  return obj
}

function compileMsxslScript(scriptText: string): Record<string, (...a: unknown[]) => unknown> | null {
  if (!scriptText || !scriptText.trim()) return null
  try {
    const fnNames = Array.from(scriptText.matchAll(/function\s+([A-Za-z0-9_]+)\s*\(/g)).map((m) => m[1])
    const exportObj = fnNames.map((n) => `${n}: typeof ${n} === 'function' ? ${n} : undefined`).join(", ")
    const factory = new Function(`${scriptText}\nreturn { ${exportObj} };`)
    return factory() as Record<string, (...a: unknown[]) => unknown>
  } catch {
    return null
  }
}

function expandSciNotation(s: string): string {
  const m = String(s || "").trim().match(/^(-?)(\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/)
  if (!m) return s
  const sign = m[1], intP = m[2], fracP = m[3] || "", exp = parseInt(m[4], 10)
  const digits = intP + fracP
  const dotPos = intP.length + exp
  if (dotPos <= 0) return `${sign}0.${"0".repeat(-dotPos)}${digits}`.replace(/\.?0+$/, "")
  if (dotPos >= digits.length) return `${sign}${digits}${"0".repeat(dotPos - digits.length)}`
  return `${sign}${digits.slice(0, dotPos)}.${digits.slice(dotPos)}`.replace(/\.0+$/, "")
}

function builtinFormatNumber(v: unknown): string {
  let s = String(v == null ? "" : v).trim()
  if (!s) return ""
  if (/^-?\d+(?:\.\d+)?[eE][+-]?\d+$/.test(s)) s = expandSciNotation(s)
  const neg = s.startsWith("-")
  if (neg) s = s.slice(1)
  const parts = s.split(".")
  let intPart = parts[0].replace(/\D/g, "") || "0"
  intPart = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".")
  const out = parts.length > 1 && parts[1] !== "" ? `${intPart},${parts[1]}` : intPart
  return neg ? `(${out})` : out
}

function builtinStringDatetime(v: string, fmt: string): string {
  const s = String(v == null ? "" : v).trim()
  if (!s) return ""
  let dd = "", mm = "", yyyy = "", rest = ""
  if (s.includes("/")) {
    const p = s.split("/")
    dd = (p[0] || "").slice(0, 2)
    mm = (p[1] || "").slice(0, 2)
    const yPart = p[2] || ""
    yyyy = yPart.slice(0, 4)
    if (yPart.length > 5) rest = yPart.slice(5)
  } else if (s.includes("-")) {
    const p = s.split("-")
    yyyy = (p[0] || "").slice(0, 4)
    mm = (p[1] || "").slice(0, 2)
    const dPart = p[2] || ""
    dd = dPart.slice(0, 2)
    if (dPart.length > 3) rest = dPart.slice(3)
  } else {
    return s
  }
  if (fmt === "dd/mm/yyyy") return `${dd}/${mm}/${yyyy}`
  if (fmt === "dd") return dd
  if (fmt === "mm") return mm
  if (fmt === "yyyy") return yyyy
  if (fmt === "dmy") return `Ngày ${dd} tháng ${mm} năm ${yyyy}`
  if (fmt === "hh:mi") return rest
  if (fmt === "hh") return rest.split(":")[0] || ""
  if (fmt === "mi") return rest.split(":")[1] || ""
  if (fmt === "ii") return rest.split(":")[2] || ""
  return `${dd}/${mm}/${yyyy}`
}

function evalIhtkkFn(fnName: string, rawArgs: string[], envList: Record<string, (...a: unknown[]) => unknown>[]): string {
  for (const env of envList) {
    if (env && typeof env[fnName] === "function") {
      try {
        const res = env[fnName](...rawArgs.map((a) => makeXsltArg(a)))
        if (res !== undefined && res !== null) return String(res)
      } catch {
        // fallback below
      }
    }
  }
  if (fnName === "formatNumber") return builtinFormatNumber(rawArgs[0])
  if (fnName === "toFormatDecimal" || fnName === "toFormatDecimall") {
    const n = Number(String(rawArgs[0] || "").replace(/,/g, ""))
    return Number.isFinite(n) ? builtinFormatNumber(n.toFixed(2)) : rawArgs[0] || ""
  }
  if (fnName === "stringDatetime") return builtinStringDatetime(rawArgs[0], rawArgs[1])
  if (fnName === "breakWord") return String(rawArgs[0] || "")
  if (fnName === "kyTinhThue") {
    const [ky, kieu, tu, den] = rawArgs.map((x) => String(x || "").trim())
    if (!ky) return ""
    const p = ky.split("/")
    if (kieu === "D") return `Ngày ${p[0]} tháng ${p[1]} năm ${p[2]}`
    if (kieu === "M") return `Tháng ${p[0]} năm ${p[1]}`
    if (kieu === "Q") return `Quý ${p[0]} năm ${p[1]}`
    if (kieu === "Y") return `Năm ${ky}`
    if (kieu === "K") return `Từ ngày ${tu} đến ngày ${den}`
    return ky
  }
  return rawArgs[0] != null ? String(rawArgs[0]) : ""
}

function splitXpathArgs(argStr: string): string[] {
  const args: string[] = []
  let cur = "", depth = 0, quote = ""
  for (let i = 0; i < argStr.length; i++) {
    const ch = argStr[i]
    if (quote) {
      cur += ch
      if (ch === quote) quote = ""
    } else if (ch === "'" || ch === '"') {
      quote = ch
      cur += ch
    } else if (ch === "(" || ch === "[") {
      depth++
      cur += ch
    } else if (ch === ")" || ch === "]") {
      depth--
      cur += ch
    } else if (ch === "," && depth === 0) {
      args.push(cur.trim())
      cur = ""
    } else {
      cur += ch
    }
  }
  if (cur.trim()) args.push(cur.trim())
  return args
}

function transpileIhtkkXpathExpr(expr: string): string {
  if (!expr || !expr.includes("ihtkk:")) return expr
  let out = expr.replace(/ihtkk:stringDatetime\s*\(([^,]+),\s*['"](yyyy|mm|dd)['"]\s*\)/g, (_, arg, fmt) => {
    const a = arg.trim()
    if (fmt === "yyyy") return `substring(concat(substring-after(substring-after(${a},'/'),'/'),substring(${a},1,4)),1,4)`
    if (fmt === "mm") return `substring(concat(substring-before(substring-after(${a},'/'),'/'),substring(${a},6,2)),1,2)`
    return `substring(concat(substring-before(${a},'/'),substring(${a},9,2)),1,2)`
  })
  out = out.replace(/ihtkk:[A-Za-z0-9_]+\s*\(([^()]*)\)/g, (_, inner) => {
    const firstArg = splitXpathArgs(inner)[0] || "''"
    return `string(${firstArg})`
  })
  return out
}

function preprocessIhtkkCalls(doc: Document) {
  const XSL_NS = "http://www.w3.org/1999/XSL/Transform"
  for (const el of Array.from(doc.getElementsByTagNameNS(XSL_NS, "value-of"))) {
    const sel = (el.getAttribute("select") || "").trim()
    const m = sel.match(/^ihtkk:([A-Za-z0-9_]+)\s*\(([\s\S]*)\)$/)
    if (m) {
      const span = doc.createElement("span")
      span.setAttribute("class", "ihtkk-fn")
      span.setAttribute("data-fn", m[1])
      for (const argExpr of splitXpathArgs(m[2])) {
        const argSpan = doc.createElement("span")
        argSpan.setAttribute("class", "ihtkk-arg")
        const vo = doc.createElementNS(XSL_NS, "xsl:value-of")
        vo.setAttribute("select", transpileIhtkkXpathExpr(argExpr))
        argSpan.appendChild(vo)
        span.appendChild(argSpan)
      }
      el.parentNode?.replaceChild(span, el)
    } else if (sel.includes("ihtkk:")) {
      el.setAttribute("select", transpileIhtkkXpathExpr(sel))
    }
  }
  for (const el of Array.from(doc.getElementsByTagName("*"))) {
    for (const attr of Array.from(el.attributes)) {
      if (attr.value && attr.value.includes("ihtkk:")) attr.value = transpileIhtkkXpathExpr(attr.value)
    }
  }
}

async function loadResolvedXslt(
  relPath: string,
  visited = new Set<string>(),
  collectedEnvs: Record<string, (...a: unknown[]) => unknown>[] = []
): Promise<Document | null> {
  const norm = relPath.replace(/\\/g, "/").replace(/^data\//i, "")
  if (xsltCache.has(norm)) {
    const cached = xsltCache.get(norm)!
    collectedEnvs.push(...cached.envs)
    return cached.doc
  }
  if (visited.has(norm)) return null
  visited.add(norm)

  const raw = await readItaxText(norm)
  const doc = new DOMParser().parseFromString(raw, "text/xml")
  const root = doc.documentElement
  const XSL_NS = "http://www.w3.org/1999/XSL/Transform"

  const localEnvs: Record<string, (...a: unknown[]) => unknown>[] = []
  for (const sc of Array.from(doc.getElementsByTagName("*")).filter((el) => el.localName === "script")) {
    const compiled = compileMsxslScript(sc.textContent || "")
    if (compiled) localEnvs.push(compiled)
    sc.remove()
  }
  collectedEnvs.push(...localEnvs)

  const includes = Array.from(root.children).filter((el) => el.localName === "include" && el.namespaceURI === XSL_NS)
  for (const inc of includes) {
    const href = inc.getAttribute("href")
    if (!href) {
      inc.remove()
      continue
    }
    const childPath = resolveRelPath(norm, href)
    try {
      const childDoc = await loadResolvedXslt(childPath, new Set(visited), localEnvs)
      if (childDoc && childDoc.documentElement) {
        for (const attr of Array.from(childDoc.documentElement.attributes)) {
          if (attr.name.startsWith("xmlns:") && !root.hasAttribute(attr.name)) {
            root.setAttribute(attr.name, attr.value)
          }
        }
        const frag = doc.createDocumentFragment()
        for (const ch of Array.from(childDoc.documentElement.children)) {
          if (ch.localName === "output" || ch.localName === "decimal-format") {
            if (Array.from(root.children).some((e) => e.localName === ch.localName)) continue
          }
          frag.appendChild(doc.importNode(ch, true))
        }
        root.replaceChild(frag, inc)
      } else {
        inc.remove()
      }
    } catch {
      inc.remove()
    }
  }

  preprocessIhtkkCalls(doc)
  xsltCache.set(norm, { doc, envs: localEnvs })
  collectedEnvs.push(...localEnvs)
  return doc
}

export async function activateItaxFiles(entries: ItaxEntry[], source: ItaxSource = "manual"): Promise<void> {
  if (!hasValidXsltTemplates(entries)) {
    itaxDataReady = false
    itaxSource = null
    itaxFileCount = 0
    itaxCatalogDoc = null
    throw new Error("Bộ mẫu iTaxViewer không có file XSLT hợp lệ.")
  }
  itaxFileMap.clear()
  xsltCache.clear()
  for (const item of entries) itaxFileMap.set(item.path, item.content)
  itaxDataReady = true
  itaxSource = source
  itaxFileCount = entries.length
  try {
    const dmucText = await readItaxText("DMucTKhai.xml")
    itaxCatalogDoc = new DOMParser().parseFromString(dmucText, "text/xml")
    const dmucTbText = await readItaxText("DMucTbao.xml").catch(() => "")
    itaxTbaoCatalogDoc = dmucTbText ? new DOMParser().parseFromString(dmucTbText, "text/xml") : null
    const css1 = await readItaxText("css/ihtkk.css").catch(() => "")
    const css2 = await readItaxText("css/ihtkk_ntdt.css").catch(() => "")
    itaxCssText = `${css1}\n${css2}`
  } catch (err) {
    itaxDataReady = false
    itaxSource = null
    itaxFileCount = 0
    itaxCatalogDoc = null
    itaxTbaoCatalogDoc = null
    throw err
  }
}

export async function restoreItaxFromCache(): Promise<boolean> {
  const cached = await loadItaxCacheFromDb()
  if (!cached.length) return false
  try {
    const meta = loadItaxMeta()
    await activateItaxFiles(cached, meta?.source ?? "builtin")
    return true
  } catch {
    itaxDataReady = false
    itaxSource = null
    itaxFileCount = 0
    return false
  }
}

async function fetchAndActivateBuiltinZip(): Promise<ItaxStatus> {
  const res = await fetch(getBuiltinZipUrl())
  if (!res.ok) {
    throw new Error(`Không tải được gói mẫu mặc định (HTTP ${res.status})`)
  }
  const buf = await res.arrayBuffer()
  const entries = await extractItaxEntriesFromZip(buf)
  await activateItaxFiles(entries, "builtin")
  const signature = computeZipSignature(res.headers)
  await saveItaxCacheToDb(entries, {
    source: "builtin",
    schemaVersion: ITAX_CACHE_SCHEMA_VERSION,
    signature: signature || undefined,
    fileCount: entries.length,
    updatedAt: new Date().toISOString(),
  })
  const st = getItaxStatus(false, null)
  notifyItaxStatus(st)
  return st
}

async function refreshBuiltinIfStaleInBackground(cachedMeta: ItaxMeta | null): Promise<void> {
  try {
    const res = await fetch(getBuiltinZipUrl(), { method: "HEAD" })
    if (!res.ok) return
    const remoteSig = computeZipSignature(res.headers)
    if (isBuiltinCacheStale(cachedMeta, remoteSig)) {
      await fetchAndActivateBuiltinZip()
    }
  } catch {
    // offline hoặc server không hỗ trợ HEAD -> giữ nguyên cache hiện tại
  }
}

export function ensureItaxInitialized(): Promise<ItaxStatus> {
  if (itaxDataReady) return Promise.resolve(getItaxStatus(false, null))
  if (initPromise) return initPromise

  initPromise = (async () => {
    notifyItaxStatus(getItaxStatus(true, null))
    const cached = await loadItaxCacheFromDb()
    const meta = loadItaxMeta()
    if (cached.length && meta?.schemaVersion === ITAX_CACHE_SCHEMA_VERSION && hasValidXsltTemplates(cached)) {
      try {
        const src = meta.source ?? "builtin"
        await activateItaxFiles(cached, src)
        const st = getItaxStatus(false, null)
        notifyItaxStatus(st)
        if (src === "builtin") void refreshBuiltinIfStaleInBackground(meta)
        return st
      } catch {
        // cache hỏng -> nạp lại từ gói builtin
      }
    }

    try {
      return await fetchAndActivateBuiltinZip()
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      const st = getItaxStatus(false, msg)
      notifyItaxStatus(st)
      return st
    }
  })().finally(() => {
    initPromise = null
  })

  return initPromise
}

export async function loadManualItaxFromZip(file: File): Promise<ItaxStatus> {
  notifyItaxStatus(getItaxStatus(true, null))
  try {
    const entries = await extractItaxEntriesFromZip(await file.arrayBuffer())
    await activateItaxFiles(entries, "manual")
    await saveItaxCacheToDb(entries, {
      source: "manual",
      schemaVersion: ITAX_CACHE_SCHEMA_VERSION,
      fileCount: entries.length,
      updatedAt: new Date().toISOString(),
    })
    const st = getItaxStatus(false, null)
    notifyItaxStatus(st)
    return st
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    notifyItaxStatus(getItaxStatus(false, msg))
    throw err
  }
}

export async function loadManualItaxFromFiles(files: File[]): Promise<ItaxStatus> {
  notifyItaxStatus(getItaxStatus(true, null))
  try {
    const raw: ItaxEntry[] = []
    for (const f of files) {
      const rel = ((f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name).replace(/\\/g, "/")
      if (/\.(xml|xsl|xslt|css)$/i.test(rel)) {
        raw.push({ path: rel, content: await f.text() })
      }
    }
    const entries = normalizeItaxEntries(raw)
    await activateItaxFiles(entries, "manual")
    await saveItaxCacheToDb(entries, {
      source: "manual",
      schemaVersion: ITAX_CACHE_SCHEMA_VERSION,
      fileCount: entries.length,
      updatedAt: new Date().toISOString(),
    })
    const st = getItaxStatus(false, null)
    notifyItaxStatus(st)
    return st
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    notifyItaxStatus(getItaxStatus(false, msg))
    throw err
  }
}

export async function resetItaxToBuiltin(): Promise<ItaxStatus> {
  notifyItaxStatus(getItaxStatus(true, null))
  try {
    return await fetchAndActivateBuiltinZip()
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    const st = getItaxStatus(false, msg)
    notifyItaxStatus(st)
    throw err
  }
}

function compareVer(a: string | null, b: string | null): number {
  const pa = String(a || "0").split(".").map((n) => parseInt(n, 10) || 0)
  const pb = String(b || "0").split(".").map((n) => parseInt(n, 10) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0)
    if (diff !== 0) return diff
  }
  return 0
}

function extractXmlSignatures(doc: Document) {
  const sigs: { cn: string; dateTime: string }[] = []
  const allSigs = [
    ...Array.from(doc.getElementsByTagName("Signature")),
    ...Array.from(doc.getElementsByTagName("ds:Signature")),
  ]
  const seen = new Set<Element>()
  for (const sEl of allSigs) {
    if (seen.has(sEl)) continue
    seen.add(sEl)
    const subj = (sEl.getElementsByTagName("X509SubjectName")[0] || sEl.getElementsByTagName("ds:X509SubjectName")[0])?.textContent || ""
    const cnMatch = subj.match(/CN=([^,|]+)/i)
    const cn = cnMatch ? cnMatch[1].trim() : ""
    const dtRaw =
      (
        sEl.getElementsByTagName("DateTimeStamp")[0] ||
        sEl.getElementsByTagName("SigningTime")[0] ||
        sEl.getElementsByTagName("xades:SigningTime")[0] ||
        Array.from(sEl.getElementsByTagName("*")).find((n) => /SigningTime|DateTimeStamp|NgayKy/i.test(n.localName || n.tagName))
      )?.textContent || ""
    const dtStr = dtRaw ? parseCompactDateTimeFull(dtRaw) || dtRaw : ""
    if (cn || dtStr) sigs.push({ cn: cn || "Đơn vị ký số", dateTime: dtStr })
  }
  return sigs
}

let polyfillLoaded = false
async function ensureXsltPolyfill() {
  if (!polyfillLoaded && typeof window !== "undefined") {
    // @ts-expect-error xslt-polyfill ships JS without type declarations
    await import("xslt-polyfill")
    polyfillLoaded = true
  }
}

export async function renderWithItaxXslt(rec: TaxRecord): Promise<A4RenderResult | null> {
  if (!itaxDataReady || (rec.category !== "TK" && rec.category !== "TB") || !rec.rawXml) return null
  if (rec.category === "TK" && !itaxCatalogDoc) return null
  if (rec.category === "TB" && !itaxTbaoCatalogDoc && !itaxCatalogDoc) return null
  await ensureXsltPolyfill()
  const w = window as Window & { xsltPolyfillReady?: () => Promise<void> }
  if (typeof w.xsltPolyfillReady === "function") await w.xsltPolyfillReady()
  if (typeof XSLTProcessor === "undefined") {
    throw new Error("Trình duyệt không hỗ trợ XSLTProcessor và xslt-polyfill chưa sẵn sàng.")
  }

  const rawXmlNoNs = rec.rawXml.replace(/(\s)xmlns=(["'])[^"']*\2/gi, "$1")
  const xmlDoc = new DOMParser().parseFromString(rawXmlNoNs, "text/xml")

  let tkNode: Element | null = null
  let codeLabel = ""
  if (rec.category === "TB" && itaxTbaoCatalogDoc) {
    const maTBao = getTagText(xmlDoc, "maTBao") || getTagText(xmlDoc, "maTKhai")
    const pbanTBao = getTagText(xmlDoc, "pbanTBaoXML") || getTagText(xmlDoc, "pbanTBao") || getTagText(xmlDoc, "pbanTKhaiXML")
    codeLabel = `maTBao="${maTBao}"`
    if (maTBao) {
      const allTb = Array.from(itaxTbaoCatalogDoc.getElementsByTagName("TBao")).filter(
        (el) => el.getAttribute("maTBao") === maTBao
      )
      if (allTb.length) {
        const exactTb = allTb.find((el) => el.getAttribute("pbanTBao") === pbanTBao)
        tkNode =
          exactTb ||
          allTb.slice().sort((a, b) => compareVer(a.getAttribute("pbanTBao"), b.getAttribute("pbanTBao"))).pop()!
      }
    }
  }

  if (!tkNode && itaxCatalogDoc) {
    const maTKhai = getTagText(xmlDoc, "maTKhai")
    const pban = getTagText(xmlDoc, "pbanTKhaiXML") || getTagText(xmlDoc, "pbanTKhai")
    const loaiTKhai = getTagText(xmlDoc, "loaiTKhai") || "C"
    if (!maTKhai) throw new Error(rec.category === "TB" ? `Không tìm thấy cấu hình Thông báo (${codeLabel || "thiếu maTBao"}) trong DMucTbao.xml` : "XML không có thẻ <maTKhai>")
    codeLabel = `maTKhai="${maTKhai}"`

    const allTk = Array.from(itaxCatalogDoc.getElementsByTagName("TKhai")).filter(
      (el) => el.getAttribute("maTKhai") === maTKhai
    )
    if (!allTk.length) throw new Error(`DMucTKhai.xml không có cấu hình cho maTKhai="${maTKhai}"`)

    const byLoai = allTk.filter((el) => (el.getAttribute("loaiTKhai") || "C") === loaiTKhai)
    const pool = byLoai.length ? byLoai : allTk
    const exact = pool.find((el) => el.getAttribute("pbanTKhai") === pban)
    tkNode =
      exact || pool.slice().sort((a, b) => compareVer(a.getAttribute("pbanTKhai"), b.getAttribute("pbanTKhai"))).pop()!
  }

  if (!tkNode) throw new Error(`Không tìm thấy cấu hình XSLT cho ${codeLabel || "hồ sơ"}`)

  const mainXslPath = tkNode.getElementsByTagName("XSLT")[0]?.textContent?.trim()
  if (!mainXslPath) throw new Error(`Không tìm thấy đường dẫn XSLT cho ${codeLabel}`)

  const transformOne = async (xslPath: string) => {
    const envs: Record<string, (...a: unknown[]) => unknown>[] = []
    const xslDoc = await loadResolvedXslt(xslPath, new Set(), envs)
    if (!xslDoc) throw new Error(`Không nạp được XSLT: ${xslPath}`)
    const proc = new XSLTProcessor()
    proc.importStylesheet(xslDoc)
    const frag = proc.transformToFragment(xmlDoc, document)
    if (!frag) throw new Error(`XSLTProcessor trả về rỗng cho: ${xslPath}`)
    const div = document.createElement("div")
    div.appendChild(frag)
    for (const fnEl of Array.from(div.querySelectorAll(".ihtkk-fn"))) {
      const fnName = fnEl.getAttribute("data-fn") || ""
      const args = Array.from(fnEl.querySelectorAll(":scope > .ihtkk-arg")).map((a) => a.textContent || "")
      fnEl.replaceWith(document.createTextNode(evalIhtkkFn(fnName, args, envs)))
    }
    for (const nEl of Array.from(div.querySelectorAll(".number"))) {
      const raw = (nEl.textContent || "").trim()
      if (raw && /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(raw)) nEl.textContent = builtinFormatNumber(raw)
    }
    const walker = document.createTreeWalker(div, NodeFilter.SHOW_TEXT)
    let tNode: Node | null
    while ((tNode = walker.nextNode())) {
      if (tNode.nodeValue && /[eE][+-]?\d+/.test(tNode.nodeValue)) {
        tNode.nodeValue = tNode.nodeValue.replace(
          /(^|[\s:(])(-?\d+(?:\.\d+)?[eE][+-]?\d+)(?=$|[\s:),.;])/g,
          (_, pre, num) => pre + builtinFormatNumber(num)
        )
      }
    }
    return div.innerHTML
  }

  const rawSections: A4Section[] = []
  const mainLandscape = tkNode.getAttribute("orientation") === "1"
  const mainHtml = await transformOne(mainXslPath)
  if (mainHtml) rawSections.push({ html: mainHtml, landscape: mainLandscape })

  const plucXml = xmlDoc.getElementsByTagName("PLuc")[0]
  const plucCatalog = Array.from(tkNode.getElementsByTagName("PLuc"))
  if (plucXml && plucCatalog.length) {
    for (const ch of Array.from(plucXml.children)) {
      const tagLow = ch.tagName.toLowerCase()
      const plNode = plucCatalog.find((p) => {
        const pid = (p.getAttribute("plucID") || "").toLowerCase()
        return pid === tagLow || pid.replace(/_/g, "") === tagLow.replace(/_/g, "")
      })
      const plXsl = (plNode?.getElementsByTagName("PLucXSLT")[0] || plNode?.getElementsByTagName("XSLT")[0])?.textContent?.trim()
      if (plXsl) {
        const plHtml = await transformOne(plXsl)
        if (plHtml) rawSections.push({ html: plHtml, landscape: plNode?.getAttribute("plucOrientation") === "1" })
      }
    }
  }

  if (!rawSections.length) throw new Error("Kết quả transform XSLT trống")

  const origXmlDoc = new DOMParser().parseFromString(rec.rawXml, "text/xml")
  const sigs = extractXmlSignatures(origXmlDoc)
  const fallbackNgayKy = rec.meta?.submitDate || getTagText(origXmlDoc, "ngayKy")
  const sigHtml = sigs.length
    ? `<div class="itax-sig-wrap" style="margin-top:14px; font-size:9pt;">${sigs
        .map(
          (s) => `
          <div class="itax-sig-box" style="display:inline-block; margin-right:10px; margin-bottom:6px; padding:6px 10px; border:1px solid #22c55e; color:#15803d;">
            <div style="font-weight:bold;">Signature Valid</div>
            <div>Ký bởi: <b>${escHtml(s.cn)}</b></div>
            ${s.dateTime || fallbackNgayKy ? `<div>Ký ngày: ${escHtml(s.dateTime || fallbackNgayKy)}</div>` : ""}
          </div>`
        )
        .join("")}</div>`
    : ""

  const scopedItaxCss = itaxCssText
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/([^{}@]+)\{([^{}]*)\}/g, (_m, sel, body) => {
      const scoped = sel
        .split(",")
        .map((s: string) => {
          const t = s.trim()
          return !t || t.startsWith("@") ? t : `.itax-wrap ${t}`
        })
        .join(", ")
      return `${scoped} { ${body} }`
    })

  const styleTag = `<style>${scopedItaxCss}
.itax-wrap, .itax-wrap * { font-family: "Times New Roman", Times, serif; }
.itax-wrap { display: flow-root; width: 100%; font-size: 11pt; color: #000; background: #fff; }
.itax-wrap table { border-collapse: collapse; }
.itax-wrap table.tkhai_table { width: 100%; }</style>`

  const sections: A4Section[] = rawSections.map((sec, idx) => ({
    html: `${idx === 0 ? styleTag : ""}<div class="itax-wrap">${sec.html}${sigHtml}</div>`,
    landscape: sec.landscape,
  }))

  const previewHtml = sections
    .map(
      (sec, idx) =>
        `<div class="itax-section ${sec.landscape ? "itax-section-land" : "itax-section-port"}" style="max-width:${sec.landscape ? "297mm" : "210mm"}; margin:0 auto; ${idx > 0 ? "page-break-before:always; margin-top:20px; padding-top:16px; border-top:2px dashed #d4d4d8;" : ""}">${sec.html}</div>`
    )
    .join("")

  return { html: previewHtml, landscape: rawSections.some((s) => s.landscape), sections }
}

export async function renderRecordA4HtmlAsync(rec: TaxRecord): Promise<A4RenderResult> {
  const canUseItax = (rec.category === "TK" || rec.category === "TB") && Boolean(rec.rawXml)
  if (!itaxDataReady && canUseItax) {
    await ensureItaxInitialized().catch(() => null)
  }
  let xsltWarning: string | undefined
  if (itaxDataReady && canUseItax) {
    try {
      const res = await renderWithItaxXslt(rec)
      if (res) return res
    } catch (err) {
      xsltWarning = err instanceof Error ? err.message : String(err)
    }
  }
  const fallback = renderRecordA4Html(rec)
  return {
    ...fallback,
    sections: [{ html: fallback.html, landscape: Boolean(fallback.landscape) }],
    xsltWarning,
  }
}
