import pdfMake from "pdfmake/build/pdfmake"
import * as pdfFonts from "pdfmake/build/vfs_fonts"

import { renderRecordA4HtmlAsync, type A4Section } from "./itax-xslt"
import type { TaxRecord } from "./types"

type PdfNode = Record<string, unknown>
type Run = { text: string; bold?: boolean; italics?: boolean; color?: string; fontSize?: number }

const fontsVfs = pdfFonts as unknown as {
  pdfMake?: { vfs?: Record<string, string> }
  default?: Record<string, string>
} & Record<string, string>
const vfsMap = fontsVfs?.pdfMake?.vfs || fontsVfs?.default || fontsVfs
const pmInit = pdfMake as unknown as {
  addVirtualFileSystem?: (vfs: Record<string, string>) => void
  addFonts?: (fonts: Record<string, { normal: string; bold: string; italics: string; bolditalics: string }>) => void
  fonts?: Record<string, { normal: string; bold: string; italics: string; bolditalics: string }>
  vfs?: Record<string, string>
}
if (vfsMap && typeof vfsMap === "object") {
  if (typeof pmInit.addVirtualFileSystem === "function") {
    pmInit.addVirtualFileSystem(vfsMap)
  } else {
    pmInit.vfs = vfsMap
  }
}

let serifFontPromise: Promise<string> | null = null

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf)
  let binary = ""
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

function getFontBaseUrl(): string {
  const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL || "/"
  return `${base.endsWith("/") ? base : `${base}/`}fonts/`
}

async function registerFontFamily(
  familyName: string,
  files: { normal: string; bold: string; italics: string; bolditalics: string }
): Promise<boolean> {
  try {
    const base = getFontBaseUrl()
    const uniqueFiles = [files.normal, files.bold, files.italics, files.bolditalics]
    const fetched = await Promise.all(
      uniqueFiles.map(async (name) => {
        const res = await fetch(`${base}${name}`)
        if (!res.ok) throw new Error(`HTTP ${res.status} for ${name}`)
        return [name, arrayBufferToBase64(await res.arrayBuffer())] as const
      })
    )
    const vfsPatch: Record<string, string> = {}
    for (const [name, b64] of fetched) vfsPatch[name] = b64
    if (typeof pmInit.addVirtualFileSystem === "function") {
      pmInit.addVirtualFileSystem(vfsPatch)
    } else {
      pmInit.vfs = { ...(pmInit.vfs || {}), ...vfsPatch }
    }
    const def = { [familyName]: files }
    if (typeof pmInit.addFonts === "function") {
      pmInit.addFonts(def)
    } else {
      pmInit.fonts = { ...(pmInit.fonts || {}), ...def }
    }
    return true
  } catch {
    return false
  }
}

async function ensurePdfFontLoaded(): Promise<string> {
  if (serifFontPromise) return serifFontPromise
  serifFontPromise = (async () => {
    const merriweatherOk = await registerFontFamily("Merriweather", {
      normal: "Merriweather-Regular.ttf",
      bold: "Merriweather-Bold.ttf",
      italics: "Merriweather-Italic.ttf",
      bolditalics: "Merriweather-BoldItalic.ttf",
    })
    if (merriweatherOk) return "Merriweather"

    const tinosOk = await registerFontFamily("TimesNewRoman", {
      normal: "Tinos-Regular.ttf",
      bold: "Tinos-Bold.ttf",
      italics: "Tinos-Italic.ttf",
      bolditalics: "Tinos-BoldItalic.ttf",
    })
    if (tinosOk) return "TimesNewRoman"

    return "Roboto"
  })()
  return serifFontPromise
}

function extractInlinePdfRuns(node: Node, state: { bold?: boolean; italics?: boolean; uppercase?: boolean; color?: string } = {}): Run[] {
  const runs: Run[] = []
  if (!node) return runs
  if (node.nodeType === 3) {
    const txt = (node.nodeValue || "").replace(/\s+/g, " ")
    if (txt) {
      const item: Run = { text: txt }
      if (state.bold) item.bold = true
      if (state.italics) item.italics = true
      if (state.color) item.color = state.color
      runs.push(item)
    }
    return runs
  }
  if (node.nodeType !== 1) return runs
  const el = node as Element
  const tag = el.tagName.toLowerCase()
  if (tag === "style" || tag === "script" || tag === "svg") return runs
  const cs = window.getComputedStyle ? window.getComputedStyle(el) : null
  if (cs && (cs.display === "none" || cs.visibility === "hidden")) return runs
  if (tag === "br") {
    runs.push({ text: "\n" })
    return runs
  }
  const cls = (el.getAttribute("class") || "").toLowerCase()
  const styleAttr = (el.getAttribute("style") || "").toLowerCase()
  const csWeight = cs ? parseInt(cs.fontWeight, 10) >= 600 || cs.fontWeight === "bold" : false
  const csItalic = cs ? cs.fontStyle === "italic" : false
  const csTextTransform = cs ? cs.textTransform : ""
  const isTenTKhai = /\btentkhai\b/.test(cls)
  const isMtaTenTKhai = /\bmtatentkhai\b/.test(cls)
  const nextState = {
    bold: isMtaTenTKhai
      ? false
      : state.bold || csWeight || tag === "b" || tag === "strong" || /\bb\b/.test(cls) ||
        isTenTKhai || cls.includes("bketitle") || cls.includes("tkhaiheader") ||
        /font-weight\s*:\s*(bold|[6-9]00)/.test(styleAttr),
    italics:
      state.italics || csItalic || tag === "i" || tag === "em" || /\bi\b/.test(cls) ||
      isMtaTenTKhai || cls.includes("donvitien") || /font-style\s*:\s*italic/.test(styleAttr),
    uppercase: isMtaTenTKhai || csTextTransform === "none"
      ? false
      : state.uppercase || csTextTransform === "uppercase" || isTenTKhai,
    color: state.color,
  }
  const isBlockChild = ["div", "p", "li", "h1", "h2", "h3", "h4"].includes(tag)
  for (const ch of Array.from(el.childNodes)) {
    const subRuns = extractInlinePdfRuns(ch, nextState)
    if (nextState.uppercase) {
      for (const sr of subRuns) sr.text = sr.text.toUpperCase()
    }
    runs.push(...subRuns)
  }
  if (isBlockChild && runs.length) {
    const last = runs[runs.length - 1]
    if (last && !last.text.endsWith("\n")) runs.push({ text: "\n" })
  }
  return runs
}

function normalizePdfRuns(runs: Run[]): string | Run[] {
  const cleaned: Run[] = []
  for (const r of runs) {
    if (typeof r.text !== "string") continue
    const t = r.text.replace(/ *\n */g, "\n")
    if (t) cleaned.push({ ...r, text: t })
  }
  while (cleaned.length && /^\s*$/.test(cleaned[0].text)) cleaned.shift()
  while (cleaned.length && /^\s*$/.test(cleaned[cleaned.length - 1].text)) cleaned.pop()
  if (!cleaned.length) return ""
  cleaned[0].text = cleaned[0].text.replace(/^\s+/, "")
  cleaned[cleaned.length - 1].text = cleaned[cleaned.length - 1].text.replace(/\s+$/, "")
  if (cleaned.length === 1 && !cleaned[0].bold && !cleaned[0].italics && !cleaned[0].color) return cleaned[0].text
  return cleaned
}

function detectAlignment(el: Element | null): string | undefined {
  if (!el) return undefined
  const cls = (el.getAttribute("class") || "").toLowerCase()
  const alignAttr = (el.getAttribute("align") || "").toLowerCase()
  const styleAttr = (el.getAttribute("style") || "").toLowerCase()
  if (cls.includes("align-r") || cls.includes("text-right") || alignAttr === "right" || /text-align\s*:\s*right/.test(styleAttr)) return "right"
  if (
    cls.includes("align-c") || cls.includes("text-center") || alignAttr === "center" ||
    cls.includes("tentkhai") || cls.includes("mtatentkhai") || cls.includes("bketitle") || cls.includes("tkhaiheader") ||
    /text-align\s*:\s*center/.test(styleAttr)
  ) return "center"
  if (cls.includes("donvitien")) return "right"
  if (cls.includes("align-l") || cls.includes("text-left") || alignAttr === "left" || /text-align\s*:\s*left/.test(styleAttr)) return "left"
  if (window.getComputedStyle) {
    const ta = window.getComputedStyle(el).textAlign
    if (ta === "right" || ta === "center" || ta === "left" || ta === "justify") return ta
  }
  return undefined
}

function parseCellWidthPct(cell: Element): number | null {
  const wAttr = (cell.getAttribute("width") || "").trim()
  const sAttr = cell.getAttribute("style") || ""
  const m = wAttr.match(/^(\d+(?:\.\d+)?)%$/) || sAttr.match(/width\s*:\s*(\d+(?:\.\d+)?)%/i)
  return m ? parseFloat(m[1]) : null
}

function convertTableToPdfMake(tableEl: HTMLTableElement): PdfNode | null {
  const tCs = window.getComputedStyle ? window.getComputedStyle(tableEl) : null
  if (tCs && (tCs.display === "none" || tCs.visibility === "hidden")) return null
  const rows = Array.from(tableEl.querySelectorAll("tr")).filter((tr) => tr.closest("table") === tableEl)
  if (!rows.length) return null

  const cls = (tableEl.getAttribute("class") || "").toLowerCase()
  let hasBorder =
    (cls.includes("tkhai_table") && !cls.includes("tkhai_table2")) ||
    cls.includes("gnt-table") || cls.includes("a4-table") ||
    tableEl.getAttribute("border") === "1" ||
    /border\s*:\s*1px/.test((tableEl.getAttribute("style") || "").toLowerCase())
  if (!hasBorder && window.getComputedStyle) {
    const sampleCell = rows[0]?.querySelector("td, th")
    if (sampleCell) {
      const sc = window.getComputedStyle(sampleCell)
      if (parseFloat(sc.borderTopWidth) >= 0.5 && parseFloat(sc.borderLeftWidth) >= 0.5) hasBorder = true
    }
  }
  const tableWidthPx = tableEl.getBoundingClientRect ? tableEl.getBoundingClientRect().width : 0
  const grid: PdfNode[][] = []
  const colPctHints: (number | undefined)[] = []
  const colPxHints: (number | undefined)[] = []
  const colRenderedPct: (number | undefined)[] = []
  let maxCols = 0
  const theadRows = tableEl.tHead ? Array.from(tableEl.tHead.rows).length : 0

  for (let r = 0; r < rows.length; r++) {
    if (!grid[r]) grid[r] = []
    let cIdx = 0
    const cells = Array.from(rows[r].children).filter((el) => el.tagName === "TD" || el.tagName === "TH")
    for (const cell of cells) {
      while (grid[r][cIdx] !== undefined) cIdx++
      const cs = Math.max(1, parseInt(cell.getAttribute("colspan") || "1", 10) || 1)
      const rs = Math.min(Math.max(1, parseInt(cell.getAttribute("rowspan") || "1", 10) || 1), rows.length - r)
      if (cs === 1 && colPctHints[cIdx] == null) {
        const pct = parseCellWidthPct(cell)
        if (pct && pct > 0 && pct <= 100) colPctHints[cIdx] = pct
        const pxM = (cell.getAttribute("style") || "").match(/width\s*:\s*(\d+(?:\.\d+)?)px/i)
        if (pxM && colPxHints[cIdx] == null) colPxHints[cIdx] = Math.round(parseFloat(pxM[1]) * 0.72)
      }
      if (cs === 1 && colRenderedPct[cIdx] == null && tableWidthPx > 0 && cell.getBoundingClientRect) {
        const cw = cell.getBoundingClientRect().width
        if (cw > 0) colRenderedPct[cIdx] = (cw / tableWidthPx) * 100
      }

      const hasNestedBlock = Boolean(cell.querySelector('table, div[style*="grid"], div[style*="flex"]'))
      const cellContent = hasNestedBlock
        ? convertDomChildrenToPdfMake(cell)
        : normalizePdfRuns(extractInlinePdfRuns(cell, { bold: cell.tagName === "TH" }))

      const firstChildDiv = cell.children.length === 1 && cell.children[0].tagName === "DIV" ? cell.children[0] : null
      const al = detectAlignment(cell) || detectAlignment(firstChildDiv) || detectAlignment(rows[r]) || (cell.tagName === "TH" ? "center" : undefined)
      const cellStyle = (cell.getAttribute("style") || "").toLowerCase()
      const isBieuMauBox = !hasBorder && Boolean(cell.querySelector(".bieu_mau_div") || cls.includes("bieu_mau_div"))

      let cellObj: PdfNode
      if (isBieuMauBox) {
        const formattedRuns = Array.isArray(cellContent)
          ? (cellContent as Run[]).map((run) => {
              const t = String(run.text || "")
              if (/ban hành kèm theo/i.test(t) || (run.italics && !/mẫu số/i.test(t))) {
                return { ...run, fontSize: 7.5, italics: true, bold: false }
              }
              return run
            })
          : cellContent
        const boxTable: PdfNode = {
          table: { widths: ["*"], body: [[{ text: formattedRuns || "", alignment: al || "center", margin: [4, 3, 4, 3] }]] },
          layout: { hLineWidth: () => 0.6, vLineWidth: () => 0.6, hLineColor: () => "#333333", vLineColor: () => "#333333" },
        }
        cellObj = cells.length === 1
          ? { columns: [{ text: "", width: "*" }, { ...boxTable, width: 175 }] }
          : boxTable
      } else {
        cellObj =
          Array.isArray(cellContent) && (cellContent as PdfNode[]).some((x) => x && (x.table || x.columns || x.stack))
            ? { stack: cellContent }
            : { text: cellContent || "" }
        if (al) cellObj.alignment = al
        if (!hasBorder && /border\s*:\s*1px/.test(cellStyle)) cellObj.border = [true, true, true, true]
      }
      if (cs > 1) cellObj.colSpan = cs
      if (rs > 1) cellObj.rowSpan = rs
      grid[r][cIdx] = cellObj
      for (let dr = 0; dr < rs; dr++) {
        for (let dc = 0; dc < cs; dc++) {
          if (dr === 0 && dc === 0) continue
          if (!grid[r + dr]) grid[r + dr] = []
          grid[r + dr][cIdx + dc] = {}
        }
      }
      cIdx += cs
      if (cIdx > maxCols) maxCols = cIdx
    }
  }

  if (maxCols === 0) return null
  for (let r = 0; r < grid.length; r++) {
    if (!grid[r]) grid[r] = []
    while (grid[r].length < maxCols) grid[r].push({ text: "" })
  }

  const isNumericCol: boolean[] = []
  const colMaxLen: number[] = []
  for (let c = 0; c < maxCols; c++) {
    let maxLen = 0, numHits = 0, totalNonEmpty = 0
    for (let r = theadRows; r < grid.length; r++) {
      const cell = grid[r]?.[c]
      if (!cell || (cell.colSpan as number) > 1 || cell.text === undefined) continue
      const t = (Array.isArray(cell.text) ? (cell.text as Run[]).map((x) => x.text || "").join("") : String(cell.text || "")).trim()
      if (!t) continue
      totalNonEmpty++
      maxLen = Math.max(maxLen, t.length)
      if (/^[\d.,()\-+\s[\]]+$/.test(t)) numHits++
    }
    colMaxLen[c] = maxLen
    isNumericCol[c] = totalNonEmpty > 0 && numHits >= Math.ceil(totalNonEmpty * 0.6) && maxLen <= 22
  }

  const widths: (string | number)[] = []
  const pctCount = colPctHints.filter((x) => x != null).length
  const renCount = colRenderedPct.filter((x) => x != null).length
  if (!hasBorder && pctCount >= 2 && colPctHints[0] != null) {
    // Ưu tiên % khai báo tường minh (VD: header BieuNguDatNuoc 80% / 17% kể cả khi có cột <td/> rỗng phía sau)
    const sum = colPctHints.reduce((a: number, b) => a + (b || 0), 0) || 100
    for (let c = 0; c < maxCols; c++) {
      if (colPctHints[c] != null) {
        widths.push(`${(((colPctHints[c] || 0) / sum) * 100).toFixed(1)}%`)
      } else {
        widths.push(colMaxLen[c] === 0 ? 0 : "auto")
      }
    }
  } else if (!hasBorder && renCount === maxCols && maxCols >= 2) {
    const sum = colRenderedPct.reduce((a: number, b) => a + (b || 0), 0) || 100
    for (let c = 0; c < maxCols; c++) widths.push(`${(((colRenderedPct[c] || 0) / sum) * 100).toFixed(1)}%`)
  } else if (
    pctCount === maxCols && maxCols >= 2 &&
    !(hasBorder && maxCols >= 5 && isNumericCol.some((isNum, c) => isNum && colMaxLen[c] >= 9 && (colPctHints[c] || 0) < 13))
  ) {
    const sum = colPctHints.reduce((a: number, b) => a + (b || 0), 0) || 100
    for (let c = 0; c < maxCols; c++) widths.push(`${(((colPctHints[c] || 0) / sum) * 100).toFixed(1)}%`)
  } else {
    let hasStar = false
    for (let c = 0; c < maxCols; c++) {
      if (hasBorder && maxCols >= 4 && isNumericCol[c]) { widths.push("auto"); continue }
      if (colPxHints[c] && colPxHints[c]! > 0) {
        widths.push(isNumericCol[c] ? Math.max(colPxHints[c]!, 68) : colPxHints[c]!)
        continue
      }
      if (hasBorder && maxCols >= 4 && colMaxLen[c] <= 18) widths.push("auto")
      else { widths.push("*"); hasStar = true }
    }
    if (!hasStar && widths.length) {
      const descIdx = colMaxLen.reduce((best, len, i) => (len > colMaxLen[best] ? i : best), 0)
      widths[descIdx] = "*"
    }
  }

  const tblNode: PdfNode = {
    table: { headerRows: theadRows, dontBreakRows: true, widths, body: grid },
    layout: hasBorder
      ? {
          hLineWidth: () => 0.5, vLineWidth: () => 0.5, hLineColor: () => "#555555", vLineColor: () => "#555555",
          paddingLeft: () => (maxCols >= 6 ? 2 : 3), paddingRight: () => (maxCols >= 6 ? 2 : 3),
          paddingTop: () => 2.5, paddingBottom: () => 2.5,
        }
      : {
          defaultBorder: false,
          hLineWidth: () => 0.6, vLineWidth: () => 0.6, hLineColor: () => "#333333", vLineColor: () => "#333333",
          paddingLeft: () => 3, paddingRight: () => 3, paddingTop: () => 2, paddingBottom: () => 2,
        },
    margin: [0, 3, 0, 4],
  }
  if (hasBorder && maxCols >= 6) tblNode.fontSize = 8
  return tblNode
}

function convertDomChildrenToPdfMake(rootEl: Element): PdfNode[] {
  const out: PdfNode[] = []
  if (!rootEl) return out
  let inlineBuf: Run[] = []
  const flushInline = () => {
    const norm = normalizePdfRuns(inlineBuf)
    inlineBuf = []
    if (norm && (typeof norm !== "string" || norm.trim())) out.push({ text: norm, margin: [0, 1.5, 0, 1.5] })
  }

  for (const ch of Array.from(rootEl.childNodes)) {
    if (ch.nodeType === 3) {
      if ((ch.nodeValue || "").trim()) inlineBuf.push({ text: ch.nodeValue!.replace(/\s+/g, " ") })
      continue
    }
    if (ch.nodeType !== 1) continue
    const el = ch as HTMLElement
    const tag = el.tagName.toLowerCase()
    if (tag === "style" || tag === "script" || tag === "svg") continue

    if (tag === "hr") {
      flushInline()
      out.push({
        canvas: [{ type: "line", x1: 0, y1: 0, x2: 520, y2: 0, lineWidth: 0.6, lineColor: "#334155" }],
        margin: [0, 4, 0, 4],
      })
      continue
    }

    if (tag === "table") {
      flushInline()
      const tbl = convertTableToPdfMake(el as HTMLTableElement)
      if (tbl) out.push(tbl)
      continue
    }

    const cls = (el.getAttribute("class") || "").toLowerCase()
    const styleAttr = (el.getAttribute("style") || "").toLowerCase()
    if (cls.includes("itax-sig-box") || (styleAttr.includes("display:flex") && styleAttr.includes("#15803d"))) {
      flushInline()
      const sigText = (el.innerText || el.textContent || "").trim().replace(/\n+/g, "\n")
      out.push({
        table: {
          widths: ["auto"],
          body: [[{ text: sigText, color: "#15803d", italics: styleAttr.includes("italic"), fontSize: 8.5, margin: [6, 4, 6, 4] }]],
        },
        layout: { hLineWidth: () => 0.8, vLineWidth: () => 0.8, hLineColor: () => "#22c55e", vLineColor: () => "#22c55e" },
        margin: [0, 4, 0, 3],
      })
      continue
    }

    if (/display\s*:\s*grid/i.test(styleAttr)) {
      flushInline()
      const colSpecM = styleAttr.match(/grid-template-columns\s*:\s*([^;]+)/i)
      const tokens = colSpecM ? colSpecM[1].trim().split(/\s+/) : []
      const childEls = Array.from(el.children)
      if (childEls.length) {
        const cols = childEls.map((cel, idx) => {
          const stack = convertDomChildrenToPdfMake(cel)
          const al = detectAlignment(cel)
          const colItem: PdfNode = stack.length === 1 ? { ...stack[0] } : { stack }
          if (al && !colItem.alignment) colItem.alignment = al
          const tk = tokens[idx] || ""
          if (/^\d+(?:\.\d+)?px$/i.test(tk)) colItem.width = Math.round(parseFloat(tk) * 0.72)
          else if (/^\d+(?:\.\d+)?fr$/i.test(tk)) {
            const fr = parseFloat(tk)
            colItem.width = fr === 1 ? "*" : `${Math.round((fr / tokens.reduce((s, t) => s + (parseFloat(t) || 1), 0)) * 100)}%`
          } else colItem.width = "*"
          return colItem
        })
        out.push({ columns: cols, columnGap: 8, margin: [0, 1, 0, 1] })
        continue
      }
    }

    if (/display\s*:\s*flex/i.test(styleAttr)) {
      flushInline()
      const childEls = Array.from(el.children).filter((c) => c.tagName.toLowerCase() !== "svg")
      if (childEls.length) {
        const cols = childEls.map((cel) => {
          const norm = normalizePdfRuns(extractInlinePdfRuns(cel))
          const al = detectAlignment(cel)
          const item: PdfNode = { text: norm || "", width: childEls.length <= 3 ? "*" : "auto" }
          if (al) item.alignment = al
          return item
        })
        out.push({ columns: cols, columnGap: 12, margin: [0, 1.5, 0, 1.5] })
        continue
      }
    }

    const hasBlockChild = Boolean(el.querySelector("table, div, p, ul, ol, h1, h2, h3, h4"))
    if (hasBlockChild) {
      flushInline()
      out.push(...convertDomChildrenToPdfMake(el))
    } else if (["div", "p", "h1", "h2", "h3", "h4", "li"].includes(tag)) {
      flushInline()
      const isTitle = /\btentkhai\b/.test(cls) || tag === "h1" || tag === "h2"
      const isSub = /\bmtatentkhai\b/.test(cls) || cls.includes("donvitien")
      const norm = normalizePdfRuns(extractInlinePdfRuns(el, { bold: isTitle, italics: isSub }))
      if (norm && (typeof norm !== "string" || norm.trim())) {
        const pObj: PdfNode = { text: norm, margin: [0, 1.5, 0, 1.5] }
        const al = detectAlignment(el)
        if (al) pObj.alignment = al
        if (isTitle) pObj.fontSize = 11
        else if (isSub) pObj.fontSize = 8.5
        out.push(pObj)
      }
    } else {
      inlineBuf.push(...extractInlinePdfRuns(el))
    }
  }
  flushInline()
  return out
}

const BASE_HOST_STYLE = `<style>
.a4-sheet { font-family: "Merriweather", "Times New Roman", Times, serif; font-size: 11.5px; line-height: 1.45; color: #000; }
.a4-sheet table.a4-table { width: 100%; border-collapse: collapse; }
.a4-sheet table.a4-table th, .a4-sheet table.a4-table td { border: 1px solid #1e293b; padding: 3px 5px; }
.a4-sheet .text-center { text-align: center; }
.a4-sheet .text-right { text-align: right; }
</style>`

function buildPdfMakeDocDef(sections: A4Section[], fontName: string) {
  const content: PdfNode[] = []
  const styleMatch = (sections[0]?.html || "").match(/<style\b[^>]*>[\s\S]*?<\/style>/i)
  const sharedStyle = styleMatch ? styleMatch[0] : ""
  const host = document.createElement("div")
  host.className = "a4-sheet"
  host.style.cssText = "position:fixed; left:-99999px; top:0; opacity:0; pointer-events:none; background:#fff; padding:0; margin:0;"
  document.body.appendChild(host)
  try {
    sections.forEach((sec, idx) => {
      host.style.width = sec.landscape ? "1060px" : "740px"
      host.innerHTML = BASE_HOST_STYLE + (idx > 0 && sharedStyle && !/<style\b/i.test(sec.html) ? sharedStyle : "") + sec.html
      const nodes = convertDomChildrenToPdfMake(host)
      if (idx > 0) content.push({ text: "", pageBreak: "before", pageOrientation: sec.landscape ? "landscape" : "portrait" })
      content.push(...nodes)
    })
  } finally {
    host.remove()
  }
  return {
    pageSize: "A4" as const,
    pageOrientation: (sections[0]?.landscape ? "landscape" : "portrait") as "landscape" | "portrait",
    pageMargins: [24, 24, 24, 24] as [number, number, number, number],
    defaultStyle: { font: fontName, fontSize: fontName === "Merriweather" ? 8.5 : 9, lineHeight: 1.2 },
    content,
  }
}

export async function generateTextPdfBlob(rec: TaxRecord): Promise<Blob> {
  const [res, fontName] = await Promise.all([renderRecordA4HtmlAsync(rec), ensurePdfFontLoaded()])
  const sections = res.sections?.length ? res.sections : [{ html: res.html, landscape: Boolean(res.landscape) }]
  const docDef = buildPdfMakeDocDef(sections, fontName)
  const pm = pdfMake as unknown as {
    createPdf: (def: unknown) => {
      getBlob: (cb?: (b: Blob) => void) => Promise<Blob> | void
    }
  }
  const pdfDoc = pm.createPdf(docDef)
  // pdfmake >= 0.3 trả về Promise<Blob> từ getBlob() và không gọi callback
  const maybePromise = pdfDoc.getBlob()
  if (maybePromise && typeof (maybePromise as Promise<Blob>).then === "function") {
    return await (maybePromise as Promise<Blob>)
  }
  return new Promise<Blob>((resolve, reject) => {
    try {
      pdfDoc.getBlob((blob) => resolve(blob))
    } catch (err) {
      reject(err)
    }
  })
}
