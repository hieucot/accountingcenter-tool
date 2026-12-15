const XLSX = require('xlsx');
const ExcelJS = require('exceljs');
const path = require('path');

const DEFAULT_INPUT = 'd:\\project\\bang-ke-hkd\\mua_vao\\075077000539 HD mua vao 20261209_133829.xlsx';
const DEFAULT_OUTPUT = 'd:\\project\\bang-ke-hkd\\mua_vao\\075077000539_Bang_ke_chi_tiet_mua_vao_out.xlsx';

const INPUT_PATH = process.argv[2] || DEFAULT_INPUT;
const OUTPUT_PATH = process.argv[3] || DEFAULT_OUTPUT;

const norm = s => String(s || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
const roundHalfUp = n => n >= 0 ? Math.round(n) : -Math.round(Math.abs(n));
const fmtMoney = n => Math.round(n).toLocaleString('en-US');

function excelSerialToUTCDate(v) {
  if (typeof v === 'number' && !isNaN(v)) return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
  if (typeof v === 'string') {
    const m = v.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) return new Date(Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1])));
  }
  return v || '';
}

function parseTaxRate(v) {
  if (v === null || v === undefined || String(v).trim() === '') return { label: 'KCT', rate: 0 };
  if (typeof v === 'number') {
    const r = (v > 0 && v < 1) ? v : v / 100;
    return { label: r, rate: r };
  }
  const s = String(v).trim();
  if (s.toUpperCase() === 'KCT' || s.toUpperCase() === 'KKKNT') return { label: s.toUpperCase(), rate: 0 };
  const m = s.match(/(\d+(?:\.\d+)?)\s*%/);
  if (m) { const r = Number(m[1]) / 100; return { label: r, rate: r }; }
  return { label: s, rate: 0 };
}

const PURCH_SCHEMA = [
  { key: 'kyHieu', aliases: ['Ký hiệu hóa đơn', 'Ký hiệu', 'Ký hiệu HĐ'] },
  { key: 'soHD', aliases: ['Số hóa đơn', 'Số HĐ'] },
  { key: 'ngay', aliases: ['Ngày lập hóa đơn', 'Ngày hóa đơn', 'Ngày HĐ'] },
  { key: 'tenNB', aliases: ['Tên người bán', 'Tên nhà cung cấp', 'Người bán'] },
  { key: 'mstNB', aliases: ['MST người bán', 'Mã số thuế người bán', 'MST'] },
  { key: 'tenHang', aliases: ['Tên hàng hóa, dịch vụ', 'Tên hàng', 'Diễn giải'] },
  { key: 'dvt', aliases: ['Đơn vị tính', 'ĐVT'] },
  { key: 'sl', aliases: ['Số lượng', 'SL'] },
  { key: 'donGia', aliases: ['Đơn giá'] },
  { key: 'ck', aliases: ['Chiết khấu', 'Tiền chiết khấu'] },
  { key: 'thueSuat', aliases: ['Thuế suất', 'TS GTGT'] },
  { key: 'tienHang', aliases: ['Thành tiền chưa thuế', 'Thành tiền'] },
  { key: 'tienThue', aliases: ['Tiền thuế', 'Tiền thuế GTGT'] },
  { key: 'hdTienHang', aliases: ['Tổng tiền chưa thuế'] },
  { key: 'hdTienThue', aliases: ['Tổng tiền thuế'] },
  { key: 'hdThanhToan', aliases: ['Tổng tiền thanh toán'] },
  { key: 'trangThai', aliases: ['Trạng thái hóa đơn', 'Tính chất hóa đơn'] },
];

async function main() {
  console.log('1. Reading input Excel:', INPUT_PATH);
  const wbIn = XLSX.readFile(INPUT_PATH);
  const rawRows = XLSX.utils.sheet_to_json(wbIn.Sheets[wbIn.SheetNames[0]], { header: 1, defval: null });

  let headerRowIdx = 0, bestScore = -1;
  const allAliases = PURCH_SCHEMA.flatMap(f => f.aliases.map(norm));
  for (let i = 0; i < Math.min(15, rawRows.length); i++) {
    const r = (rawRows[i] || []).map(norm);
    const score = r.filter(c => c && allAliases.includes(c)).length;
    if (score > bestScore) { bestScore = score; headerRowIdx = i; }
  }

  const hdr = (rawRows[headerRowIdx] || []).map(v => String(v || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim());
  const hdrNorm = hdr.map(norm);
  const m = {};
  for (const f of PURCH_SCHEMA) {
    m[f.key] = -1;
    for (const al of f.aliases) {
      const idx = hdrNorm.indexOf(norm(al));
      if (idx >= 0) { m[f.key] = idx; break; }
    }
  }

  const val = (r, k) => (m[k] >= 0 && r[m[k]] !== null && r[m[k]] !== undefined) ? r[m[k]] : null;
  const processedRawRows = rawRows.slice(headerRowIdx + 1).map(r => r ? [...r] : []);
  const invoices = new Map();

  for (let idx = 0; idx < processedRawRows.length; idx++) {
    const r = processedRawRows[idx];
    if (!r || (val(r, 'kyHieu') === null && val(r, 'soHD') === null && val(r, 'tenHang') === null)) continue;
    const kyHieu = String(val(r, 'kyHieu') || '').trim();
    const soHD = val(r, 'soHD');
    const invKey = `${kyHieu}||${soHD}`;
    if (!invoices.has(invKey)) {
      invoices.set(invKey, {
        invKey, kyHieu, soHD, ngay: excelSerialToUTCDate(val(r, 'ngay')),
        tenNB: String(val(r, 'tenNB') || '').trim(), mstNB: String(val(r, 'mstNB') || '').trim(),
        trangThai: String(val(r, 'trangThai') || '').trim(),
        hdTienHang: null, hdTienThue: null, hdThanhToan: null, rows: [],
      });
    }
    const inv = invoices.get(invKey);
    const hTH = val(r, 'hdTienHang'), hTT = val(r, 'hdTienThue'), hPay = val(r, 'hdThanhToan');
    if (inv.hdTienHang === null && hTH !== null && hTH !== '') inv.hdTienHang = Number(hTH);
    if (inv.hdTienThue === null && hTT !== null && hTT !== '') inv.hdTienThue = Number(hTT);
    if (inv.hdThanhToan === null && hPay !== null && hPay !== '') inv.hdThanhToan = Number(hPay);
    inv.rows.push({ rawIdx: idx, r });
  }

  const detailRows = [], reconRows = [];
  let sumRawTH = 0, sumRawTax = 0, sumOutTH = 0, sumOutTax = 0, sumHdTH = 0, sumHdTax = 0, sumHdPay = 0;

  for (const inv of invoices.values()) {
    const notesInv = [];
    if (inv.kyHieu) notesInv.push(`KH: ${inv.kyHieu}`);
    if (inv.trangThai.toLowerCase().includes('thay thế')) notesInv.push('Hóa đơn thay thế');

    const itemObjs = [];
    for (const { rawIdx, r } of inv.rows) {
      const rawTT = val(r, 'tienHang');
      const tenHang = String(val(r, 'tenHang') || '').trim();
      if (rawTT === null || rawTT === '') {
        if (tenHang && itemObjs.length > 0) itemObjs[itemObjs.length - 1].notes.push(tenHang);
        continue;
      }
      const tt = Number(rawTT) || 0;
      const tax = Number(val(r, 'tienThue')) || 0;
      sumRawTH += tt; sumRawTax += tax;

      const tsObj = parseTaxRate(val(r, 'thueSuat'));
      const ckLine = Number(val(r, 'ck')) || 0;
      const itemNotes = [...notesInv];
      if (ckLine > 0) itemNotes.push('CK dòng');

      itemObjs.push({
        rawIdx, r, tenHang,
        dvt: String(val(r, 'dvt') || '').trim(),
        sl: Number(val(r, 'sl')) || 0,
        donGia: Number(val(r, 'donGia')) || 0,
        tt, tsLabel: tsObj.label, tsRate: tsObj.rate,
        tax: roundHalfUp(tax), notes: itemNotes,
      });
    }

    if (inv.hdTienHang !== null) {
      const curSumTH = itemObjs.reduce((s, it) => s + it.tt, 0);
      if (Math.abs(curSumTH - inv.hdTienHang) > 1) {
        for (const it of itemObjs) {
          const up = it.tenHang.toUpperCase();
          if ((up.includes('CHIẾT KHẤU') || up.includes('CKTM')) && it.tt > 0) {
            it.tt = -it.tt;
            if (it.tax > 0) it.tax = -it.tax;
            it.notes.push('CKTM (đã đổi dấu âm)');
            if (m.tienHang >= 0) it.r[m.tienHang] = it.tt;
            if (m.tienThue >= 0) it.r[m.tienThue] = it.tax;
          }
        }
      }
    }

    if (inv.hdTienThue !== null) {
      let curSumTax = itemObjs.reduce((s, it) => s + it.tax, 0);
      const taxDiff = curSumTax - inv.hdTienThue;
      if (taxDiff > 1) {
        for (const it of itemObjs) {
          const up = it.tenHang.toUpperCase();
          if ((up.includes('CHIẾT KHẤU') || up.includes('CKTM')) && it.tt < 0 && it.tax === 0) {
            const impliedRate = Math.round((taxDiff / Math.abs(it.tt)) * 100) / 100;
            if (impliedRate > 0 && impliedRate <= 0.15) {
              it.tsRate = impliedRate;
              it.tsLabel = impliedRate;
              it.tax = -roundHalfUp(Math.abs(it.tt) * impliedRate);
              it.notes.push(`Gán thuế CKTM ${(impliedRate * 100).toFixed(0)}%`);
              if (m.thueSuat >= 0) it.r[m.thueSuat] = `${(impliedRate * 100).toFixed(0)}%`;
              if (m.tienThue >= 0) it.r[m.tienThue] = it.tax;
            }
          }
        }
      }
      curSumTax = itemObjs.reduce((s, it) => s + it.tax, 0);
      const remTax = roundHalfUp(inv.hdTienThue - curSumTax);
      if (remTax !== 0 && Math.abs(remTax) <= 5 && itemObjs.length > 0) {
        let maxIdx = 0;
        for (let k = 1; k < itemObjs.length; k++) {
          if (Math.abs(itemObjs[k].tax) > Math.abs(itemObjs[maxIdx].tax)) maxIdx = k;
        }
        itemObjs[maxIdx].tax += remTax;
        itemObjs[maxIdx].notes.push(`Bù làm tròn thuế (${remTax > 0 ? '+' : ''}${remTax}đ)`);
        if (m.tienThue >= 0) itemObjs[maxIdx].r[m.tienThue] = itemObjs[maxIdx].tax;
      }
    }

    let invOutTH = 0, invOutTax = 0;
    for (const it of itemObjs) {
      invOutTH += it.tt; invOutTax += it.tax;
      detailRows.push({
        soHD: inv.soHD, ngay: inv.ngay, tenKH: inv.tenNB, mst: inv.mstNB,
        tenHang: it.tenHang, dvt: it.dvt, sl: it.sl, donGia: it.donGia,
        tt: it.tt, tsLabel: it.tsLabel, tax: it.tax, ghiChu: it.notes.join(' | '),
      });
    }
    sumOutTH += invOutTH; sumOutTax += invOutTax;
    const hTH = inv.hdTienHang ?? invOutTH;
    const hTax = inv.hdTienThue ?? invOutTax;
    const hPay = inv.hdThanhToan ?? (hTH + hTax);
    sumHdTH += hTH; sumHdTax += hTax; sumHdPay += hPay;

    reconRows.push({
      kyHieu: inv.kyHieu, soHD: inv.soHD, ngay: inv.ngay, tenNB: inv.tenNB,
      outTH: invOutTH, hdTH: hTH, diffTH: invOutTH - hTH,
      outTax: invOutTax, hdTax: hTax, diffTax: invOutTax - hTax,
      outPay: invOutTH + invOutTax, hdPay: hPay, diffPay: (invOutTH + invOutTax) - hPay,
    });
  }

  console.log(`2. Invoices: ${reconRows.length} | Tiền hàng: ${fmtMoney(sumOutTH)} | Thuế: ${fmtMoney(sumOutTax)} | Tổng TT: ${fmtMoney(sumOutTH + sumOutTax)} | Mismatches: ${reconRows.filter(r => r.diffPay !== 0).length}`);

  const wbOut = new ExcelJS.Workbook();
  const headerFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } };
  const headerFont = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
  const baseFont = { name: 'Calibri', size: 11 };
  const boldFont = { name: 'Calibri', size: 11, bold: true };
  const borderThin = { top: { style: 'thin', color: { argb: 'FFD9D9D9' } }, left: { style: 'thin', color: { argb: 'FFD9D9D9' } }, bottom: { style: 'thin', color: { argb: 'FFD9D9D9' } }, right: { style: 'thin', color: { argb: 'FFD9D9D9' } } };

  const wsDetail = wbOut.addWorksheet('Chi tiết', { views: [{ state: 'frozen', ySplit: 1 }] });
  const h1 = wsDetail.addRow(['Số hóa đơn', 'Ngày hóa đơn', 'Tên khách hàng', 'Mã số thuế', 'Tên hàng', 'Đơn vị tính', 'Số lượng', 'Đơn giá', 'Thành tiền', 'Thuế suất', 'Tiền thuế GTGT', 'Tổng tiền thanh toán', 'Ghi chú']);
  h1.eachCell(c => { c.fill = headerFill; c.font = headerFont; c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }; c.border = borderThin; });
  h1.height = 24;

  for (let i = 0; i < detailRows.length; i++) {
    const d = detailRows[i], rIdx = i + 2;
    const row = wsDetail.addRow([
      d.soHD, d.ngay, d.tenKH, d.mst, d.tenHang, d.dvt, d.sl, d.donGia, d.tt, d.tsLabel, d.tax,
      { formula: `I${rIdx}+K${rIdx}`, result: d.tt + d.tax }, d.ghiChu,
    ]);
    row.font = baseFont;
    row.getCell(2).numFmt = 'dd/mm/yyyy';
    row.getCell(7).numFmt = '#,##0.##'; row.getCell(8).numFmt = '#,##0.##'; row.getCell(9).numFmt = '#,##0';
    if (typeof d.tsLabel === 'number') row.getCell(10).numFmt = '0%';
    row.getCell(11).numFmt = '#,##0'; row.getCell(12).numFmt = '#,##0';
  }
  wsDetail.autoFilter = { from: 'A1', to: `M${detailRows.length + 1}` };
  wsDetail.columns = [{ width: 12 }, { width: 13 }, { width: 32 }, { width: 14 }, { width: 38 }, { width: 11 }, { width: 11 }, { width: 14 }, { width: 15 }, { width: 11 }, { width: 15 }, { width: 18 }, { width: 30 }];

  const wsRaw = wbOut.addWorksheet('Gốc đã xử lý', { views: [{ state: 'frozen', ySplit: 1 }] });
  const hRaw = wsRaw.addRow(hdr);
  hRaw.eachCell(c => { c.fill = headerFill; c.font = headerFont; });
  for (const r of processedRawRows) wsRaw.addRow(r);

  const wsRecon = wbOut.addWorksheet('Đối chiếu lệch');
  wsRecon.addRow(['BÁO CÁO ĐỐI CHIẾU & XỬ LÝ SỐ LIỆU BẢNG KÊ MUA VÀO']).font = { name: 'Calibri', size: 14, bold: true };
  wsRecon.addRow([]);
  const rSumHdr = wsRecon.addRow(['Chỉ tiêu kiểm tra', 'Tổng gốc (trước xử lý)', 'Tổng sau xử lý (Chi tiết)', 'Tổng theo hóa đơn (Header)', 'Chênh lệch sau xử lý']);
  rSumHdr.eachCell(c => { c.fill = headerFill; c.font = headerFont; c.border = borderThin; });
  const dLast = detailRows.length + 1;
  const sumMetrics = [
    ['Thành tiền chưa thuế', sumRawTH, { formula: `SUM('Chi tiết'!$I$2:$I$${dLast})`, result: sumOutTH }, sumHdTH],
    ['Tiền thuế GTGT', sumRawTax, { formula: `SUM('Chi tiết'!$K$2:$K$${dLast})`, result: sumOutTax }, sumHdTax],
    ['Tổng tiền thanh toán', sumRawTH + sumRawTax, { formula: `SUM('Chi tiết'!$L$2:$L$${dLast})`, result: sumOutTH + sumOutTax }, sumHdPay],
  ];
  sumMetrics.forEach((mRow, idx) => {
    const rIdx = 4 + idx;
    const row = wsRecon.addRow([mRow[0], mRow[1], mRow[2], mRow[3], { formula: `C${rIdx}-D${rIdx}` }]);
    row.font = boldFont; row.eachCell(c => { c.border = borderThin; });
    [2, 3, 4, 5].forEach(c => row.getCell(c).numFmt = '#,##0');
  });
  wsRecon.addRow([]);
  const invHdr = wsRecon.addRow(['Ký hiệu', 'Số hóa đơn', 'Ngày', 'Tên người bán', 'Tiền hàng (CT)', 'Tiền hàng (HD)', 'Lệch hàng', 'Thuế (CT)', 'Thuế (HD)', 'Lệch thuế', 'Tổng TT (CT)', 'Tổng TT (HD)', 'Lệch TT']);
  invHdr.eachCell(c => { c.fill = headerFill; c.font = headerFont; c.border = borderThin; });
  for (const r of reconRows) {
    const row = wsRecon.addRow([r.kyHieu, r.soHD, r.ngay, r.tenNB, r.outTH, r.hdTH, r.diffTH, r.outTax, r.hdTax, r.diffTax, r.outPay, r.hdPay, r.diffPay]);
    row.font = baseFont; row.getCell(3).numFmt = 'dd/mm/yyyy';
    [5, 6, 7, 8, 9, 10, 11, 12, 13].forEach(c => row.getCell(c).numFmt = '#,##0');
  }
  wsRecon.columns = [{ width: 22 }, { width: 14 }, { width: 14 }, { width: 30 }, { width: 16 }, { width: 16 }, { width: 12 }, { width: 15 }, { width: 15 }, { width: 12 }, { width: 16 }, { width: 16 }, { width: 12 }];

  console.log('3. Writing output:', OUTPUT_PATH);
  await wbOut.xlsx.writeFile(OUTPUT_PATH);
  console.log('DONE!');
}

main().catch(err => { console.error(err); process.exit(1); });
