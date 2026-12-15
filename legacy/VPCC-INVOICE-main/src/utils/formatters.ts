/**
 * Format currency number to Vietnamese Dong string (e.g. 500,000 đ)
 */
export function formatVND(amount: number | string | undefined): string {
  if (amount === undefined || amount === null || isNaN(Number(amount))) {
    return '0 ₫';
  }
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(Number(amount));
}

/**
 * Format plain number with thousand separators (e.g. 500,000)
 */
export function formatNumber(amount: number | string | undefined): string {
  if (amount === undefined || amount === null || isNaN(Number(amount))) {
    return '0';
  }
  return new Intl.NumberFormat('vi-VN', {
    maximumFractionDigits: 0,
  }).format(Number(amount));
}

/**
 * Format date to standard DD/MM/YYYY
 */
export function getTodayFormatted(): string {
  const now = new Date();
  const day = String(now.getDate()).padStart(2, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const year = now.getFullYear();
  return `${day}/${month}/${year}`;
}

/**
 * Calculate VAT amount given unit price and VAT rate
 */
export function calculateVAT(price: number, vatRate: number = 8): number {
  return Math.round((price * vatRate) / 100);
}

/**
 * Standardize contract description for notary invoice
 * Enforces requirement: when there is husband and wife, format strictly as:
 * "Phí công chứng [Tên HĐ] giữa vợ chồng ông [Tên chồng] cùng bà [Tên vợ] với [Bên B]"
 */
export function standardizeContractDesc(desc: string): string {
  if (!desc || typeof desc !== 'string') return desc || '';
  let text = desc.trim();

  // Pattern 1: 'giữa bà Y và/cùng chồng là ông X với' -> 'giữa vợ chồng ông X cùng bà Y với'
  text = text.replace(
    /giữa\s+(?:bà\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)\s+(?:và|cùng)\s+chồng(?:\s+là)?\s+(?:ông\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)\s+(với|đối\s+với|cho\b)/i,
    (m, p1, p2, p3) => 'giữa vợ chồng ông ' + p2.trim().replace(/^(?:ông|bà)\s+/i, '') + ' cùng bà ' + p1.trim().replace(/^(?:ông|bà)\s+/i, '') + ' ' + p3
  );

  // Pattern 2: 'giữa ông X và/cùng vợ là bà Y với' -> 'giữa vợ chồng ông X cùng bà Y với'
  text = text.replace(
    /giữa\s+(?:ông\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)\s+(?:và|cùng)\s+vợ(?:\s+là)?\s+(?:bà\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)\s+(với|đối\s+với|cho\b)/i,
    (m, p1, p2, p3) => 'giữa vợ chồng ông ' + p1.trim().replace(/^(?:ông|bà)\s+/i, '') + ' cùng bà ' + p2.trim().replace(/^(?:ông|bà)\s+/i, '') + ' ' + p3
  );

  // Pattern 3: 'giữa vợ chồng (ông X) (và/với/,/cùng) (bà Y) với' -> 'giữa vợ chồng ông X cùng bà Y với'
  text = text.replace(
    /giữa\s+vợ\s+chồng\s+(?:ông\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)\s*(?:,|và|với|cùng)\s+(?:bà\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)\s+(với|đối\s+với|cho\b)/i,
    (m, p1, p2, p3) => 'giữa vợ chồng ông ' + p1.trim().replace(/^(?:ông|bà)\s+/i, '') + ' cùng bà ' + p2.trim().replace(/^(?:ông|bà)\s+/i, '') + ' ' + p3
  );

  // Pattern 4: Bên B có 'với bà Y cùng chồng là ông X' -> 'với vợ chồng ông X cùng bà Y'
  text = text.replace(
    /với\s+(?:bà\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)\s+(?:và|cùng)\s+chồng(?:\s+là)?\s+(?:ông\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)(?:$|([,\.\n]))/i,
    (m, p1, p2, p3) => 'với vợ chồng ông ' + p2.trim().replace(/^(?:ông|bà)\s+/i, '') + ' cùng bà ' + p1.trim().replace(/^(?:ông|bà)\s+/i, '') + (p3 || '')
  );

  // Pattern 5: Bên B có 'với ông X cùng/và vợ là bà Y' -> 'với vợ chồng ông X cùng bà Y'
  text = text.replace(
    /với\s+(?:ông\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)\s+(?:và|cùng)\s+vợ(?:\s+là)?\s+(?:bà\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)(?:$|([,\.\n]))/i,
    (m, p1, p2, p3) => 'với vợ chồng ông ' + p1.trim().replace(/^(?:ông|bà)\s+/i, '') + ' cùng bà ' + p2.trim().replace(/^(?:ông|bà)\s+/i, '') + (p3 || '')
  );

  // Pattern 6: Bên B có 'với vợ chồng (ông X) (và/với/,/cùng) (bà Y)' -> 'với vợ chồng ông X cùng bà Y'
  text = text.replace(
    /với\s+vợ\s+chồng\s+(?:ông\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)\s*(?:,|và|với|cùng)\s+(?:bà\s+)?([A-ZÀ-Ỹa-zà-ỹ\s]+?)(?:$|([,\.\n]))/i,
    (m, p1, p2, p3) => 'với vợ chồng ông ' + p1.trim().replace(/^(?:ông|bà)\s+/i, '') + ' cùng bà ' + p2.trim().replace(/^(?:ông|bà)\s+/i, '') + (p3 || '')
  );

  // Standardize any leftover 'vợ chồng ông X và bà Y'
  text = text.replace(/vợ\s+chồng\s+ông\s+([A-ZÀ-Ỹa-zà-ỹ\s]+?)\s+và\s+bà\s+/gi, 'vợ chồng ông $1 cùng bà ');

  return text;
}

/**
 * Clean person name: strip prefixes, numbering, and trailing details
 */
export function cleanPersonName(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  let n = raw.trim().toUpperCase();
  // Strip numbering like "1. ", "2. ", "1/ ", "5) "
  n = n.replace(/^[\d\.\)\/\-\s]+/, '');
  // Strip common prefixes
  n = n.replace(/^(?:VỢ CHỒNG\s+)?(?:ÔNG|BÀ|ANH|CHỊ|CỤ)\s+/i, '');
  // Strip trailing metadata such as "SINH NGÀY...", "NĂM SINH...", "CCCD...", "CMND...", "NƠI CƯ TRÚ...", "ĐỊA CHỈ..."
  n = n.replace(/\s+(?:SINH NGÀY|NĂM SINH|CĂN CƯỚC|CCCD|CMND|HỘ CHIẾU|NƠI CƯ TRÚ|ĐỊA CHỈ|HỘ KHẨU|QUỐC TỊCH|DÂN TỘC)[\s\S]*$/i, '');
  // Strip trailing punctuation
  n = n.replace(/[,\.\:\;\-]+$/, '').trim();
  return n;
}

/**
 * Clean address: extracts ONLY the official administrative address.
 * Strips prefixes like "Nơi cư trú:", removes trailing "Nơi tạm trú...", "Nơi ở hiện tại...",
 * "Địa chỉ trên GCN...".
 * If the contract writes "(nay là ...)" or "(hiện nay là ...)", takes the new administrative unit inside!
 */
export function cleanAddress(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  let addr = raw.trim();

  // Strip prefixes like "Nơi cư trú:", "Địa chỉ thường trú:", "Nơi ĐKHKTT:", "Thường trú:"
  addr = addr.replace(/^(?:Nơi cư trú|Địa chỉ thường trú|Địa chỉ|Thường trú|Nơi ĐKHKTT|HKTT|Cư trú)\s*[:：\-\.]\s*/i, '');

  // Strip trailing notes: "Nơi tạm trú...", "Nơi ở hiện tại...", "Địa chỉ trên Giấy chứng nhận...", "Địa chỉ trên GCN..."
  addr = addr.replace(/\s*(?:Nơi tạm trú|Nơi ở hiện tại|Tạm trú|Hiện tại|Địa chỉ trên Giấy chứng nhận|Địa chỉ trên GCN|GCN QSDĐ)[\s\S]*$/i, '');

  // If address has '(nay là ...)' or '(hiện nay là ...)', extract the current updated address
  // Example: "Ấp Xóm Gốc, xã Long An, huyện Long Thành, tỉnh Đồng Nai (nay là Tổ 14, ấp Xóm Gốc, phường Long Thành, thành phố Đồng Nai)"
  // -> "Tổ 14, ấp Xóm Gốc, phường Long Thành, thành phố Đồng Nai"
  const nayLaMatch = addr.match(/\(\s*(?:nay\s+là|hiện\s+nay\s+là)\s*[:：]?\s*([^)]+)\)/i);
  if (nayLaMatch && nayLaMatch[1]) {
    addr = nayLaMatch[1].trim();
  }

  // Also remove any remaining parentheses enclosing "(nay là ...)" or other notes
  addr = addr.replace(/\(\s*(?:nay\s+là|hiện\s+nay\s+là)\s*[:：]?\s*([^)]+)\)/gi, '$1');

  // Strip trailing punctuation
  addr = addr.replace(/[,\.\;\:\-]+$/, '').trim();

  return addr;
}
