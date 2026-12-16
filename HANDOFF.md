# Session Handoff — `tax-xml` Fixes & Lộ trình Extension Tải Hàng Loạt Cổng Thuế (GDT)

> Cập nhật lúc: `2026-12-16` | Branch: `main` | Version `tax-xml` hiện tại: **`2.2.0`** *(chưa bump version theo yêu cầu, chờ user test xác nhận mới nâng version)*.

---

## 1. Mục tiêu & Bối cảnh

Yêu cầu gồm **2 giai đoạn**:
- **Giai đoạn 1 (Đang hoàn thiện & chờ user test xác nhận trước khi nâng version)**: Sửa triệt để các lỗi tại tool `src/tools/tax-xml` (nạp mẫu iTaxViewer, modal xem trước A4, xuất PDF Times New Roman sát bản xem web, đọc/xem/đổi tên Thông báo CQT `01-1/TB-TĐT` & `01-2/TB-TĐT`, xuất Excel tổng hợp `.xlsm` giữ nguyên nút VBA & Power Query).
- **Giai đoạn 2 (Chưa triển khai — tạm hoãn cho đến khi GĐ 1 ổn định)**: Xây dựng **Chrome/Edge Extension (Manifest V3)** ngay trong repo (`extension/`) có Side Panel (tham khảo `TaiToKhai.online`), chế độ **Ghi nhận cấu trúc API (Capture Mode)** an toàn (Chặng 2A) và bộ Adapter tải hàng loạt từ **`dichvucong.gdt.gov.vn`** (ưu tiên 1) & **`thuedientu.gdt.gov.vn`** (ưu tiên 2) cho đủ 5 nhóm: Tờ khai XML, Thông báo B1/B2, Giấy nộp tiền (GNT), Hồ sơ DVC + đính kèm, và Excel tổng hợp + cầu nối mở thẳng vào `tax-xml` (Chặng 2B).

---

## 2. Đã hoàn thành

### A. Sửa bộ nạp mẫu iTaxViewer & hỗ trợ Thông báo XSLT
- `src/tools/tax-xml/engine/itax-xslt.ts`:
  - Sửa `normalizeItaxEntries()` bỏ qua bản sao lưu `data/back_up/DMucTKhai.xml` (nguyên nhân khiến 2.726 file XSLT bị loại bỏ) và chọn nhánh chứa nhiều file `.xsl`/`.xslt` nhất.
  - Nâng `ITAX_CACHE_SCHEMA_VERSION = 2` + thêm `hasValidXsltTemplates()` để tự động làm mới cache IndexedDB hỏng cũ.
  - Nạp thêm `DMucTbao.xml` (133 mẫu XSLT Thông báo thuế, gồm `TBao_01_1_TT19_KeKhai.xslt` và `TBao_01_2_TT19_KeKhai.xslt`) và hỗ trợ render XSLT cho cả `category === "TB"`.
  - Bổ sung fallback tự động sang `renderRecordA4Html()` kèm `xsltWarning` khi gặp mã tờ khai không có XSLT.

### B. Nâng cấp Modal xem trước A4 & Giao diện `tax-xml`
- `src/tools/tax-xml/ui/preview-dialog.tsx`:
  - Ghi đè `sm:max-w-md` của `DialogContent` để modal mở rộng đúng khổ A4 dọc (`lg:max-w-5xl`) và ngang (`xl:max-w-7xl`).
  - Thêm thanh **Zoom (`75%`–`150%`)**, nút **Phóng to toàn màn hình (`98vw × 98vh`)**, và banner cảnh báo vàng khi đang xem bản A4 dự phòng.
- `src/tools/tax-xml/index.tsx` & `src/tools/tax-xml/engine/types.ts`:
  - Tách riêng 4 tab: **Tất cả**, **Giấy nộp thuế**, **Tờ khai**, và **Thông báo** (`TB`), cập nhật thống kê & thông báo khi nạp PDF Thông báo.
  - Hiển thị số file mẫu đã nạp trên nút **Mẫu iTax** (`Hệ thống (2.727)`).
  - Nâng cấp `handleExportBat()` dùng đường dẫn tương đối (`relPath` chuẩn `\`) để đổi tên hàng loạt cả thư mục con không bị Chrome/Edge hỏi xác nhận từng file `.xml`.
  - Cập nhật nút xuất & gộp Excel hỗ trợ `.xlsm` / `.xlsx`.

### C. Sửa xuất PDF chuẩn Times New Roman & bố cục bản gốc
- `public/fonts/Tinos-{Regular,Bold,Italic,BoldItalic}.ttf`: Bộ 4 font Apache 2.0 tương thích metric với Times New Roman, hỗ trợ đầy đủ tiếng Việt.
- `src/tools/tax-xml/engine/pdf-export.ts`:
  - Sửa tương thích `pdfmake v0.3.16` (`addVirtualFileSystem()` + `await getBlob()` thay vì callback cũ bị treo).
  - Nạp font `TimesNewRoman` (`Tinos`), khôi phục cấu hình lề/cỡ chữ y hệt bản gốc `Tool_Quan_Ly_Thue.html` (`pageMargins: [24,24,24,24]`, `fontSize: 9`, `lineHeight: 1.15`) kèm `BASE_HOST_STYLE` cho khung đo `host`.
  - Sửa lỗi `cls.includes("tentkhai")` khớp nhầm `mtatentkhai` (làm in hoa/đậm dòng `(Ban hành kèm theo Thông tư...)`) -> dùng `/\btentkhai\b/.test(cls)`.
  - Sửa lỗi khung border `Mẫu số` (`bieu_mau_div`) bị kéo full width do cột `<td/>` rỗng trong `BieuNguDatNuoc`.

### D. Sửa đọc Thông báo Tiếp nhận / Chấp nhận (XML & PDF)
- `src/tools/tax-xml/engine/parser.ts`:
  - Đọc đầy đủ các thẻ của `TBaoThueDTu` (`tokhai-phuluc`, `loaiToKhai`, `kyTinhThue`, `lanNop`, `tenNNhan`, `maTBao`, `trangThai`, `ngayTBao`, `ngayChapNhan`), hỗ trợ `Q3/2026` & `T09/2026` trong `detectYearAndPeriod()`.
  - Sửa `detectFormCode()` ưu tiên mã tờ khai (`01/GTGT`, `05/KK-TNCN`...) và loại trừ `01-1/TB-TĐT`, `01-2/TB-TĐT`; ưu tiên ngày ký/ban hành Thông báo cho tên file (`2026_Q3_TB_ChapNhan_01-GTGT_ChinhThuc_2026-10-17.pdf`).
  - Không để Tầng 1 / Tầng 2 gộp nhầm PDF Thông báo CQT vào `companionPdfs` của tờ khai XML.

### E. Xuất Excel tổng hợp `.xlsm` giữ nguyên nút VBA & hiện sẵn số liệu `TH`/`CT`
- `public/tong-hop-template.xlsm`: File mẫu đã làm sạch hoàn toàn dữ liệu khách hàng (đã quét kiểm chứng `0` rò rỉ), giữ nguyên `xl/vbaProject.bin`, nút bấm trên `Nhap_Lieu`, bảng `tblData` và Power Query.
- `src/tools/tax-xml/engine/export-tong-hop.ts`:
  - Thêm `buildTongHopXlsmBuffer()` ghi dữ liệu vào `Thong_Tin_DN`, `Nhap_Lieu`, `Data` (`tblData`), đồng thời tính và điền sẵn toàn bộ số liệu vào **`TH`** (kèm dòng Tổng cộng `SUBTOTAL`) và **`CT`** (bảng hiệu lực + bảng đầy đủ các lần nộp) để mở Excel lên thấy số ngay mà chưa cần Refresh Power Query.
  - Giữ `buildTongHopWorkbookBuffer()` (`.xlsx` có sheet `Nhap_Lieu` công thức tự liên kết) làm fallback.

### F. Unit tests
- `src/tools/tax-xml/engine/engine.test.ts`: Bổ sung test hồi quy cho `normalizeItaxEntries` (`back_up`), `public/itax-templates.zip`, `01-2/TB-TĐT`, `detectYearAndPeriod("Q3/2026")`, workbook `.xlsx` 5 sheet, và `buildTongHopXlsmBuffer` (kiểm tra `vbaProject.bin`, `tblData`, `TH`, `CT`).

---

## 3. Kết quả kiểm tra gần nhất

Chạy tại thư mục gốc `d:\project\accountingcenter-tool`:
- `npm run typecheck` (`tsc --noEmit`): **Pass** (exit 0).
- `npx vitest run`: **Pass** — `6` file test, **`42/42` test pass** (riêng `tax-xml`: `15/15` pass).
- `npm run build` (`tsc -b && vite build`): **Pass** (exit 0).

---

## 4. Trạng thái Git & Môi trường

- **Branch**: `main` (đồng bộ với `origin/main`).
- **Lưu ý cấu trúc repo**: Toàn bộ ứng dụng đã nằm ở thư mục gốc của repo (không còn thư mục con `accountingcenter-portal/`).
- **Cài đặt trên máy mới**:
  ```powershell
  git pull origin main
  npm ci
  npm run dev
  ```
- **Chưa bump version**: `tax-xml` trong `src/registry/tools.ts` vẫn giữ `version: "2.2.0"` theo yêu cầu của user cho đến khi test thực tế đạt yêu cầu.

---

## 5. Việc cần làm tiếp theo (Theo thứ tự ưu tiên)

1. **Test thực tế Giai đoạn 1 trên máy mới**:
   - Kiểm tra xem trước & tải PDF (font Times New Roman, khung `Mẫu số` không còn full width, dòng `(Ban hành kèm theo Thông tư...)` giữ đúng chữ hoa/thường).
   - Kiểm tra đọc/đổi tên file PDF & XML Thông báo Tiếp nhận / Chấp nhận trên tab **Thông báo** mới (nếu còn file mẫu thực tế nào đọc lệch thì gửi file đó để tinh chỉnh tiếp).
   - Kiểm tra mở file `Tong_hop_to_khai_*.xlsm`: xác nhận `TH` & `CT` hiển thị số liệu ngay khi mở; chuột phải -> Properties -> **Unblock** rồi test nút VBA trên `Nhap_Lieu`.
2. **Chốt & nâng version `tax-xml`** trong `src/registry/tools.ts` (khi user xác nhận OK, nâng từ `2.2.0` lên `2.3.0`).
3. **Triển khai Giai đoạn 2 — Chặng 2A (Extension MV3 + Capture Mode + Cầu nối `tax-xml`)**:
   - Khởi tạo thư mục `extension/` (Manifest V3, Vite + React + TypeScript, Side Panel giống `TaiToKhai.online`).
   - Dựng `TabDownloader` (chọn dải ngày, tự chia lát cắt 30 ngày vượt giới hạn cổng thuế, chọn 4 loại hồ sơ: Tờ khai XML, Thông báo B1/B2, GNT, Hồ sơ DVC + đính kèm), `Packager` (ZIP + Excel tổng hợp), và **Cầu nối `postMessage`** đẩy thẳng file vào `tax-xml`.
   - Dựng **`TabCapture` (Chế độ Ghi nhận cấu trúc API an toàn)** không lưu mật khẩu/cookie để user ghi nhận request thật trên `dichvucong.gdt.gov.vn` và `thuedientu.gdt.gov.vn`.
4. **Triển khai Giai đoạn 2 — Chặng 2B (Adapter thật cho 2 cổng GDT)**:
   - Dựa trên file `gdt-api-schema.json` từ Chặng 2A, gắn endpoint thật cho `DichVuCongAdapter` (`dichvucong.gdt.gov.vn` — ưu tiên 1) rồi `ThueDienTuAdapter` (`thuedientu.gdt.gov.vn` — ưu tiên 2).

---

## 6. Prompt gợi ý để tiếp tục trên máy mới

```text
Đọc @HANDOFF.md để nắm toàn bộ ngữ cảnh. Mình vừa chuyển sang máy mới:
- Trước tiên hỗ trợ mình kiểm tra lại các sửa lỗi Giai đoạn 1 của tool tax-xml (PDF Times New Roman + khung Mẫu số, đọc/đổi tên Thông báo 01-2/TB-TĐT, và file Excel .xlsm).
- Khi mình xác nhận OK thì bump version tax-xml rồi triển khai tiếp Giai đoạn 2 — Chặng 2A (Chrome/Edge Extension MV3 tải hàng loạt từ dichvucong.gdt.gov.vn & thuedientu.gdt.gov.vn).
```
