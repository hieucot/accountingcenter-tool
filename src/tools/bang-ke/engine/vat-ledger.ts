import { formatPeriodOfDate, isDateInPeriod, periodLabel, previousPeriodLabel } from "./period"
import type {
  Adjustment,
  Cell,
  DetailRow,
  DiningCandidate,
  Direction,
  Finding,
  LedgerFile,
  Period,
  PeriodOverride,
  ReconRow,
  VatResult,
} from "./types"
import { fmtDateVN, isValidDate, norm, parseSoHD, roundArrayToTarget, roundHalfUp, str, toUTCDate } from "./utils"

const SELLER_DINING_KEYWORDS: Array<{ label: string; pattern: RegExp }> = [
  { label: "nhà hàng", pattern: /nhà hàng|nha hang|restaurant|bistro/i },
  { label: "quán ăn", pattern: /quán ăn|quan an|quán nhậu|quan nhau|ăn uống|an uong/i },
  { label: "ẩm thực", pattern: /ẩm thực|am thuc/i },
  { label: "cà phê", pattern: /cà phê|ca phe|coffee|(?:^|[\s,.;:(\/-])cafe(?:$|[\s,.;:)\/-])/i },
  { label: "trà sữa", pattern: /trà sữa|tra sua|trà chanh|tra chanh/i },
  { label: "buffet/lẩu/nướng", pattern: /buffet|lẩu|nướng|bbq|sushi|pizza|dimsum|hải sản|hai san/i },
  { label: "bánh/bakery", pattern: /tiệm bánh|tiem banh|bánh ngọt|banh ngot|bakery/i },
  { label: "karaoke/bar", pattern: /karaoke|lounge|(?:^|[\s,.;:(\/-])(?:bar|pub)(?:$|[\s,.;:)\/-])/i },
  { label: "tiệc/catering", pattern: /tiệc cưới|tiec cuoi|catering|dịch vụ ăn|dich vu an/i },
  { label: "khách sạn/resort", pattern: /khách sạn|khach san|hotel|resort/i },
]

const ITEM_DINING_KEYWORDS: Array<{ label: string; pattern: RegExp }> = [
  { label: "tiếp khách", pattern: /tiếp khách|tiep khach/i },
  { label: "ăn uống", pattern: /ăn uống|an uong|đồ ăn|thức ăn|đồ uống|thức uống|suất ăn|phần ăn|bữa ăn|tiệc/i },
  { label: "cà phê/trà", pattern: /cà phê|ca phe|coffee|(?:^|[\s,.;:(\/-])cafe(?:$|[\s,.;:)\/-])|trà sữa|nước ép|sinh tố|nước ngọt|nước suối/i },
  { label: "bia/rượu", pattern: /(?:^|[\s,.;:(\/-])bia(?:$|[\s,.;:)\/-])|rượu|cocktail|heineken|tiger|strongbow|saigon special|coca|pepsi|7up|sprite/i },
  { label: "món ăn", pattern: /lẩu|nướng|phở|bún|hủ tiếu|cơm |gỏi |salad|tráng miệng|hải sản|pizza|sushi|bánh mì|bánh kem|súp |canh /i },
]

/** Nhận diện từ khóa ăn uống / tiếp khách trên cả Tên người bán và Tên hàng hóa/dịch vụ. */
export function detectDiningKeywords(tenDoiTac: string, itemNames: string[]): string[] {
  const matched = new Set<string>()
  const sellerText = (tenDoiTac || "").trim()
  if (sellerText) {
    for (const kw of SELLER_DINING_KEYWORDS) {
      if (kw.pattern.test(sellerText)) matched.add(kw.label)
    }
  }
  const joinedItems = itemNames.filter(Boolean).join(" | ")
  if (joinedItems) {
    for (const kw of ITEM_DINING_KEYWORDS) {
      if (kw.pattern.test(joinedItems)) matched.add(kw.label)
    }
  }
  return Array.from(matched)
}

export function parseTaxRate(v: Cell | undefined): { label: string | number; rate: number } {
  if (v === null || v === undefined || String(v).trim() === "") return { label: "KCT", rate: 0 }
  if (typeof v === "number") {
    if (v > 0 && v < 1) return { label: v, rate: v }
    return { label: v / 100, rate: v / 100 }
  }
  const s = String(v).trim()
  if (s.toUpperCase() === "KCT" || s.toUpperCase() === "KKKNT") return { label: s.toUpperCase(), rate: 0 }
  const m = s.match(/(\d+(?:\.\d+)?)\s*%/)
  if (m) {
    const r = Number(m[1]) / 100
    return { label: r, rate: r }
  }
  return { label: s, rate: 0 }
}

interface InvRef {
  invKey: string
  kyHieu: string
  soHD: string | number
  ngay: Date | string
  tenDoiTac: string
  mstDoiTac: string
  trangThai: string
  ngayLQ: Date | string | null
  kyHieuLQ: string
  soHDLQ: string
  thongTinLQ: string
  hdTienHang: number | null
  hdTienThue: number | null
  hdThanhToan: number | null
  rows: { rawIdx: number; r: Cell[] }[]
}

function extractRelatedRef(inv: InvRef) {
  let relDate: Date | null = isValidDate(inv.ngayLQ) ? inv.ngayLQ : null
  const relKyHieu = inv.kyHieuLQ || ""
  let relSoHD = inv.soHDLQ ? String(inv.soHDLQ).trim() : ""
  if (inv.thongTinLQ) {
    if (!relDate) {
      const dm = inv.thongTinLQ.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/)
      if (dm) relDate = new Date(Date.UTC(Number(dm[3]), Number(dm[2]) - 1, Number(dm[1])))
    }
    if (!relSoHD) {
      const sm = inv.thongTinLQ.match(/(?:số|hđ|hóa đơn)\s*[:#]?\s*(\d{1,8})/i)
      if (sm) relSoHD = sm[1]
    }
  }
  if (relSoHD) {
    const parsed = parseSoHD(relSoHD)
    relSoHD = parsed === "" ? "" : String(parsed)
  }
  return { relDate, relKyHieu, relSoHD }
}

export interface VatOptions {
  isCompany: boolean
  direction: Direction
  period?: Period
  overrides?: Record<string, PeriodOverride>
  diningOverrides?: Record<string, boolean>
}

interface Item {
  rawIdx: number
  r: Cell[]
  tenHang: string
  dvt: string
  sl: number
  donGia: number
  tt: number
  tsLabel: string | number
  tsRate: number
  hasRateCell: boolean
  tax: number
  notes: string[]
  tinhChatDong: string
}

export function processVatLedger(file: LedgerFile, opts: VatOptions): VatResult {
  const { isCompany, direction } = opts
  const overrides = opts.overrides ?? {}
  const diningOverrides = opts.diningOverrides ?? {}
  const period = isCompany ? opts.period : undefined
  if (isCompany && !period) throw new Error("Chế độ Công ty cần chọn kỳ kê khai")
  const { rawRows, headerRowIdx, mapping: m } = file
  const val = (r: Cell[], k: string): Cell | undefined => {
    const idx = m[k] ?? -1
    return idx >= 0 && r[idx] !== null && r[idx] !== undefined ? r[idx] : null
  }

  const sellerIdOf = (mstDoiTac: string, tenDoiTac: string) => {
    const mstNorm = mstDoiTac.replace(/\s+/g, "").toUpperCase()
    return mstNorm || norm(tenDoiTac)
  }
  const buildInvKey = (kyHieu: string, soHDNorm: string | number, mstDoiTac: string, tenDoiTac: string) => {
    if (direction === "purchase") {
      const sid = sellerIdOf(mstDoiTac, tenDoiTac)
      if (sid) return `${sid}||${kyHieu}||${soHDNorm}`
    }
    return `${kyHieu}||${soHDNorm}`
  }

  const processedRawRows = rawRows.slice(headerRowIdx + 1).map((r) => (r ? [...r] : []))
  const invoices = new Map<string, InvRef>()
  const byNoLookup = new Map<string, InvRef[]>()
  let lastPurchase: { kyHieu: string; soHD: string | number; mst: string; ten: string } | null = null

  processedRawRows.forEach((r, idx) => {
    if (!r) return
    const kyHieu = str(val(r, "kyHieu"))
    const soHD = val(r, "soHD")
    if (!kyHieu && !str(soHD)) return
    const soHDNorm = parseSoHD(soHD)
    if ((m.soHD ?? -1) >= 0 && typeof soHDNorm === "number") r[m.soHD] = soHDNorm
    let tenDoiTac = str(val(r, "tenDoiTac"))
    let mstDoiTac = str(val(r, "mstDoiTac"))
    if (direction === "purchase") {
      if (!mstDoiTac && !tenDoiTac && lastPurchase && lastPurchase.kyHieu === kyHieu && lastPurchase.soHD === soHDNorm) {
        mstDoiTac = lastPurchase.mst
        tenDoiTac = lastPurchase.ten
      } else if (mstDoiTac || tenDoiTac) {
        lastPurchase = { kyHieu, soHD: soHDNorm, mst: mstDoiTac, ten: tenDoiTac }
      }
    }
    const invKey = buildInvKey(kyHieu, soHDNorm, mstDoiTac, tenDoiTac)
    if (!invoices.has(invKey)) {
      const ngayLQRaw = val(r, "ngayLQ")
      const inv: InvRef = {
        invKey, kyHieu, soHD: soHDNorm, ngay: toUTCDate(val(r, "ngay")),
        tenDoiTac, mstDoiTac,
        trangThai: str(val(r, "trangThai")),
        ngayLQ: ngayLQRaw ? toUTCDate(ngayLQRaw) : null,
        kyHieuLQ: str(val(r, "kyHieuLQ")), soHDLQ: str(val(r, "soHDLQ")), thongTinLQ: str(val(r, "thongTinLQ")),
        hdTienHang: null, hdTienThue: null, hdThanhToan: null, rows: [],
      }
      invoices.set(invKey, inv)
      const soStr = soHDNorm === "" ? "" : String(soHDNorm)
      if (soStr) {
        if (!byNoLookup.has(soStr)) byNoLookup.set(soStr, [])
        byNoLookup.get(soStr)!.push(inv)
      }
    }
    const inv = invoices.get(invKey)!
    if (!inv.tenDoiTac && tenDoiTac) inv.tenDoiTac = tenDoiTac
    if (!inv.mstDoiTac && mstDoiTac) inv.mstDoiTac = mstDoiTac
    if (!inv.trangThai && val(r, "trangThai")) inv.trangThai = str(val(r, "trangThai"))
    if (!inv.thongTinLQ && val(r, "thongTinLQ")) inv.thongTinLQ = str(val(r, "thongTinLQ"))
    const hTH = val(r, "hdTienHang"), hTT = val(r, "hdTienThue"), hPay = val(r, "hdThanhToan")
    if (inv.hdTienHang === null && hTH !== null && hTH !== "") inv.hdTienHang = Number(hTH)
    if (inv.hdTienThue === null && hTT !== null && hTT !== "") inv.hdTienThue = Number(hTT)
    if (inv.hdThanhToan === null && hPay !== null && hPay !== "") inv.hdThanhToan = Number(hPay)
    inv.rows.push({ rawIdx: idx, r })
  })

  const findInvoice = (ref: ReturnType<typeof extractRelatedRef>, self: InvRef) => {
    let target: InvRef | null = null
    const selfSeller = direction === "purchase" ? sellerIdOf(self.mstDoiTac, self.tenDoiTac) : ""
    if (ref.relKyHieu && ref.relSoHD) {
      target = invoices.get(buildInvKey(ref.relKyHieu, ref.relSoHD, self.mstDoiTac, self.tenDoiTac)) ?? null
    }
    if (!target && ref.relSoHD && byNoLookup.has(ref.relSoHD)) {
      const cands = byNoLookup.get(ref.relSoHD)!.filter((x) => {
        if (x.invKey === self.invKey) return false
        if (direction === "purchase" && selfSeller) {
          return sellerIdOf(x.mstDoiTac, x.tenDoiTac) === selfSeller
        }
        return true
      })
      if (cands.length === 1) target = cands[0]
    }
    return target
  }

  // HĐ thay thế trong file trỏ tới HĐ bị thay thế -> biết ngày thay thế
  const reverseRelDate = new Map<string, Date>()
  if (isCompany) {
    for (const inv of invoices.values()) {
      const tt = inv.trangThai.toLowerCase()
      if (tt.includes("thay thế") && !tt.includes("bị thay thế")) {
        const target = findInvoice(extractRelatedRef(inv), inv)
        if (target && isValidDate(inv.ngay)) reverseRelDate.set(target.invKey, inv.ngay)
      }
    }
  }

  function resolvePeriodRelation(inv: InvRef, isReplaced: boolean) {
    if (!isCompany || !period) return { relation: "same" as const, targetPeriodLabel: "", source: "HKD" }
    const ov = overrides[inv.invKey]
    if (ov) return { relation: ov.relation, targetPeriodLabel: ov.targetPeriodLabel || "", source: "Người dùng chọn" }
    const ref = extractRelatedRef(inv)
    let relDate = ref.relDate
    let source = relDate ? "Từ cột/thông tin HĐ liên quan" : ""
    if (!relDate && ref.relSoHD) {
      const target = findInvoice(ref, inv)
      if (target && isValidDate(target.ngay)) {
        relDate = target.ngay
        source = "Tra cứu chéo trong file"
      }
    }
    if (!relDate && isReplaced && reverseRelDate.has(inv.invKey)) {
      relDate = reverseRelDate.get(inv.invKey)!
      source = "Tra cứu từ HĐ thay thế trong file"
    }
    if (relDate) {
      const inCur = isDateInPeriod(relDate, period)
      return {
        relation: (inCur ? "same" : "diff") as "same" | "diff",
        targetPeriodLabel: formatPeriodOfDate(relDate, period.type),
        source: `${source} (${fmtDateVN(relDate)})`,
      }
    }
    return { relation: "unknown" as const, targetPeriodLabel: "", source: "Chưa có thông tin ngày HĐ liên quan" }
  }

  const detailRows: DetailRow[] = []
  const origPeriodRows: DetailRow[] = []
  const reconRows: ReconRow[] = []
  const findings: Finding[] = []
  const adjustments: Adjustment[] = []
  const diningCandidates: DiningCandidate[] = []
  const sums = { rawTH: 0, rawTax: 0, outTH: 0, outTax: 0, origTH: 0, origTax: 0, hdTH: 0, hdTax: 0, hdPay: 0 }
  const counts = { replaced: 0, replacing: 0, outOfPeriod: 0, unknownRel: 0, mismatch: 0 }

  const addRaw = (inv: InvRef) => {
    for (const { r } of inv.rows) {
      const rawTT = val(r, "tienHang")
      if (rawTT !== null && rawTT !== "") {
        sums.rawTH += Number(rawTT) || 0
        sums.rawTax += Number(val(r, "tienThue")) || 0
      }
    }
  }
  const adj = (inv: InvRef, type: string, amount: number, note: string) =>
    adjustments.push({ invKey: inv.invKey, kyHieu: inv.kyHieu, soHD: inv.soHD ?? "", type, amount, note })

  for (const inv of invoices.values()) {
    const ttNorm = inv.trangThai.toLowerCase()
    const isReplaced = ttNorm.includes("bị thay thế")
    const isReplacing = !isReplaced && ttNorm.includes("thay thế")
    const isCancelled = ttNorm.includes("hủy") || ttNorm.includes("xóa bỏ")

    let relInfo: { relation: "same" | "diff" | "unknown"; targetPeriodLabel: string; source: string } = {
      relation: "same", targetPeriodLabel: "", source: "",
    }
    if (isCompany && (isReplaced || isReplacing)) {
      relInfo = resolvePeriodRelation(inv, isReplaced)
      if (relInfo.relation === "unknown") counts.unknownRel++
      findings.push({
        id: `rp:${direction}:${inv.invKey}`, kind: "replace-period",
        severity: relInfo.relation === "unknown" ? "warn" : "info",
        needsDecision: relInfo.relation === "unknown", direction, invKey: inv.invKey,
        kyHieu: inv.kyHieu, soHD: inv.soHD ?? "", ngay: isValidDate(inv.ngay) ? inv.ngay : null,
        title: isReplaced ? "HĐ bị thay thế" : "HĐ thay thế",
        detail: relInfo.source,
        relation: relInfo.relation, targetPeriodLabel: relInfo.targetPeriodLabel,
      })
    }

    // 1. Bị thay thế cùng kỳ / chưa rõ -> 0đ
    if (isReplaced && (!isCompany || relInfo.relation !== "diff")) {
      counts.replaced++
      addRaw(inv)
      const note = isCompany
        ? relInfo.relation === "same" ? "Hóa đơn đã bị thay thế (cùng kỳ)" : "Hóa đơn đã bị thay thế (chưa rõ kỳ)"
        : "Hóa đơn đã bị thay thế"
      detailRows.push({
        invKey: inv.invKey, kyHieu: inv.kyHieu, soHD: inv.soHD ?? "", ngay: inv.ngay, tenKH: inv.tenDoiTac, mst: inv.mstDoiTac,
        tenHang: "", dvt: "", sl: 0, donGia: 0, tt: 0, tsLabel: "", tax: 0, ghiChu: note,
      })
      reconRows.push({
        invKey: inv.invKey, kyHieu: inv.kyHieu, soHD: inv.soHD ?? "", ngay: inv.ngay, tenDoiTac: inv.tenDoiTac, trangThai: note,
        outTH: 0, hdTH: 0, diffTH: 0, outTax: 0, hdTax: 0, diffTax: 0, outPay: 0, hdPay: 0, diffPay: 0,
      })
      continue
    }

    // 2. Hủy / xóa bỏ -> 0đ
    if (isCancelled) {
      addRaw(inv)
      detailRows.push({
        invKey: inv.invKey, kyHieu: inv.kyHieu, soHD: inv.soHD ?? "", ngay: inv.ngay, tenKH: inv.tenDoiTac, mst: inv.mstDoiTac,
        tenHang: "", dvt: "", sl: 0, donGia: 0, tt: 0, tsLabel: "", tax: 0, ghiChu: "Hóa đơn đã bị hủy",
      })
      reconRows.push({
        invKey: inv.invKey, kyHieu: inv.kyHieu, soHD: inv.soHD ?? "", ngay: inv.ngay, tenDoiTac: inv.tenDoiTac, trangThai: "Hóa đơn đã bị hủy",
        outTH: 0, hdTH: 0, diffTH: 0, outTax: 0, hdTax: 0, diffTax: 0, outPay: 0, hdPay: 0, diffPay: 0,
      })
      continue
    }

    // 3. Giữ số liệu
    const notesInv: string[] = []
    let statusLabel = "Hóa đơn gốc"
    let toOrigSheet = false

    if (isReplaced && isCompany && relInfo.relation === "diff") {
      counts.replaced++
      const lbl = `Bị thay thế bởi HĐ kỳ sau${relInfo.targetPeriodLabel ? ` (${relInfo.targetPeriodLabel})` : ""}`
      notesInv.push(lbl)
      statusLabel = lbl
    } else if (isReplacing) {
      counts.replacing++
      if (isCompany && relInfo.relation === "diff") {
        counts.outOfPeriod++
        toOrigSheet = true
        notesInv.push(`HĐ thay thế khác kỳ (gốc: ${relInfo.targetPeriodLabel || "Kỳ trước"})`)
        statusLabel = `Thay thế khác kỳ -> ${relInfo.targetPeriodLabel || "Kỳ trước"}`
      } else {
        notesInv.push(isCompany && relInfo.relation === "same" ? "Hóa đơn thay thế (cùng kỳ)" : "Hóa đơn thay thế")
        statusLabel = "Hóa đơn thay thế"
      }
    } else if (ttNorm.includes("bị điều chỉnh")) {
      notesInv.push("Hóa đơn bị điều chỉnh")
      statusLabel = "Hóa đơn bị điều chỉnh"
    } else if (ttNorm.includes("điều chỉnh")) {
      notesInv.push("Hóa đơn điều chỉnh")
      statusLabel = "Hóa đơn điều chỉnh"
    }

    const items: Item[] = []
    for (const { rawIdx, r } of inv.rows) {
      const rawTT = val(r, "tienHang"), rawTax = val(r, "tienThue")
      const tenHang = str(val(r, "tenHang")), dvt = str(val(r, "dvt"))
      const rawSL = val(r, "sl"), rawDG = val(r, "donGia")
      const hasLine =
        tenHang !== "" || (rawTT !== null && rawTT !== "") || (rawTax !== null && rawTax !== "") ||
        (rawSL !== null && rawSL !== "") || (rawDG !== null && rawDG !== "") || inv.rows.length === 1
      if (!hasLine) continue
      const tt = Number(rawTT) || 0
      const tax = Number(rawTax) || 0
      sums.rawTH += tt
      sums.rawTax += tax
      const rateCell = val(r, "thueSuat")
      const tsObj = parseTaxRate(rateCell)
      const ckLine = Number(val(r, "ck")) || 0
      const itemNotes = [...notesInv]
      if (ckLine > 0) itemNotes.push("CK dòng")
      items.push({
        rawIdx, r, tenHang, dvt, sl: Number(rawSL) || 0, donGia: Number(rawDG) || 0, tt,
        tsLabel: tsObj.label, tsRate: tsObj.rate, hasRateCell: rateCell !== null && rateCell !== "",
        tax: roundHalfUp(tax), notes: itemNotes, tinhChatDong: str(val(r, "tinhChatDong")),
      })
    }

    const isNoteRow = (it: Item) => {
      const tc = it.tinhChatDong.toLowerCase()
      return tc.includes("ghi chú") || tc.includes("diễn giải")
    }
    const isStrictCK = (it: Item) => {
      if (isNoteRow(it)) return false
      const tc = it.tinhChatDong.toUpperCase()
      const up = it.tenHang.toUpperCase()
      return tc.includes("CHIẾT KHẤU") || up.includes("CHIẾT KHẤU") || up.includes("CKTM")
    }
    const isExtendedPurchaseDeduction = (it: Item) => {
      if (!(isCompany && direction === "purchase") || isNoteRow(it) || isStrictCK(it)) return false
      const text = `${it.tinhChatDong} ${it.tenHang}`.trim()
      if (!text) return false
      // Loại trừ các cụm chỉ dịch vụ thu phí (doanh thu/chi phí dương)
      if (/dịch vụ thu hồi|dich vu thu hoi|phí thu hồi|phi thu hoi|phí trả hàng|phi tra hang/i.test(text)) return false
      return (
        /chiet khau|giảm giá|giam gia|thu hồi|thu hoi|trả hàng|tra hang|hàng trả lại|hang tra lai|trả lại|tra lai|hoàn trả|hoan tra/i.test(text) ||
        /(?:^|[\s,.;:(\/-])ck(?:$|[\s,.;:)\/%-])/i.test(text)
      )
    }
    const isCK = (it: Item) => isStrictCK(it) || isExtendedPurchaseDeduction(it)

    // 1. CKTM / Chiết khấu rõ ràng -> luôn đổi dấu âm (kể cả HĐ CKTM độc lập), giữ nguyên dòng ghi chú
    for (const it of items) {
      if (isStrictCK(it) && (it.tt > 0 || it.tax > 0)) {
        const oldTT = it.tt
        const oldTax = it.tax
        if (it.tt > 0) it.tt = -it.tt
        if (it.tax > 0) it.tax = -it.tax
        adj(inv, "Đổi dấu CKTM", it.tt - oldTT, `${it.tenHang}: tiền hàng ${oldTT} → ${it.tt}${oldTax !== it.tax ? `, thuế ${oldTax} → ${it.tax}` : ""}`)
        it.notes.push("CKTM (đã đổi dấu âm)")
        if ((m.tienHang ?? -1) >= 0) it.r[m.tienHang] = it.tt
        if ((m.tienThue ?? -1) >= 0) it.r[m.tienThue] = it.tax
      }
    }

    // 2. Mua vào Công ty: mở rộng CK / Thu hồi / Trả hàng / Giảm giá / Hoàn trả
    // Nếu file có hdTienHang/hdTienThue, chỉ đổi dấu âm khi giúp tổng các dòng tiến gần (hoặc khớp) header hóa đơn
    const extCandidates = items.filter((it) => isExtendedPurchaseDeduction(it) && (it.tt > 0 || it.tax > 0))
    if (extCandidates.length > 0) {
      const shouldFlipExt = (() => {
        if (inv.hdTienHang === null && inv.hdTienThue === null) return true
        let improved = false
        if (inv.hdTienHang !== null) {
          const sumAsIs = items.reduce((s, it) => s + it.tt, 0)
          const sumFlipped = items.reduce((s, it) => s + (isExtendedPurchaseDeduction(it) && it.tt > 0 ? -it.tt : it.tt), 0)
          if (Math.abs(sumFlipped - inv.hdTienHang) < Math.abs(sumAsIs - inv.hdTienHang)) {
            improved = true
          } else if (sumFlipped !== sumAsIs) {
            return false
          }
        }
        if (!improved && inv.hdTienThue !== null) {
          const taxAsIs = items.reduce((s, it) => s + it.tax, 0)
          const taxFlipped = items.reduce((s, it) => s + (isExtendedPurchaseDeduction(it) && it.tax > 0 ? -it.tax : it.tax), 0)
          if (Math.abs(taxFlipped - inv.hdTienThue) < Math.abs(taxAsIs - inv.hdTienThue)) {
            improved = true
          }
        }
        return improved
      })()
      if (shouldFlipExt) {
        for (const it of extCandidates) {
          const oldTT = it.tt
          const oldTax = it.tax
          if (it.tt > 0) it.tt = -it.tt
          if (it.tax > 0) it.tax = -it.tax
          adj(inv, "Đổi dấu khoản giảm trừ", it.tt - oldTT, `${it.tenHang}: tiền hàng ${oldTT} → ${it.tt}${oldTax !== it.tax ? `, thuế ${oldTax} → ${it.tax}` : ""}`)
          it.notes.push("Giảm trừ / CK (đã đổi dấu âm)")
          if ((m.tienHang ?? -1) >= 0) it.r[m.tienHang] = it.tt
          if ((m.tienThue ?? -1) >= 0) it.r[m.tienThue] = it.tax
        }
      }
    }

    // Xác định Tổng tiền hàng mục tiêu (kể cả phí khác <DSLPhi> như OtherCharges) trên số gốc TRƯỚC khi làm tròn,
    // sau đó làm tròn toàn bộ cột Thành tiền thành số nguyên (không còn số lẻ thập phân) và giữ khớp tổng so sánh.
    let effectiveHdTH = inv.hdTienHang
    const rawAfterCkTH = items.reduce((s, it) => s + it.tt, 0)
    if (inv.hdTienHang !== null) {
      if (inv.hdThanhToan !== null) {
        const hdTaxRef = inv.hdTienThue ?? items.reduce((s, it) => s + it.tax, 0)
        const otherFeeDiff = roundHalfUp(inv.hdThanhToan - (inv.hdTienHang + hdTaxRef))
        if (otherFeeDiff !== 0) {
          const withFees = inv.hdTienHang + otherFeeDiff
          if (Math.abs(withFees - rawAfterCkTH) < Math.abs(inv.hdTienHang - rawAfterCkTH)) {
            effectiveHdTH = withFees
          }
        }
      }
      const targetTHRaw = effectiveHdTH ?? inv.hdTienHang
      const targetTHInt = roundHalfUp(targetTHRaw)
      const matchedBeforeRound = Math.abs(rawAfterCkTH - targetTHRaw) < 0.5 || roundHalfUp(rawAfterCkTH) === targetTHInt

      if (matchedBeforeRound) {
        const { rounded, deltas } = roundArrayToTarget(
          items.map((it) => it.tt),
          targetTHInt,
          items.map((it) => !isNoteRow(it)),
        )
        items.forEach((it, k) => {
          const origTT = it.tt
          it.tt = rounded[k]
          if ((m.tienHang ?? -1) >= 0 && it.tt !== origTT) it.r[m.tienHang] = it.tt
          if (deltas[k] !== 0) {
            it.notes.push(`Bù làm tròn tiền hàng (${deltas[k] > 0 ? "+" : ""}${deltas[k]}đ)`)
            adj(inv, "Bù làm tròn tiền hàng", deltas[k], `${it.tenHang || "Dòng " + (k + 1)}: ${deltas[k] > 0 ? "+" : ""}${deltas[k]}đ`)
          }
        })
      } else {
        for (const it of items) {
          const origTT = it.tt
          it.tt = roundHalfUp(origTT)
          if ((m.tienHang ?? -1) >= 0 && it.tt !== origTT) it.r[m.tienHang] = it.tt
        }
        const afterRoundTH = items.reduce((s, it) => s + it.tt, 0)
        const remTH = targetTHInt - afterRoundTH
        const adjustIdxTH = items.reduce(
          (best, it, k) => (!isNoteRow(it) && (best < 0 || Math.abs(it.tt) > Math.abs(items[best].tt)) ? k : best),
          -1,
        )
        if (remTH !== 0 && Math.abs(remTH) <= 50000 && adjustIdxTH >= 0) {
          const maxIdx = adjustIdxTH
          const oldTT = items[maxIdx].tt
          items[maxIdx].tt += remTH
          items[maxIdx].notes.push(`Bù làm tròn tiền hàng (${remTH > 0 ? "+" : ""}${remTH}đ)`)
          adj(inv, "Bù làm tròn tiền hàng", remTH, `${items[maxIdx].tenHang || "Dòng " + (maxIdx + 1)}: ${remTH > 0 ? "+" : ""}${remTH}đ`)
          if ((m.tienHang ?? -1) >= 0) items[maxIdx].r[m.tienHang] = items[maxIdx].tt
          if (Math.abs(remTH) > 5) {
            findings.push({
              id: `ra:${direction}:${inv.invKey}`, kind: "round-adjust", severity: "warn", needsDecision: false,
              direction, invKey: inv.invKey, kyHieu: inv.kyHieu, soHD: inv.soHD ?? "", ngay: isValidDate(inv.ngay) ? inv.ngay : null,
              title: `Tự bù tiền hàng (${remTH > 0 ? "+" : ""}${remTH.toLocaleString()}đ) để khớp tổng chưa thuế`,
              detail: `${items[maxIdx].tenHang || "Dòng " + (maxIdx + 1)}: ${oldTT.toLocaleString()} → ${items[maxIdx].tt.toLocaleString()} (tổng chưa thuế ${targetTHInt.toLocaleString()}đ)`,
            })
          }
        }
      }
    } else {
      const targetTHInt = roundHalfUp(rawAfterCkTH)
      const { rounded, deltas } = roundArrayToTarget(
        items.map((it) => it.tt),
        targetTHInt,
        items.map((it) => !isNoteRow(it)),
      )
      items.forEach((it, k) => {
        const origTT = it.tt
        it.tt = rounded[k]
        if ((m.tienHang ?? -1) >= 0 && it.tt !== origTT) it.r[m.tienHang] = it.tt
        if (deltas[k] !== 0) {
          it.notes.push(`Bù làm tròn tiền hàng (${deltas[k] > 0 ? "+" : ""}${deltas[k]}đ)`)
          adj(inv, "Bù làm tròn tiền hàng", deltas[k], `${it.tenHang || "Dòng " + (k + 1)}: ${deltas[k] > 0 ? "+" : ""}${deltas[k]}đ`)
        }
      })
    }

    // Thuế CKTM thiếu + bù làm tròn ±5đ (bỏ qua dòng ghi chú)
    if (inv.hdTienThue !== null) {
      const targetTaxInt = roundHalfUp(inv.hdTienThue)
      let curSumTax = items.reduce((s, it) => s + it.tax, 0)
      const taxDiff = curSumTax - targetTaxInt
      if (taxDiff > 1) {
        for (const it of items) {
          if (isCK(it) && it.tt < 0 && it.tax === 0) {
            const implied = Math.round((taxDiff / Math.abs(it.tt)) * 100) / 100
            if (implied > 0 && implied <= 0.15) {
              it.tsRate = implied
              it.tsLabel = implied
              it.tax = -roundHalfUp(Math.abs(it.tt) * implied)
              it.notes.push(`Gán thuế CKTM ${(implied * 100).toFixed(0)}%`)
              adj(inv, "Gán thuế CKTM", it.tax, `${it.tenHang}: thuế suất ${(implied * 100).toFixed(0)}% → ${it.tax}`)
              if ((m.thueSuat ?? -1) >= 0) it.r[m.thueSuat] = `${(implied * 100).toFixed(0)}%`
              if ((m.tienThue ?? -1) >= 0) it.r[m.tienThue] = it.tax
            }
          }
        }
      }
      curSumTax = items.reduce((s, it) => s + it.tax, 0)
      const remTax = targetTaxInt - curSumTax
      const adjustIdxTax = items.reduce(
        (best, it, k) => (!isNoteRow(it) && (best < 0 || Math.abs(it.tax) > Math.abs(items[best].tax)) ? k : best),
        -1,
      )
      if (remTax !== 0 && Math.abs(remTax) <= 5 && adjustIdxTax >= 0) {
        const maxIdx = adjustIdxTax
        items[maxIdx].tax += remTax
        items[maxIdx].notes.push(`Bù làm tròn thuế (${remTax > 0 ? "+" : ""}${remTax}đ)`)
        adj(inv, "Bù làm tròn thuế", remTax, `${items[maxIdx].tenHang || "Dòng " + (maxIdx + 1)}: ${remTax > 0 ? "+" : ""}${remTax}đ`)
        if ((m.tienThue ?? -1) >= 0) items[maxIdx].r[m.tienThue] = items[maxIdx].tax
      }
    }

    // Kiểm tra dòng ghi chú có phát sinh tiền/thuế bất thường + thuế suất × tiền hàng ≈ tiền thuế (chỉ cảnh báo, không tự sửa)
    for (const it of items) {
      if (isNoteRow(it)) {
        if (it.tt !== 0 || it.tax !== 0) {
          findings.push({
            id: `note-amt:${direction}:${inv.invKey}:${it.rawIdx}`, kind: "tax-rate", severity: "warn", needsDecision: false,
            direction, invKey: inv.invKey, kyHieu: inv.kyHieu, soHD: inv.soHD ?? "", ngay: isValidDate(inv.ngay) ? inv.ngay : null,
            title: "Dòng ghi chú có phát sinh tiền/thuế bất thường (đã giữ nguyên)",
            detail: `${it.tenHang || "(dòng ghi chú)"}: thành tiền ${it.tt.toLocaleString()}, tiền thuế ${it.tax.toLocaleString()} — vui lòng kiểm tra PDF hóa đơn gốc`,
          })
        }
        continue
      }
      if (!it.hasRateCell || isCK(it) || it.tt === 0) continue
      const expected = roundHalfUp(it.tt * it.tsRate)
      if (Math.abs(it.tax - expected) > 1) {
        findings.push({
          id: `tr:${direction}:${inv.invKey}:${it.rawIdx}`, kind: "tax-rate", severity: "warn", needsDecision: false,
          direction, invKey: inv.invKey, kyHieu: inv.kyHieu, soHD: inv.soHD ?? "", ngay: isValidDate(inv.ngay) ? inv.ngay : null,
          title: "Thuế ≠ thuế suất × tiền hàng",
          detail: `${it.tenHang || "(dòng)"}: tiền hàng ${it.tt.toLocaleString()} × ${typeof it.tsLabel === "number" ? it.tsLabel * 100 + "%" : it.tsLabel} = ${expected.toLocaleString()}, file ghi ${it.tax.toLocaleString()}`,
        })
      }
    }

    let invOutTH = 0, invOutTax = 0
    let mergeAsDining = false
    if (direction === "purchase" && items.length > 0) {
      const matchedKeywords = detectDiningKeywords(inv.tenDoiTac, items.map((it) => it.tenHang))
      const suggested = matchedKeywords.length > 0
      const candTH = items.reduce((s, it) => s + it.tt, 0)
      const candTax = items.reduce((s, it) => s + it.tax, 0)
      diningCandidates.push({
        invKey: inv.invKey,
        kyHieu: inv.kyHieu,
        soHD: inv.soHD ?? "",
        ngay: inv.ngay,
        tenDoiTac: inv.tenDoiTac,
        mstDoiTac: inv.mstDoiTac,
        lineCount: items.length,
        totalTH: candTH,
        totalTax: candTax,
        sampleItems: items.map((it) => it.tenHang).filter(Boolean).slice(0, 4),
        matchedKeywords,
        suggested,
      })
      mergeAsDining = Object.prototype.hasOwnProperty.call(diningOverrides, inv.invKey)
        ? Boolean(diningOverrides[inv.invKey])
        : suggested
    }

    if (mergeAsDining) {
      // Gom theo từng mức thuế suất thành dòng "Tiếp khách" (để trống ĐVT, SL, Đơn giá, Ghi chú)
      const byRate = new Map<string, { tsLabel: string | number; tt: number; tax: number }>()
      for (const it of items) {
        const rk = typeof it.tsLabel === "number" ? `n:${it.tsLabel}` : `s:${norm(it.tsLabel)}`
        const grp = byRate.get(rk)
        if (grp) {
          grp.tt += it.tt
          grp.tax += it.tax
        } else {
          byRate.set(rk, { tsLabel: it.tsLabel, tt: it.tt, tax: it.tax })
        }
      }
      for (const grp of byRate.values()) {
        invOutTH += grp.tt
        invOutTax += grp.tax
        const row: DetailRow = {
          invKey: inv.invKey, kyHieu: inv.kyHieu, soHD: inv.soHD ?? "", ngay: inv.ngay, tenKH: inv.tenDoiTac, mst: inv.mstDoiTac,
          tenHang: "Tiếp khách", dvt: "", sl: "", donGia: "", tt: grp.tt, tsLabel: grp.tsLabel, tax: grp.tax,
          ghiChu: "",
          origPeriod: relInfo.targetPeriodLabel || "Kỳ trước",
        }
        if (toOrigSheet) origPeriodRows.push(row)
        else detailRows.push(row)
      }
      adj(inv, "Gom tiếp khách", invOutTH, `Gom ${items.length} dòng → ${byRate.size} dòng Tiếp khách`)
    } else {
      for (const it of items) {
        invOutTH += it.tt
        invOutTax += it.tax
        const row: DetailRow = {
          invKey: inv.invKey, kyHieu: inv.kyHieu, soHD: inv.soHD ?? "", ngay: inv.ngay, tenKH: inv.tenDoiTac, mst: inv.mstDoiTac,
          tenHang: it.tenHang, dvt: it.dvt, sl: it.sl, donGia: it.donGia, tt: it.tt, tsLabel: it.tsLabel, tax: it.tax,
          ghiChu: it.notes.join(" | "),
          origPeriod: relInfo.targetPeriodLabel || "Kỳ trước",
        }
        if (toOrigSheet) origPeriodRows.push(row)
        else detailRows.push(row)
      }
    }
    if (toOrigSheet && direction === "sales") {
      // Bán ra: hóa đơn thay thế khác kỳ vẫn ghi nhận số hóa đơn trên bảng kê kỳ hiện tại nhưng không kê số tiền (0đ) và ghi chú trạng thái
      detailRows.push({
        invKey: inv.invKey,
        kyHieu: inv.kyHieu,
        soHD: inv.soHD ?? "",
        ngay: inv.ngay,
        tenKH: inv.tenDoiTac,
        mst: inv.mstDoiTac,
        tenHang: "",
        dvt: "",
        sl: 0,
        donGia: 0,
        tt: 0,
        tsLabel: "",
        tax: 0,
        ghiChu: `Hóa đơn thay thế khác kỳ (kê khai kỳ gốc: ${relInfo.targetPeriodLabel || "Kỳ trước"}) — không kê số tiền kỳ này`,
        origPeriod: relInfo.targetPeriodLabel || "Kỳ trước",
      })
    }
    if (toOrigSheet) { sums.origTH += invOutTH; sums.origTax += invOutTax }
    else { sums.outTH += invOutTH; sums.outTax += invOutTax }

    const hTH = effectiveHdTH !== null ? roundHalfUp(effectiveHdTH) : invOutTH
    const hTax = inv.hdTienThue !== null ? roundHalfUp(inv.hdTienThue) : invOutTax
    const hPay = inv.hdThanhToan !== null ? roundHalfUp(inv.hdThanhToan) : hTH + hTax
    sums.hdTH += hTH; sums.hdTax += hTax; sums.hdPay += hPay

    const rec: ReconRow = {
      invKey: inv.invKey, kyHieu: inv.kyHieu, soHD: inv.soHD ?? "", ngay: inv.ngay, tenDoiTac: inv.tenDoiTac, trangThai: statusLabel,
      outTH: invOutTH, hdTH: hTH, diffTH: invOutTH - hTH,
      outTax: invOutTax, hdTax: hTax, diffTax: invOutTax - hTax,
      outPay: invOutTH + invOutTax, hdPay: hPay, diffPay: invOutTH + invOutTax - hPay,
    }
    reconRows.push(rec)
    if (rec.diffPay !== 0 || rec.diffTH !== 0 || rec.diffTax !== 0) {
      counts.mismatch++
      findings.push({
        id: `mm:${direction}:${inv.invKey}`, kind: "mismatch", severity: "error", needsDecision: false,
        direction, invKey: inv.invKey, kyHieu: inv.kyHieu, soHD: inv.soHD ?? "", ngay: isValidDate(inv.ngay) ? inv.ngay : null,
        title: "Lệch tiền so với header sau cân chỉnh",
        detail: `Lệch hàng ${rec.diffTH.toLocaleString()} | thuế ${rec.diffTax.toLocaleString()} | thanh toán ${rec.diffPay.toLocaleString()}`,
      })
    }
  }

  return {
    direction, isCompany, periodLabel: period ? periodLabel(period) : "HKD",
    detailRows, origPeriodRows, reconRows, processedRawRows, sums, counts, findings, adjustments,
    diningCandidates: direction === "purchase" ? diningCandidates : undefined,
  }
}

export { previousPeriodLabel }
