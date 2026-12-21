import {
  cleanAddress,
  cleanPersonName,
  repairAndParseJson,
  standardizeContractDesc,
} from "./formatters"
import type { CandidateParty, ExtractedDossier } from "./types"

const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models"
const CANDIDATE_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash-lite",
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
] as const

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>
    }
  }>
  error?: {
    code?: number
    message?: string
    status?: string
  }
}

type GeminiApiError = Error & { status?: number; apiStatus?: string }

function isRetryableStatus(status: number, message: string, apiStatus = ""): boolean {
  const m = `${message} ${apiStatus}`.toUpperCase()
  return (
    status === 429 ||
    status === 503 ||
    m.includes("UNAVAILABLE") ||
    m.includes("RESOURCE_EXHAUSTED") ||
    m.includes("HIGH DEMAND") ||
    m.includes("OVERLOADED")
  )
}

function isHighDemandError(status: number, message: string, apiStatus = ""): boolean {
  const m = `${message} ${apiStatus}`.toUpperCase()
  return (
    status === 503 ||
    m.includes("503") ||
    m.includes("UNAVAILABLE") ||
    m.includes("HIGH DEMAND") ||
    m.includes("OVERLOADED")
  )
}

function normalizeImagePayload(imageBase64: string, mimeType = "image/jpeg"): { base64: string; mimeType: string } {
  if (imageBase64.startsWith("data:")) {
    const match = imageBase64.match(/^data:([^;]+);base64,(.+)$/)
    if (match) {
      return { mimeType: match[1], base64: match[2] }
    }
  }
  return {
    mimeType: mimeType || "image/jpeg",
    base64: imageBase64.replace(/^data:[^;]+;base64,/, ""),
  }
}

async function callGeminiModel(opts: {
  apiKey: string
  model: string
  body: Record<string, unknown>
  signal?: AbortSignal
}): Promise<string> {
  const url = `${GEMINI_BASE_URL}/${opts.model}:generateContent?key=${encodeURIComponent(opts.apiKey.trim())}`
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(opts.body),
    signal: opts.signal,
  })

  const json = (await res.json().catch(() => ({}))) as GeminiResponse
  if (!res.ok || json.error) {
    const msg = json.error?.message || `HTTP ${res.status}`
    const err = new Error(msg) as GeminiApiError
    err.status = res.status
    err.apiStatus = json.error?.status
    throw err
  }

  const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim() ?? ""
  if (!text) {
    throw new Error("Gemini không trả về nội dung.")
  }
  return text
}

async function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    throw new DOMException("Aborted", "AbortError")
  }
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(new DOMException("Aborted", "AbortError"))
    }
    signal?.addEventListener("abort", onAbort, { once: true })
  })
}

async function callWithFailover(opts: {
  apiKey: string
  body: Record<string, unknown>
  signal?: AbortSignal
}): Promise<{ text: string; model: string }> {
  const key = opts.apiKey.trim()
  if (!key) {
    throw new Error("Chưa có Gemini API Key. Vui lòng nhập API Key trước khi bóc tách.")
  }

  let lastError: GeminiApiError | null = null

  for (const model of CANDIDATE_MODELS) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      if (opts.signal?.aborted) {
        throw new DOMException("Aborted", "AbortError")
      }
      try {
        const text = await callGeminiModel({ apiKey: key, model, body: opts.body, signal: opts.signal })
        return { text, model }
      } catch (err) {
        if ((err as Error).name === "AbortError") throw err
        const errorObj = err as GeminiApiError
        const status = errorObj.status ?? 0
        if (status === 400 || status === 401 || status === 403) {
          throw errorObj
        }
        // Preserve the first meaningful error (e.g. 429/503) if fallback models return 404/unavailable.
        if (!lastError || status !== 404) {
          lastError = errorObj
        }
        if (attempt < 2 && isRetryableStatus(status, errorObj.message, errorObj.apiStatus)) {
          const jitter = Math.floor(Math.random() * 350)
          await sleepWithAbort(1000 * attempt + jitter, opts.signal)
          continue
        }
        break
      }
    }
  }

  const msg = lastError?.message || "Không thể kết nối đến AI Gemini."
  const lastStatus = lastError?.status ?? 0
  if (isHighDemandError(lastStatus, msg, lastError?.apiStatus)) {
    throw new Error(
      "Máy chủ Gemini đang quá tải tạm thời (503). Đã thử tự chuyển sang các model dự phòng nhưng vẫn nghẽn — vui lòng thử lại sau vài giây."
    )
  }
  throw lastError ?? new Error(msg)
}

/** Validate a personal Gemini API key against available Flash models. */
export async function validateGeminiKey(
  apiKey: string
): Promise<{ ok: boolean; model?: string; message: string }> {
  const trimmed = apiKey.trim()
  if (!trimmed) {
    return { ok: false, message: "Vui lòng nhập API Key để kiểm tra." }
  }
  try {
    const res = await callWithFailover({
      apiKey: trimmed,
      body: {
        contents: [{ parts: [{ text: 'Ping test. Reply with "OK".' }] }],
      },
    })
    return {
      ok: true,
      model: res.model,
      message: `Kết nối thành công (${res.model})! Gemini API Key hoạt động tốt.`,
    }
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "API Key không hợp lệ.",
    }
  }
}

/** Extract Vietnamese notary dossier / CCCD / company fields from an image using Gemini Vision. */
export async function extractDossierFromImage(opts: {
  apiKey: string
  base64: string
  mimeType: string
  buyerNameHint?: string
  signal?: AbortSignal
}): Promise<ExtractedDossier> {
  const { base64, mimeType } = normalizeImagePayload(opts.base64, opts.mimeType)
  const hint = opts.buyerNameHint?.trim()

  const buyerGuidance = hint
    ? `Người dùng chỉ định người mua là: "${hint}". BẮT BUỘC tìm ĐÚNG người này trong văn bản, lấy đúng họ tên in hoa "name", đúng 12 số "cccd", đúng địa chỉ thường trú "raw_address".`
    : `QUY TẮC: CHỈ LẤY THÔNG TIN CỦA ĐÚNG 1 CÁ NHÂN DUY NHẤT để xuất hóa đơn (ưu tiên người thuộc Bên mua/nhận chuyển nhượng/Bên B). KHÔNG ghép tên vợ chồng hay nhiều người vào trường "name", "cccd", "raw_address".`

  const systemInstruction = `Bạn là chuyên gia thẩm định hồ sơ công chứng Việt Nam. Đọc ảnh hợp đồng công chứng hoặc CCCD và trích xuất JSON:
${buyerGuidance}

QUY TẮC NHẬN DIỆN:
1. Nếu là Công ty/Tổ chức/Ngân hàng: "isCompany": true, "companyName": tên IN HOA, "companyTaxCode": MST nếu có, "companyAddress": địa chỉ trụ sở, "name": tên công ty.
2. Nếu là Cá nhân: "isCompany": false.
   - "name": CHỈ LẤY ĐÚNG HỌ TÊN CÁ NHÂN VIẾT IN HOA (ví dụ: "TỐNG ANH THƯ" hoặc "VŨ VĂN HIỆU"). BỎ TOÀN BỘ chữ "Ông", "Bà", số thứ tự ("1.", "2."), ngày sinh, số CCCD.
   - "cccd": đúng 12 số CCCD.
   - "raw_address": CHỈ LẤY ĐỊA CHỈ HÀNH CHÍNH GỌN GÀNG ĐỂ XUẤT HÓA ĐƠN.
     * NẾU CÓ CHỮ "(nay là ...)" THÌ CHỈ LẤY ĐỊA CHỈ MỚI TRONG NGOẶC.
     * TUYỆT ĐỐI KHÔNG LẤY các đoạn: "Nơi tạm trú/ Nơi ở hiện tại...", "Địa chỉ trên GCN QSDĐ...", "Nơi cư trú:", "Căn cước số:...".
3. "contract_type_desc": Phí công chứng [Tên Hợp đồng] giữa [Tất cả người Bên A] với [Tất cả người Bên B].
   - BẮT BUỘC KHI CÓ CHỮ VỢ CHỒNG THỂ HIỆN CHÍNH XÁC THEO MẪU: "... giữa vợ chồng ông [Tên chồng] cùng bà [Tên vợ] với ..." (hoặc "... với vợ chồng ông [Tên chồng] cùng bà [Tên vợ]").
   - BẮT BUỘC LIỆT KÊ ĐẦY ĐỦ TẤT CẢ THÀNH VIÊN KỂ CẢ BÊN CÓ 3, 4, 5... NGƯỜI.
4. "candidateParties": Danh sách tất cả các cá nhân tham gia hợp đồng để người dùng chọn người xuất hóa đơn.`

  const promptText =
    'Hãy phân tích hình ảnh hồ sơ công chứng hoặc CCCD này và trích xuất thông tin khách hàng/công ty cùng mô tả hóa đơn chính xác theo quy định. BẮT BUỘC trích xuất danh sách candidateParties với tên ngắn gọn và địa chỉ hành chính súc tích (nếu có "(nay là...)" thì chỉ lấy phần trong ngoặc). Trả về JSON chuẩn RFC 8259.'

  const responseSchema = {
    type: "OBJECT",
    properties: {
      isCompany: { type: "BOOLEAN" },
      companyName: { type: "STRING" },
      companyTaxCode: { type: "STRING" },
      companyAddress: { type: "STRING" },
      buyerPersonName: { type: "STRING" },
      name: { type: "STRING" },
      cccd: { type: "STRING" },
      raw_address: { type: "STRING" },
      contract_type_desc: { type: "STRING" },
      candidateParties: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            name: { type: "STRING" },
            cccd: { type: "STRING" },
            address: { type: "STRING" },
            role: { type: "STRING" },
          },
          required: ["name"],
        },
      },
    },
    required: ["contract_type_desc", "candidateParties"],
  }

  const { text } = await callWithFailover({
    apiKey: opts.apiKey,
    signal: opts.signal,
    body: {
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents: [
        {
          parts: [
            { inlineData: { mimeType, data: base64 } },
            { text: promptText },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema,
      },
    },
  })

  let parsed = repairAndParseJson(text)
  if (parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data)) {
    parsed = parsed.data as Record<string, unknown>
  }

  const isCompany = Boolean(parsed.isCompany)
  let name = typeof parsed.name === "string" ? parsed.name.trim().toUpperCase() : ""
  if (name && !isCompany) {
    name = name.replace(/^(?:VỢ CHỒNG\s+)?(?:ÔNG|BÀ)\s+/i, "").trim()
    if (name.includes(" VÀ ") || name.includes(" CÙNG ") || name.includes(" VỚI ")) {
      const parts = name.split(/\s+(?:VÀ|CÙNG|VỚI)\s+/i)
      if (hint) {
        const h = hint.toUpperCase()
        const matched = parts.find((p) => p.includes(h) || h.includes(p))
        name = (matched || parts[0]).replace(/^(?:ÔNG|BÀ)\s+/i, "").trim()
      } else {
        name = parts[0].replace(/^(?:ÔNG|BÀ)\s+/i, "").trim()
      }
    }
    name = cleanPersonName(name)
  } else if (name) {
    name = cleanPersonName(name)
  }

  let cccd = typeof parsed.cccd === "string" ? parsed.cccd.trim() : ""
  if (cccd) {
    const twelve = cccd.match(/\b\d{12}\b/)
    if (twelve) {
      cccd = twelve[0]
    } else {
      const digits = cccd.replace(/\D/g, "")
      cccd = digits.length >= 12 ? digits.slice(0, 12) : digits
    }
  }

  const rawAddr =
    (typeof parsed.address === "string" && parsed.address) ||
    (typeof parsed.raw_address === "string" && parsed.raw_address) ||
    ""
  let address = cleanAddress(rawAddr)

  const companyName = typeof parsed.companyName === "string" ? parsed.companyName.trim().toUpperCase() : undefined
  const companyTaxCode = typeof parsed.companyTaxCode === "string" ? parsed.companyTaxCode.trim() : undefined
  const companyAddress =
    typeof parsed.companyAddress === "string" ? cleanAddress(parsed.companyAddress) : undefined
  const buyerPersonName =
    typeof parsed.buyerPersonName === "string" ? cleanPersonName(parsed.buyerPersonName) : undefined

  const rawCandidates = Array.isArray(parsed.candidateParties) ? parsed.candidateParties : []
  const candidateParties: CandidateParty[] = rawCandidates
    .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === "object" && typeof (p as Record<string, unknown>).name === "string"))
    .map((p) => {
      const rawCccd = typeof p.cccd === "string" ? p.cccd : ""
      const match12 = rawCccd.match(/\b\d{12}\b/)
      const cleanCccd = match12 ? match12[0] : rawCccd.replace(/\D/g, "").slice(0, 12)
      const pAddr = typeof p.address === "string" ? p.address : typeof p.raw_address === "string" ? p.raw_address : ""
      return {
        name: cleanPersonName(String(p.name)),
        cccd: cleanCccd,
        address: cleanAddress(pAddr),
        role: typeof p.role === "string" && p.role ? p.role : "Bên B / Bên nhận",
      }
    })
    .filter((p) => p.name.length > 0)

  if (candidateParties.length === 0 && name && !isCompany) {
    candidateParties.push({
      name,
      cccd,
      address,
      role: "Bên mua / Người đứng tên",
    })
  }

  if (hint && candidateParties.length > 0) {
    const hintUpper = hint.toUpperCase()
    const matched = candidateParties.find((c) => c.name.includes(hintUpper) || hintUpper.includes(c.name))
    if (matched) {
      name = matched.name
      if (matched.cccd) cccd = matched.cccd
      if (matched.address) address = matched.address
    }
  }

  const contractDescRaw = typeof parsed.contract_type_desc === "string" ? parsed.contract_type_desc : ""
  const contract_type_desc = standardizeContractDesc(contractDescRaw)

  return {
    name,
    cccd,
    address,
    contract_type_desc,
    isCompany,
    companyName,
    companyTaxCode,
    companyAddress,
    buyerPersonName,
    candidateParties,
  }
}

/** Extract full plain text from an image on-demand for copy/apply workflows. */
export async function extractFullTextFromImage(opts: {
  apiKey: string
  base64: string
  mimeType: string
  signal?: AbortSignal
}): Promise<string> {
  const { base64, mimeType } = normalizeImagePayload(opts.base64, opts.mimeType)
  const { text } = await callWithFailover({
    apiKey: opts.apiKey,
    signal: opts.signal,
    body: {
      contents: [
        {
          parts: [
            { inlineData: { mimeType, data: base64 } },
            {
              text: "Hãy đọc và sao chép chính xác toàn bộ chữ, con số, thông tin trong hình ảnh này theo đúng bố cục xuống dòng gốc. Không giải thích, không thêm ghi chú, chỉ trả về nội dung văn bản đã nhận diện.",
            },
          ],
        },
      ],
    },
  })

  let cleaned = text.trim()
  if (cleaned.startsWith("```") && cleaned.endsWith("```")) {
    cleaned = cleaned.replace(/^```[a-zA-Z]*\n?/, "").replace(/\n?```$/, "").trim()
  }
  return cleaned
}
