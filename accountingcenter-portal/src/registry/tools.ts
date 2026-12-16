import { lazy, type ComponentType, type LazyExoticComponent } from "react"
import { FileSpreadsheet, FileText, Landmark, Scale, ScanLine, ShieldAlert, type LucideIcon } from "lucide-react"

export type ToolCategory = "tax" | "invoice" | "ledger"
export type ToolStatus = "active" | "beta" | "maintenance"

export interface ToolDefinition {
  id: string
  name: string
  description: string
  version: string
  category: ToolCategory
  status: ToolStatus
  icon: LucideIcon
  component: LazyExoticComponent<ComponentType>
}

export const CATEGORY_LABELS: Record<ToolCategory, string> = {
  tax: "Thuế & Tờ khai",
  invoice: "Hóa đơn & Chứng từ",
  ledger: "Bảng kê",
}

export const STATUS_LABELS: Record<ToolStatus, string> = {
  active: "Active",
  beta: "Beta",
  maintenance: "Bảo trì",
}

/** Thêm tool mới: khai báo 1 entry tại đây + tạo component trong src/tools/. */
export const TOOLS: ToolDefinition[] = [
  {
    id: "bang-ke",
    name: "Xử lý Bảng Kê Hóa Đơn",
    description:
      "Xử lý bảng kê mua vào / bán ra (HKD & Công ty), đối chiếu và xuất Excel.",
    version: "2.2.0",
    category: "ledger",
    status: "active",
    icon: FileSpreadsheet,
    component: lazy(() => import("@/tools/bang-ke")),
  },
  {
    id: "tax-xml",
    name: "Quản lý XML Thuế",
    description:
      "Đọc XML/PDF tờ khai, đổi tên hàng loạt, xem iTaxViewer và xuất PDF/Excel.",
    version: "2.1.0",
    category: "tax",
    status: "active",
    icon: FileText,
    component: lazy(() => import("@/tools/tax-xml")),
  },
  {
    id: "tax-obligation",
    name: "Tổng hợp Nghĩa vụ Thuế",
    description:
      "Quét tờ khai đa kỳ (GTGT, TNDN, TNCN, Môn bài) và GNT để theo dõi phải nộp, đã nộp, còn nợ.",
    version: "1.0.0",
    category: "tax",
    status: "active",
    icon: Landmark,
    component: lazy(() => import("@/tools/tax-obligation")),
  },
  {
    id: "ledger-reconcile",
    name: "Đối chiếu Sổ sách — Tờ khai",
    description:
      "So khớp tự động các chỉ tiêu [23]–[36] giữa Bảng kê hóa đơn và tờ khai XML 01/GTGT.",
    version: "1.0.0",
    category: "tax",
    status: "active",
    icon: Scale,
    component: lazy(() => import("@/tools/ledger-reconcile")),
  },
  {
    id: "vpcc-invoice",
    name: "VPCC Invoice OCR",
    description:
      "Nhận dạng hợp đồng công chứng / CCCD bằng Gemini AI, chỉnh sửa hồ sơ và xuất Excel MISA.",
    version: "1.2.0",
    category: "invoice",
    status: "active",
    icon: ScanLine,
    component: lazy(() => import("@/tools/vpcc-invoice")),
  },
  {
    id: "invoice-audit",
    name: "Kiểm tra Rủi ro HĐ & MST",
    description:
      "Soát MST đối tác, hóa đơn trùng lặp, lập sai kỳ, giá trị bất thường và ngưỡng chuyển khoản.",
    version: "1.0.0",
    category: "invoice",
    status: "active",
    icon: ShieldAlert,
    component: lazy(() => import("@/tools/invoice-audit")),
  },
]

export const getTool = (id: string) => TOOLS.find((t) => t.id === id)
