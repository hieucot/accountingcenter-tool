import type { CandidateParty } from "./types"

/** Format currency number to Vietnamese Dong string (e.g. 500.000 ₫). */
export function formatVND(amount: number | string | undefined): string {
  if (amount === undefined || amount === null || Number.isNaN(Number(amount))) {
    return "0 ₫"
  }
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(Number(amount))
}

/** Format plain number with thousand separators (e.g. 500.000). */
export function formatNumber(amount: number | string | undefined): string {
  if (amount === undefined || amount === null || Number.isNaN(Number(amount))) {
    return "0"
  }
  return new Intl.NumberFormat("vi-VN", {
    maximumFractionDigits: 0,
  }).format(Number(amount))
}

/** Format current date as DD/MM/YYYY. */
export function getTodayFormatted(): string {
  const now = new Date()
  const day = String(now.getDate()).padStart(2, "0")
  const month = String(now.getMonth() + 1).padStart(2, "0")
  const year = now.getFullYear()
  return `${day}/${month}/${year}`
}

/** Calculate VAT amount given pre-VAT total and VAT rate (%). */
export function calculateVAT(price: number, vatRate = 8): number {
  return Math.round((price * vatRate) / 100)
}

/**
 * Standardize contract description for notary invoice.
 * Enforces: "... giữa vợ chồng ông [Tên chồng] cùng bà [Tên vợ] với [Bên B]".
 */
export function standardizeContractDesc(desc: string): string {
  if (!desc || typeof desc !== "string") return desc || ""
  let text = desc.trim()

  text = text.replace(
    /giữa\s+(?:bà\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)\s+(?:và|cùng)\s+chồng(?:\s+là)?\s+(?:ông\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)\s+(với|đối\s+với|cho\b)/i,
    (_m, p1: string, p2: string, p3: string) =>
      `giữa vợ chồng ông ${p2.trim().replace(/^(?:ông|bà)\s+/i, "")} cùng bà ${p1.trim().replace(/^(?:ông|bà)\s+/i, "")} ${p3}`
  )

  text = text.replace(
    /giữa\s+(?:ông\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)\s+(?:và|cùng)\s+vợ(?:\s+là)?\s+(?:bà\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)\s+(với|đối\s+với|cho\b)/i,
    (_m, p1: string, p2: string, p3: string) =>
      `giữa vợ chồng ông ${p1.trim().replace(/^(?:ông|bà)\s+/i, "")} cùng bà ${p2.trim().replace(/^(?:ông|bà)\s+/i, "")} ${p3}`
  )

  text = text.replace(
    /giữa\s+vợ\s+chồng\s+(?:ông\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)\s*(?:,|và|với|cùng)\s+(?:bà\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)\s+(với|đối\s+với|cho\b)/i,
    (_m, p1: string, p2: string, p3: string) =>
      `giữa vợ chồng ông ${p1.trim().replace(/^(?:ông|bà)\s+/i, "")} cùng bà ${p2.trim().replace(/^(?:ông|bà)\s+/i, "")} ${p3}`
  )

  text = text.replace(
    /với\s+(?:bà\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)\s+(?:và|cùng)\s+chồng(?:\s+là)?\s+(?:ông\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)(?:$|([,.\n]))/i,
    (_m, p1: string, p2: string, p3: string | undefined) =>
      `với vợ chồng ông ${p2.trim().replace(/^(?:ông|bà)\s+/i, "")} cùng bà ${p1.trim().replace(/^(?:ông|bà)\s+/i, "")}${p3 || ""}`
  )

  text = text.replace(
    /với\s+(?:ông\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)\s+(?:và|cùng)\s+vợ(?:\s+là)?\s+(?:bà\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)(?:$|([,.\n]))/i,
    (_m, p1: string, p2: string, p3: string | undefined) =>
      `với vợ chồng ông ${p1.trim().replace(/^(?:ông|bà)\s+/i, "")} cùng bà ${p2.trim().replace(/^(?:ông|bà)\s+/i, "")}${p3 || ""}`
  )

  text = text.replace(
    /với\s+vợ\s+chồng\s+(?:ông\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)\s*(?:,|và|với|cùng)\s+(?:bà\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)(?:$|([,.\n]))/i,
    (_m, p1: string, p2: string, p3: string | undefined) =>
      `với vợ chồng ông ${p1.trim().replace(/^(?:ông|bà)\s+/i, "")} cùng bà ${p2.trim().replace(/^(?:ông|bà)\s+/i, "")}${p3 || ""}`
  )

  text = text.replace(/vợ\s+chồng\s+ông\s+([A-ZÀ-Ỹa-zà-ỹ\s]+?)\s+và\s+bà\s+/gi, "vợ chồng ông $1 cùng bà ")

  return text
}

/** Clean person name: uppercase, strip numbering, prefixes, and trailing metadata. */
export function cleanPersonName(raw: string): string {
  if (!raw || typeof raw !== "string") return ""
  let n = raw.trim().toUpperCase()
  n = n.replace(/^[\d.)/\-\s]+/, "")
  n = n.replace(/^(?:VỢ CHỒNG\s+)?(?:ÔNG|BÀ|ANH|CHỊ|CỤ)\s+/i, "")
  n = n.replace(
    /\s+(?:SINH NGÀY|NĂM SINH|CĂN CƯỚC|CCCD|CMND|HỘ CHIẾU|NƠI CƯ TRÚ|ĐỊA CHỈ|HỘ KHẨU|QUỐC TỊCH|DÂN TỘC)[\s\S]*$/i,
    ""
  )
  n = n.replace(/[,.;:\-]+$/, "").trim()
  return n
}

/** Clean address: extract only the official administrative address, preferring "(nay là ...)". */
export function cleanAddress(raw: string): string {
  if (!raw || typeof raw !== "string") return ""
  let addr = raw.trim()

  addr = addr.replace(
    /^(?:Nơi cư trú|Địa chỉ thường trú|Địa chỉ|Thường trú|Nơi ĐKHKTT|HKTT|Cư trú)\s*[:：.\-]\s*/i,
    ""
  )

  addr = addr.replace(
    /\s*(?:Nơi tạm trú|Nơi ở hiện tại|Tạm trú|Hiện tại|Địa chỉ trên Giấy chứng nhận|Địa chỉ trên GCN|GCN QSDĐ)[\s\S]*$/i,
    ""
  )

  const nayLaMatch = addr.match(/\(\s*(?:nay\s+là|hiện\s+nay\s+là)\s*[:：]?\s*([^)]+)\)/i)
  if (nayLaMatch?.[1]) {
    addr = nayLaMatch[1].trim()
  }

  addr = addr.replace(/\(\s*(?:nay\s+là|hiện\s+nay\s+là)\s*[:：]?\s*([^)]+)\)/gi, "$1")
  addr = addr.replace(/[,.;:\-]+$/, "").trim()

  return addr
}

/**
 * Resilient JSON parser for LLM outputs.
 * Repairs markdown fences, missing commas, trailing commas, and truncated braces/brackets.
 */
export function repairAndParseJson(raw: string): Record<string, unknown> {
  if (!raw || typeof raw !== "string") return {}
  let clean = raw.trim()

  if (clean.startsWith("```")) {
    clean = clean.replace(/^```[a-zA-Z]*\n?/, "").replace(/\n?```$/, "").trim()
  }

  try {
    const direct: unknown = JSON.parse(clean)
    if (Array.isArray(direct) && direct[0] && typeof direct[0] === "object") {
      return direct[0] as Record<string, unknown>
    }
    if (direct && typeof direct === "object") return direct as Record<string, unknown>
  } catch {
    // continue to repair
  }

  const firstBrace = clean.indexOf("{")
  const lastBrace = clean.lastIndexOf("}")
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    clean = clean.substring(firstBrace, lastBrace + 1)
  }

  let repaired = clean
  repaired = repaired.replace(/\}\s*(?=\{)/g, "}, ")
  repaired = repaired.replace(/([0-9"truefalsenull\}])\s*\n\s*([{"0-9])/gi, "$1,\n$2")
  repaired = repaired.replace(/,\s*([}\]])/g, "$1")

  try {
    const parsedRepaired: unknown = JSON.parse(repaired)
    if (parsedRepaired && typeof parsedRepaired === "object" && !Array.isArray(parsedRepaired)) {
      return parsedRepaired as Record<string, unknown>
    }
  } catch {
    // continue to truncation repair
  }

  try {
    let fixed = repaired
    const quoteCount = (fixed.match(/"/g) || []).length
    if (quoteCount % 2 !== 0) {
      fixed += '"'
    }
    const openBrackets = (fixed.match(/\[/g) || []).length
    const closeBrackets = (fixed.match(/\]/g) || []).length
    for (let i = 0; i < openBrackets - closeBrackets; i++) {
      fixed += "]"
    }
    const openBraces = (fixed.match(/\{/g) || []).length
    const closeBraces = (fixed.match(/\}/g) || []).length
    for (let i = 0; i < openBraces - closeBraces; i++) {
      fixed += "}"
    }
    const parsedFixed: unknown = JSON.parse(fixed)
    if (parsedFixed && typeof parsedFixed === "object" && !Array.isArray(parsedFixed)) {
      return parsedFixed as Record<string, unknown>
    }
  } catch {
    // continue to regex fallback
  }

  const fallback: Record<string, unknown> = {}
  const pickString = (keyPattern: string) => {
    const m = raw.match(new RegExp(`"(?:${keyPattern})"\\s*:\\s*"([^"\\\\]*(?:\\\\.[^"\\\\]*)*)"`))
    return m?.[1]
  }

  const name = pickString("name")
  if (name) fallback.name = name
  const cccd = pickString("cccd")
  if (cccd) fallback.cccd = cccd
  const rawAddress = pickString("raw_address|address")
  if (rawAddress) fallback.raw_address = rawAddress
  const contractDesc = pickString("contract_type_desc")
  if (contractDesc) fallback.contract_type_desc = contractDesc
  const isCoMatch = raw.match(/"isCompany"\s*:\s*(true|false)/i)
  if (isCoMatch) fallback.isCompany = isCoMatch[1].toLowerCase() === "true"
  const coName = pickString("companyName")
  if (coName) fallback.companyName = coName
  const coTax = pickString("companyTaxCode")
  if (coTax) fallback.companyTaxCode = coTax
  const coAddr = pickString("companyAddress")
  if (coAddr) fallback.companyAddress = coAddr

  const candidateParties: CandidateParty[] = []
  const candidateRegex =
    /\{\s*"name"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)"(?:[^}]*?"cccd"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)")?(?:[^}]*?"address"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)")?(?:[^}]*?"role"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)")?[^}]*\}/g
  let cm: RegExpExecArray | null
  while ((cm = candidateRegex.exec(raw)) !== null) {
    if (cm[1]) {
      candidateParties.push({
        name: cm[1],
        cccd: cm[2] || "",
        address: cm[3] || "",
        role: cm[4] || "",
      })
    }
  }
  if (candidateParties.length > 0) {
    fallback.candidateParties = candidateParties
  }

  return fallback
}
