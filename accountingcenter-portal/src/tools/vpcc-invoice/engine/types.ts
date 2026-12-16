export interface InvoiceLineItem {
  id: string
  description: string
  unit: string
  quantity: number
  unitPrice: number
  amount: number
  isServiceFee?: boolean
}

export interface CandidateParty {
  name: string
  cccd?: string
  address?: string
  role?: string
}

export interface ExtractedDossier {
  name: string
  cccd: string
  address: string
  contract_type_desc: string
  isCompany?: boolean
  companyName?: string
  companyTaxCode?: string
  companyAddress?: string
  buyerPersonName?: string
  lineItems?: Array<{
    description: string
    unit?: string
    quantity?: number
    unitPrice?: number
    amount?: number
    isServiceFee?: boolean
  }>
  candidateParties?: CandidateParty[]
}

export interface InvoiceItem {
  id: string
  stt: number
  date: string
  name: string
  cccd: string
  address: string
  contractTypeDesc: string
  notaryFee: number
  serviceFee: number
  serviceFeeQty?: number
  vatRate: number
  imageThumbnail?: string
  notes?: string
  createdAt: number
  isCompany?: boolean
  companyName?: string
  companyTaxCode?: string
  companyAddress?: string
  buyerPersonName?: string
  lineItems?: InvoiceLineItem[]
}

export interface VpccCaseData {
  items: InvoiceItem[]
}
