import { lazy, type ComponentType, type LazyExoticComponent } from "react"
import { FileSpreadsheet, FileText, ScanLine, type LucideIcon } from "lucide-react"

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
    version: "2.1.0",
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
    version: "2.0.0",
    category: "tax",
    status: "active",
    icon: FileText,
    component: lazy(() => import("@/tools/tax-xml")),
  },
  {
    id: "vpcc-invoice",
    name: "VPCC Invoice OCR",
    description:
      "Nhận dạng hóa đơn từ ảnh bằng Gemini, chỉnh sửa hồ sơ và xuất Excel.",
    version: "1.0.0",
    category: "invoice",
    status: "beta",
    icon: ScanLine,
    component: lazy(() => import("@/tools/vpcc-invoice")),
  },
]

export const getTool = (id: string) => TOOLS.find((t) => t.id === id)
