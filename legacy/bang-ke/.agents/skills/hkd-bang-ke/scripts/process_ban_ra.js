const XLSX = require('xlsx');
const ExcelJS = require('exceljs');

const INPUT_PATH = 'd:\\project\\bang-ke-hkd\\ban_ra\\BangKeChiTiet_01102026-31122026_075077000539_20261209161110922.xlsx';
const MASP_PATH = 'd:\\project\\bang-ke-hkd\\ban_ra\\MASP.xlsx';
const OUTPUT_PATH = 'd:\\project\\bang-ke-hkd\\ban_ra\\075077000539_Bang_ke_chi_tiet_ban_ra_v2.xlsx';

function excelSerialToUTCDate(serial) {
  if (typeof serial === 'number' && !isNaN(serial)) {
    return new Date(Date.UTC(1899, 11, 30) + Math.round(serial) * 86400000);
  }
  if (typeof serial === 'string' && /^\d{2}\/\d{2}\/\d{4}$/.test(serial.trim())) {
    const [d, m, y] = serial.trim().split('/').map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  }
  return serial || '';
}

function roundHalfUp(num) {
  return num >= 0 ? Math.round(num) : -Math.round(Math.abs(num));
}

function fmtMoney(n) {
  return Math.round(n).toLocaleString('en-US');
}

function loadMaspLookup() {
  const wbM = XLSX.readFile(MASP_PATH);
  const rowsM = XLSX.utils.sheet_to_json(wbM.Sheets[wbM.SheetNames[0]], { header: 1, defval: null });
  const byCode = new Map();
  const byName = new Map();

  for (let i = 1; i < rowsM.length; i++) {
    const r = rowsM[i];
    const ma = r[2] ? String(r[2]).trim() : '';
    const barcode = r[3] ? String(r[3]).trim() : '';
    const ten = r[4] ? String(r[4]).trim() : '';
    const tax = r[5] ? String(r[5]).trim() : '';
    let cat = '';
    if (tax.includes('1%')) cat = 'TM';
    else if (tax.includes('3%')) cat = 'SX';
    else continue;

    if (ma) byCode.set(ma.toUpperCase(), cat);
    if (barcode) byCode.set(barcode.toUpperCase(), cat);
    if (ten) byName.set(ten.toUpperCase(), cat);
  }
  return { byCode, byName };
}

function classifyProduct(maHang, tenHang, masp) {
  const ma = (maHang || '').trim().toUpperCase();
  const ten = (tenHang || '').trim().toUpperCase();

  if (ten.includes('CHO THUÊ MẶT BẰNG')) {
    return { maNganh: 'BDS', source: 'Quy tắc BDS' };
  }
  if (ma && masp.byCode.has(ma)) {
    return { maNganh: masp.byCode.get(ma), source: 'MASP.xlsx (Mã hàng)' };
  }
  if (ten && masp.byName.has(ten)) {
    return { maNganh: masp.byName.get(ten), source: 'MASP.xlsx (Tên hàng)' };
  }
  // Fallback for items not present in MASP.xlsx
  if (ma === 'BK038' || ten.includes('RON BIỂN')) {
    return { maNganh: 'TM', source: 'Ngoài MASP (tự phân loại)' };
  }
  if (/^(BB|BK|CF|COM|PHT|SP)/.test(ma)) {
    return { maNganh: 'SX', source: 'Ngoài MASP (tự phân loại)' };
  }
  return { maNganh: 'TM', source: 'Ngoài MASP (tự phân loại)' };
}

async function main() {
  console.log('0. Loading MASP.xlsx...');
  const masp = loadMaspLookup();

  console.log('1. Reading input Excel...');
  const wbIn = XLSX.readFile(INPUT_PATH);
  const wsIn = wbIn.Sheets[wbIn.SheetNames[0]];
  const rawRows = XLSX.utils.sheet_to_json(wsIn, { header: 1, defval: null });

  const invoices = new Map();
  const productStats = new Map();
  let totalRawAmount = 0;

  for (let i = 4; i < rawRows.length; i++) {
    const r = rawRows[i];
    if (r[0] === null && r[1] === null && r[2] === null) continue;

    const kyHieu = r[1] ? String(r[1]).trim() : '';
    const maHD = r[2] ? String(r[2]).trim() : '';
    const soHD = r[3] !== null && r[3] !== undefined && r[3] !== '' ? r[3] : 0;
    const invKey = (soHD === 0 || soHD === '0') ? `${kyHieu}||${maHD}||0` : `${kyHieu}||${soHD}`;

    const ngay = excelSerialToUTCDate(r[4]);
    const tinhChat = r[5] ? String(r[5]).trim() : 'Hóa đơn gốc';
    const trangThaiCQT = r[6] ? String(r[6]).trim() : '';
    const mst = r[8] ? String(r[8]).trim() : '';
    const tenKH = r[9] ? String(r[9]).trim() : '';
    const hoTenMua = r[11] ? String(r[11]).trim() : '';
    const khachHang = tenKH || hoTenMua;

    const maHang = r[21] ? String(r[21]).trim() : '';
    const tenHang = r[22] ? String(r[22]).trim() : '';
    const dvt = r[23] ? String(r[23]).trim() : '';
    const sl = Number(r[24]) || 0;
    const donGia = Number(r[25]) || 0;
    const thanhTien = Number(r[26]) || 0;
    const tiLeCK = Number(r[27]) || 0;
    const tienCK = Number(r[28]) || 0;
    const ghiChuGoc = r[33] ? String(r[33]).trim() : '';

    totalRawAmount += thanhTien;

    if (!invoices.has(invKey)) {
      invoices.set(invKey, {
        invKey, kyHieu, maHD, soHD, ngay, tinhChat, trangThaiCQT,
        khachHang, mst, rawTotal: 0, items: [],
      });
    }
    const inv = invoices.get(invKey);
    inv.rawTotal += thanhTien;
    inv.items.push({ maHang, tenHang, dvt, sl, donGia, thanhTien, tiLeCK, tienCK, ghiChuGoc });
  }

  console.log(`Total invoices: ${invoices.size}, Raw total amount: ${fmtMoney(totalRawAmount)}`);

  const detailRows = [];
  const reconRows = [];

  for (const inv of invoices.values()) {
    const notesBase = [];
    if (inv.trangThaiCQT === 'Đang phát hành' || inv.soHD === 0 || inv.soHD === '0') {
      notesBase.push('Đang phát hành');
    }

    if (inv.tinhChat === 'Hóa đơn bị thay thế') {
      detailRows.push({
        kyHieu: inv.kyHieu, soHD: inv.soHD, ngay: inv.ngay, khachHang: inv.khachHang, mst: inv.mst,
        tenHang: '', dvt: '', sl: 0, donGia: 0, thanhTien: 0,
        isFormulaDonGia: false, maNganh: '', useLookup: false,
        ghiChu: ['Hóa đơn đã bị thay thế', ...notesBase].join(' | '),
      });
      reconRows.push({
        kyHieu: inv.kyHieu, soHD: inv.soHD, ngay: inv.ngay, tinhChat: inv.tinhChat,
        rawTotal: inv.rawTotal, outTotal: 0, diff: 0 - inv.rawTotal,
        status: inv.rawTotal === 0 ? 'Đã thay thế (0đ - Khớp)' : 'Đã thay thế -> 0đ',
      });
      continue;
    }

    if (inv.tinhChat === 'Hóa đơn thay thế') notesBase.push('Hóa đơn thay thế');
    else if (inv.tinhChat === 'Hóa đơn điều chỉnh') notesBase.push('Hóa đơn điều chỉnh');

    const ckItems = inv.items.filter(it => it.maHang.toUpperCase() === 'CK');
    const normalItems = inv.items.filter(it => it.maHang.toUpperCase() !== 'CK');
    const totalCK = ckItems.reduce((s, it) => s + it.thanhTien, 0);

    let allocations = normalItems.map(() => 0);
    if (totalCK !== 0 && normalItems.length > 0) {
      const sumNormalTT = normalItems.reduce((s, it) => s + it.thanhTien, 0);
      if (sumNormalTT !== 0) {
        allocations = normalItems.map(it => roundHalfUp(totalCK * (it.thanhTien / sumNormalTT)));
        const allocSum = allocations.reduce((s, a) => s + a, 0);
        const rem = totalCK - allocSum;
        if (rem !== 0) {
          let maxIdx = 0;
          for (let k = 1; k < normalItems.length; k++) {
            if (Math.abs(normalItems[k].thanhTien) > Math.abs(normalItems[maxIdx].thanhTien)) maxIdx = k;
          }
          allocations[maxIdx] += rem;
        }
      }
    }

    let invOutTotal = 0;
    for (let idx = 0; idx < normalItems.length; idx++) {
      const it = normalItems[idx];
      const alloc = allocations[idx];
      const finalTT = roundHalfUp(it.thanhTien + alloc);
      invOutTotal += finalTT;

      const lineNotes = [...notesBase];

      let isFormulaDonGia = false;
      let donGiaVal = it.donGia;

      if (it.tienCK !== 0 || it.tiLeCK !== 0) {
        isFormulaDonGia = true;
        donGiaVal = it.sl !== 0 ? finalTT / it.sl : 0;
        lineNotes.push('CK');
      } else if (alloc !== 0) {
        isFormulaDonGia = true;
        donGiaVal = it.sl !== 0 ? finalTT / it.sl : 0;
        lineNotes.push('CK');
      }

      const cls = classifyProduct(it.maHang, it.tenHang, masp);

      if (it.tenHang) {
        if (!productStats.has(it.tenHang)) {
          productStats.set(it.tenHang, {
            tenHang: it.tenHang,
            maHangRef: it.maHang,
            count: 0,
            revenue: 0,
            maNganh: cls.maNganh,
            source: cls.source,
          });
        }
        const ps = productStats.get(it.tenHang);
        ps.count += 1;
        ps.revenue += finalTT;
        if (it.maHang && !ps.maHangRef.includes(it.maHang)) {
          ps.maHangRef += `, ${it.maHang}`;
        }
      }

      detailRows.push({
        kyHieu: inv.kyHieu, soHD: inv.soHD, ngay: inv.ngay, khachHang: inv.khachHang, mst: inv.mst,
        tenHang: it.tenHang, dvt: it.dvt, sl: it.sl, donGia: donGiaVal, thanhTien: finalTT,
        isFormulaDonGia, maNganh: cls.maNganh, useLookup: Boolean(it.tenHang),
        ghiChu: lineNotes.join(' | '),
      });
    }

    const diff = invOutTotal - inv.rawTotal;
    reconRows.push({
      kyHieu: inv.kyHieu, soHD: inv.soHD, ngay: inv.ngay, tinhChat: inv.tinhChat,
      rawTotal: inv.rawTotal, outTotal: invOutTotal, diff,
      status: diff === 0 ? 'Khớp 100%' : 'Lệch',
    });
  }

  console.log(`Detail rows: ${detailRows.length}, Recon rows: ${reconRows.length}, Products: ${productStats.size}`);

  console.log('2. Building Excel workbook...');
  const wbOut = new ExcelJS.Workbook();
  wbOut.creator = 'Antigravity';
  wbOut.created = new Date();

  const headerFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } };
  const headerFont = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
  const baseFont = { name: 'Calibri', size: 11 };
  const boldFont = { name: 'Calibri', size: 11, bold: true };
  const borderThin = {
    top: { style: 'thin', color: { argb: 'FFD9D9D9' } },
    left: { style: 'thin', color: { argb: 'FFD9D9D9' } },
    bottom: { style: 'thin', color: { argb: 'FFD9D9D9' } },
    right: { style: 'thin', color: { argb: 'FFD9D9D9' } },
  };

  // --- Sheet 1: Chi tiết ---
  const wsDetail = wbOut.addWorksheet('Chi tiết', { views: [{ state: 'frozen', ySplit: 1 }] });
  const detailHeaders = [
    'Ký hiệu', 'Số hóa đơn', 'Ngày hóa đơn', 'Tên khách hàng', 'Mã số thuế',
    'Tên hàng', 'Đơn vị tính', 'Số lượng', 'Đơn giá', 'Thành tiền',
    'Mã ngành nghề', 'Ghi chú',
  ];
  const hRow1 = wsDetail.addRow(detailHeaders);
  hRow1.eachCell(cell => {
    cell.fill = headerFill; cell.font = headerFont;
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = borderThin;
  });
  hRow1.height = 24;

  const prodLastRow = productStats.size + 1;
  for (let i = 0; i < detailRows.length; i++) {
    const d = detailRows[i];
    const excelRowIdx = i + 2;
    const donGiaCellVal = d.isFormulaDonGia && d.sl !== 0
      ? { formula: `J${excelRowIdx}/H${excelRowIdx}`, result: d.donGia }
      : d.donGia;
    const maNganhCellVal = d.useLookup
      ? { formula: `INDEX('Danh mục ngành nghề'!$E$2:$E$${prodLastRow},MATCH(F${excelRowIdx},'Danh mục ngành nghề'!$A$2:$A$${prodLastRow},0))`, result: d.maNganh }
      : '';

    const row = wsDetail.addRow([
      d.kyHieu, d.soHD, d.ngay, d.khachHang, d.mst,
      d.tenHang, d.dvt, d.sl, donGiaCellVal, d.thanhTien,
      maNganhCellVal, d.ghiChu,
    ]);
    row.font = baseFont;
    row.getCell(3).numFmt = 'dd/mm/yyyy';
    row.getCell(8).numFmt = '#,##0.##';
    row.getCell(9).numFmt = '#,##0.##';
    row.getCell(10).numFmt = '#,##0';
    row.getCell(11).alignment = { horizontal: 'center' };
  }
  wsDetail.autoFilter = { from: 'A1', to: `L${detailRows.length + 1}` };
  wsDetail.columns = [
    { width: 11 }, { width: 12 }, { width: 13 }, { width: 28 }, { width: 14 },
    { width: 40 }, { width: 12 }, { width: 11 }, { width: 14 }, { width: 16 },
    { width: 14 }, { width: 34 },
  ];

  const detailLastRow = detailRows.length + 1;

  // --- Sheet 2: Tổng hợp ngành nghề ---
  const wsSummary = wbOut.addWorksheet('Tổng hợp ngành nghề');
  wsSummary.addRow(['BẢNG TỔNG HỢP DOANH THU & THUẾ HKD THEO NGÀNH NGHỀ']).font = { name: 'Calibri', size: 14, bold: true };
  wsSummary.addRow([]);
  const sumHeader = wsSummary.addRow(['Mã ngành nghề', 'Tên nhóm ngành nghề', 'Số dòng hàng', 'Doanh thu (Thành tiền)', 'Tỷ lệ thuế (%)', 'Tiền thuế dự kiến', 'Ghi chú']);
  sumHeader.eachCell(c => {
    c.fill = headerFill; c.font = headerFont;
    c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    c.border = borderThin;
  });
  sumHeader.height = 24;

  const categories = [
    { code: 'TM', name: 'Thương mại (phân phối, bán lẻ hàng hóa)', rate: 0.01, note: 'Thuế 1% (theo MASP.xlsx & quy định bạn chốt)' },
    { code: 'SX', name: 'Sản xuất, chế biến, ăn uống tự làm', rate: 0.03, note: 'Thuế 3% (theo MASP.xlsx & quy định bạn chốt)' },
    { code: 'BDS', name: 'Cho thuê mặt bằng / tài sản', rate: null, note: 'Kiểm tra và điền tỷ lệ thuế cho thuê tài sản nếu cần' },
  ];

  categories.forEach((cat, idx) => {
    const rIdx = 4 + idx;
    const row = wsSummary.addRow([
      cat.code, cat.name,
      { formula: `COUNTIF('Chi tiết'!$K$2:$K$${detailLastRow},A${rIdx})` },
      { formula: `SUMIF('Chi tiết'!$K$2:$K$${detailLastRow},A${rIdx},'Chi tiết'!$J$2:$J$${detailLastRow})` },
      cat.rate !== null ? cat.rate : '',
      cat.rate !== null ? { formula: `D${rIdx}*E${rIdx}` } : { formula: `IF(ISNUMBER(E${rIdx}),D${rIdx}*E${rIdx},0)` },
      cat.note,
    ]);
    row.font = baseFont;
    row.eachCell(c => { c.border = borderThin; });
    row.getCell(1).alignment = { horizontal: 'center' };
    row.getCell(3).numFmt = '#,##0';
    row.getCell(4).numFmt = '#,##0';
    row.getCell(5).numFmt = '0.0%';
    row.getCell(6).numFmt = '#,##0';
  });

  const totRow = wsSummary.addRow([
    'TỔNG', 'Tổng cộng trên sheet Chi tiết',
    { formula: 'SUM(C4:C6)' }, { formula: 'SUM(D4:D6)' }, '', { formula: 'SUM(F4:F6)' },
    { formula: `IF(D7=SUM('Chi tiết'!$J$2:$J$${detailLastRow}),"Khớp 100% với sheet Chi tiết","Kiểm tra lại mã ngành trống/sai")` },
  ]);
  totRow.font = boldFont;
  totRow.eachCell(c => {
    c.border = borderThin;
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F2' } };
  });
  totRow.getCell(3).numFmt = '#,##0';
  totRow.getCell(4).numFmt = '#,##0';
  totRow.getCell(6).numFmt = '#,##0';
  wsSummary.columns = [{ width: 15 }, { width: 42 }, { width: 14 }, { width: 22 }, { width: 15 }, { width: 18 }, { width: 46 }];

  // --- Sheet 3: Danh mục ngành nghề ---
  const wsCat = wbOut.addWorksheet('Danh mục ngành nghề', { views: [{ state: 'frozen', ySplit: 1 }] });
  const catHeader = wsCat.addRow(['Tên hàng', 'Mã hàng tham khảo', 'Số dòng phát sinh', 'Doanh thu sau CK', 'Mã ngành nghề', 'Nguồn đối chiếu']);
  catHeader.eachCell(c => {
    c.fill = headerFill; c.font = headerFont;
    c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    c.border = borderThin;
  });
  catHeader.height = 24;

  const sortedProds = [...productStats.values()].sort((a, b) => b.revenue - a.revenue);
  for (const p of sortedProds) {
    const row = wsCat.addRow([p.tenHang, p.maHangRef, p.count, p.revenue, p.maNganh, p.source]);
    row.font = baseFont;
    row.eachCell(c => { c.border = borderThin; });
    row.getCell(3).numFmt = '#,##0';
    row.getCell(4).numFmt = '#,##0';
    row.getCell(5).alignment = { horizontal: 'center' };
  }
  wsCat.autoFilter = { from: 'A1', to: `F${sortedProds.length + 1}` };
  wsCat.columns = [{ width: 46 }, { width: 22 }, { width: 18 }, { width: 20 }, { width: 16 }, { width: 26 }];

  // --- Sheet 4: Đối chiếu lệch ---
  const wsRecon = wbOut.addWorksheet('Đối chiếu lệch', { views: [{ state: 'frozen', ySplit: 3 }] });
  const reconTotRow = wsRecon.addRow([
    'TỔNG ĐỐI CHIẾU', `${reconRows.length} hóa đơn`, '', '',
    { formula: `SUM(E4:E${reconRows.length + 3})` },
    { formula: `SUM('Chi tiết'!$J$2:$J$${detailLastRow})` },
    { formula: 'F1-E1' },
    { formula: 'IF(G1=0,"Khớp 100%","Lệch")' },
  ]);
  reconTotRow.font = boldFont;
  reconTotRow.getCell(5).numFmt = '#,##0';
  reconTotRow.getCell(6).numFmt = '#,##0';
  reconTotRow.getCell(7).numFmt = '#,##0';

  wsRecon.addRow([]);
  const recHeader = wsRecon.addRow(['Ký hiệu', 'Số hóa đơn', 'Ngày hóa đơn', 'Tính chất hóa đơn', 'Thành tiền gốc', 'Thành tiền Chi tiết', 'Chênh lệch', 'Trạng thái']);
  recHeader.eachCell(c => {
    c.fill = headerFill; c.font = headerFont;
    c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    c.border = borderThin;
  });
  recHeader.height = 24;

  for (const r of reconRows) {
    const row = wsRecon.addRow([r.kyHieu, r.soHD, r.ngay, r.tinhChat, r.rawTotal, r.outTotal, r.diff, r.status]);
    row.font = baseFont;
    row.getCell(3).numFmt = 'dd/mm/yyyy';
    row.getCell(5).numFmt = '#,##0';
    row.getCell(6).numFmt = '#,##0';
    row.getCell(7).numFmt = '#,##0';
  }
  wsRecon.autoFilter = { from: 'A3', to: `H${reconRows.length + 3}` };
  wsRecon.columns = [{ width: 12 }, { width: 13 }, { width: 14 }, { width: 22 }, { width: 18 }, { width: 18 }, { width: 14 }, { width: 26 }];

  console.log('3. Writing output file:', OUTPUT_PATH);
  await wbOut.xlsx.writeFile(OUTPUT_PATH);
  console.log('DONE! Total output amount:', fmtMoney(detailRows.reduce((s, r) => s + r.thanhTien, 0)));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
