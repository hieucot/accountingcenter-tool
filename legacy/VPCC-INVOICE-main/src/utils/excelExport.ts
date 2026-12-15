import * as XLSX from 'xlsx';
import { InvoiceItem } from '../types';
import { calculateVAT } from './formatters';

export interface MisaExcelRow {
  stt: number | string;
  ngayHoaDon: string;
  tenKhachHang: string;
  diaChi: string;
  maSoThue: string;
  nguoiMuaHang: string;
  cccd: string;
  email: string;
  hinhThucTT: string;
  thueSuat: number | string;
  tienThueGTGT: number | string;
  tenHangHoaDichVu: string;
  dvt: string;
  soLuong: number;
  donGia: number;
  thanhTien: number;
}

/**
 * Generate multi-row representation for each dossier in the queue
 * strictly matching MISA meInvoice batch import template:
 * - Col A: Số thứ tự hóa đơn (*)
 * - Col B: Ngày hóa đơn
 * - Col C: Tên khách hàng (Công ty: Tên công ty; Cá nhân: Để trống)
 * - Col D: Địa chỉ
 * - Col E: Mã số thuế (Công ty: MST; Cá nhân: Để trống)
 * - Col F: Người mua hàng (Cá nhân: Họ tên; Công ty: Người đại diện hoặc để trống)
 * - Col G: CCCD (Cá nhân: Số CCCD 12 số; Công ty: Để trống)
 * - Col H: Email
 * - Col I: Hình thức thanh toán (TM/CK)
 * - Col J: Thuế suất GTGT (%)
 * - Col K: Tiền thuế GTGT (Tổng tiền thuế của cả hóa đơn)
 * - Col L: Tên hàng hóa/dịch vụ (*)
 * - Col M: ĐVT (Bộ)
 * - Col N: Số lượng
 * - Col O: Đơn giá
 * - Col P: Thành tiền
 */
export function generateMisaTwoLineData(items: InvoiceItem[]): MisaExcelRow[] {
  const rows: MisaExcelRow[] = [];

  items.forEach((item, index) => {
    const itemIndex = item.stt || index + 1;
    const vatRate = item.vatRate ?? 8;

    const isComp = Boolean(item.isCompany);
    const companyUnitName = isComp ? (item.companyName || item.name).trim().toUpperCase() : '';
    const buyerPersonName = isComp ? (item.buyerPersonName || '').trim() : item.name.trim().toUpperCase();
    const companyTax = isComp ? (item.companyTaxCode || item.cccd).trim() : '';
    const personalCccd = !isComp ? (item.cccd || '').trim() : '';
    const finalAddress = isComp ? (item.companyAddress || item.address).trim() : item.address.trim();

    // Check if item has custom line items (multi-line invoice case)
    if (item.lineItems && item.lineItems.length > 0) {
      // Calculate total amount for all line items
      const totalAmountExclVat = item.lineItems.reduce((sum, line) => {
        const lineAmt = line.amount ?? ((line.quantity ?? 1) * (line.unitPrice ?? 0));
        return sum + lineAmt;
      }, 0);

      const totalVatForInvoice = calculateVAT(totalAmountExclVat, vatRate);

      item.lineItems.forEach((line, lineIdx) => {
        const isFirstLine = lineIdx === 0;
        const lineQty = line.quantity ?? 1;
        const linePrice = line.unitPrice ?? 0;
        const lineAmt = line.amount ?? (lineQty * linePrice);

        rows.push({
          stt: itemIndex,
          ngayHoaDon: isFirstLine ? item.date : '',
          tenKhachHang: isFirstLine ? companyUnitName : '',
          diaChi: isFirstLine ? finalAddress : '',
          maSoThue: isFirstLine ? companyTax : '',
          nguoiMuaHang: isFirstLine ? buyerPersonName : '',
          cccd: isFirstLine ? personalCccd : '',
          email: '',
          hinhThucTT: isFirstLine ? 'TM/CK' : '',
          thueSuat: isFirstLine ? vatRate : '',
          tienThueGTGT: isFirstLine ? totalVatForInvoice : '',
          tenHangHoaDichVu: line.description,
          dvt: line.unit || 'Bộ',
          soLuong: lineQty,
          donGia: linePrice,
          thanhTien: lineAmt,
        });
      });
    } else {
      // Standard 2-line case (Notary Fee + Service Fee)
      const notaryAmount = item.notaryFee || 0;
      const serviceQty = item.serviceFeeQty ?? 1;
      const servicePrice = item.serviceFee || 0;
      const serviceAmount = serviceQty * servicePrice;
      const totalAmountExclVat = notaryAmount + serviceAmount;
      const totalVatForInvoice = calculateVAT(totalAmountExclVat, vatRate);

      // Row 1: Phí công chứng (First row containing invoice info & total VAT)
      rows.push({
        stt: itemIndex,
        ngayHoaDon: item.date,
        tenKhachHang: companyUnitName,
        diaChi: finalAddress,
        maSoThue: companyTax,
        nguoiMuaHang: buyerPersonName,
        cccd: personalCccd,
        email: '',
        hinhThucTT: 'TM/CK',
        thueSuat: vatRate,
        tienThueGTGT: totalVatForInvoice,
        tenHangHoaDichVu: item.contractTypeDesc,
        dvt: 'Bộ',
        soLuong: 1,
        donGia: notaryAmount,
        thanhTien: notaryAmount,
      });

      // Row 2: Thù lao (Second row - blank common info and VAT per MISA standard)
      rows.push({
        stt: itemIndex,
        ngayHoaDon: '',
        tenKhachHang: '',
        diaChi: '',
        maSoThue: '',
        nguoiMuaHang: '',
        cccd: '',
        email: '',
        hinhThucTT: '',
        thueSuat: '',
        tienThueGTGT: '',
        tenHangHoaDichVu: 'Thù lao',
        dvt: 'Bộ',
        soLuong: serviceQty,
        donGia: servicePrice,
        thanhTien: serviceAmount,
      });
    }
  });

  return rows;
}

/**
 * Export invoice list to styled Excel workbook (.xlsx) matching MISA meInvoice template
 */
export function exportInvoicesToExcel(items: InvoiceItem[], filename?: string): void {
  if (!items || items.length === 0) {
    throw new Error('Danh sách hàng hóa trống. Vui lòng thêm hồ sơ trước khi xuất Excel.');
  }

  const rawRows = generateMisaTwoLineData(items);

  const sheetAoa: (string | number)[][] = [
    ['File mẫu danh sách hóa đơn để nhập vào phần mềm'],
    ['Hướng dẫn:'],
    ['- Điền dữ liệu hóa đơn cần lập trên phần mềm vào các cột tương ứng trên file này'],
    ['- Các cột có dấu (*) là những cột bắt buộc'],
    ['- Tại cột Tiền thuế GTGT cần nhập tổng tiền thuế của hóa đơn (chỉ cần nhập dữ liệu tại dòng đầu tiên của hóa đơn tương ứng)'],
    ['- Nếu muốn nhập thêm thông tin khác, người dùng có thể tự thêm cột trên file này (VD: Mã khách hàng, Mã hàng, Tỷ lệ chiết khấu,...)'],
    ['- Các dòng dữ liệu phía dưới chỉ là ví dụ minh họa'],
    [
      'Số thứ tự hóa đơn (*)',
      'Ngày hóa đơn',
      'Tên khách hàng',
      'Địa chỉ',
      'Mã số thuế',
      'Người mua hàng',
      'CCCD',
      'Email',
      'Hình thức thanh toán',
      'Thuế suất GTGT (%)',
      'Tiền thuế GTGT',
      'Tên hàng hóa/dịch vụ (*)',
      'ĐVT',
      'Số lượng',
      'Đơn giá',
      'Thành tiền',
    ],
  ];

  rawRows.forEach((r) => {
    sheetAoa.push([
      r.stt,
      r.ngayHoaDon,
      r.tenKhachHang,
      r.diaChi,
      r.maSoThue,
      r.nguoiMuaHang,
      r.cccd,
      r.email,
      r.hinhThucTT,
      r.thueSuat,
      r.tienThueGTGT,
      r.tenHangHoaDichVu,
      r.dvt,
      r.soLuong,
      r.donGia,
      r.thanhTien,
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(sheetAoa);

  // Merge header title across 16 columns (A to P)
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 15 } },
  ];

  // Column widths matching standard MISA batch import layout
  ws['!cols'] = [
    { wch: 19 }, // A: Số thứ tự hóa đơn (*)
    { wch: 14 }, // B: Ngày hóa đơn
    { wch: 25 }, // C: Tên khách hàng (Công ty)
    { wch: 42 }, // D: Địa chỉ
    { wch: 16 }, // E: Mã số thuế (MST Công ty)
    { wch: 24 }, // F: Người mua hàng (Họ tên Cá nhân)
    { wch: 18 }, // G: CCCD (Số CCCD Cá nhân)
    { wch: 14 }, // H: Email
    { wch: 19 }, // I: Hình thức thanh toán (TM/CK)
    { wch: 18 }, // J: Thuế suất GTGT (%)
    { wch: 16 }, // K: Tiền thuế GTGT
    { wch: 65 }, // L: Tên hàng hóa/dịch vụ (*)
    { wch: 10 }, // M: ĐVT
    { wch: 10 }, // N: Số lượng
    { wch: 16 }, // O: Đơn giá
    { wch: 16 }, // P: Thành tiền
  ];

  // Ensure text format for Col E (Mã số thuế) and Col G (CCCD) to preserve leading zeros
  for (let r = 8; r < sheetAoa.length; r++) {
    // Col E (Mã số thuế) - index 4
    const mstRef = XLSX.utils.encode_cell({ r, c: 4 });
    if (ws[mstRef] && ws[mstRef].v !== undefined && ws[mstRef].v !== '') {
      ws[mstRef].t = 's';
      ws[mstRef].v = String(ws[mstRef].v);
      ws[mstRef].z = '@';
    }

    // Col G (CCCD) - index 6
    const cccdRef = XLSX.utils.encode_cell({ r, c: 6 });
    if (ws[cccdRef] && ws[cccdRef].v !== undefined && ws[cccdRef].v !== '') {
      ws[cccdRef].t = 's';
      ws[cccdRef].v = String(ws[cccdRef].v);
      ws[cccdRef].z = '@';
    }

    // Col K (Tiền thuế GTGT) - index 10
    const vatRef = XLSX.utils.encode_cell({ r, c: 10 });
    if (ws[vatRef] && typeof ws[vatRef].v === 'number') {
      ws[vatRef].t = 'n';
      ws[vatRef].z = '#,##0';
    }

    // Col O (Đơn giá) - index 14
    const priceRef = XLSX.utils.encode_cell({ r, c: 14 });
    if (ws[priceRef] && typeof ws[priceRef].v === 'number') {
      ws[priceRef].t = 'n';
      ws[priceRef].z = '#,##0';
    }

    // Col P (Thành tiền) - index 15
    const amtRef = XLSX.utils.encode_cell({ r, c: 15 });
    if (ws[amtRef] && typeof ws[amtRef].v === 'number') {
      ws[amtRef].t = 'n';
      ws[amtRef].z = '#,##0';
    }
  }

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Danh sách hóa đơn');

  const defaultFilename = `Danh_Sach_Hoa_Don_Cong_Chung_${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(wb, filename || defaultFilename);
}
