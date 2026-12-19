import type { FieldDef } from "./types"

export const SALES_HKD_SCHEMA: FieldDef[] = [
  { key: "kyHieu", label: "Ký hiệu", required: true, aliases: ["Ký hiệu", "Ký hiệu hóa đơn", "Ký hiệu HĐ"] },
  { key: "maHD", label: "Mã hóa đơn", required: false, aliases: ["Mã hóa đơn", "Mã HĐ"] },
  { key: "soHD", label: "Số hóa đơn", required: true, aliases: ["Số hóa đơn", "Số HĐ"] },
  { key: "ngay", label: "Ngày hóa đơn", required: true, aliases: ["Ngày hóa đơn", "Ngày lập hóa đơn", "Ngày lập", "Ngày HĐ"] },
  { key: "tinhChat", label: "Tính chất hóa đơn", required: false, aliases: ["Tính chất hóa đơn", "Trạng thái hóa đơn", "Tính chất"] },
  { key: "trangThaiCQT", label: "Trạng thái gửi CQT", required: false, aliases: ["Trạng thái gửi CQT", "Trạng thái CQT"] },
  { key: "mst", label: "Mã số thuế", required: false, aliases: ["Mã số thuế", "MST", "MST người mua"] },
  { key: "tenKH", label: "Tên khách hàng", required: false, aliases: ["Tên khách hàng", "Tên đơn vị", "Tên người mua"] },
  { key: "hoTen", label: "Họ tên người mua", required: false, aliases: ["Họ tên người mua", "Người mua hàng"] },
  { key: "maHang", label: "Mã hàng", required: false, aliases: ["Mã hàng", "Mã HHDV", "Mã sản phẩm"] },
  { key: "tenHang", label: "Tên hàng", required: true, aliases: ["Tên hàng", "Tên hàng hóa, dịch vụ", "Tên sản phẩm"] },
  { key: "dvt", label: "Đơn vị tính", required: false, aliases: ["Đơn vị tính", "ĐVT"] },
  { key: "sl", label: "Số lượng", required: true, aliases: ["Số lượng", "SL"] },
  { key: "donGia", label: "Đơn giá", required: true, aliases: ["Đơn giá"] },
  { key: "thanhTien", label: "Thành tiền", required: true, aliases: ["Thành tiền", "Thành tiền chưa thuế"] },
  { key: "tiLeCK", label: "Tỉ lệ chiết khấu", required: false, aliases: ["Tỉ lệ chiết khấu", "Tỷ lệ chiết khấu", "% CK"] },
  { key: "tienCK", label: "Tiền chiết khấu", required: false, aliases: ["Tiền chiết khấu", "Chiết khấu"] },
]

const VAT_COMMON_TAIL: FieldDef[] = [
  { key: "tenHang", label: "Tên hàng hóa, dịch vụ", required: true, aliases: ["Tên hàng hóa, dịch vụ", "Tên hàng", "Diễn giải", "Tên sản phẩm"] },
  { key: "dvt", label: "Đơn vị tính", required: false, aliases: ["Đơn vị tính", "ĐVT"] },
  { key: "sl", label: "Số lượng", required: false, aliases: ["Số lượng", "SL"] },
  { key: "donGia", label: "Đơn giá", required: false, aliases: ["Đơn giá"] },
  { key: "ck", label: "Chiết khấu (dòng)", required: false, aliases: ["Chiết khấu", "Tiền chiết khấu"] },
  { key: "thueSuat", label: "Thuế suất", required: false, aliases: ["Thuế suất", "TS GTGT", "Thuế suất GTGT"] },
  { key: "tienHang", label: "Thành tiền chưa thuế", required: true, aliases: ["Thành tiền chưa thuế", "Thành tiền"] },
  { key: "tienThue", label: "Tiền thuế", required: false, aliases: ["Tiền thuế", "Tiền thuế GTGT", "Thuế GTGT"] },
  { key: "hdTienHang", label: "Tổng tiền chưa thuế (Header)", required: false, aliases: ["Tổng tiền chưa thuế"] },
  { key: "hdTienThue", label: "Tổng tiền thuế (Header)", required: false, aliases: ["Tổng tiền thuế"] },
  { key: "hdThanhToan", label: "Tổng tiền thanh toán (Header)", required: false, aliases: ["Tổng tiền thanh toán"] },
  { key: "trangThai", label: "Trạng thái hóa đơn", required: false, aliases: ["Trạng thái hóa đơn", "Tính chất hóa đơn", "Tính chất"] },
  { key: "tinhChatDong", label: "Tính chất dòng", required: false, aliases: ["Tính chất"] },
  { key: "ngayLQ", label: "Ngày HĐ bị thay thế / liên quan", required: false, partial: true, aliases: ["Ngày hóa đơn bị thay thế", "Ngày HĐ bị thay thế", "Ngày hóa đơn gốc", "Ngày HĐ liên quan"] },
  { key: "kyHieuLQ", label: "Ký hiệu HĐ liên quan", required: false, partial: true, aliases: ["Ký hiệu hóa đơn bị thay thế", "Ký hiệu HĐ bị thay thế", "Ký hiệu HĐ liên quan"] },
  { key: "soHDLQ", label: "Số HĐ bị thay thế / liên quan", required: false, partial: true, aliases: ["Số hóa đơn bị thay thế", "Số HĐ bị thay thế", "Số hóa đơn gốc", "Số HĐ liên quan"] },
  { key: "thongTinLQ", label: "Thông tin HĐ liên quan / Ghi chú gốc", required: false, partial: true, aliases: ["Thông tin hóa đơn liên quan", "Hóa đơn liên quan", "Ghi chú"] },
]

export const VAT_PURCH_SCHEMA: FieldDef[] = [
  { key: "kyHieu", label: "Ký hiệu hóa đơn", required: true, aliases: ["Ký hiệu hóa đơn", "Ký hiệu", "Ký hiệu HĐ"] },
  { key: "soHD", label: "Số hóa đơn", required: true, aliases: ["Số hóa đơn", "Số HĐ"] },
  { key: "ngay", label: "Ngày lập hóa đơn", required: true, aliases: ["Ngày lập hóa đơn", "Ngày lập", "Ngày hóa đơn", "Ngày HĐ"] },
  { key: "tenDoiTac", label: "Tên người bán", required: true, aliases: ["Tên người bán", "Tên nhà cung cấp", "Người bán"] },
  { key: "mstDoiTac", label: "MST người bán", required: true, aliases: ["MST người bán", "Mã số thuế người bán", "MST"] },
  ...VAT_COMMON_TAIL,
]

export const VAT_SALES_SCHEMA: FieldDef[] = [
  { key: "kyHieu", label: "Ký hiệu hóa đơn", required: true, aliases: ["Ký hiệu hóa đơn", "Ký hiệu", "Ký hiệu HĐ"] },
  { key: "soHD", label: "Số hóa đơn", required: true, aliases: ["Số hóa đơn", "Số HĐ"] },
  { key: "ngay", label: "Ngày lập hóa đơn", required: true, aliases: ["Ngày lập hóa đơn", "Ngày lập", "Ngày hóa đơn", "Ngày HĐ"] },
  { key: "tenDoiTac", label: "Tên khách hàng / người mua", required: true, aliases: ["Tên khách hàng", "Tên người mua", "Tên đơn vị", "Họ tên người mua"] },
  { key: "mstDoiTac", label: "MST người mua", required: false, aliases: ["Mã số thuế", "MST người mua", "MST"] },
  ...VAT_COMMON_TAIL,
]

export function schemaFor(mode: "hkd" | "company", direction: "sales" | "purchase") {
  if (direction === "purchase") return VAT_PURCH_SCHEMA
  return mode === "company" ? VAT_SALES_SCHEMA : SALES_HKD_SCHEMA
}
