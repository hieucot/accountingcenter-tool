---
name: hkd-bang-ke
description: >-
  Quy trình chuẩn xử lý bảng kê hóa đơn mua vào và bán ra cho Hộ Kinh Doanh (HKD),
  đối chiếu mã ngành nghề (TM 1%, SX 3%, BDS, DV 5%...) từ MASP.xlsx và xuất file Excel đối chiếu khớp 100%.
  Sử dụng khi người dùng đưa file bảng kê HKD mới hoặc yêu cầu chỉnh sửa quy tắc xử lý.
---

# Quy trình Xử lý Bảng kê HKD

> Có sẵn tool HTML chạy offline trên trình duyệt cho cả Mua vào và Bán ra (HKD & Công ty) tại [tool_xu_ly_bang_ke.html](../../../tool_xu_ly_bang_ke.html).
> Script Node tham chiếu:
> - Bán ra: [process_ban_ra.js](./scripts/process_ban_ra.js)
> - Mua vào: [process_mua_vao.js](./scripts/process_mua_vao.js)

## 1. Bảng kê Bán ra HKD
- **Không ghi đè file gốc.** Xuất file mới `<MST>_Bang_ke_chi_tiet_ban_ra.xlsx` gồm 4 sheet: `Chi tiết` (12 cột), `Tổng hợp ngành nghề`, `Danh mục ngành nghề`, `Đối chiếu lệch`.
- **12 cột chuẩn sheet `Chi tiết`:**
  `Ký hiệu` | `Số hóa đơn` | `Ngày hóa đơn` (`dd/mm/yyyy`) | `Tên khách hàng` (fallback `Họ tên người mua`) | `Mã số thuế` | `Tên hàng` | `Đơn vị tính` | `Số lượng` | `Đơn giá` | `Thành tiền` | `Mã ngành nghề` | `Ghi chú`
- **Phân loại ngành nghề:**
  1. Ưu tiên đối chiếu `MASP.xlsx` (`VAT 1%` -> `TM`, `VAT 3%` -> `SX`, `VAT 5%` -> `DV`, `VAT 2%` -> `KHAC2`) theo `Mã hàng`/`Mã vạch` rồi `Tên hàng`.
  2. `Cho thuê mặt bằng` / `Cho thuê tài sản` -> `BDS`.
  3. Ngoài `MASP.xlsx`: nhóm tiền tố `BB/BK/CF/COM/PHT/SP` -> `SX` (trừ hàng đóng gói thương mại như rong biển `BK038`), mã vạch số -> `TM`.
- **Trạng thái hóa đơn:**
  - `Hóa đơn bị thay thế`: Gom 1 dòng duy nhất, giữ `Ký hiệu -> MST`, `SL = 0`, `ĐG = 0`, `Thành tiền = 0`, `Ghi chú = "Hóa đơn đã bị thay thế"`.
  - `Hóa đơn thay thế` / `Hóa đơn điều chỉnh` / `Đang phát hành` (`Số HĐ = 0`): Giữ số liệu bình thường, ghi trạng thái vào `Ghi chú`.
- **Chiết khấu:** Loại bỏ dòng `CK` riêng, phân bổ theo tỷ lệ `Thành tiền` (làm tròn VND `ROUND_HALF_UP`, bù `±1đ` vào dòng lớn nhất) và cập nhật `Đơn giá = Thành tiền / Số lượng`.
- **Quy tắc `Ghi chú`:** Chỉ ghi trạng thái hóa đơn đặc biệt và `CK` cho dòng có xử lý chiết khấu; **không** copy ghi chú rác từ file gốc, dòng thường để trống.

## 2. Bảng kê Mua vào HKD
- **Không ghi đè file gốc.** Xuất file mới `<MST>_Bang_ke_chi_tiet_mua_vao.xlsx` gồm 3 sheet: `Chi tiết` (13 cột chuẩn), `Gốc đã xử lý`, `Đối chiếu lệch`.
- **13 cột chuẩn sheet `Chi tiết`:**
  `Số hóa đơn` (đưa `Ký hiệu` vào `Ghi chú`) | `Ngày hóa đơn` (`dd/mm/yyyy`) | `Tên khách hàng` (`Tên người bán`) | `Mã số thuế` (`MST người bán`) | `Tên hàng` | `Đơn vị tính` | `Số lượng` | `Đơn giá` | `Thành tiền` | `Thuế suất` (trống -> `"KCT"`) | `Tiền thuế GTGT` | `Tổng tiền thanh toán` (`= Thành tiền + Tiền thuế GTGT`) | `Ghi chú`
- **Xử lý lệch & làm tròn để khớp 100% header từng hóa đơn:**
  - **CKTM bị xuất dương:** Đổi dấu âm `Thành tiền` và `Tiền thuế GTGT` tương ứng (nếu đang để `0%`/`0đ` thuế mà header có trừ thuế thì suy ra thuế suất tương ứng như `8%` và đổi dấu âm); ghi chú `CKTM (đã đổi dấu âm)`.
  - **Làm tròn tiền thuế:** `ROUND_HALF_UP` về số nguyên VND; nếu lệch `±1đ` (hoặc lệch nhỏ) so với `Tổng tiền thuế` header thì bù vào dòng có tiền thuế lớn nhất của hóa đơn đó.
- **Dòng đặc biệt:** Dòng mô tả (`Thành tiền` trống) gộp vào `Ghi chú` dòng trước; hàng `0đ`/khuyến mãi giữ nguyên; `Chiết khấu > 0` theo dòng giữ nguyên `Đơn giá` và ghi chú `CK dòng`; hóa đơn thay thế ghi chú `Hóa đơn thay thế`.
