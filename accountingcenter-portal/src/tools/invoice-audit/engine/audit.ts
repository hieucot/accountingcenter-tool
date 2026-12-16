import { isDateInPeriod, periodLabel } from "@/tools/bang-ke/engine/period"
import type { Cell, Direction, LedgerFile, Period } from "@/tools/bang-ke/engine/types"
import { fmtDateVN, isValidDate, roundHalfUp, str, toUTCDate } from "@/tools/bang-ke/engine/utils"
import { processVatLedger } from "@/tools/bang-ke/engine/vat-ledger"
import { stripAccents } from "@/tools/tax-xml/engine/utils"
import type { AuditReport, PartnerAuditRow, RiskFinding } from "./types"

/** Kiểm tra định dạng MST Việt Nam (10 số hoặc 10-3 số chi nhánh, loại MST toàn số giống nhau). */
export function isValidVietnameseMst(mstRaw: string): boolean {
  const s = (mstRaw || "").trim()
  if (!s) return false
  if (!/^(?:\d{10}|\d{10}-\d{3}|\d{13})$/.test(s)) return false
  const digits = s.replace(/\D/g, "")
  if (/^(\d)\1+$/.test(digits.slice(0, 10))) return false
  return true
}

export function normalizeMst(mstRaw: string): string {
  const s = (mstRaw || "").trim().replace(/\s+/g, "")
  if (/^\d{13}$/.test(s)) return `${s.slice(0, 10)}-${s.slice(10)}`
  return s
}

/** Chuẩn hóa tên đối tác để phát hiện trùng MST khác tên (bỏ dấu, viết hoa, dấu câu, khoảng trắng). */
export function normalizePartnerName(name: string): string {
  return stripAccents(name || "")
    .toUpperCase()
    .replace(/\bCTY\b/g, "CONG TY")
    .replace(/\bCP\b/g, "CO PHAN")
    .replace(/\bTM\b/g, "THUONG MAI")
    .replace(/\bDV\b/g, "DICH VU")
    .replace(/[^A-Z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

interface ExtractedInv {
  direction: Direction
  invKey: string
  kyHieu: string
  soHD: string | number
  ngay: Date | string
  ngayStr: string
  ngaySort: number
  partnerName: string
  mst: string
  trangThai: string
  preTax: number
  tax: number
  pay: number
  isInactive: boolean
  isDraft: boolean
}

function extractInvoicesFromLedger(file: LedgerFile, direction: Direction): {
  invoices: ExtractedInv[]
  duplicateKeyFindings: RiskFinding[]
} {
  const { rawRows, headerRowIdx, mapping: m } = file
  const val = (r: Cell[], k: string): Cell | null => {
    const idx = m[k] ?? -1
    return idx >= 0 && r[idx] !== null && r[idx] !== undefined ? r[idx] : null
  }

  const map = new Map<string, ExtractedInv & { lastRowIdx: number; rowGaps: number }>()
  const duplicateKeyFindings: RiskFinding[] = []

  for (let i = headerRowIdx + 1; i < rawRows.length; i++) {
    const r = rawRows[i]
    if (!r) continue
    const kyHieu = str(val(r, "kyHieu"))
    const soHDRaw = val(r, "soHD")
    const maHD = str(val(r, "maHD"))
    if (!kyHieu && !maHD && (soHDRaw === null || soHDRaw === "")) continue

    const soHD = soHDRaw !== null && soHDRaw !== "" ? (typeof soHDRaw === "boolean" ? String(soHDRaw) : soHDRaw) : 0
    const isDraft = soHD === 0 || soHD === "0"
    const invKey = isDraft ? `${kyHieu}||${maHD || i}||0` : `${kyHieu}||${soHD}`

    const ngayParsed = toUTCDate(val(r, "ngay"))
    const ngayStr = fmtDateVN(ngayParsed)
    const ngaySort = isValidDate(ngayParsed) ? ngayParsed.getTime() : 0
    const partnerName = str(val(r, "tenDoiTac")) || str(val(r, "tenKH")) || str(val(r, "hoTen"))
    const mst = normalizeMst(str(val(r, "mstDoiTac")) || str(val(r, "mst")))
    const trangThai = str(val(r, "trangThai")) || str(val(r, "tinhChat")) || str(val(r, "trangThaiCQT"))
    const ttLower = trangThai.toLowerCase()
    const isInactive =
      ttLower.includes("bị thay thế") || ttLower.includes("hủy") || ttLower.includes("xóa bỏ")

    const rowTH = Number(val(r, "tienHang") ?? val(r, "thanhTien")) || 0
    const rowTax = Number(val(r, "tienThue")) || 0
    const hdTH = val(r, "hdTienHang") !== null && val(r, "hdTienHang") !== "" ? Number(val(r, "hdTienHang")) : null
    const hdTax = val(r, "hdTienThue") !== null && val(r, "hdTienThue") !== "" ? Number(val(r, "hdTienThue")) : null
    const hdPay = val(r, "hdThanhToan") !== null && val(r, "hdThanhToan") !== "" ? Number(val(r, "hdThanhToan")) : null

    const existing = map.get(invKey)
    if (!existing) {
      map.set(invKey, {
        direction,
        invKey,
        kyHieu,
        soHD,
        ngay: ngayParsed,
        ngayStr,
        ngaySort,
        partnerName,
        mst,
        trangThai,
        preTax: hdTH !== null ? hdTH : rowTH,
        tax: hdTax !== null ? hdTax : rowTax,
        pay: hdPay !== null ? hdPay : (hdTH !== null ? hdTH + (hdTax ?? rowTax) : rowTH + rowTax),
        isInactive,
        isDraft: isDraft || ttLower.includes("đang phát hành"),
        lastRowIdx: i,
        rowGaps: 0,
      })
    } else {
      // If the same (kyHieu, soHD) reappears separated by rows of other invoices, it's a duplicate invoice block
      if (i - existing.lastRowIdx > 1) {
        existing.rowGaps++
        if (existing.rowGaps === 1) {
          duplicateKeyFindings.push({
            id: `dup-block:${direction}:${invKey}:${i}`,
            severity: "high",
            rule: "duplicate",
            direction,
            kyHieu,
            soHD,
            ngay: ngayStr,
            ngaySort,
            partnerName: partnerName || existing.partnerName,
            mst: mst || existing.mst,
            amount: existing.pay,
            title: "Trùng số hóa đơn ở các dòng tách rời",
            detail: `Ký hiệu ${kyHieu} / số ${soHD} xuất hiện lại ở dòng ${i + 1} (đã có trước đó ở dòng ${existing.lastRowIdx + 1}).`,
          })
        }
      }
      existing.lastRowIdx = i
      if (hdTH === null) {
        existing.preTax = roundHalfUp(existing.preTax + rowTH)
        existing.tax = roundHalfUp(existing.tax + rowTax)
        if (hdPay === null) existing.pay = roundHalfUp(existing.preTax + existing.tax)
      }
    }
  }

  return {
    invoices: Array.from(map.values()),
    duplicateKeyFindings,
  }
}

export function auditLedgers(opts: {
  sales: LedgerFile | null
  purchase: LedgerFile | null
  period?: Period
  cashThreshold?: number
}): AuditReport {
  const cashThreshold = opts.cashThreshold ?? 5_000_000
  const findings: RiskFinding[] = []
  const allInvoices: ExtractedInv[] = []

  const processSide = (file: LedgerFile | null, direction: Direction) => {
    if (!file) return
    const { invoices, duplicateKeyFindings } = extractInvoicesFromLedger(file, direction)
    findings.push(...duplicateKeyFindings)
    allInvoices.push(...invoices)

    // Cross-check math mismatches via existing VAT engine when columns allow
    try {
      const vat = processVatLedger(file, {
        isCompany: Boolean(opts.period),
        direction,
        period: opts.period,
      })
      for (const f of vat.findings) {
        if (f.kind === "mismatch") {
          findings.push({
            id: `vat-mm:${f.id}`,
            severity: "high",
            rule: "math-mismatch",
            direction,
            kyHieu: f.kyHieu || "",
            soHD: f.soHD ?? "",
            ngay: isValidDate(f.ngay) ? fmtDateVN(f.ngay) : "",
            ngaySort: isValidDate(f.ngay) ? f.ngay.getTime() : 0,
            partnerName: "",
            mst: "",
            amount: 0,
            title: f.title,
            detail: f.detail,
          })
        }
      }
    } catch {
      // HKD sales files may not map VAT fields; ignore gracefully
    }

    // Statistical outlier threshold for active invoices
    const activePays = invoices.filter((x) => !x.isInactive && x.pay > 0).map((x) => x.pay).sort((a, b) => a - b)
    let outlierCutoff = Infinity
    if (activePays.length >= 5) {
      const mean = activePays.reduce((s, v) => s + v, 0) / activePays.length
      const variance = activePays.reduce((s, v) => s + (v - mean) ** 2, 0) / activePays.length
      const stdDev = Math.sqrt(variance)
      const median = activePays[Math.floor(activePays.length / 2)]
      outlierCutoff = Math.max(mean + 3 * stdDev, median * 8, 50_000_000)
    }

    // Check duplicate by (mst + soHD + ngayStr) across different kyHieu
    const sameNoDateMap = new Map<string, ExtractedInv>()

    for (const inv of invoices) {
      // 1. Draft / status check
      if (inv.isDraft) {
        findings.push({
          id: `draft:${direction}:${inv.invKey}`,
          severity: "medium",
          rule: "status-risk",
          direction,
          kyHieu: inv.kyHieu,
          soHD: inv.soHD,
          ngay: inv.ngayStr,
          ngaySort: inv.ngaySort,
          partnerName: inv.partnerName,
          mst: inv.mst,
          amount: inv.pay,
          title: "Hóa đơn đang phát hành / chưa có số",
          detail: "Không được kê khai khấu trừ/doanh thu nếu hóa đơn chưa được cấp số và ký phát hành chính thức.",
        })
      }

      if (inv.isInactive) continue

      // 2. Duplicate by (mst, soHD, ngayStr)
      if (inv.mst && inv.soHD && inv.ngayStr) {
        const key = `${inv.mst}::${inv.soHD}::${inv.ngayStr}`
        const prev = sameNoDateMap.get(key)
        if (prev && prev.kyHieu !== inv.kyHieu) {
          findings.push({
            id: `dup-mst:${direction}:${inv.invKey}`,
            severity: "high",
            rule: "duplicate",
            direction,
            kyHieu: inv.kyHieu,
            soHD: inv.soHD,
            ngay: inv.ngayStr,
            ngaySort: inv.ngaySort,
            partnerName: inv.partnerName,
            mst: inv.mst,
            amount: inv.pay,
            title: "Trùng số HĐ, ngày & MST (khác ký hiệu)",
            detail: `Cùng MST ${inv.mst}, số ${inv.soHD}, ngày ${inv.ngayStr} đã xuất hiện ở ký hiệu ${prev.kyHieu}.`,
          })
        } else if (!prev) {
          sameNoDateMap.set(key, inv)
        }
      }

      // 3. Period check
      if (opts.period && isValidDate(inv.ngay)) {
        const inPer = isDateInPeriod(inv.ngay, opts.period)
        if (inPer === false) {
          findings.push({
            id: `period:${direction}:${inv.invKey}`,
            severity: "high",
            rule: "wrong-period",
            direction,
            kyHieu: inv.kyHieu,
            soHD: inv.soHD,
            ngay: inv.ngayStr,
            ngaySort: inv.ngaySort,
            partnerName: inv.partnerName,
            mst: inv.mst,
            amount: inv.pay,
            title: `Ngày hóa đơn nằm ngoài ${periodLabel(opts.period)}`,
            detail: `Hóa đơn lập ngày ${inv.ngayStr}. Kiểm tra lại kỳ kê khai để tránh kê khai sai kỳ.`,
          })
        }
      }

      // 4. MST syntax / missing
      if (!inv.mst) {
        if (direction === "purchase" || inv.pay >= 20_000_000) {
          findings.push({
            id: `mst-miss:${direction}:${inv.invKey}`,
            severity: direction === "purchase" ? "high" : "info",
            rule: "mst-missing",
            direction,
            kyHieu: inv.kyHieu,
            soHD: inv.soHD,
            ngay: inv.ngayStr,
            ngaySort: inv.ngaySort,
            partnerName: inv.partnerName,
            mst: "",
            amount: inv.pay,
            title: direction === "purchase" ? "Hóa đơn mua vào thiếu MST người bán" : "Hóa đơn bán ra giá trị lớn thiếu MST người mua",
            detail: `${inv.partnerName || "Đối tác chưa rõ tên"} — giá trị ${inv.pay.toLocaleString("vi-VN")} đ.`,
          })
        }
      } else if (!isValidVietnameseMst(inv.mst)) {
        findings.push({
          id: `mst-bad:${direction}:${inv.invKey}`,
          severity: "high",
          rule: "mst-invalid",
          direction,
          kyHieu: inv.kyHieu,
          soHD: inv.soHD,
          ngay: inv.ngayStr,
          ngaySort: inv.ngaySort,
          partnerName: inv.partnerName,
          mst: inv.mst,
          amount: inv.pay,
          title: `MST không hợp lệ (${inv.mst})`,
          detail: "MST doanh nghiệp phải gồm 10 chữ số hoặc 13 chữ số (XXXXXXXXXX-XXX).",
        })
      }

      // 5. Cash threshold check (purchase only)
      if (direction === "purchase" && inv.pay >= cashThreshold) {
        findings.push({
          id: `cash:${direction}:${inv.invKey}`,
          severity: "info",
          rule: "cash-threshold",
          direction,
          kyHieu: inv.kyHieu,
          soHD: inv.soHD,
          ngay: inv.ngayStr,
          ngaySort: inv.ngaySort,
          partnerName: inv.partnerName,
          mst: inv.mst,
          amount: inv.pay,
          title: `HĐ mua vào từ ${cashThreshold.toLocaleString("vi-VN")} đ trở lên`,
          detail: `Tổng thanh toán ${inv.pay.toLocaleString("vi-VN")} đ — bắt buộc có chứng từ thanh toán không dùng tiền mặt để khấu trừ GTGT & tính chi phí hợp lý.`,
        })
      }

      // 6. Statistical outlier
      if (inv.pay > outlierCutoff) {
        findings.push({
          id: `outlier:${direction}:${inv.invKey}`,
          severity: "medium",
          rule: "outlier-amount",
          direction,
          kyHieu: inv.kyHieu,
          soHD: inv.soHD,
          ngay: inv.ngayStr,
          ngaySort: inv.ngaySort,
          partnerName: inv.partnerName,
          mst: inv.mst,
          amount: inv.pay,
          title: "Giá trị hóa đơn lớn bất thường so với mặt bằng file",
          detail: `Tổng thanh toán ${inv.pay.toLocaleString("vi-VN")} đ vượt xa ngưỡng phân bố chung — kiểm tra đề phòng thừa số 0 hoặc sai đơn giá.`,
        })
      }
    }
  }

  processSide(opts.sales, "sales")
  processSide(opts.purchase, "purchase")

  // Aggregate Partner directory & check MST <-> Name conflicts
  const partnerMap = new Map<
    string,
    {
      key: string
      mst: string
      rawNames: Set<string>
      normNames: Set<string>
      directions: Set<Direction>
      invoiceCount: number
      totalPreTax: number
      totalTax: number
      totalPay: number
    }
  >()

  const nameToMsts = new Map<string, Set<string>>()

  for (const inv of allInvoices) {
    if (inv.isInactive) continue
    const key = inv.mst ? `MST:${inv.mst}` : `NAME:${normalizePartnerName(inv.partnerName) || "KHACH_LE"}`
    const entry = partnerMap.get(key) ?? {
      key,
      mst: inv.mst,
      rawNames: new Set<string>(),
      normNames: new Set<string>(),
      directions: new Set<Direction>(),
      invoiceCount: 0,
      totalPreTax: 0,
      totalTax: 0,
      totalPay: 0,
    }
    if (inv.partnerName) {
      entry.rawNames.add(inv.partnerName)
      const nn = normalizePartnerName(inv.partnerName)
      if (nn) {
        entry.normNames.add(nn)
        if (inv.mst && nn.length >= 10) {
          if (!nameToMsts.has(nn)) nameToMsts.set(nn, new Set())
          nameToMsts.get(nn)!.add(inv.mst)
        }
      }
    }
    entry.directions.add(inv.direction)
    entry.invoiceCount++
    entry.totalPreTax += inv.preTax
    entry.totalTax += inv.tax
    entry.totalPay += inv.pay
    partnerMap.set(key, entry)
  }

  const partners: PartnerAuditRow[] = []
  for (const p of partnerMap.values()) {
    const names = Array.from(p.rawNames)
    const displayName = names[0] || "Chưa có tên đối tác"
    let mstStatus: PartnerAuditRow["mstStatus"] = "ok"
    let statusNote = "Hợp lệ"

    if (!p.mst) {
      mstStatus = "missing"
      statusNote = "Thiếu MST"
    } else if (!isValidVietnameseMst(p.mst)) {
      mstStatus = "invalid"
      statusNote = "Sai định dạng MST"
    } else if (p.normNames.size > 1) {
      mstStatus = "conflict"
      statusNote = `1 MST gắn ${p.normNames.size} tên khác nhau`
      findings.push({
        id: `mst-conflict:${p.mst}`,
        severity: "medium",
        rule: "mst-conflict",
        direction: p.directions.has("purchase") ? "purchase" : "sales",
        kyHieu: "",
        soHD: "",
        ngay: "",
        ngaySort: 0,
        partnerName: displayName,
        mst: p.mst,
        amount: p.totalPay,
        title: `MST ${p.mst} gắn nhiều tên đối tác khác nhau`,
        detail: `Các tên xuất hiện: ${names.join(" | ")}`,
      })
    } else {
      const nn = Array.from(p.normNames)[0]
      const msts = nn ? nameToMsts.get(nn) : undefined
      if (msts && msts.size > 1) {
        mstStatus = "conflict"
        statusNote = `Tên đối tác gắn ${msts.size} MST khác nhau`
      }
    }

    partners.push({
      key: p.key,
      mst: p.mst,
      displayName,
      names,
      directions: Array.from(p.directions),
      invoiceCount: p.invoiceCount,
      totalPreTax: roundHalfUp(p.totalPreTax),
      totalTax: roundHalfUp(p.totalTax),
      totalPay: roundHalfUp(p.totalPay),
      mstStatus,
      statusNote,
    })
  }

  // Emit one finding per partner name having multiple distinct MSTs
  for (const [nn, msts] of nameToMsts.entries()) {
    if (msts.size > 1) {
      const mstArr = Array.from(msts)
      findings.push({
        id: `name-multi-mst:${nn}`,
        severity: "medium",
        rule: "mst-conflict",
        direction: "purchase",
        kyHieu: "",
        soHD: "",
        ngay: "",
        ngaySort: 0,
        partnerName: nn,
        mst: mstArr[0],
        amount: 0,
        title: "Cùng tên đối tác nhưng xuất hiện nhiều MST",
        detail: `${nn}: ${mstArr.join(", ")}`,
      })
    }
  }

  const sevRank = { high: 0, medium: 1, info: 2 }
  findings.sort((a, b) => sevRank[a.severity] - sevRank[b.severity] || b.amount - a.amount)
  partners.sort((a, b) => b.totalPay - a.totalPay)

  return {
    totalInvoices: allInvoices.length,
    riskCountHigh: findings.filter((f) => f.severity === "high").length,
    riskCountMedium: findings.filter((f) => f.severity === "medium").length,
    riskCountInfo: findings.filter((f) => f.severity === "info").length,
    partnerCount: partners.length,
    riskyPartnerCount: partners.filter((p) => p.mstStatus !== "ok").length,
    findings,
    partners,
  }
}
