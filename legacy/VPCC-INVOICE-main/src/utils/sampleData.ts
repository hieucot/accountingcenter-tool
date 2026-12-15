import { InvoiceItem } from '../types';
import { getTodayFormatted } from './formatters';

export const SAMPLE_DOSSIERS: Omit<InvoiceItem, 'id' | 'stt' | 'createdAt'>[] = [
  {
    date: getTodayFormatted(),
    name: 'QUỸ TÍN DỤNG NHÂN DÂN',
    isCompany: true,
    companyName: 'QUỸ TÍN DỤNG NHÂN DÂN',
    companyTaxCode: '3602299946',
    companyAddress: 'Ấp 2, xã Phước Thái, thành phố Đồng Nai',
    cccd: '',
    address: 'Ấp 2, xã Phước Thái, thành phố Đồng Nai',
    contractTypeDesc: 'Phí công chứng Hợp đồng thế chấp quyền sử dụng đất và tài sản gắn liền với đất',
    notaryFee: 400000,
    serviceFee: 200000,
    vatRate: 8,
    notes: 'Khách hàng Công ty (MST cột E, để trống CCCD cột G)',
  },
  {
    date: getTodayFormatted(),
    name: 'TỔNG ANH THƯ',
    isCompany: false,
    cccd: '075306004361',
    address: 'Tổ 14, ấp Xóm Gốc, phường Long Thành, thành phố Đồng Nai',
    contractTypeDesc: 'Phí công chứng Hợp đồng chuyển nhượng quyền sử dụng đất giữa vợ chồng ông Nguyễn Văn A cùng bà Trần Thị B với bà Tổng Anh Thư',
    notaryFee: 650000,
    serviceFee: 200000,
    vatRate: 8,
    notes: 'Khách hàng Cá nhân (Họ tên cột F, CCCD cột G, để trống MST)',
  },
  {
    date: getTodayFormatted(),
    name: 'PHẠM THỊ NGON',
    isCompany: false,
    cccd: '082162004103',
    address: 'ấp 2, xã Phước Thái, thành phố Đồng Nai',
    contractTypeDesc: 'Phí công chứng Hợp đồng ủy quyền giữa bà Phạm Thị Ngon với ông Nguyễn Văn C',
    notaryFee: 50000,
    serviceFee: 200000,
    vatRate: 8,
    notes: 'Hợp đồng ủy quyền cá nhân',
  },
  {
    date: getTodayFormatted(),
    name: 'NGUYỄN ĐỨC THUẬN',
    isCompany: false,
    cccd: '075081005502',
    address: 'ấp 1B, Xã Phước Thái, Thành phố Đồng Nai',
    contractTypeDesc: 'Phí công chứng Hợp đồng chuyển nhượng quyền sử dụng đất giữa ông Lê Văn D với ông Nguyễn Đức Thuận',
    notaryFee: 800000,
    serviceFee: 200000,
    vatRate: 8,
    notes: 'Chuyển nhượng QSDĐ cá nhân',
  },
  {
    date: getTodayFormatted(),
    name: 'ĐOÀN QUANG ANH',
    isCompany: false,
    cccd: '079095012345',
    address: 'Xã Phước Thái, Huyện Long Thành, Tỉnh Đồng Nai',
    contractTypeDesc: 'Phí công chứng Hợp đồng chuyển nhượng quyền sử dụng đất giữa vợ chồng ông Lữ Đức Nam cùng bà Lã Thị Việt Hà với ông Đoàn Quang Anh',
    notaryFee: 500000,
    serviceFee: 200000,
    vatRate: 8,
    notes: 'HĐ chuyển nhượng QSDĐ thửa 128 tờ bản đồ số 4',
  },
  {
    date: getTodayFormatted(),
    name: 'HUỲNH HẢI ĐĂNG',
    cccd: '080088009876',
    address: 'Phường Thảo Điền, Quận 2, TP. Hồ Chí Minh',
    contractTypeDesc: 'Phí công chứng Hợp đồng ủy quyền giữa bà Bùi Thị Mỹ Xuân với ông Huỳnh Hải Đăng',
    notaryFee: 350000,
    serviceFee: 200000,
    vatRate: 8,
    notes: 'Ủy quyền quản lý, định đoạt căn hộ chung cư Masteri',
  },
  {
    date: getTodayFormatted(),
    name: 'NGUYỄN HOÀNG LUÂN',
    cccd: '079096001234',
    address: 'Xã Phước Thái, Huyện Long Thành, Tỉnh Đồng Nai',
    contractTypeDesc: 'Phí công chứng Hợp đồng tặng cho quyền sử dụng đất giữa vợ chồng ông Nguyễn Hoàng Nguyên cùng bà Phạm Thị Tươi với ông Nguyễn Hoàng Luân',
    notaryFee: 600000,
    serviceFee: 200000,
    vatRate: 8,
    notes: 'Tặng cho con trai QSDĐ diện tích 250m2',
  },
  {
    date: getTodayFormatted(),
    name: 'HUỲNH THỊ TUYẾT',
    cccd: '079152003456',
    address: 'Số 45 Lê Duẩn, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh',
    contractTypeDesc: 'Phí công chứng Di chúc của bà Huỳnh Thị Tuyết',
    notaryFee: 400000,
    serviceFee: 200000,
    vatRate: 8,
    notes: 'Lập di chúc định đoạt tài sản nhà đất',
  },
  {
    date: getTodayFormatted(),
    name: 'VÕ THỊ YẾN',
    cccd: '001180004567',
    address: 'Thôn Yên Lạc, Xã Cần Kiệm, Tỉnh Hà Tây',
    contractTypeDesc: 'Phí công chứng Văn bản phân chia di sản của bà Võ Thị Yến đối với di sản ông Trương Quốc Nghị để lại',
    notaryFee: 800000,
    serviceFee: 250000,
    vatRate: 8,
    notes: 'Khai nhận phân chia di sản thừa kế theo pháp luật',
  },
  {
    date: getTodayFormatted(),
    name: 'HUỲNH THỊ KIM XUÂN',
    cccd: '049156010085',
    address: 'Tổ 7, Ấp 1, xã Phước Thái, thành phố Đồng Nai',
    contractTypeDesc: 'Phí công chứng Di chúc bà Huỳnh Thị Kim Xuân ông Nguyễn Văn Nguyện (4 thửa)',
    notaryFee: 200000,
    serviceFee: 350000,
    serviceFeeQty: 4,
    vatRate: 8,
    notes: 'Hóa đơn 5 dòng dịch vụ (4 thửa đất + Thù lao x 4) theo mẫu chuẩn VPCC Mỹ Linh',
    lineItems: [
      { id: 'l1', description: 'Phí công chứng Di chúc bà Huỳnh Thị Kim Xuân ông Nguyễn Văn Nguyện (thửa 31 tờ 37 xã Phước Thái, thành phố Đồng Nai)', unit: 'Bộ', quantity: 1, unitPrice: 50000, amount: 50000 },
      { id: 'l2', description: 'Phí công chứng Di chúc bà Huỳnh Thị Kim Xuân ông Nguyễn Văn Nguyện (thửa 25 tờ 37 xã Phước Thái, thành phố Đồng Nai)', unit: 'Bộ', quantity: 1, unitPrice: 50000, amount: 50000 },
      { id: 'l3', description: 'Phí công chứng Di chúc bà Huỳnh Thị Kim Xuân ông Nguyễn Văn Nguyện (thửa 159 tờ 37 xã Phước Thái, thành phố Đồng Nai)', unit: 'Bộ', quantity: 1, unitPrice: 50000, amount: 50000 },
      { id: 'l4', description: 'Phí công chứng Di chúc bà Huỳnh Thị Kim Xuân ông Nguyễn Văn Nguyện (thửa 28 tờ 37 xã Phước Thái, thành phố Đồng Nai)', unit: 'Bộ', quantity: 1, unitPrice: 50000, amount: 50000 },
      { id: 'l5', description: 'Thù lao', unit: 'Bộ', quantity: 4, unitPrice: 350000, amount: 1400000, isServiceFee: true },
    ],
  },
];

/**
 * Generate a synthetic SVG image data URL representing a realistic notary document
 */
export function generateSampleDocumentImage(type: 'contract' | 'cccd', name: string, title: string): string {
  const isCccd = type === 'cccd';
  const width = isCccd ? 500 : 450;
  const height = isCccd ? 315 : 600;

  const svg = isCccd
    ? `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
        <defs>
          <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#f8fafc" />
            <stop offset="100%" stop-color="#e2e8f0" />
          </linearGradient>
        </defs>
        <rect width="${width}" height="${height}" rx="12" fill="url(#bg)" stroke="#cbd5e1" stroke-width="1.5"/>
        <rect x="20" y="20" width="460" height="275" rx="10" fill="#ffffff"/>
        <text x="250" y="48" font-family="Inter, sans-serif" font-size="13" font-weight="bold" fill="#334155" text-anchor="middle">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</text>
        <text x="250" y="64" font-family="Inter, sans-serif" font-size="10.5" fill="#64748b" text-anchor="middle">Độc lập - Tự do - Hạnh phúc</text>
        <text x="250" y="92" font-family="Inter, sans-serif" font-size="15" font-weight="bold" fill="#0f172a" text-anchor="middle">CĂN CƯỚC CÔNG DÂN</text>
        <rect x="35" y="115" width="100" height="130" rx="6" fill="#f1f5f9" stroke="#cbd5e1"/>
        <circle cx="85" cy="160" r="26" fill="#94a3b8"/>
        <path d="M50 235 C50 195, 120 195, 120 235 Z" fill="#94a3b8"/>
        <text x="155" y="130" font-family="Inter, sans-serif" font-size="11" fill="#64748b">Số / No.:</text>
        <text x="215" y="130" font-family="Inter, sans-serif" font-size="14" font-weight="bold" fill="#0f172a">079096001234</text>
        <text x="155" y="160" font-family="Inter, sans-serif" font-size="11" fill="#64748b">Họ và tên / Full name:</text>
        <text x="155" y="180" font-family="Inter, sans-serif" font-size="15" font-weight="bold" fill="#0284c7">${name}</text>
        <text x="155" y="205" font-family="Inter, sans-serif" font-size="11" fill="#64748b">Nơi thường trú / Permanent address:</text>
        <text x="155" y="225" font-family="Inter, sans-serif" font-size="11" font-weight="bold" fill="#334155">Xã Phước Thái, Huyện Long Thành, Tỉnh Đồng Nai</text>
        <text x="155" y="245" font-family="Inter, sans-serif" font-size="10" fill="#059669">Có giá trị đến / Date of expiry: Không thời hạn</text>
      </svg>`
    : `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
        <rect width="${width}" height="${height}" rx="8" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.5"/>
        <rect x="15" y="15" width="420" height="570" fill="none" stroke="#e2e8f0" stroke-width="1" stroke-dasharray="4,2"/>
        <text x="225" y="48" font-family="Inter, sans-serif" font-size="11.5" font-weight="bold" fill="#334155" text-anchor="middle">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</text>
        <text x="225" y="64" font-family="Inter, sans-serif" font-size="10.5" fill="#64748b" text-anchor="middle">Độc lập - Tự do - Hạnh phúc</text>
        <line x1="160" y1="72" x2="290" y2="72" stroke="#94a3b8" stroke-width="1"/>
        <text x="225" y="105" font-family="Inter, sans-serif" font-size="14" font-weight="bold" fill="#0f172a" text-anchor="middle">${title.toUpperCase()}</text>
        <text x="35" y="140" font-family="Inter, sans-serif" font-size="10.5" font-weight="bold" fill="#334155">BÊN CHUYỂN NHƯỢNG / BÊN A:</text>
        <text x="45" y="160" font-family="Inter, sans-serif" font-size="10" fill="#475569">- Vợ chồng ông Lữ Đức Nam cùng bà Lã Thị Việt Hà</text>
        <text x="45" y="178" font-family="Inter, sans-serif" font-size="9.5" fill="#64748b">CCCD số: 001085002134 do Cục CS QLHC về TTXH cấp</text>
        <text x="35" y="212" font-family="Inter, sans-serif" font-size="10.5" font-weight="bold" fill="#334155">BÊN NHẬN CHUYỂN NHƯỢNG / BÊN B:</text>
        <text x="45" y="232" font-family="Inter, sans-serif" font-size="10.5" font-weight="bold" fill="#0284c7">- Ông: ${name}</text>
        <text x="45" y="250" font-family="Inter, sans-serif" font-size="10" fill="#475569">CCCD số: 079095012345 do Cục CS QLHC về TTXH cấp</text>
        <text x="45" y="268" font-family="Inter, sans-serif" font-size="10" fill="#475569">Nơi thường trú: Xã Phước Thái, Huyện Long Thành, Tỉnh Đồng Nai</text>
        <text x="35" y="305" font-family="Inter, sans-serif" font-size="10.5" font-weight="bold" fill="#334155">NỘI DUNG THỎA THUẬN:</text>
        <text x="45" y="325" font-family="Inter, sans-serif" font-size="9.5" fill="#475569">Bên A đồng ý chuyển nhượng cho Bên B toàn bộ quyền sử dụng đất</text>
        <text x="45" y="342" font-family="Inter, sans-serif" font-size="9.5" fill="#475569">thuộc Thửa đất số 128, Tờ bản đồ số 04 theo Giấy chứng nhận QSDĐ.</text>
        <rect x="260" y="440" width="150" height="110" rx="4" fill="#f8fafc" stroke="#e2e8f0"/>
        <text x="335" y="465" font-family="Inter, sans-serif" font-size="9.5" font-weight="bold" fill="#64748b" text-anchor="middle">VĂN PHÒNG CÔNG CHỨNG</text>
        <circle cx="335" cy="505" r="24" fill="none" stroke="#64748b" stroke-width="1.5" stroke-dasharray="3,2"/>
        <text x="335" y="508" font-family="Inter, sans-serif" font-size="7.5" font-weight="bold" fill="#64748b" text-anchor="middle">ĐÃ CÔNG CHỨNG</text>
      </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function getFullSampleItems(): InvoiceItem[] {
  return SAMPLE_DOSSIERS.map((d, index) => ({
    ...d,
    id: `sample-${index + 1}`,
    stt: index + 1,
    createdAt: Date.now() - (index * 60000),
  }));
}
