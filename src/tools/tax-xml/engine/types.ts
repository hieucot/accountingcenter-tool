export type TaxCategory = "GNT" | "TK" | "TB" | "ERR"
export type TaxStatus = "DOI_TEN" | "DA_CHUAN" | "DA_DOI" | "LOI_HTML" | "LOI_XML"
export type TaxFilter = "ALL" | "GNT" | "TK" | "TB"
export type GntStatus = "THANH_CONG" | "KHONG_THANH_CONG" | "CHUA_XAC_NHAN"
export type GntStatusFilter = "ALL" | GntStatus

export interface GntRow {
  soTkTbQd: string
  maNdkt: string
  maChuong: string
  kyThue: string
  ndungNop: string
  tienPnop: number
  ghiChu: string
}

export interface GntSignature {
  cn: string
  dateTime: string
}

export interface GntMeta {
  submitDate: string
  ngayLap: string
  tongTien: number
  taxTag: string
  shortMoney: string
  gntStatus: GntStatus
  gntStatusNote: string
  hthucNop: string
  maNguyenTe: string
  maLoaiThue: string
  mst: string
  tenNnop: string
  diaChi: string
  tenHuyenNnop: string
  tenTinhNnop: string
  tenNthay: string
  mstNthay: string
  diachiNthay: string
  tenHuyenNthay: string
  tenTinhNthay: string
  tenCqt: string
  tenCqThu: string
  maCqThu: string
  tenKbac: string
  tenTinhKbac: string
  stkThu: string
  tenNhang: string
  maNhang: string
  stkNhang: string
  tenNhangUnt: string
  soGnt: string
  maHieuCtu: string
  soCtu: string
  maThamChieu: string
  signatures: GntSignature[]
  rows: GntRow[]
}

export interface GtgtData {
  ct21: number
  ct22: number
  ct23: number
  ct24: number
  ct25: number
  ct26: number
  ct27: number
  ct28: number
  ct37: number
  ct38: number
  ct42: number
}

export interface ToKhaiMeta {
  mst: string
  tenNNT: string
  dchiNNT: string
  tenTKhai: string
  formCode: string
  year: string
  period: string
  submitStatus: string
  soLan: number
  submitDate: string
  tbType: string
  hasSig: boolean
  gtgt: GtgtData | null
}

export interface CompanionPdf {
  file: File
  handle?: FileSystemFileHandle | null
  parentDirHandle?: FileSystemDirectoryHandle | null
  relPath: string
}

export interface TaxRecord {
  id: string
  file?: File | null
  handle?: FileSystemFileHandle | null
  parentDirHandle?: FileSystemDirectoryHandle | null
  relPath: string
  oldName: string
  newName: string
  category: TaxCategory
  status: TaxStatus
  note: string
  summary: string
  meta: Partial<GntMeta & ToKhaiMeta>
  checked: boolean
  rawXml: string
  isPdfOnly?: boolean
  companionPdfs?: CompanionPdf[]
}

/** Dữ liệu serializable để lưu Case trong IndexedDB. */
export interface SerializedTaxRecord {
  id: string
  relPath: string
  oldName: string
  newName: string
  category: TaxCategory
  status: TaxStatus
  note: string
  summary: string
  meta: Partial<GntMeta & ToKhaiMeta>
  checked: boolean
  rawXml: string
  isPdfOnly?: boolean
}

export interface TaxCaseData {
  folderLabel: string
  records: SerializedTaxRecord[]
}
