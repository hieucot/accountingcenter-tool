export interface InvoiceLineItem {
  id: string;
  description: string; // Tên hàng hóa/dịch vụ
  unit: string; // ĐVT (mặc định: "Bộ")
  quantity: number; // Số lượng (mặc định: 1)
  unitPrice: number; // Đơn giá VNĐ
  amount: number; // Thành tiền VNĐ (quantity * unitPrice)
  isServiceFee?: boolean; // Đánh dấu là dòng Thù lao hay Phí công chứng
}

export interface ExtractedDossier {
  name: string; // NGUYỄN HOÀNG LUÂN
  cccd: string; // 12-digit Citizen Identity Card
  address: string; // Permanent address on contract/CCCD
  contract_type_desc: string; // Phí công chứng [Tên HĐ] giữa [Bên A] với [Bên B]
  partyA?: string;
  partyB?: string;
  contractTitle?: string;
  notaryOffice?: string;
  isCompany?: boolean;
  companyName?: string;
  companyTaxCode?: string;
  companyAddress?: string;
  buyerPersonName?: string;
  lineItems?: Array<{
    description: string;
    unit?: string;
    quantity?: number;
    unitPrice?: number;
    amount?: number;
    isServiceFee?: boolean;
  }>;
  candidateParties?: Array<{
    name: string;
    cccd?: string;
    address?: string;
    role?: string;
  }>;
}

export interface InvoiceItem {
  id: string;
  stt: number;
  date: string; // DD/MM/YYYY
  name: string; // Company Name or Individual Name
  cccd: string; // Tax Code or CCCD
  address: string; // Company Address or Resident Address
  contractTypeDesc: string;
  notaryFee: number; // Phí công chứng
  serviceFee: number; // Thù lao (đơn giá hoặc tổng)
  serviceFeeQty?: number; // Số lượng thù lao (mặc định 1)
  vatRate: number; // 8% default
  imageThumbnail?: string;
  notes?: string;
  createdAt: number;
  isCompany?: boolean;
  companyName?: string;
  companyTaxCode?: string;
  companyAddress?: string;
  buyerPersonName?: string; // Tên người mua hàng / người đại diện liên hệ
  lineItems?: InvoiceLineItem[]; // Danh sách các dòng chi tiết trên hóa đơn (cho trường hợp hóa đơn nhiều dòng)
}
