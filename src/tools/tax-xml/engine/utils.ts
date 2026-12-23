export function stripAccents(str: string): string {
  return (str || "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
}

export function escHtml(str: unknown): string {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

export function formatMoney(n: number | string): string {
  const num = Number(n) || 0
  return num.toLocaleString("vi-VN")
}

export function formatShortAmount(amount: number): string {
  const n = Number(amount)
  if (!Number.isFinite(n) || n <= 0) return "0d"
  const fmt = (val: number) => String(Math.round(val * 100) / 100)
  if (n >= 1_000_000_000) return fmt(n / 1_000_000_000) + "ty"
  if (n >= 1_000_000) return fmt(n / 1_000_000) + "tr"
  if (n >= 1_000) return fmt(n / 1_000) + "k"
  return Math.round(n) + "d"
}

export function numberToVietnameseWords(number: number): string {
  const n = Math.floor(Number(number) || 0)
  if (n === 0) return "Không đồng"
  const digits = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"]
  const units = ["", "nghìn", "triệu", "tỷ", "nghìn tỷ", "triệu tỷ"]

  function readThree(num: number, full: boolean) {
    const tram = Math.floor(num / 100)
    const chuc = Math.floor((num % 100) / 10)
    const donvi = num % 10
    let res = ""
    if (tram > 0 || full) {
      res += digits[tram] + " trăm "
      if (chuc === 0 && donvi > 0) res += "linh "
    }
    if (chuc > 1) {
      res += digits[chuc] + " mươi "
      if (donvi === 1) res += "mốt "
      else if (donvi === 5) res += "lăm "
      else if (donvi > 0) res += digits[donvi] + " "
    } else if (chuc === 1) {
      res += "mười "
      if (donvi === 5) res += "lăm "
      else if (donvi > 0) res += digits[donvi] + " "
    } else if (donvi > 0) {
      res += digits[donvi] + " "
    }
    return res.trim()
  }

  let temp = n
  const groups: number[] = []
  while (temp > 0) {
    groups.push(temp % 1000)
    temp = Math.floor(temp / 1000)
  }
  const out: string[] = []
  for (let i = groups.length - 1; i >= 0; i--) {
    if (groups[i] > 0) {
      out.push(readThree(groups[i], i < groups.length - 1) + (units[i] ? " " + units[i] : ""))
    }
  }
  const joined = out.join(" ").replace(/\s+/g, " ").trim()
  return joined.charAt(0).toUpperCase() + joined.slice(1) + " đồng chẵn"
}

export function getTagText(doc: Document | Element, tagName: string): string {
  const els = doc.getElementsByTagName(tagName)
  if (!els || !els.length) return ""
  return (els[0].textContent || "").replace(/\s+/g, " ").trim()
}

export function parseCompactDateTime(str: string): string {
  const m = String(str || "").trim().match(/^(\d{2})(\d{2})(\d{4})/)
  return m ? `${m[3]}-${m[2]}-${m[1]}` : ""
}

export function parseCompactDateTimeFull(str: string): string {
  const m = String(str || "").trim().match(/^(\d{2})(\d{2})(\d{4})(\d{2})(\d{2})(\d{2})/)
  return m ? `${m[1]}/${m[2]}/${m[3]} ${m[4]}:${m[5]}:${m[6]}` : ""
}

export function normalizeDateStr(str: string, fallbackDate?: number): string {
  const s = String(str || "").trim()
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/)
  if (m) return `${m[3]}-${m[2]}-${m[1]}`
  m = s.match(/ng[aà]y\s+(\d{1,2})\s+th[aá]ng\s+(\d{1,2})\s+n[aă]m\s+(\d{4})/i)
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`
  if (fallbackDate) return new Date(fallbackDate).toISOString().slice(0, 10)
  return "KhongRoNgay"
}

/** Định dạng chuỗi ngày YYYY-MM-DD (hoặc DD/MM/YYYY) sang DD/MM/YYYY để hiển thị. */
export function formatDateVN(dateStr: string): string {
  const s = String(dateStr || "").trim()
  if (!s || s === "KhongRoNgay") return s
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`
  const vn = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/)
  if (vn) return `${vn[1].padStart(2, "0")}/${vn[2].padStart(2, "0")}/${vn[3]}`
  return s
}

/** Chuyển chuỗi YYYY-MM-DD sang đối tượng Date UTC để xuất ô ngày chuẩn trong Excel. */
export function isoToUtcDate(dateStr: string): Date | null {
  const m = String(dateStr || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return null
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
}

export function getStem(filename: string): string {
  const idx = filename.lastIndexOf(".")
  return idx > 0 ? filename.slice(0, idx) : filename
}

export function getFolderKey(relPath: string): string {
  const idx = relPath.lastIndexOf("/")
  return idx > 0 ? relPath.slice(0, idx) : ""
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
