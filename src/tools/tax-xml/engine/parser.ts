import * as pdfjsLib from "pdfjs-dist"

import type { CompanionPdf, GntMeta, GntStatus, GtgtData, TaxRecord, ToKhaiMeta } from "./types"
import {
  formatDateVN,
  formatMoney,
  formatShortAmount,
  getFolderKey,
  getStem,
  getTagText,
  normalizeDateStr,
  parseCompactDateTime,
  parseCompactDateTimeFull,
  stripAccents,
} from "./utils"

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url
).toString()

const MA_TO_KHAI_MAP: Record<string, string> = {
  "842": "01-GTGT", "01/GTGT": "01-GTGT",
  "843": "02-GTGT", "02/GTGT": "02-GTGT",
  "422": "05-KK-TNCN", "864": "05-KK-TNCN", "05/KK-TNCN": "05-KK-TNCN",
  "865": "05-QTT-TNCN", "953": "05-QTT-TNCN", "05/QTT-TNCN": "05-QTT-TNCN",
  "858": "03-TNDN", "892": "03-TNDN", "03/TNDN": "03-TNDN",
  "854": "01A-TNDN", "855": "01B-TNDN",
  "111": "BC26-AC", "BC26/AC": "BC26-AC",
  "BC21/AC": "BC21-AC",
  "106": "TB01-AC", "TB01/AC": "TB01-AC",
  "TB02/AC": "TB02-AC",
  "107": "TB03-AC", "TB03/AC": "TB03-AC",
  "108": "TB04-AC", "TB04/AC": "TB04-AC",
  "01/MBAI": "01-MBAI", "103": "01-MBAI", "464": "01-MBAI",
  "601": "BCTC-TT200", "602": "BCTC-TT133", "403": "BCTC-QD48", "685": "BCTC-TT133",
}

const NDKT_TO_TAX: Record<string, string> = {
  "1701": "GTGT", "1702": "GTGT", "1704": "GTGT", "1705": "GTGT",
  "1052": "TNDN", "1053": "TNDN", "1054": "TNDN", "1056": "TNDN", "1057": "TNDN",
  "1001": "TNCN", "1003": "TNCN", "1004": "TNCN", "1005": "TNCN",
  "1006": "TNCN", "1007": "TNCN", "1008": "TNCN", "1011": "TNCN", "1012": "TNCN",
  "2862": "MONBAI", "2863": "MONBAI", "2864": "MONBAI",
  "1751": "TTDB", "1551": "TAINGUYEN", "2001": "BVMT",
  "4911": "CHAMNOP", "4912": "CHAMNOP", "4913": "CHAMNOP", "4917": "CHAMNOP",
  "4918": "CHAMNOP", "4931": "CHAMNOP", "4944": "CHAMNOP",
  "4251": "PHAT", "4254": "PHAT", "4268": "PHAT", "4272": "PHAT",
}

export function detectGntTaxLabel(ndkt: string, ndungNop: string, ghiChu: string): string {
  const code = (ndkt || "").trim()
  if (NDKT_TO_TAX[code]) return NDKT_TO_TAX[code]
  if (code.startsWith("49")) return "CHAMNOP"
  if (code.startsWith("42")) return "PHAT"

  const txt = stripAccents(`${ndungNop} ${ghiChu}`).toUpperCase()
  if (txt.includes("GIA TRI GIA TANG") || txt.includes("GTGT")) return "GTGT"
  if (txt.includes("THU NHAP DOANH NGHIEP") || txt.includes("TNDN")) return "TNDN"
  if (txt.includes("THU NHAP CA NHAN") || txt.includes("TNCN")) return "TNCN"
  if (txt.includes("MON BAI") || txt.includes("LE PHI MON BAI")) return "MONBAI"
  if (txt.includes("CHAM NOP")) return "CHAMNOP"
  if (txt.includes("PHAT")) return "PHAT"
  return code ? `TM${code}` : "THUE"
}

function extractCnFromSubject(subj: string): string {
  const m = String(subj || "").match(/CN=([^,|]+)/i)
  return m ? m[1].trim() : ""
}

const GNT_FAIL_REGEX =
  /khong\s+thanh\s+cong|chua\s+thanh\s+cong|tu\s+choi|that\s+bai|khong\s+du\s+so\s+du|so\s+du\s+khong\s+du|tai\s+khoan\s+khong\s+du|bi\s+huy|da\s+huy|huy\s+bo|giao\s+dich\s+loi|nop\s+thue\s+loi|khong\s+chap\s+nhan|\bfail(?:ed)?\b|\breject(?:ed)?\b|\berror\b|\bdenied\b|\bcancel(?:led|ed)?\b/

const GNT_SUCCESS_REGEX =
  /thanh\s+cong|da\s+nop|hoan\s+thanh|da\s+trich\s+no|da\s+hach\s+toan|\bsuccess\b|\bcompleted\b/

const BANK_CN_REGEX =
  /ngan\s*hang|\bbank\b|vietcombank|vietinbank|agribank|bidv|techcombank|vpbank|sacombank|tpbank|hdbank|seabank|eximbank|shb|acb|ocb|vib|msb|mb\b|kho\s*bac|kbnn/

export function detectGntStatus(doc: Document, signatures: GntMeta["signatures"] = []): {
  gntStatus: GntStatus
  gntStatusNote: string
} {
  const errCode =
    getTagText(doc, "MA_LOI") ||
    getTagText(doc, "ERR_CODE") ||
    getTagText(doc, "MA_LDO")
  const errDesc =
    getTagText(doc, "MOTA_LOI") ||
    getTagText(doc, "MO_TA_LOI") ||
    getTagText(doc, "LYDO_TUCHOI") ||
    getTagText(doc, "LY_DO_TU_CHOI") ||
    getTagText(doc, "LY_DO") ||
    getTagText(doc, "NOI_DUNG_LOI") ||
    getTagText(doc, "NDUNG_LOI") ||
    getTagText(doc, "TEN_LOI") ||
    getTagText(doc, "ERR_MSG")

  const normErrCode = errCode.trim().toUpperCase()
  const isOkCode = !normErrCode || ["0", "00", "000", "200", "OK", "SUCCESS", "TC"].includes(normErrCode)
  if (!isOkCode) {
    return {
      gntStatus: "KHONG_THANH_CONG",
      gntStatusNote: errDesc || `Mã lỗi: ${errCode.trim()}`,
    }
  }
  if (errDesc) {
    const normErrDesc = stripAccents(errDesc).toLowerCase()
    if (!GNT_SUCCESS_REGEX.test(normErrDesc) || GNT_FAIL_REGEX.test(normErrDesc)) {
      return { gntStatus: "KHONG_THANH_CONG", gntStatusNote: errDesc }
    }
  }

  const statusText = [
    getTagText(doc, "TRANG_THAI"),
    getTagText(doc, "TT_GDICH"),
    getTagText(doc, "TTHAI"),
    getTagText(doc, "TTHAI_GD"),
    getTagText(doc, "TRANGTHAI_GD"),
    getTagText(doc, "TRANG_THAI_NOP"),
    getTagText(doc, "KET_QUA"),
    getTagText(doc, "KQUA_XLY"),
    getTagText(doc, "NDUNG_TB"),
    getTagText(doc, "GHI_CHU_NH"),
    getTagText(doc, "GHI_CHU_NHTM"),
  ]
    .filter(Boolean)
    .join(" — ")

  if (statusText) {
    const normStatus = stripAccents(statusText).toLowerCase().replace(/\s+/g, " ")
    if (GNT_FAIL_REGEX.test(normStatus)) {
      return { gntStatus: "KHONG_THANH_CONG", gntStatusNote: statusText }
    }
    if (GNT_SUCCESS_REGEX.test(normStatus)) {
      return { gntStatus: "THANH_CONG", gntStatusNote: statusText }
    }
  }

  const sigProps = Array.from(doc.getElementsByTagName("SignatureProperty"))
  const hasNhtmTimeProp = sigProps.some((sp) => /NHTM|BANK|KBNN/i.test(sp.getAttribute("Id") || ""))
  const sigEls = Array.from(doc.getElementsByTagName("Signature"))
  const hasNhtmSigId = sigEls.some((s) => /NHTM|BANK|KBNN/i.test(s.getAttribute("Id") || ""))
  const hasBankCn = signatures.some((s) => BANK_CN_REGEX.test(stripAccents(s.cn).toLowerCase()))
  const soCtu = getTagText(doc, "SO_CTU")
  const ngayNop = getTagText(doc, "NGAY_NOP")

  if (hasNhtmTimeProp || hasNhtmSigId || hasBankCn || Boolean(soCtu) || Boolean(ngayNop)) {
    return { gntStatus: "THANH_CONG", gntStatusNote: "" }
  }

  return {
    gntStatus: "CHUA_XAC_NHAN",
    gntStatusNote: "Chưa có xác nhận từ ngân hàng (NHTM)",
  }
}

export function parseGntXml(doc: Document, fileName: string, lastModified?: number): {
  category: "GNT"
  proposedName: string
  summary: string
  meta: GntMeta
} {
  let submitDate = ""
  const sigProps = Array.from(doc.getElementsByTagName("SignatureProperty"))
  for (const pid of ["TimeSignatureNHTM", "TimeSignatureTCT", "TimeSignature"]) {
    for (const sp of sigProps) {
      if (sp.getAttribute("Id") === pid) {
        const ds = sp.getElementsByTagName("DateTimeStamp")[0]
        if (ds) {
          submitDate = parseCompactDateTime(ds.textContent || "")
          if (submitDate) break
        }
      }
    }
    if (submitDate) break
  }
  if (!submitDate) submitDate = normalizeDateStr(getTagText(doc, "NGAY_LAP"), lastModified)

  const signatures: GntMeta["signatures"] = []
  for (const sEl of Array.from(doc.getElementsByTagName("Signature"))) {
    const subj = sEl.getElementsByTagName("X509SubjectName")[0]?.textContent || ""
    const cn = extractCnFromSubject(subj)
    const dtRaw = sEl.getElementsByTagName("DateTimeStamp")[0]?.textContent || ""
    const dtStr = parseCompactDateTimeFull(dtRaw)
    if (cn || dtStr) signatures.push({ cn: cn || "Đơn vị ký số", dateTime: dtStr })
  }

  const { gntStatus, gntStatusNote } = detectGntStatus(doc, signatures)

  const tongTien = Number(getTagText(doc, "TONG_TIEN")) || 0
  const rows = Array.from(doc.getElementsByTagName("ROW_CTIET")).map((r) => {
    const get = (t: string) => (r.getElementsByTagName(t)[0]?.textContent || "").replace(/\s+/g, " ").trim()
    return {
      soTkTbQd: get("SO_TK_TB_QD"),
      maNdkt: get("MA_NDKT"),
      maChuong: get("MA_CHUONG"),
      kyThue: get("KY_THUE"),
      ndungNop: get("NDUNG_NOP"),
      tienPnop: Number(get("TIEN_PNOP")) || 0,
      ghiChu: get("GHI_CHU"),
    }
  })

  const taxLabels = [...new Set(rows.map((r) => detectGntTaxLabel(r.maNdkt, r.ndungNop, r.ghiChu)))]
  const taxTag =
    taxLabels.length === 1 ? taxLabels[0] : taxLabels.length === 2 ? taxLabels.join("-") : taxLabels.length > 2 ? "NHIEUMUC" : "THUE"
  const shortMoney = formatShortAmount(tongTien)
  const ext = fileName.split(".").pop()?.toLowerCase() || "xml"
  const statusSuffix = gntStatus === "KHONG_THANH_CONG" ? "_KhongThanhCong" : ""
  const statusSummaryTag =
    gntStatus === "KHONG_THANH_CONG"
      ? " | Không thành công"
      : gntStatus === "CHUA_XAC_NHAN"
        ? " | Chưa xác nhận"
        : ""

  return {
    category: "GNT",
    proposedName: `${submitDate}_GNT_${taxTag}_${shortMoney}${statusSuffix}.${ext}`,
    summary: `${formatDateVN(submitDate)} | ${taxTag} | ${formatMoney(tongTien)} đ${statusSummaryTag}`,
    meta: {
      submitDate,
      ngayLap: getTagText(doc, "NGAY_LAP"),
      tongTien,
      taxTag,
      shortMoney,
      gntStatus,
      gntStatusNote,
      hthucNop: getTagText(doc, "HTHUC_NOP") || "CK",
      maNguyenTe: getTagText(doc, "MA_NGUYENTE") || "VND",
      maLoaiThue: getTagText(doc, "MA_LOAI_THUE") || "01",
      mst: getTagText(doc, "MST_NNOP"),
      tenNnop: getTagText(doc, "TEN_NNOP"),
      diaChi: getTagText(doc, "DIACHI_NNOP"),
      tenHuyenNnop: getTagText(doc, "TEN_HUYEN_NNOP"),
      tenTinhNnop: getTagText(doc, "TEN_TINH_NNOP"),
      tenNthay: getTagText(doc, "TEN_NTHAY"),
      mstNthay: getTagText(doc, "MST_NTHAY"),
      diachiNthay: getTagText(doc, "DIACHI_NTHAY"),
      tenHuyenNthay: getTagText(doc, "TEN_HUYEN_NTHAY"),
      tenTinhNthay: getTagText(doc, "TEN_TINH_NTHAY"),
      tenCqt: getTagText(doc, "TEN_CQT"),
      tenCqThu: getTagText(doc, "TEN_CQTHU"),
      maCqThu: getTagText(doc, "MA_CQTHU"),
      tenKbac: getTagText(doc, "TEN_KBAC"),
      tenTinhKbac: getTagText(doc, "TEN_TINH_KBAC"),
      stkThu: getTagText(doc, "STK_THU"),
      tenNhang: getTagText(doc, "TEN_NHANG_NOP"),
      maNhang: getTagText(doc, "MA_NHANG_NOP"),
      stkNhang: getTagText(doc, "STK_NHANG_NOP"),
      tenNhangUnt: getTagText(doc, "TEN_NHANG_UNT"),
      soGnt: getTagText(doc, "SO_GNT"),
      maHieuCtu: getTagText(doc, "MAHIEU_CTU"),
      soCtu: getTagText(doc, "SO_CTU"),
      maThamChieu: getTagText(doc, "MA_THAMCHIEU"),
      signatures,
      rows,
    },
  }
}

export function hasDigitalSignature(xmlText: string): boolean {
  return (
    /<(?:ds:)?Signature\b/i.test(xmlText) ||
    /<(?:ds:)?SignatureValue\b[^>]*>\s*[^<\s]+/i.test(xmlText) ||
    /<(?:ds:)?X509Certificate\b[^>]*>\s*[^<\s]+/i.test(xmlText)
  )
}

function stripXmlSignaturesAndNamespaces(raw: string): string {
  return (raw || "")
    .replace(/<CKyDTu\b[\s\S]*?<\/CKyDTu>/gi, " ")
    .replace(/<(?:ds:)?Signature\b[\s\S]*?<\/(?:ds:)?Signature>/gi, " ")
    .replace(/xmlns(?::[A-Za-z0-9_-]+)?\s*=\s*["'][^"']*["']/gi, " ")
    .replace(/https?:\/\/\S+/gi, " ")
}

export function detectFormCode(maTKhai: string, tenTKhai: string, moTa = ""): string {
  const ma = (maTKhai || "").trim().toUpperCase()
  if (MA_TO_KHAI_MAP[ma]) return MA_TO_KHAI_MAP[ma]
  const cleanedMoTa = stripXmlSignaturesAndNamespaces(moTa)
  const combined = `${tenTKhai || ""} ${cleanedMoTa}`.toUpperCase()
  const asc = stripAccents(combined).toUpperCase()
  if (asc.includes("THUYET MINH") && (asc.includes("BAO CAO TAI CHINH") || asc.includes("BCTC"))) {
    return "TMBCTC"
  }
  if (asc.includes("BAO CAO TAI CHINH")) {
    if (combined.includes("133")) return "BCTC-TT133"
    if (combined.includes("200")) return "BCTC-TT200"
    if (combined.includes("48")) return "BCTC-QD48"
    return "BCTC"
  }
  const patterns = [
    /\b(01\/GTGT|02\/GTGT|05\/KK-TNCN|05\/QTT-TNCN|03\/TNDN|01A\/TNDN|01B\/TNDN|BC26\/AC|BC21\/AC|TB01\/AC|TB02\/AC|TB03\/AC|TB04\/AC|01\/MBAI)\b/,
    /MẪU\s*SỐ\s*[:-]?\s*(?!\d+(?:-\d+)?\/TB[-/])([0-9A-Z]+\/[0-9A-Z-]+)/,
    /\b(?!\d+(?:-\d+)?\/TB[-/])(\d{2}\/[A-Z-]+|(?:BC|TB)\d+\/[A-Z]+)\b/,
  ]
  for (const pat of patterns) {
    const m = combined.match(pat)
    if (m && !/\/TB[-/]/i.test(m[1]) && !/XMLDSIG/i.test(m[1])) return m[1].replace(/\//g, "-")
  }
  if (asc.includes("GIA TRI GIA TANG")) return "01-GTGT"
  if (asc.includes("QUYET TOAN") && asc.includes("THU NHAP CA NHAN")) return "05-QTT-TNCN"
  if (asc.includes("THU NHAP CA NHAN")) return "05-KK-TNCN"
  if (asc.includes("THU NHAP DOANH NGHIEP")) return "03-TNDN"
  return ma ? ma.replace(/[^0-9A-Za-z-]+/g, "-").replace(/^-+|-+$/g, "") : "TO-KHAI"
}

function isQuarterRange(tuNgay: string, denNgay: string): boolean {
  return (
    /^01\/(01|04|07|10)\/\d{4}$/.test((tuNgay || "").trim()) &&
    /^(31\/03|30\/06|30\/09|31\/12)\/\d{4}$/.test((denNgay || "").trim())
  )
}

export function detectNotificationType(text: string): string | null {
  const norm = stripAccents(text || "").toLowerCase().replace(/\s+/g, " ")
  if (norm.includes("khong chap nhan") || norm.includes("tu choi ho so")) return "TB_KhongChapNhan"
  if (
    /(?:v\s*\/\s*v|ve\s+viec)\s*[:.\-]?\s*chap\s+nhan/.test(norm) ||
    /thong\s+bao\s+(?:ve\s+viec\s+)?chap\s+nhan/.test(norm) ||
    /chap\s+nhan\s+(?:viec\s+)?nop\s+ho\s+so/.test(norm) ||
    /da\s+(?:duoc\s+)?(?:co\s+quan\s+thue\s+)?chap\s+nhan/.test(norm) ||
    /01\s*[-_/]\s*2\s*\/\s*tb\s*[-_/]\s*tdt/.test(norm) ||
    norm.includes("chap nhan viec nop") ||
    norm.includes("chap nhan ho so") ||
    norm.includes("chap nhan to khai")
  ) return "TB_ChapNhan"
  if (
    /(?:v\s*\/\s*v|ve\s+viec)\s*[:.\-]?\s*tiep\s+nhan/.test(norm) ||
    /thong\s+bao\s+(?:ve\s+viec\s+)?tiep\s+nhan/.test(norm) ||
    /tiep\s+nhan\s+(?:viec\s+)?nop\s+ho\s+so/.test(norm) ||
    norm.includes("tiep nhan ho so") ||
    norm.includes("tiep nhan to khai") ||
    norm.includes("xac nhan nop ho so") ||
    norm.includes("xac nhan da nop ho so")
  ) return "TB_TiepNhan"
  if (
    norm.includes("thong bao") &&
    (norm.includes("co quan thue") || norm.includes("cuc thue") || norm.includes("chi cuc thue") || norm.includes("thue co so") || norm.includes("tong cuc thue"))
  ) return "TB_CQT"
  return null
}

export function parsePeriodFromText(text: string): { year: string; period: string } {
  const norm = stripAccents(text || "").replace(/\s+/g, " ")
  const romanToInt: Record<string, string> = { I: "1", II: "2", III: "3", IV: "4" }
  const mQ = norm.match(/(?:Quy|Q)\s*([1-4]|I{1,3}|IV)\s*(?:nam|\/|-|\s)\s*(\d{4})/i)
  if (mQ) return { year: mQ[2], period: `Q${romanToInt[mQ[1].toUpperCase()] || mQ[1].toUpperCase()}` }

  const mT = norm.match(/Thang\s*(\d{1,2})\s*(?:nam|\/|-|\s)\s*(\d{4})/i)
  if (mT) return { year: mT[2], period: `T${String(parseInt(mT[1], 10)).padStart(2, "0")}` }

  const mKD = norm.match(/Ky\s*(?:tinh\s*thue|ke\s*khai)\s*[:-]?\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/i)
  if (mKD) {
    const month = parseInt(mKD[2], 10)
    if (month >= 1 && month <= 12) return { year: mKD[3], period: `T${String(month).padStart(2, "0")}` }
    return { year: mKD[3], period: "Ky" }
  }

  const mK = norm.match(/Ky\s*(?:tinh\s*thue|ke\s*khai)\s*[:-]?\s*(\d{1,2})\/(\d{4})/i)
  if (mK) {
    const num = parseInt(mK[1], 10)
    if (num >= 1 && num <= 4) {
      const mRng = norm.match(/(\d{2}\/\d{2}\/\d{4})\s*(?:den|->|-)\s*(?:ngay\s*)?(\d{2}\/\d{2}\/\d{4})/i)
      if (mRng && isQuarterRange(mRng[1], mRng[2])) return { year: mK[2], period: `Q${num}` }
    }
    return { year: mK[2], period: `T${String(num).padStart(2, "0")}` }
  }

  const mY = norm.match(/Ky\s*(?:tinh\s*thue|ke\s*khai)\s*[:-]?\s*(?:Nam\s*)?(\d{4})\b/i)
  if (mY) return { year: mY[1], period: "CaNam" }

  const mRange = norm.match(/Tu\s*ngay\s*(\d{2})\/(\d{2})\/(\d{4})\s*den\s*(?:ngay\s*)?(\d{2})\/(\d{2})\/(\d{4})/i)
  if (mRange && mRange[3] === mRange[6]) {
    const m1 = parseInt(mRange[2], 10), m2 = parseInt(mRange[5], 10), y = mRange[3]
    if ([1, 4, 7, 10].includes(m1) && m2 - m1 === 2) return { year: y, period: `Q${Math.floor((m1 - 1) / 3) + 1}` }
    if (m1 === 1 && m2 === 12) return { year: y, period: "CaNam" }
    if (m1 === m2) return { year: y, period: `T${String(m1).padStart(2, "0")}` }
  }
  return { year: "KhongRoNam", period: "Ky" }
}

export function parseSubmitStatusFromText(text: string, loaiTKhai = "", soLan = 0): string {
  const loaiNorm = stripAccents(loaiTKhai).trim().toLowerCase()
  if (loaiNorm === "b" || loaiNorm.includes("bo sung")) return `BS_L${Math.max(1, soLan)}`
  if (loaiNorm === "c" || loaiNorm.includes("chinh thuc")) return "ChinhThuc"

  const norm = stripAccents(text || "").toLowerCase().replace(/\s+/g, " ")
  const mLoai = norm.match(/loai\s*to\s*khai\s*[:-]?\s*(chinh\s*thuc|bo\s*sung)/)
  if (mLoai) {
    if (mLoai[1].includes("chinh")) return "ChinhThuc"
    const mNum = norm.match(/(?:lan\s*nop\s*hoac\s*lan\s*bo\s*sung|lan\s*bo\s*sung|bo\s*sung\s*lan(?:\s*thu)?)\s*[:-]?\s*(\d+)/)
    return `BS_L${Math.max(1, mNum ? parseInt(mNum[1], 10) : 1)}`
  }
  const mBs = norm.match(/bo sung lan(?:\s*thu)?\s*[:-]?\s*(\d+)/)
  if (mBs && parseInt(mBs[1], 10) > 0) return `BS_L${parseInt(mBs[1], 10)}`
  return "ChinhThuc"
}

export function detectYearAndPeriod(kieuKy: string, kyKKhai: string, tuNgay: string, denNgay: string) {
  const kieu = (kieuKy || "").trim().toUpperCase()
  const ky = (kyKKhai || "").trim()
  const mq = ky.match(/^Q([1-4])\/(\d{4})$/i)
  if (mq) return { year: mq[2], period: `Q${mq[1]}` }
  const mt = ky.match(/^T(\d{1,2})\/(\d{4})$/i)
  if (mt) return { year: mt[2], period: `T${String(parseInt(mt[1], 10)).padStart(2, "0")}` }
  const md = ky.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (md) {
    const month = parseInt(md[2], 10)
    const year = md[3]
    if (month >= 1 && month <= 12) return { year, period: `T${String(month).padStart(2, "0")}` }
    return { year, period: "Ky" }
  }
  let m = ky.match(/^(\d{1,2})\/(\d{4})$/)
  if (m) {
    const num = parseInt(m[1], 10)
    const year = m[2]
    if (kieu === "Q" || (kieu === "" && num >= 1 && num <= 4 && /^01\/(01|04|07|10)\//.test(tuNgay))) {
      return { year, period: `Q${num}` }
    }
    if (kieu === "T" || (num >= 1 && num <= 12)) {
      return { year, period: `T${String(num).padStart(2, "0")}` }
    }
    return { year, period: `K${num}` }
  }
  m = ky.match(/^(\d{4})$/)
  if (m) return { year: m[1], period: "CaNam" }

  const dm = (denNgay || tuNgay || "").trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (dm) {
    const month = parseInt(dm[2], 10)
    if (kieu === "D" && month >= 1 && month <= 12) {
      return { year: dm[3], period: `T${String(month).padStart(2, "0")}` }
    }
    return { year: dm[3], period: kieu === "N" ? "CaNam" : "Ky" }
  }
  const ym = (denNgay || tuNgay || "").match(/(\d{4})/)
  return { year: ym ? ym[1] : "KhongRoNam", period: kieu === "N" ? "CaNam" : "Ky" }
}

export function parseToKhaiXml(doc: Document, fileName: string, rawXml: string, lastModified?: number): {
  category: "TK" | "TB"
  proposedName: string
  summary: string
  meta: ToKhaiMeta
} {
  const maTKhai = getTagText(doc, "maTKhai")
  const maTBao = getTagText(doc, "maTBao")
  const tenTBao = getTagText(doc, "tenTBao") || getTagText(doc, "veViec")
  const toKhaiPhuLuc = getTagText(doc, "tokhai-phuluc")
  const tenTKhai = getTagText(doc, "tenTKhai") || toKhaiPhuLuc || tenTBao
  const moTa = getTagText(doc, "moTa") || getTagText(doc, "NDungTBao")
  const kieuKy = getTagText(doc, "kieuKy")
  const kyKKhai = getTagText(doc, "kyKKhai") || getTagText(doc, "kyTinhThue") || getTagText(doc, "kyThue") || getTagText(doc, "kyKeKhai")
  const tuNgay = getTagText(doc, "tuNgay") || getTagText(doc, "kyKKhaiTuNgay")
  const denNgay = getTagText(doc, "denNgay") || getTagText(doc, "kyKKhaiDenNgay")
  const loaiTKhai = getTagText(doc, "loaiTKhai") || getTagText(doc, "loaiToKhai")
  const soLan = parseInt(getTagText(doc, "soLan") || getTagText(doc, "lanNop") || "0", 10) || 0
  const ngayKy =
    getTagText(doc, "ngayTBao") ||
    getTagText(doc, "ngayChapNhan") ||
    getTagText(doc, "ngayKy") ||
    getTagText(doc, "ngayLapTKhai") ||
    getTagText(doc, "ngayGui") ||
    getTagText(doc, "ngayNop")

  const hasTbTag = Boolean(
    doc.getElementsByTagName("TBao").length ||
    doc.getElementsByTagName("TBaoThue").length ||
    doc.getElementsByTagName("TBaoThueDTu").length ||
    doc.getElementsByTagName("HSoTBao").length ||
    doc.getElementsByTagName("NDungTBao").length ||
    getTagText(doc, "soTBao") ||
    maTBao ||
    tenTBao
  )
  const trangThaiTb = getTagText(doc, "trangThai").toUpperCase()
  const tbTypeFromCode =
    ["843", "450", "440", "448"].includes(maTBao)
      ? "TB_TiepNhan"
      : ["844", "451", "441", "449"].includes(maTBao)
        ? trangThaiTb === "N"
          ? "TB_KhongChapNhan"
          : "TB_ChapNhan"
        : null
  const tbTypeFromHeader = detectNotificationType(`${tenTBao} ${tenTKhai}`)
  const tbTypeFromBody = detectNotificationType(`${moTa} ${rawXml}`)
  const isTB = hasTbTag || (!maTKhai && Boolean(tbTypeFromHeader || tbTypeFromBody))
  // Ưu tiên mã thông báo chuẩn CQT (maTBao) -> tiêu đề thông báo -> nội dung XML (tránh câu trích dẫn "đã tiếp nhận hồ sơ" trong TB Chấp nhận ghi đè)
  const tbType = isTB ? tbTypeFromCode || tbTypeFromHeader || tbTypeFromBody || "TB_CQT" : ""

  const formCode = detectFormCode(maTKhai, toKhaiPhuLuc || tenTKhai, isTB ? `${moTa} ${rawXml}` : moTa)
  let { year, period } = detectYearAndPeriod(kieuKy, kyKKhai, tuNgay, denNgay)
  if (isTB && (year === "KhongRoNam" || period === "Ky")) {
    const parsedFromText = parsePeriodFromText(`${toKhaiPhuLuc} ${tenTKhai} ${moTa} ${rawXml}`)
    if (year === "KhongRoNam" && parsedFromText.year !== "KhongRoNam") year = parsedFromText.year
    if (period === "Ky" && parsedFromText.period !== "Ky") period = parsedFromText.period
  }
  const submitDate = normalizeDateStr(ngayKy, lastModified)
  if (year === "KhongRoNam") {
    const mSubYear = submitDate.match(/^(\d{4})-/)
    if (mSubYear) year = mSubYear[1]
  }
  const submitStatus = parseSubmitStatusFromText(rawXml, loaiTKhai, soLan)
  const hasSig = hasDigitalSignature(rawXml)

  const ext = fileName.split(".").pop()?.toLowerCase() || "xml"
  const proposedName = isTB
    ? `${year}_${period}_${tbType}_${formCode}_${submitStatus}_${submitDate}.${ext}`
    : !hasSig
      ? fileName
      : `${year}_${period}_${formCode}_${submitStatus}_${submitDate}.${ext}`

  let gtgt: GtgtData | null = null
  if (!isTB && formCode === "01-GTGT") {
    const numTag = (tag: string) => {
      const el = doc.getElementsByTagName(tag)[0]
      if (!el || el.children.length > 0) return 0
      return Number((el.textContent || "").trim()) || 0
    }
    let ct27 = numTag("ct27")
    let ct28 = numTag("ct28")
    if (ct27 === 0) ct27 = numTag("ct29") + numTag("ct30") + numTag("ct32") + numTag("ct32a")
    if (ct28 === 0) ct28 = numTag("ct31") + numTag("ct33")
    gtgt = {
      ct21: numTag("ct21"), ct22: numTag("ct22"), ct23: numTag("ct23"),
      ct24: numTag("ct24"), ct25: numTag("ct25"), ct26: numTag("ct26"),
      ct27, ct28, ct37: numTag("ct37"), ct38: numTag("ct38"), ct42: numTag("ct42"),
    }
  }

  const sigLabel = isTB ? "" : hasSig ? " | eTax (Đã ký)" : " | HTKK (Chưa ký)"
  return {
    category: isTB ? "TB" : "TK",
    proposedName,
    summary: isTB
      ? `${year} ${period} | ${tbType} | ${formCode} | ${submitStatus}`
      : `${year} ${period} | ${formCode} | ${submitStatus}${sigLabel}`,
    meta: {
      mst: getTagText(doc, "mst"),
      tenNNT: getTagText(doc, "tenNNT") || getTagText(doc, "tenNNhan"),
      dchiNNT: getTagText(doc, "dchiNNT"),
      tenTKhai,
      formCode,
      year,
      period,
      submitStatus,
      soLan,
      submitDate,
      tbType,
      hasSig,
      gtgt,
    },
  }
}

export function analyzeXmlContent(
  rawXml: string,
  fileName: string,
  opts?: {
    file?: File | null
    handle?: FileSystemFileHandle | null
    parentDirHandle?: FileSystemDirectoryHandle | null
    relPath?: string
    lastModified?: number
  }
): TaxRecord {
  const head = rawXml.slice(0, 300).replace(/^\uFEFF/, "").trimStart().toLowerCase()
  const base = {
    id: crypto.randomUUID(),
    file: opts?.file ?? null,
    handle: opts?.handle ?? null,
    parentDirHandle: opts?.parentDirHandle ?? null,
    relPath: opts?.relPath ?? fileName,
    oldName: fileName,
    rawXml,
    companionPdfs: [] as CompanionPdf[],
  }

  if (head.startsWith("<!doctype html") || head.startsWith("<html")) {
    return {
      ...base, newName: fileName, category: "ERR", status: "LOI_HTML",
      note: "File lỗi HTML (hết phiên eTax), cần tải lại", summary: "Lỗi phiên tải eTax", meta: {}, checked: false,
    }
  }

  const doc = new DOMParser().parseFromString(rawXml, "text/xml")
  const parseErr = doc.getElementsByTagName("parsererror")
  if (parseErr && parseErr.length) {
    return {
      ...base, newName: fileName, category: "ERR", status: "LOI_XML",
      note: "Không đọc được cấu trúc XML", summary: "XML không hợp lệ", meta: {}, checked: false,
    }
  }

  const hasSig = hasDigitalSignature(rawXml)
  const isGnt = Boolean(doc.getElementsByTagName("CHUNGTU").length || doc.getElementsByTagName("CHUNGTU_HDR").length)
  const parsed = isGnt
    ? parseGntXml(doc, fileName, opts?.lastModified)
    : parseToKhaiXml(doc, fileName, rawXml, opts?.lastModified)
  const isFailedGnt = parsed.category === "GNT" && parsed.meta.gntStatus === "KHONG_THANH_CONG"
  const allowRenameWithoutSig = parsed.category === "TB" || isFailedGnt
  const proposedName = hasSig || allowRenameWithoutSig ? parsed.proposedName : fileName
  const alreadyOk = fileName === proposedName

  return {
    ...base,
    newName: proposedName,
    category: parsed.category,
    status: alreadyOk ? "DA_CHUAN" : "DOI_TEN",
    note:
      isFailedGnt
        ? parsed.meta.gntStatusNote || "Giấy nộp thuế không thành công"
        : !hasSig && !allowRenameWithoutSig
          ? "Chưa có chữ ký số — giữ nguyên tên gốc"
          : alreadyOk
            ? "Tên file đã đúng chuẩn"
            : "Sẵn sàng đổi tên",
    summary: parsed.summary,
    meta: parsed.meta,
    checked: !alreadyOk && !isFailedGnt,
  }
}

export async function analyzeXmlFile(
  file: File,
  handle: FileSystemFileHandle | null = null,
  parentDirHandle: FileSystemDirectoryHandle | null = null,
  relPath = ""
): Promise<TaxRecord> {
  return analyzeXmlContent(await file.text(), file.name, {
    file, handle, parentDirHandle, relPath: relPath || file.name, lastModified: file.lastModified,
  })
}

export function hasPendingPdfRename(rec: TaxRecord): boolean {
  const targetPdf = `${getStem(rec.newName)}.pdf`
  return (rec.companionPdfs || []).some((p) => p.file.name !== targetPdf)
}

export function hasPendingRename(rec: TaxRecord): boolean {
  return rec.oldName !== rec.newName || hasPendingPdfRename(rec)
}

export function resolveCollisions(records: TaxRecord[]): TaxRecord[] {
  const usedPerFolder = new Map<string, Set<string>>()
  for (const rec of records) {
    if (rec.category === "ERR") continue
    const folderKey = getFolderKey(rec.relPath)
    if (!usedPerFolder.has(folderKey)) usedPerFolder.set(folderKey, new Set())
    const used = usedPerFolder.get(folderKey)!

    let candidate = rec.newName
    if (used.has(candidate.toLowerCase())) {
      const dotIdx = candidate.lastIndexOf(".")
      const stem = dotIdx > 0 ? candidate.slice(0, dotIdx) : candidate
      const ext = dotIdx > 0 ? candidate.slice(dotIdx) : ""
      let idx = 2
      while (used.has(`${stem}_${idx}${ext}`.toLowerCase())) idx++
      candidate = `${stem}_${idx}${ext}`
    }
    rec.newName = candidate
    const needRename = hasPendingRename(rec)
    rec.status = needRename ? "DOI_TEN" : "DA_CHUAN"
    rec.checked = needRename
    used.add(candidate.toLowerCase())
  }
  return records
}

async function extractPdfText(file: File): Promise<string> {
  try {
    const buf = await file.arrayBuffer()
    const pdf = await pdfjsLib.getDocument({ data: buf }).promise
    let fullText = ""
    const maxPages = Math.min(pdf.numPages, 2)
    for (let i = 1; i <= maxPages; i++) {
      const page = await pdf.getPage(i)
      const content = await page.getTextContent()
      fullText += " " + content.items.map((it) => ("str" in it ? it.str : "")).join(" ")
    }
    return fullText.replace(/\s+/g, " ").trim()
  } catch {
    return ""
  }
}

export async function attachCompanionPdfs(records: TaxRecord[], pdfItems: CompanionPdf[]): Promise<void> {
  const remaining = new Set(pdfItems)
  for (const rec of records) rec.companionPdfs = []

  // Tầng 1: Khớp theo tên trùng hoặc tiền tố cùng thư mục (không nuốt PDF Thông báo CQT)
  const looksLikeTbFileName = (name: string) =>
    /(?:^|[_\-\s])(tb[_\-]|thong\s*bao|chap\s*nhan|tiep\s*nhan|tb-tdt)/i.test(stripAccents(name))

  for (const rec of records) {
    const folder = getFolderKey(rec.relPath)
    const xmlStem = getStem(rec.oldName).toLowerCase()
    const newStem = getStem(rec.newName).toLowerCase()
    for (const p of remaining) {
      if (getFolderKey(p.relPath) !== folder) continue
      const pdfStem = getStem(p.file.name).toLowerCase()
      const exactMatch = pdfStem === xmlStem
      const prefixMatch =
        !looksLikeTbFileName(p.file.name) &&
        (pdfStem.startsWith(xmlStem) || (Boolean(newStem) && pdfStem.startsWith(newStem)))
      if (exactMatch || prefixMatch) {
        rec.companionPdfs!.push(p)
        remaining.delete(p)
      }
    }
  }

  // Tầng 2 & 3: Nhận diện Thông báo CQT độc lập trước, sau đó mới đối chiếu PDF đi kèm
  for (const p of Array.from(remaining)) {
    const text = await extractPdfText(p.file)
    if (!text) continue

    const tbType = detectNotificationType(text)
    if (tbType) {
      let { year, period } = parsePeriodFromText(text)
      const formCode = detectFormCode("", text)
      const submitStatus = parseSubmitStatusFromText(text)
      const mMst = text.match(/m[aã]\s*s[oố]\s*thu[eế]\s*[:-]?\s*(\d{10}(?:-\d{3})?)/i)
      const mSignDate = text.match(/ng[aà]y\s*k[yý]\s*[:-]?\s*(\d{1,2}\/\d{1,2}\/\d{4})/i)
      const mDate =
        mSignDate ||
        text.match(/,\s*ng[aà]y\s+(\d{1,2})\s+th[aá]ng\s+(\d{1,2})\s+n[aă]m\s+(\d{4})/i) ||
        text.match(/ng[aà]y\s+(\d{1,2})\s+th[aá]ng\s+(\d{1,2})\s+n[aă]m\s+(\d{4})/i) ||
        text.match(/\b(\d{2})\/(\d{2})\/(\d{4})\b/)
      const submitDate = normalizeDateStr(mSignDate ? mSignDate[1] : mDate ? mDate[0] : "", p.file.lastModified)
      if (year === "KhongRoNam") {
        const mSubYear = submitDate.match(/^(\d{4})-/)
        if (mSubYear) year = mSubYear[1]
      }
      const proposedName = `${year}_${period}_${tbType}_${formCode}_${submitStatus}_${submitDate}.pdf`
      const alreadyOk = p.file.name === proposedName
      records.push({
        id: crypto.randomUUID(),
        file: p.file,
        handle: p.handle,
        parentDirHandle: p.parentDirHandle,
        relPath: p.relPath,
        oldName: p.file.name,
        newName: proposedName,
        category: "TB",
        status: alreadyOk ? "DA_CHUAN" : "DOI_TEN",
        note: alreadyOk ? "Tên file đã đúng chuẩn" : "Sẵn sàng đổi tên (PDF Thông báo CQT)",
        summary: `${year} ${period} | ${tbType} | ${formCode} | ${submitStatus}`,
        meta: { mst: mMst?.[1] || "", formCode, year, period, submitStatus, submitDate, tbType },
        checked: !alreadyOk,
        rawXml: "",
        isPdfOnly: true,
        companionPdfs: [],
      })
      remaining.delete(p)
      continue
    }

    const pFolder = getFolderKey(p.relPath)
    let matchedRec: TaxRecord | null = null

    for (const rec of records) {
      if (getFolderKey(rec.relPath) !== pFolder || rec.category === "ERR") continue
      const m = rec.meta || {}
      if (rec.category === "GNT") {
        const ids = [m.maHieuCtu, m.soCtu, m.maThamChieu, m.soGnt].filter((v): v is string => Boolean(v && v.length >= 8))
        if (ids.some((id) => text.includes(id))) {
          matchedRec = rec
          break
        }
      } else {
        const hasMst = Boolean(m.mst && text.includes(m.mst))
        const dParts = (m.submitDate || "").split("-")
        const vnDate = dParts.length === 3 ? `${dParts[2]}/${dParts[1]}/${dParts[0]}` : ""
        if (hasMst && vnDate && text.includes(vnDate)) {
          matchedRec = rec
          break
        }
      }
    }

    if (matchedRec) {
      const alreadyAttached = (matchedRec.companionPdfs || []).some(
        (x) => x.file.name === p.file.name && x.file.size === p.file.size
      )
      if (!alreadyAttached) {
        matchedRec.companionPdfs!.push(p)
      }
      remaining.delete(p)
    }
  }
}

function recordDedupKey(r: TaxRecord): string {
  const xml = (r.rawXml || "").trim()
  if (xml) return `xml:${xml}`
  return `file:${r.oldName.toLowerCase()}::${r.file?.size ?? 0}::${r.summary}`
}

/** Gộp hồ sơ mới vào danh sách hiện có: chống trùng, ghép bổ sung PDF đi kèm và tránh trùng tên đầu ra. */
export async function mergeTaxRecords(
  existing: TaxRecord[],
  incoming: TaxRecord[],
  incomingPdfs: CompanionPdf[] = []
): Promise<{
  merged: TaxRecord[]
  addedCount: number
  skippedDupCount: number
  addedPdfOnlyCount: number
  attachedPdfCount: number
}> {
  const merged: TaxRecord[] = existing.map((r) => ({
    ...r,
    companionPdfs: [...(r.companionPdfs || [])],
  }))
  const seen = new Set(merged.map(recordDedupKey))
  const pdfCountBefore = merged.reduce((s, r) => s + (r.companionPdfs?.length || 0), 0)

  let addedCount = 0
  let skippedDupCount = 0
  for (const rec of incoming) {
    const key = recordDedupKey(rec)
    if (seen.has(key)) {
      skippedDupCount++
      continue
    }
    seen.add(key)
    merged.push({ ...rec, companionPdfs: [...(rec.companionPdfs || [])] })
    addedCount++
  }

  const countBeforePdf = merged.length
  if (incomingPdfs.length > 0) {
    const existingPdfSigs = new Set(
      merged.filter((r) => r.isPdfOnly).map((r) => `${r.oldName.toLowerCase()}::${r.file?.size ?? 0}`)
    )
    const freshPdfs = incomingPdfs.filter((p) => {
      const sig = `${p.file.name.toLowerCase()}::${p.file.size}`
      if (existingPdfSigs.has(sig)) {
        skippedDupCount++
        return false
      }
      return true
    })
    if (freshPdfs.length > 0) {
      await attachCompanionPdfs(merged, freshPdfs)
    }
  }

  const addedPdfOnlyCount = Math.max(0, merged.length - countBeforePdf)
  const pdfCountAfter = merged.reduce((s, r) => s + (r.companionPdfs?.length || 0), 0)
  const attachedPdfCount = Math.max(0, pdfCountAfter - pdfCountBefore)

  resolveCollisions(merged)
  return {
    merged,
    addedCount: addedCount + addedPdfOnlyCount,
    skippedDupCount,
    addedPdfOnlyCount,
    attachedPdfCount,
  }
}

export async function renameHandle(
  handle: FileSystemFileHandle,
  parentDirHandle: FileSystemDirectoryHandle,
  oldName: string,
  newName: string
): Promise<FileSystemFileHandle> {
  const hMove = handle as FileSystemFileHandle & { move?: (n: string) => Promise<void> }
  if (typeof hMove.move === "function") {
    await hMove.move(newName)
    return handle
  }
  const newHandle = await parentDirHandle.getFileHandle(newName, { create: true })
  const writable = await newHandle.createWritable()
  await writable.write(await handle.getFile())
  await writable.close()
  await parentDirHandle.removeEntry(oldName)
  return newHandle
}

export async function scanDirectory(
  dirHandle: FileSystemDirectoryHandle,
  prefix = "",
  recursive = true
): Promise<{
  xmls: { file: File; handle: FileSystemFileHandle; parentDirHandle: FileSystemDirectoryHandle; relPath: string }[]
  pdfs: CompanionPdf[]
}> {
  const xmls: { file: File; handle: FileSystemFileHandle; parentDirHandle: FileSystemDirectoryHandle; relPath: string }[] = []
  const pdfs: CompanionPdf[] = []
  const dir = dirHandle as FileSystemDirectoryHandle & {
    entries: () => AsyncIterable<[string, FileSystemFileHandle | FileSystemDirectoryHandle]>
  }
  for await (const [name, handle] of dir.entries()) {
    if (handle.kind === "file") {
      const lower = name.toLowerCase()
      if (lower.endsWith(".xml") || lower.endsWith(".pdf")) {
        const file = await handle.getFile()
        const relPath = prefix ? `${prefix}/${name}` : name
        const item = { file, handle, parentDirHandle: dirHandle, relPath }
        if (lower.endsWith(".xml")) xmls.push(item)
        else pdfs.push(item)
      }
    } else if (handle.kind === "directory" && recursive) {
      if (name.startsWith(".") || name === "File_Loi_Can_Tai_Lai") continue
      const sub = await scanDirectory(handle, prefix ? `${prefix}/${name}` : name, recursive)
      xmls.push(...sub.xmls)
      pdfs.push(...sub.pdfs)
    }
  }
  return { xmls, pdfs }
}
