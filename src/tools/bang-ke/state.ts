import { useMemo } from "react"

import { DEFAULT_HKD_CONFIG, EMPTY_MASP, processHkdSales } from "./engine/hkd-sales"
import { periodLabel } from "./engine/period"
import { processVatLedger } from "./engine/vat-ledger"
import type {
  Finding,
  HkdConfig,
  HkdResult,
  LedgerFile,
  MaspData,
  Mode,
  Period,
  PeriodOverride,
  VatResult,
} from "./engine/types"

/** Dữ liệu một Case của tool Bảng kê (1 khách hàng + 1 kỳ). Serializable. */
export interface BangKeData {
  mode: Mode
  customer: string
  customerHint?: string
  period: Period
  periodHint: string
  sales: LedgerFile | null
  purchase: LedgerFile | null
  masp: MaspData
  maspFileName: string
  hkdConfig: HkdConfig
  catOverrides: Record<string, string>
  overrides: { sales: Record<string, PeriodOverride>; purchase: Record<string, PeriodOverride> }
  diningOverrides?: Record<string, boolean>
  step: number
}

export function defaultPeriod(): Period {
  const now = new Date()
  return { type: "quarter", num: Math.floor(now.getMonth() / 3) + 1, year: now.getFullYear() }
}

export function newBangKe(): BangKeData {
  return {
    mode: "company",
    customer: "",
    customerHint: "",
    period: defaultPeriod(),
    periodHint: "",
    sales: null,
    purchase: null,
    masp: EMPTY_MASP,
    maspFileName: "",
    hkdConfig: DEFAULT_HKD_CONFIG,
    catOverrides: {},
    overrides: { sales: {}, purchase: {} },
    diningOverrides: {},
    step: 0,
  }
}

export interface Computed {
  hkd: HkdResult | null
  salesVat: VatResult | null
  purchase: VatResult | null
  error: string | null
  findings: Finding[]
}

export function compute(d: BangKeData): Computed {
  const out: Computed = { hkd: null, salesVat: null, purchase: null, error: null, findings: [] }
  try {
    if (d.sales) {
      if (d.mode === "hkd") {
        out.hkd = processHkdSales(d.sales, { masp: d.masp, config: d.hkdConfig, catOverrides: d.catOverrides })
      } else {
        out.salesVat = processVatLedger(d.sales, {
          isCompany: true, direction: "sales", period: d.period, overrides: d.overrides.sales,
        })
      }
    }
    if (d.purchase) {
      out.purchase = processVatLedger(d.purchase, {
        isCompany: d.mode === "company", direction: "purchase",
        period: d.mode === "company" ? d.period : undefined, overrides: d.overrides.purchase,
        diningOverrides: d.diningOverrides,
      })
    }
  } catch (e) {
    out.error = e instanceof Error ? e.message : String(e)
  }
  out.findings = [...(out.hkd?.findings ?? []), ...(out.salesVat?.findings ?? []), ...(out.purchase?.findings ?? [])]
  return out
}

export function useComputed(d: BangKeData, enabled: boolean): Computed | null {
  return useMemo(
    () => (enabled ? compute(d) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enabled, d.mode, d.period, d.sales, d.purchase, d.masp, d.hkdConfig, d.catOverrides, d.overrides, d.diningOverrides]
  )
}

export const caseTitle = (d: BangKeData) =>
  `${d.customer || "Chưa đặt tên"} - ${d.mode === "company" ? periodLabel(d.period) : "HKD " + periodLabel(d.period)}`
