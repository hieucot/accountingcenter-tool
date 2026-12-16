import { detectGntTaxLabel } from "@/tools/tax-xml/engine/parser"
import type { GntMeta, TaxRecord } from "@/tools/tax-xml/engine/types"
import type {
  DeclarationObligationRow,
  GntObligationRow,
  ObligationReport,
  ObligationWarning,
  TaxObligationType,
  TaxTypeSummaryRow,
  YearSummaryRow,
} from "./types"

const TAX_BUCKET_ORDER: TaxObligationType[] = [
  "GTGT",
  "TNDN",
  "TNCN",
  "MONBAI",
  "CHAMNOP",
  "PHAT",
  "KHAC",
]

function mapTaxLabelToType(label: string): TaxObligationType {
  const up = (label || "").toUpperCase()
  if (up === "GTGT" || up.includes("GTGT")) return "GTGT"
  if (up === "TNDN" || up.includes("TNDN")) return "TNDN"
  if (up === "TNCN" || up.includes("TNCN")) return "TNCN"
  if (up === "MONBAI" || up.includes("MBAI")) return "MONBAI"
  if (up === "CHAMNOP") return "CHAMNOP"
  if (up === "PHAT") return "PHAT"
  return "KHAC"
}

function formCodeToTaxType(formCode: string): TaxObligationType | null {
  const f = (formCode || "").toUpperCase()
  if (f.includes("GTGT")) return "GTGT"
  if (f.includes("TNDN")) return "TNDN"
  if (f.includes("TNCN")) return "TNCN"
  if (f.includes("MBAI")) return "MONBAI"
  return null
}

interface XmlReader {
  text: (tag: string) => string
  num: (tag: string) => { exists: boolean; value: number }
}

function createXmlReader(rawXml: string): XmlReader {
  if (typeof DOMParser !== "undefined") {
    const doc = new DOMParser().parseFromString(rawXml, "text/xml")
    return {
      text: (tag: string) => (doc.getElementsByTagName(tag)[0]?.textContent || "").trim(),
      num: (tag: string) => {
        const el = doc.getElementsByTagName(tag)[0]
        if (!el || el.children.length > 0) return { exists: false, value: 0 }
        return { exists: true, value: Number((el.textContent || "").trim()) || 0 }
      },
    }
  }
  const readLeaf = (tag: string): string | null => {
    const esc = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    const m = rawXml.match(new RegExp(`<${esc}\\b[^>]*>\\s*([^<]*)\\s*</${esc}>`, "i"))
    return m ? m[1].trim() : null
  }
  return {
    text: (tag: string) => readLeaf(tag) ?? "",
    num: (tag: string) => {
      const v = readLeaf(tag)
      return v === null ? { exists: false, value: 0 } : { exists: true, value: Number(v) || 0 }
    },
  }
}

function parseYearFromKyThue(kyThue: string, fallbackDate: string): string {
  const m = (kyThue || "").match(/(20\d{2}|19\d{2})/)
  if (m) return m[1]
  const dm = (fallbackDate || "").match(/(20\d{2}|19\d{2})/)
  return dm ? dm[1] : "KhongRoNam"
}

function periodOrderValue(period: string): number {
  if (period === "CaNam") return 99
  const q = period.match(/^Q(\d+)$/i)
  if (q) return Number(q[1]) * 10
  const t = period.match(/^T(\d+)$/i)
  if (t) return Number(t[1])
  return 0
}

interface ParsedDeclIndicators {
  payable: number
  creditCarryForward: number
  interimPaid: number
  annualWithheldRef: number
  note: string
}

function extractDeclIndicators(rec: TaxRecord, formCode: string): ParsedDeclIndicators {
  if (!rec.rawXml) {
    return { payable: 0, creditCarryForward: 0, interimPaid: 0, annualWithheldRef: 0, note: "" }
  }
  const xml = createXmlReader(rec.rawXml)
  const maTKhai = xml.text("maTKhai")

  if (formCode === "01-GTGT") {
    const ct40 = xml.num("ct40")
    const ct43 = xml.num("ct43")
    const ct22 = xml.num("ct22").value
    const ct25 = xml.num("ct25").value
    const ct28 = xml.num("ct28").value
    const ct37 = xml.num("ct37").value
    const ct38 = xml.num("ct38").value
    const ct40b = xml.num("ct40b").value
    const payable = ct40.exists
      ? ct40.value
      : Math.max(0, ct28 - ct25 - ct22 + ct37 - ct38 - ct40b)
    const credit = ct43.value
    return {
      payable,
      creditCarryForward: credit,
      interimPaid: 0,
      annualWithheldRef: 0,
      note: credit > 0 ? `Còn khấu trừ chuyển kỳ sau: ${credit.toLocaleString("vi-VN")} đ` : "",
    }
  }

  if (formCode === "05-KK-TNCN") {
    if (maTKhai === "422") {
      const p = xml.num("ct29").value + xml.num("ct33").value
      return { payable: p, creditCarryForward: 0, interimPaid: 0, annualWithheldRef: 0, note: "Theo TT92 (05/KK-TNCN)" }
    }
    const ct27 = xml.num("ct27").value
    const ct28 = xml.num("ct28").value
    const ct29 = xml.num("ct29").value
    const ct32 = xml.num("ct32").value
    const withheld = (ct27 > 0 ? ct27 : ct28 + ct29) + ct32
    return {
      payable: withheld,
      creditCarryForward: 0,
      interimPaid: 0,
      annualWithheldRef: 0,
      note: "Thuế TNCN khấu trừ trong kỳ",
    }
  }

  if (formCode === "05-QTT-TNCN") {
    const ct31 = xml.num("ct31").value
    const ct32 = xml.num("ct32").value
    const ct33 = xml.num("ct33").value
    const ct34 = xml.num("ct34").value
    const withheldYear = ct31 > 0 ? ct31 : ct32 + ct33 + ct34
    const qttMore = xml.num("ct40").value
    return {
      payable: qttMore,
      creditCarryForward: 0,
      interimPaid: 0,
      annualWithheldRef: withheldYear,
      note:
        withheldYear > 0
          ? `Quyết toán năm: tổng đã khấu trừ ${withheldYear.toLocaleString("vi-VN")} đ`
          : "Quyết toán TNCN năm",
    }
  }

  if (formCode === "03-TNDN") {
    const hasE1 = xml.num("ctE1").exists || maTKhai === "892"
    if (hasE1) {
      const total = xml.num("ctE").value || xml.num("ctE1").value
      const interim = xml.num("ctG").value
      const remaining = xml.num("ctI").value
      return {
        payable: total,
        creditCarryForward: 0,
        interimPaid: interim,
        annualWithheldRef: 0,
        note: `QT TNDN: tạm nộp khai ${interim.toLocaleString("vi-VN")} đ, còn nộp ${remaining.toLocaleString("vi-VN")} đ`,
      }
    }
    const total = xml.num("ctG").value || xml.num("ctG1").value
    const interim = xml.num("ctH").value
    const remaining = xml.num("ctI").value
    return {
      payable: total,
      creditCarryForward: 0,
      interimPaid: interim,
      annualWithheldRef: 0,
      note: `QT TNDN: tạm nộp khai ${interim.toLocaleString("vi-VN")} đ, còn nộp ${remaining.toLocaleString("vi-VN")} đ`,
    }
  }

  if (formCode === "01-MBAI") {
    const fee = xml.num("ct24").value || xml.num("ct5").value
    return { payable: fee, creditCarryForward: 0, interimPaid: 0, annualWithheldRef: 0, note: "Lệ phí môn bài năm" }
  }

  if (formCode === "01A-TNDN" || formCode === "01B-TNDN") {
    const amt = xml.num("ct30").value || xml.num("ct29").value || xml.num("ct31").value
    return { payable: amt, creditCarryForward: 0, interimPaid: 0, annualWithheldRef: 0, note: "Tạm tính TNDN quý" }
  }

  return { payable: 0, creditCarryForward: 0, interimPaid: 0, annualWithheldRef: 0, note: "" }
}

export function aggregateTaxObligations(records: TaxRecord[], yearFilter = "ALL"): ObligationReport {
  const errorXmlCount = records.filter((r) => r.category === "ERR").length
  const rawDeclarations: DeclarationObligationRow[] = []
  const gntRowsAll: GntObligationRow[] = []

  let company = { mst: "", tenNNT: "", dchiNNT: "" }

  for (const rec of records) {
    if (rec.category === "TK") {
      const m = rec.meta
      const formCode = m.formCode || ""
      const taxType = formCodeToTaxType(formCode)
      if (!taxType) continue
      if (!company.mst && m.mst) {
        company = { mst: m.mst || "", tenNNT: m.tenNNT || "", dchiNNT: m.dchiNNT || "" }
      }
      const ind = extractDeclIndicators(rec, formCode)
      rawDeclarations.push({
        id: rec.id,
        fileName: rec.newName || rec.oldName,
        year: m.year || "KhongRoNam",
        period: m.period || "Ky",
        formCode,
        taxType,
        submitStatus: m.submitStatus || "ChinhThuc",
        soLan: m.soLan || 0,
        submitDate: m.submitDate || "",
        hasSig: Boolean(m.hasSig),
        effective: false,
        mst: m.mst || "",
        tenNNT: m.tenNNT || "",
        payable: ind.payable,
        creditCarryForward: ind.creditCarryForward,
        interimPaid: ind.interimPaid,
        annualWithheldRef: ind.annualWithheldRef,
        note: ind.note,
      })
    } else if (rec.category === "GNT") {
      const gm = rec.meta as Partial<GntMeta>
      if (!company.mst && gm.mst) {
        company = { mst: gm.mst || "", tenNNT: gm.tenNnop || "", dchiNNT: gm.diaChi || "" }
      }
      const rows = gm.rows ?? []
      if (rows.length === 0 && (gm.tongTien || 0) > 0) {
        gntRowsAll.push({
          id: `${rec.id}-0`,
          fileName: rec.newName || rec.oldName,
          submitDate: gm.submitDate || "",
          year: parseYearFromKyThue("", gm.submitDate || ""),
          kyThue: "",
          taxType: mapTaxLabelToType(gm.taxTag || ""),
          maNdkt: "",
          ndungNop: "Giấy nộp tiền (không có dòng chi tiết)",
          soTkTbQd: "",
          amount: gm.tongTien || 0,
          mst: gm.mst || "",
          soCtu: gm.soCtu || gm.soGnt || "",
        })
      } else {
        rows.forEach((row, idx) => {
          const label = detectGntTaxLabel(row.maNdkt, row.ndungNop, row.ghiChu)
          gntRowsAll.push({
            id: `${rec.id}-${idx}`,
            fileName: rec.newName || rec.oldName,
            submitDate: gm.submitDate || "",
            year: parseYearFromKyThue(row.kyThue, gm.submitDate || ""),
            kyThue: row.kyThue || "",
            taxType: mapTaxLabelToType(label),
            maNdkt: row.maNdkt || "",
            ndungNop: row.ndungNop || row.ghiChu || label,
            soTkTbQd: row.soTkTbQd || "",
            amount: row.tienPnop || 0,
            mst: gm.mst || "",
            soCtu: gm.soCtu || gm.soGnt || "",
          })
        })
      }
    }
  }

  // Resolve effective declaration per (mst, year, period, formCode)
  const latestMap = new Map<string, DeclarationObligationRow>()
  const sortedDecl = [...rawDeclarations].sort((a, b) => {
    if (a.soLan !== b.soLan) return a.soLan - b.soLan
    if (a.submitDate !== b.submitDate) return a.submitDate.localeCompare(b.submitDate)
    return Number(a.hasSig) - Number(b.hasSig)
  })
  for (const d of sortedDecl) {
    const key = `${d.mst || "_"}::${d.year}::${d.period}::${d.formCode}`
    latestMap.set(key, d)
  }
  const effectiveIds = new Set(Array.from(latestMap.values()).map((d) => d.id))
  for (const d of rawDeclarations) {
    d.effective = effectiveIds.has(d.id)
  }

  // Handle 05-QTT-TNCN vs 05-KK-TNCN overlap per year
  const yearsWith05KK = new Set(
    rawDeclarations.filter((d) => d.effective && d.formCode === "05-KK-TNCN").map((d) => d.year)
  )
  for (const d of rawDeclarations) {
    if (d.effective && d.formCode === "05-QTT-TNCN" && !yearsWith05KK.has(d.year) && d.annualWithheldRef > 0) {
      d.payable = d.annualWithheldRef + d.payable
      d.note = `${d.note} (chưa có 05/KK-TNCN kỳ trong năm nên tính theo QT năm)`
    }
  }

  const allYears = Array.from(
    new Set([
      ...rawDeclarations.map((d) => d.year),
      ...gntRowsAll.map((g) => g.year),
    ])
  )
    .filter((y) => y && y !== "KhongRoNam")
    .sort((a, b) => b.localeCompare(a))

  const declarations = rawDeclarations
    .filter((d) => yearFilter === "ALL" || d.year === yearFilter)
    .sort((a, b) => {
      if (a.year !== b.year) return b.year.localeCompare(a.year)
      const pDiff = periodOrderValue(b.period) - periodOrderValue(a.period)
      if (pDiff !== 0) return pDiff
      if (a.formCode !== b.formCode) return a.formCode.localeCompare(b.formCode)
      return b.soLan - a.soLan
    })

  const gntRows = gntRowsAll
    .filter((g) => yearFilter === "ALL" || g.year === yearFilter)
    .sort((a, b) => b.submitDate.localeCompare(a.submitDate))

  const effectiveDecls = declarations.filter((d) => d.effective)

  // Summary by tax type
  const byTaxTypeMap = new Map<TaxObligationType, TaxTypeSummaryRow>()
  for (const t of TAX_BUCKET_ORDER) {
    byTaxTypeMap.set(t, {
      taxType: t,
      label:
        t === "GTGT"
          ? "Thuế GTGT"
          : t === "TNDN"
            ? "Thuế TNDN"
            : t === "TNCN"
              ? "Thuế TNCN"
              : t === "MONBAI"
                ? "Lệ phí Môn bài"
                : t === "CHAMNOP"
                  ? "Tiền chậm nộp"
                  : t === "PHAT"
                    ? "Tiền phạt VPHC"
                    : "Thuế & phí khác",
      payable: 0,
      paid: 0,
      remaining: 0,
      declCount: 0,
      gntCount: 0,
    })
  }

  for (const d of effectiveDecls) {
    const row = byTaxTypeMap.get(d.taxType)!
    row.payable += d.payable
    row.declCount++
  }
  for (const g of gntRows) {
    const row = byTaxTypeMap.get(g.taxType)!
    row.paid += g.amount
    row.gntCount++
  }
  const byTaxType: TaxTypeSummaryRow[] = []
  for (const row of byTaxTypeMap.values()) {
    row.remaining = row.payable - row.paid
    if (row.declCount > 0 || row.gntCount > 0 || row.payable !== 0 || row.paid !== 0) {
      byTaxType.push(row)
    }
  }

  // Summary by year
  const yearsForTable = yearFilter === "ALL" ? allYears : allYears.filter((y) => y === yearFilter)
  const byYear: YearSummaryRow[] = yearsForTable.map((yr) => {
    const dYr = effectiveDecls.filter((d) => d.year === yr)
    const gYr = gntRows.filter((g) => g.year === yr)
    const sumDecl = (t: TaxObligationType) => dYr.filter((x) => x.taxType === t).reduce((s, x) => s + x.payable, 0)
    const sumGnt = (t: TaxObligationType) => gYr.filter((x) => x.taxType === t).reduce((s, x) => s + x.amount, 0)

    const gtgtPayable = sumDecl("GTGT")
    const gtgtPaid = sumGnt("GTGT")
    const tndnPayable = sumDecl("TNDN")
    const tndnPaid = sumGnt("TNDN")
    const tncnPayable = sumDecl("TNCN")
    const tncnPaid = sumGnt("TNCN")
    const otherPayable = sumDecl("MONBAI") + sumDecl("CHAMNOP") + sumDecl("PHAT") + sumDecl("KHAC")
    const otherPaid = sumGnt("MONBAI") + sumGnt("CHAMNOP") + sumGnt("PHAT") + sumGnt("KHAC")
    const totalPayable = gtgtPayable + tndnPayable + tncnPayable + otherPayable
    const totalPaid = gtgtPaid + tndnPaid + tncnPaid + otherPaid
    return {
      year: yr,
      gtgtPayable,
      gtgtPaid,
      tndnPayable,
      tndnPaid,
      tncnPayable,
      tncnPaid,
      otherPayable,
      otherPaid,
      totalPayable,
      totalPaid,
      remaining: totalPayable - totalPaid,
    }
  })

  // Audit warnings
  const warnings: ObligationWarning[] = []
  if (errorXmlCount > 0) {
    warnings.push({
      id: "err-xml",
      severity: "error",
      title: `${errorXmlCount} file XML lỗi không đọc được`,
      detail: "File có thể bị lỗi tải xuống eTax (HTML) hoặc hỏng cấu trúc XML, chưa được đưa vào tổng hợp.",
    })
  }

  for (const row of byTaxType) {
    if (row.remaining > 1000) {
      warnings.push({
        id: `unpaid-${row.taxType}`,
        severity: "warn",
        title: `${row.label}: còn phải nộp ${row.remaining.toLocaleString("vi-VN")} đ`,
        detail: `Tổng tờ khai phải nộp ${row.payable.toLocaleString("vi-VN")} đ, GNT ghi nhận đã nộp ${row.paid.toLocaleString("vi-VN")} đ.`,
      })
    } else if (row.paid > 0 && row.payable === 0 && !["CHAMNOP", "PHAT"].includes(row.taxType)) {
      warnings.push({
        id: `missing-decl-${row.taxType}`,
        severity: "info",
        title: `${row.label}: đã có GNT ${row.paid.toLocaleString("vi-VN")} đ nhưng chưa thấy tờ khai phát sinh`,
        detail: "Kiểm tra lại xem đã nạp đủ XML tờ khai tương ứng (hoặc đây là tiền tạm nộp chưa có quyết toán năm).",
      })
    }
  }

  // Check 05/QTT-TNCN vs sum of 05/KK-TNCN in the same year
  for (const qtt of effectiveDecls.filter((d) => d.formCode === "05-QTT-TNCN")) {
    const kkList = effectiveDecls.filter((d) => d.formCode === "05-KK-TNCN" && d.year === qtt.year)
    if (kkList.length > 0) {
      const kkSum = kkList.reduce((s, x) => s + x.payable, 0)
      if (Math.abs(qtt.annualWithheldRef - kkSum) > 10) {
        warnings.push({
          id: `tncn-diff-${qtt.year}`,
          severity: "warn",
          title: `Năm ${qtt.year}: Quyết toán 05/QTT-TNCN lệch so với tổng 05/KK-TNCN`,
          detail: `05/QTT-TNCN ghi đã khấu trừ ${qtt.annualWithheldRef.toLocaleString("vi-VN")} đ, tổng ${kkList.length} kỳ 05/KK-TNCN là ${kkSum.toLocaleString("vi-VN")} đ.`,
        })
      }
    }
  }

  // Latest GTGT carry-forward
  const latestGtgt = effectiveDecls.find((d) => d.formCode === "01-GTGT")
  const gtgtCarryForward = latestGtgt?.creditCarryForward ?? 0

  const payable = byTaxType.reduce((s, r) => s + r.payable, 0)
  const paid = byTaxType.reduce((s, r) => s + r.paid, 0)

  return {
    company,
    years: allYears,
    declarations,
    gntRows,
    byTaxType,
    byYear,
    warnings,
    totals: {
      payable,
      paid,
      remaining: payable - paid,
      gtgtCarryForward,
      effectiveDeclCount: effectiveDecls.length,
      gntCount: gntRows.length,
      errorXmlCount,
    },
  }
}
