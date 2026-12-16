import * as XLSX from "xlsx"

import { calculateVAT } from "./formatters"
import type { InvoiceItem } from "./types"

export interface MisaExcelRow {
  stt: number | string
  ngayHoaDon: string
  tenKhachHang: string
  diaChi: string
  maSoThue: string
  nguoiMuaHang: string
  cccd: string
  email: string
  hinhThucTT: string
  thueSuat: number | string
  tienThueGTGT: number | string
  tenHangHoaDichVu: string
  dvt: string
  soLuong: number
  donGia: number
  thanhTien: number
}

/**
 * Generate rows matching the 16-column MISA meInvoice batch import template.
 */
export function generateMisaTwoLineData(items: InvoiceItem[]): MisaExcelRow[] {
  const rows: MisaExcelRow[] = []

  items.forEach((item, index) => {
    const itemIndex = item.stt || index + 1
    const vatRate = item.vatRate ?? 8

    const isComp = Boolean(item.isCompany)
    const companyUnitName = isComp ? (item.companyName || item.name).trim().toUpperCase() : ""
    const buyerPersonName = isComp ? (item.buyerPersonName || "").trim() : item.name.trim().toUpperCase()
    const companyTax = isComp ? (item.companyTaxCode || item.cccd).trim() : ""
    const personalCccd = !isComp ? (item.cccd || "").trim() : ""
    const finalAddress = isComp ? (item.companyAddress || item.address).trim() : item.address.trim()

    if (item.lineItems && item.lineItems.length > 0) {
      const totalAmountExclVat = item.lineItems.reduce((sum, line) => {
        const lineAmt = line.amount ?? (line.quantity ?? 1) * (line.unitPrice ?? 0)
        return sum + lineAmt
      }, 0)
      const totalVatForInvoice = calculateVAT(totalAmountExclVat, vatRate)

      item.lineItems.forEach((line, lineIdx) => {
        const isFirstLine = lineIdx === 0
        const lineQty = line.quantity ?? 1
        const linePrice = line.unitPrice ?? 0
        const lineAmt = line.amount ?? lineQty * linePrice

        rows.push({
          stt: itemIndex,
          ngayHoaDon: isFirstLine ? item.date : "",
          tenKhachHang: isFirstLine ? companyUnitName : "",
          diaChi: isFirstLine ? finalAddress : "",
          maSoThue: isFirstLine ? companyTax : "",
          nguoiMuaHang: isFirstLine ? buyerPersonName : "",
          cccd: isFirstLine ? personalCccd : "",
          email: "",
          hinhThucTT: isFirstLine ? "TM/CK" : "",
          thueSuat: isFirstLine ? vatRate : "",
          tienThueGTGT: isFirstLine ? totalVatForInvoice : "",
          tenHangHoaDichVu: line.description,
          dvt: line.unit || "Bộ",
          soLuong: lineQty,
          donGia: linePrice,
          thanhTien: lineAmt,
        })
      })
    } else {
      const notaryAmount = item.notaryFee || 0
      const serviceQty = item.serviceFeeQty ?? 1
      const servicePrice = item.serviceFee || 0
      const serviceAmount = serviceQty * servicePrice
      const totalAmountExclVat = notaryAmount + serviceAmount
      const totalVatForInvoice = calculateVAT(totalAmountExclVat, vatRate)

      rows.push({
        stt: itemIndex,
        ngayHoaDon: item.date,
        tenKhachHang: companyUnitName,
        diaChi: finalAddress,
        maSoThue: companyTax,
        nguoiMuaHang: buyerPersonName,
        cccd: personalCccd,
        email: "",
        hinhThucTT: "TM/CK",
        thueSuat: vatRate,
        tienThueGTGT: totalVatForInvoice,
        tenHangHoaDichVu: item.contractTypeDesc,
        dvt: "Bộ",
        soLuong: 1,
        donGia: notaryAmount,
        thanhTien: notaryAmount,
      })

      rows.push({
        stt: itemIndex,
        ngayHoaDon: "",
        tenKhachHang: "",
        diaChi: "",
        maSoThue: "",
        nguoiMuaHang: "",
        cccd: "",
        email: "",
        hinhThucTT: "",
        thueSuat: "",
        tienThueGTGT: "",
        tenHangHoaDichVu: "Thù lao",
        dvt: "Bộ",
        soLuong: serviceQty,
        donGia: servicePrice,
        thanhTien: serviceAmount,
      })
    }
  })

  return rows
}

/** Build and download the MISA meInvoice Excel workbook (.xlsx). */
export function exportInvoicesToExcel(items: InvoiceItem[], filename?: string): void {
  if (!items || items.length === 0) {
    throw new Error("Danh sách hàng hóa trống. Vui lòng thêm hồ sơ trước khi xuất Excel.")
  }

  const rawRows = generateMisaTwoLineData(items)

  const sheetAoa: (string | number)[][] = [
    ["File mẫu danh sách hóa đơn để nhập vào phần mềm"],
    ["Hướng dẫn:"],
    ["- Điền dữ liệu hóa đơn cần lập trên phần mềm vào các cột tương ứng trên file này"],
    ["- Các cột có dấu (*) là những cột bắt buộc"],
    [
      "- Tại cột Tiền thuế GTGT cần nhập tổng tiền thuế của hóa đơn (chỉ cần nhập dữ liệu tại dòng đầu tiên của hóa đơn tương ứng)",
    ],
    [
      "- Nếu muốn nhập thêm thông tin khác, người dùng có thể tự thêm cột trên file này (VD: Mã khách hàng, Mã hàng, Tỷ lệ chiết khấu,...)",
    ],
    ["- Các dòng dữ liệu phía dưới chỉ là ví dụ minh họa"],
    [
      "Số thứ tự hóa đơn (*)",
      "Ngày hóa đơn",
      "Tên khách hàng",
      "Địa chỉ",
      "Mã số thuế",
      "Người mua hàng",
      "CCCD",
      "Email",
      "Hình thức thanh toán",
      "Thuế suất GTGT (%)",
      "Tiền thuế GTGT",
      "Tên hàng hóa/dịch vụ (*)",
      "ĐVT",
      "Số lượng",
      "Đơn giá",
      "Thành tiền",
    ],
  ]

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
    ])
  })

  const ws = XLSX.utils.aoa_to_sheet(sheetAoa)

  ws["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 15 } }]

  ws["!cols"] = [
    { wch: 19 },
    { wch: 14 },
    { wch: 25 },
    { wch: 42 },
    { wch: 16 },
    { wch: 24 },
    { wch: 18 },
    { wch: 14 },
    { wch: 19 },
    { wch: 18 },
    { wch: 16 },
    { wch: 65 },
    { wch: 10 },
    { wch: 10 },
    { wch: 16 },
    { wch: 16 },
  ]

  for (let r = 8; r < sheetAoa.length; r++) {
    const mstRef = XLSX.utils.encode_cell({ r, c: 4 })
    if (ws[mstRef] && ws[mstRef].v !== undefined && ws[mstRef].v !== "") {
      ws[mstRef].t = "s"
      ws[mstRef].v = String(ws[mstRef].v)
      ws[mstRef].z = "@"
    }

    const cccdRef = XLSX.utils.encode_cell({ r, c: 6 })
    if (ws[cccdRef] && ws[cccdRef].v !== undefined && ws[cccdRef].v !== "") {
      ws[cccdRef].t = "s"
      ws[cccdRef].v = String(ws[cccdRef].v)
      ws[cccdRef].z = "@"
    }

    const vatRef = XLSX.utils.encode_cell({ r, c: 10 })
    if (ws[vatRef] && typeof ws[vatRef].v === "number") {
      ws[vatRef].t = "n"
      ws[vatRef].z = "#,##0"
    }

    const priceRef = XLSX.utils.encode_cell({ r, c: 14 })
    if (ws[priceRef] && typeof ws[priceRef].v === "number") {
      ws[priceRef].t = "n"
      ws[priceRef].z = "#,##0"
    }

    const amtRef = XLSX.utils.encode_cell({ r, c: 15 })
    if (ws[amtRef] && typeof ws[amtRef].v === "number") {
      ws[amtRef].t = "n"
      ws[amtRef].z = "#,##0"
    }
  }

  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, "Danh sách hóa đơn")

  const defaultFilename = `Danh_Sach_Hoa_Don_Cong_Chung_${new Date().toISOString().slice(0, 10)}.xlsx`
  XLSX.writeFile(wb, filename || defaultFilename)
}
