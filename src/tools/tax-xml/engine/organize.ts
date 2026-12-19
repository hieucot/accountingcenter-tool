import type { TaxRecord } from "./types"
import { stripAccents } from "./utils"

export interface ArchiveTarget {
  root: "TO_KHAI" | "GNT"
  year: string
  folder?: string
}

function normalizeYear(raw?: string): string {
  const m = String(raw || "").match(/\b(19\d{2}|20\d{2})\b/)
  return m ? m[1] : "KhongRoNam"
}

export function detectToKhaiFolder(formCode = "", tenTKhai = "", summary = ""): string {
  const code = formCode.trim().toUpperCase()
  const asc = stripAccents(`${code} ${tenTKhai} ${summary}`).toUpperCase()

  // 1. Quyết toán TNDN, Quyết toán TNCN, BCTC & Thuyết minh BCTC -> gom chung 1 folder
  if (
    code === "03-TNDN" ||
    code === "01A-TNDN" ||
    code === "01B-TNDN" ||
    code === "05-QTT-TNCN" ||
    code.startsWith("BCTC") ||
    code === "TMBCTC" ||
    code.includes("QTT-TNCN") ||
    (asc.includes("QUYET TOAN") && (asc.includes("TNDN") || asc.includes("TNCN") || asc.includes("THU NHAP"))) ||
    asc.includes("BAO CAO TAI CHINH") ||
    asc.includes("THUYET MINH")
  ) {
    return "QuyetToan_BCTC"
  }

  // 2. GTGT
  if (code.includes("GTGT") || asc.includes("GIA TRI GIA TANG")) {
    return "GTGT"
  }

  // 3. TNCN định kỳ (không phải quyết toán)
  if (code.includes("TNCN") || asc.includes("THU NHAP CA NHAN")) {
    return "TNCN"
  }

  // 4. Lệ phí môn bài
  if (code.includes("MBAI") || asc.includes("MON BAI")) {
    return "MonBai"
  }

  // 5. Báo cáo / Thông báo hóa đơn
  if (code === "BC26-AC" || code === "TB01-AC" || code.endsWith("-AC")) {
    return "HoaDon"
  }

  return "Khac"
}

export function getArchiveTarget(rec: TaxRecord): ArchiveTarget {
  if (rec.category === "GNT") {
    return {
      root: "GNT",
      year: normalizeYear(rec.meta?.submitDate || rec.meta?.ngayLap || rec.newName),
    }
  }
  const metaYear = normalizeYear(rec.meta?.year)
  const year = metaYear !== "KhongRoNam" ? metaYear : normalizeYear(rec.meta?.submitDate || rec.newName)
  const folder = detectToKhaiFolder(rec.meta?.formCode || "", rec.meta?.tenTKhai || "", rec.summary || "")
  return { root: "TO_KHAI", year, folder }
}

export function getArchiveDir(rec: TaxRecord): string {
  const t = getArchiveTarget(rec)
  return t.folder ? `${t.root}/${t.year}/${t.folder}` : `${t.root}/${t.year}`
}

export function allocateUniqueArchivePath(used: Set<string>, dir: string, fileName: string): string {
  const prefix = dir.replace(/\/+$/, "")
  const makePath = (name: string) => (prefix ? `${prefix}/${name}` : name)
  let candidate = fileName
  if (used.has(makePath(candidate).toLowerCase())) {
    const dotIdx = candidate.lastIndexOf(".")
    const stem = dotIdx > 0 ? candidate.slice(0, dotIdx) : candidate
    const ext = dotIdx > 0 ? candidate.slice(dotIdx) : ""
    let idx = 2
    while (used.has(makePath(`${stem}_${idx}${ext}`).toLowerCase())) idx++
    candidate = `${stem}_${idx}${ext}`
  }
  const fullPath = makePath(candidate)
  used.add(fullPath.toLowerCase())
  return fullPath
}
