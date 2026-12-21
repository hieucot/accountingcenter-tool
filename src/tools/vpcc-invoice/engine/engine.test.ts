import { afterEach, describe, expect, it, vi } from "vitest"

import { generateMisaTwoLineData } from "./excel-export"
import {
  calculateVAT,
  cleanAddress,
  cleanPersonName,
  repairAndParseJson,
  standardizeContractDesc,
} from "./formatters"
import { validateGeminiKey } from "./gemini-ocr"
import type { InvoiceItem } from "./types"

describe("vpcc-invoice formatters", () => {
  it("standardizes husband/wife contract descriptions on side A and side B", () => {
    expect(
      standardizeContractDesc("Phí công chứng Hợp đồng mua bán giữa bà Nguyễn Thị B và chồng là ông Trần Văn A với Công ty X")
    ).toBe("Phí công chứng Hợp đồng mua bán giữa vợ chồng ông Trần Văn A cùng bà Nguyễn Thị B với Công ty X")

    expect(
      standardizeContractDesc("Phí công chứng Hợp đồng tặng cho giữa ông Lê Văn C với ông Phạm Văn D cùng vợ là bà Đỗ Thị E")
    ).toBe("Phí công chứng Hợp đồng tặng cho giữa ông Lê Văn C với vợ chồng ông Phạm Văn D cùng bà Đỗ Thị E")
  })

  it("cleans person name by stripping numbering, titles, and trailing metadata", () => {
    expect(cleanPersonName("1. Ông Nguyễn Hoàng Luân sinh ngày 12/05/1988 CCCD 079088001234")).toBe(
      "NGUYỄN HOÀNG LUÂN"
    )
    expect(cleanPersonName("Bà Tống Anh Thư,")).toBe("TỐNG ANH THƯ")
  })

  it("cleans address and extracts updated (nay là ...) address", () => {
    expect(
      cleanAddress(
        "Nơi cư trú: Ấp Xóm Gốc, xã Long An, huyện Long Thành, tỉnh Đồng Nai (nay là Tổ 14, ấp Xóm Gốc, phường Long Thành, tỉnh Đồng Nai). Nơi ở hiện tại: Quận 1"
      )
    ).toBe("Tổ 14, ấp Xóm Gốc, phường Long Thành, tỉnh Đồng Nai")
  })

  it("repairs malformed and truncated JSON outputs from LLM", () => {
    expect(repairAndParseJson('```json\n{"name": "NGUYEN VAN A", "isCompany": false}\n```')).toEqual({
      name: "NGUYEN VAN A",
      isCompany: false,
    })

    expect(repairAndParseJson('{"name": "TRAN THI B", "cccd": "079199001234"')).toEqual({
      name: "TRAN THI B",
      cccd: "079199001234",
    })

    expect(
      repairAndParseJson('{"candidateParties": [{"name": "A"}\n{"name": "B",}]}')
    ).toEqual({
      candidateParties: [{ name: "A" }, { name: "B" }],
    })
  })
})

describe("generateMisaTwoLineData", () => {
  it("generates 2-line MISA rows for an individual dossier", () => {
    const item: InvoiceItem = {
      id: "1",
      stt: 1,
      date: "16/12/2026",
      name: "NGUYỄN VĂN A",
      cccd: "079090001234",
      address: "Phường 1, Quận 1, TP. Hồ Chí Minh",
      contractTypeDesc: "Phí công chứng Hợp đồng chuyển nhượng",
      notaryFee: 500000,
      serviceFee: 200000,
      serviceFeeQty: 2,
      vatRate: 8,
      createdAt: 1,
      isCompany: false,
    }

    const rows = generateMisaTwoLineData([item])
    expect(rows).toHaveLength(2)
    expect(rows[0].nguoiMuaHang).toBe("NGUYỄN VĂN A")
    expect(rows[0].cccd).toBe("079090001234")
    expect(rows[0].tenKhachHang).toBe("")
    expect(rows[0].maSoThue).toBe("")
    expect(rows[0].tienThueGTGT).toBe(calculateVAT(900000, 8))
    expect(rows[1].tenHangHoaDichVu).toBe("Thù lao")
    expect(rows[1].soLuong).toBe(2)
    expect(rows[1].thanhTien).toBe(400000)
    expect(rows[1].tienThueGTGT).toBe("")
  })

  it("generates 2-line MISA rows for a company dossier", () => {
    const item: InvoiceItem = {
      id: "2",
      stt: 1,
      date: "16/12/2026",
      name: "CÔNG TY TNHH ABC",
      cccd: "0312345678",
      address: "Quận 3, TP. HCM",
      contractTypeDesc: "Phí công chứng Hợp đồng thế chấp",
      notaryFee: 1000000,
      serviceFee: 500000,
      vatRate: 10,
      createdAt: 1,
      isCompany: true,
      companyName: "CÔNG TY TNHH ABC",
      companyTaxCode: "0312345678",
      companyAddress: "Quận 3, TP. HCM",
      buyerPersonName: "LÊ VĂN B",
    }

    const rows = generateMisaTwoLineData([item])
    expect(rows).toHaveLength(2)
    expect(rows[0].tenKhachHang).toBe("CÔNG TY TNHH ABC")
    expect(rows[0].maSoThue).toBe("0312345678")
    expect(rows[0].nguoiMuaHang).toBe("LÊ VĂN B")
    expect(rows[0].cccd).toBe("")
    expect(rows[0].tienThueGTGT).toBe(150000)
  })

  it("supports custom multi-line invoice items", () => {
    const item: InvoiceItem = {
      id: "3",
      stt: 2,
      date: "16/12/2026",
      name: "TRẦN THỊ C",
      cccd: "079195009999",
      address: "Hà Nội",
      contractTypeDesc: "Phí công chứng",
      notaryFee: 0,
      serviceFee: 0,
      vatRate: 8,
      createdAt: 1,
      lineItems: [
        { id: "l1", description: "Hợp đồng 1", unit: "Bộ", quantity: 1, unitPrice: 300000, amount: 300000 },
        { id: "l2", description: "Hợp đồng 2", unit: "Bộ", quantity: 2, unitPrice: 100000, amount: 200000 },
        { id: "l3", description: "Thù lao", unit: "Bộ", quantity: 1, unitPrice: 500000, amount: 500000 },
      ],
    }

    const rows = generateMisaTwoLineData([item])
    expect(rows).toHaveLength(3)
    expect(rows[0].tienThueGTGT).toBe(80000)
    expect(rows[1].tienThueGTGT).toBe("")
    expect(rows[2].thanhTien).toBe(500000)
  })
})

describe("gemini-ocr model selection & failover", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("uses gemini-3.8-flash first when validating API key", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: "OK" }] } }],
      }),
    })
    vi.stubGlobal("fetch", fetchMock)

    const res = await validateGeminiKey("AIzaTestKey")
    expect(res.ok).toBe(true)
    expect(res.model).toBe("gemini-3.8-flash")
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(String(fetchMock.mock.calls[0][0])).toContain("/models/gemini-3.8-flash:generateContent")
  })

  it("stops immediately on 400/403 auth errors without trying fallback models", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({
        error: { code: 400, message: "API key not valid." },
      }),
    })
    vi.stubGlobal("fetch", fetchMock)

    const res = await validateGeminiKey("AIzaInvalid")
    expect(res.ok).toBe(false)
    expect(res.message).toContain("API key not valid")
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it("falls back to gemini-3.6-flash when gemini-3.8-flash returns 404", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 404,
        json: async () => ({
          error: { code: 404, message: "Model not found" },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: "OK" }] } }],
        }),
      })
    vi.stubGlobal("fetch", fetchMock)

    const res = await validateGeminiKey("AIzaTestKey")
    expect(res.ok).toBe(true)
    expect(res.model).toBe("gemini-3.6-flash")
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(String(fetchMock.mock.calls[0][0])).toContain("/models/gemini-3.8-flash:generateContent")
    expect(String(fetchMock.mock.calls[1][0])).toContain("/models/gemini-3.6-flash:generateContent")
  })

  it("falls back to gemini-3.6-flash when gemini-3.8-flash returns 503 high demand", async () => {
    const timeoutSpy = vi.spyOn(globalThis, "setTimeout").mockImplementation((fn: TimerHandler) => {
      if (typeof fn === "function") fn()
      return 0 as unknown as ReturnType<typeof setTimeout>
    })
    const highDemandResp = {
      ok: false,
      status: 503,
      json: async () => ({
        error: {
          code: 503,
          message: "This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.",
          status: "UNAVAILABLE",
        },
      }),
    }
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(highDemandResp)
      .mockResolvedValueOnce(highDemandResp)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: "OK" }] } }],
        }),
      })
    vi.stubGlobal("fetch", fetchMock)

    try {
      const res = await validateGeminiKey("AIzaTestKey")
      expect(res.ok).toBe(true)
      expect(res.model).toBe("gemini-3.6-flash")
      expect(fetchMock).toHaveBeenCalledTimes(3)
      expect(String(fetchMock.mock.calls[2][0])).toContain("/models/gemini-3.6-flash:generateContent")
    } finally {
      timeoutSpy.mockRestore()
    }
  })

  it("returns friendly Vietnamese 503 message when all models experience high demand", async () => {
    const timeoutSpy = vi.spyOn(globalThis, "setTimeout").mockImplementation((fn: TimerHandler) => {
      if (typeof fn === "function") fn()
      return 0 as unknown as ReturnType<typeof setTimeout>
    })
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
      json: async () => ({
        error: {
          code: 503,
          message: "This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.",
          status: "UNAVAILABLE",
        },
      }),
    })
    vi.stubGlobal("fetch", fetchMock)

    try {
      const res = await validateGeminiKey("AIzaTestKey")
      expect(res.ok).toBe(false)
      expect(res.message).toContain("quá tải tạm thời (503)")
    } finally {
      timeoutSpy.mockRestore()
    }
  })
})
