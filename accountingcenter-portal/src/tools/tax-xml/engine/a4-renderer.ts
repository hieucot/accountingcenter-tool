import type { GntMeta, TaxRecord, ToKhaiMeta } from "./types"
import { escHtml, formatMoney, numberToVietnameseWords, parseCompactDateTimeFull } from "./utils"

function xVal(root: Document | Element | null, tag: string): string {
  if (!root) return ""
  const el = root.getElementsByTagName(tag)[0]
  return el ? (el.textContent || "").replace(/\s+/g, " ").trim() : ""
}

function xNum(root: Document | Element | null, tag: string): number {
  const n = Number(xVal(root, tag))
  return Number.isFinite(n) ? n : 0
}

function fmtXmlMoney(v: unknown): string {
  if (v === "" || v == null) return ""
  const n = Number(v)
  if (!Number.isFinite(n)) return escHtml(String(v))
  return n === 0 ? "0" : n.toLocaleString("vi-VN")
}

function formatVnDate(str: string): string {
  if (!str) return ""
  const m1 = str.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m1) return `${m1[3]}/${m1[2]}/${m1[1]}`
  const m2 = str.match(/^(\d{2})\/(\d{2})\/(\d{4})/)
  if (m2) return `${m2[1]}/${m2[2]}/${m2[3]}`
  return str
}

function extractCnFromSubject(subj: string): string {
  const m = String(subj || "").match(/CN=([^,|]+)/i)
  return m ? m[1].trim() : ""
}

function renderOfficialHeader(
  doc: Document,
  m: Partial<ToKhaiMeta>,
  opts: { mauSo: string; thongTu: string; title: string; subtitle: string }
) {
  const tenNNT = xVal(doc, "tenNNT") || m.tenNNT || ""
  const mst = xVal(doc, "mst") || m.mst || ""
  const dchi = xVal(doc, "dchiNNT") || m.dchiNNT || ""
  const hthuc = xVal(doc, "tenHuyenNNT") || ""
  const tinh = xVal(doc, "tenTinhNNT") || ""
  const dthoai = xVal(doc, "dthoaiNNT") || ""
  const email = xVal(doc, "emailNNT") || ""
  const tuNgay = xVal(doc, "tuNgay") || ""
  const denNgay = xVal(doc, "denNgay") || ""
  const p = m.period || ""
  const kyText =
    p === "CaNam"
      ? `Năm ${m.year}`
      : p.startsWith("Q")
        ? `Quý ${p.slice(1)} năm ${m.year}`
        : p.startsWith("T")
          ? `Tháng ${p.slice(1)} năm ${m.year}`
          : `${p} ${m.year}`
  const isBs = m.submitStatus !== "ChinhThuc"
  const soLan = m.soLan || (isBs ? 1 : 0)

  return `
    <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px; margin-bottom:6px;">
      <div style="text-align:center; width:48%; font-size:11px; line-height:1.3;">
        <div style="font-weight:700;">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
        <div style="font-weight:700;">Độc lập - Tự do - Hạnh phúc</div>
        <div>-------------------------</div>
      </div>
      <div style="text-align:center; width:44%; font-size:10.5px; line-height:1.3;">
        <div style="font-weight:700;">Mẫu số: ${escHtml(opts.mauSo)}</div>
        <div style="font-style:italic;">(${escHtml(opts.thongTu)})</div>
      </div>
    </div>
    <div style="text-align:center; margin:4px 0 8px;">
      <div style="font-size:13.5px; font-weight:700; text-transform:uppercase;">${escHtml(opts.title)}</div>
      ${opts.subtitle ? `<div style="font-size:10.5px; font-style:italic;">(${escHtml(opts.subtitle)})</div>` : ""}
    </div>
    <div style="font-size:10.5px; line-height:1.4; margin-bottom:6px;">
      <div><strong>[01] Kỳ tính thuế:</strong> ${escHtml(kyText)}${tuNgay && denNgay ? ` (Từ ngày ${escHtml(tuNgay)} đến ngày ${escHtml(denNgay)})` : ""}</div>
      <div><strong>[02] Lần đầu:</strong> [${!isBs ? "X" : "&nbsp;"}] &nbsp;&nbsp;&nbsp; <strong>[03] Bổ sung lần thứ:</strong> [${isBs ? escHtml(String(soLan)) : "&nbsp;"}]</div>
      <div><strong>[04] Tên người nộp thuế:</strong> <span style="text-transform:uppercase; font-weight:700;">${escHtml(tenNNT)}</span></div>
      <div><strong>[05] Mã số thuế:</strong> <strong>${escHtml(mst)}</strong></div>
      <div><strong>[06] Địa chỉ:</strong> ${escHtml([dchi, hthuc, tinh].filter(Boolean).join(" - "))}</div>
      ${dthoai || email ? `<div><strong>[09] Điện thoại:</strong> ${escHtml(dthoai)} &nbsp;&nbsp; <strong>[11] E-mail:</strong> ${escHtml(email)}</div>` : ""}
    </div>
  `
}

function extractXmlSignatures(doc: Document) {
  const sigs: { cn: string; dateTime: string }[] = []
  const allSigs = [
    ...Array.from(doc.getElementsByTagName("Signature")),
    ...Array.from(doc.getElementsByTagName("ds:Signature")),
  ]
  const seen = new Set<Element>()
  for (const sEl of allSigs) {
    if (seen.has(sEl)) continue
    seen.add(sEl)
    const subj = (sEl.getElementsByTagName("X509SubjectName")[0] || sEl.getElementsByTagName("ds:X509SubjectName")[0])?.textContent || ""
    const cn = extractCnFromSubject(subj)
    const dtRaw =
      (
        sEl.getElementsByTagName("DateTimeStamp")[0] ||
        sEl.getElementsByTagName("SigningTime")[0] ||
        sEl.getElementsByTagName("xades:SigningTime")[0] ||
        Array.from(sEl.getElementsByTagName("*")).find((n) => /SigningTime|DateTimeStamp|NgayKy/i.test(n.localName || n.tagName))
      )?.textContent || ""
    const dtStr = dtRaw ? parseCompactDateTimeFull(dtRaw) || formatVnDate(dtRaw) : ""
    if (cn || dtStr) sigs.push({ cn: cn || "Đơn vị ký số", dateTime: dtStr })
  }
  return sigs
}

function renderOfficialFooter(doc: Document, m: Partial<ToKhaiMeta>) {
  const sigs = extractXmlSignatures(doc)
  const tenNNT = xVal(doc, "tenNNT") || m.tenNNT || ""
  const nguoiKy = xVal(doc, "nguoiKy") || ""
  const ngayKy = formatVnDate(m.submitDate || "")
  const sigBoxHtml = sigs
    .map(
      (s) => `
      <div class="itax-sig-box" style="display:inline-flex; align-items:flex-start; gap:6px; margin-top:8px; padding:5px 8px; border:1px solid #22c55e; color:#15803d; font-size:10.5px; font-style:italic; text-align:left;">
        <div>
          <div>Ký điện tử bởi: <strong>${escHtml(s.cn)}</strong></div>
          <div>Ngày ký: ${escHtml(s.dateTime || ngayKy)}.</div>
        </div>
      </div>`
    )
    .join("")

  return `
    <div style="margin-top:10px; font-size:10.5px; page-break-inside:avoid;">
      <div style="font-style:italic; margin-bottom:8px;">Tôi cam đoan số liệu khai trên là đúng và chịu trách nhiệm trước pháp luật về những số liệu đã khai./...</div>
      <div style="display:flex; justify-content:space-between; align-items:flex-start;">
        <div style="width:42%; text-align:center;">
          <div style="font-weight:700;">NHÂN VIÊN ĐẠI LÝ THUẾ</div>
          <div>Họ và tên: ${escHtml(xVal(doc, "tenNVienDLy"))}</div>
          <div>Chứng chỉ hành nghề số: ${escHtml(xVal(doc, "cchiHNghe"))}</div>
        </div>
        <div style="width:52%; text-align:center;">
          <div style="font-style:italic;">Ngày ${escHtml(ngayKy || "...")}</div>
          <div style="font-weight:700;">NGƯỜI NỘP THUẾ hoặc<br/>ĐẠI DIỆN HỢP PHÁP CỦA NGƯỜI NỘP THUẾ</div>
          <div style="font-style:italic; font-size:10px;">Ký, ghi rõ họ tên, chức vụ và đóng dấu (nếu có)</div>
          <div style="margin-top:14px; font-weight:700;">${escHtml(nguoiKy || tenNNT)}</div>
          ${sigBoxHtml}
        </div>
      </div>
    </div>
  `
}

function renderGtgtAppendices(doc: Document, m: Partial<ToKhaiMeta>) {
  const plucRoot = doc.getElementsByTagName("PLuc")[0]
  const sections: string[] = []
  const p = m.period || ""
  const kyText = p === "CaNam" ? `Năm ${m.year}` : p.startsWith("Q") ? `Quý ${p.slice(1)} năm ${m.year}` : `${p} ${m.year}`

  const candidateNodes = plucRoot
    ? Array.from(plucRoot.children)
    : Array.from((doc.getElementsByTagName("HSoKhaiThue")[0] || doc.documentElement).children).filter((el) =>
        /PL|PhuLuc|KHBS|GiamThue/i.test(el.tagName)
      )

  for (const node of candidateNodes) {
    const tag = node.tagName
    if (/GiamThue|NQ\d+/i.test(tag)) {
      const mvRows: string[] = []
      const brRows: string[] = []
      const allChiTiet = Array.from(node.getElementsByTagName("*")).filter(
        (el) =>
          el.children.length > 0 &&
          (el.getElementsByTagName("tenHHDV").length ||
            el.getElementsByTagName("tenHHDVMuaVao").length ||
            el.getElementsByTagName("tenHHDVBanRa").length)
      )
      let mvIdx = 1, brIdx = 1, sumMvVal = 0, sumMvTax = 0, sumBrVal = 0, sumBrGiam = 0
      for (const it of allChiTiet) {
        const parentName = it.parentElement?.tagName || ""
        const isBanRa =
          /BanRa/i.test(parentName) ||
          /BanRa/i.test(it.tagName) ||
          it.getElementsByTagName("thueSuat").length > 0 ||
          it.getElementsByTagName("thueGTGTBanRaDuocGiam").length > 0
        const ten = xVal(it, "tenHHDV") || xVal(it, "tenHHDVMuaVao") || xVal(it, "tenHHDVBanRa")
        if (!ten && !xNum(it, "giaTriHHDV") && !xNum(it, "giaTriHHDVChuaThue")) continue
        if (isBanRa) {
          const val = xNum(it, "giaTriHHDV") || xNum(it, "giaTriHHDVChuaThue") || xNum(it, "doanhThuChuaThue")
          const ts = xVal(it, "thueSuat") || xVal(it, "thueSuatTheoQD") || "10"
          const tsSau = xVal(it, "thueSuatSauGiam") || "8"
          const giam = xNum(it, "thueGTGTDuocGiam") || xNum(it, "thueGTGTBanRaDuocGiam") || xNum(it, "soThueDuocGiam")
          sumBrVal += val
          sumBrGiam += giam
          brRows.push(`<tr><td class="text-center">${brIdx++}</td><td>${escHtml(ten)}</td><td class="text-right">${fmtXmlMoney(val)}</td><td class="text-center">${escHtml(ts)}</td><td class="text-center">${escHtml(tsSau)}</td><td class="text-right">${fmtXmlMoney(giam)}</td></tr>`)
        } else {
          const val = xNum(it, "giaTriHHDV") || xNum(it, "giaTriHHDVChuaThue") || xNum(it, "giaTriHHDVMuaVao")
          const tax = xNum(it, "thueGTGT") || xNum(it, "thueGTGTKhauTru") || xNum(it, "thueGTGTMuaVao")
          sumMvVal += val
          sumMvTax += tax
          mvRows.push(`<tr><td class="text-center">${mvIdx++}</td><td>${escHtml(ten)}</td><td class="text-right">${fmtXmlMoney(val)}</td><td class="text-right">${fmtXmlMoney(tax)}</td></tr>`)
        }
      }
      const nqMatch = tag.match(/(\d{2,3})[_/](\d{4})/)
      const nqTitle = nqMatch ? `NGHỊ QUYẾT SỐ ${nqMatch[1]}/${nqMatch[2]}/QH15` : "NGHỊ QUYẾT CỦA QUỐC HỘI"
      sections.push(`
        <div style="page-break-before:always; padding-top:4px;">
          <div style="text-align:center; font-size:11px; font-weight:700;">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
          <div style="text-align:center; font-size:11px; font-weight:700;">Độc lập - Tự do - Hạnh phúc</div>
          <div style="text-align:center; font-size:11px;">-------------------------</div>
          <div style="text-align:center; margin:8px 0; font-size:12.5px; font-weight:700;">GIẢM THUẾ GIÁ TRỊ GIA TĂNG THEO ${nqTitle}</div>
          <div style="text-align:center; font-size:10.5px; font-style:italic; margin-bottom:8px;">(Kèm theo Tờ khai thuế GTGT Kỳ tính thuế: ${escHtml(kyText)})</div>
          <div style="font-size:10.5px; margin-bottom:6px;">
            <div><strong>[01] Tên người nộp thuế:</strong> ${escHtml(m.tenNNT)}</div>
            <div><strong>[02] Mã số thuế:</strong> ${escHtml(m.mst)}</div>
          </div>
          <div style="font-size:10.5px; font-weight:700; margin:6px 0 4px;">I. Hàng hóa, dịch vụ mua vào trong kỳ được áp dụng mức thuế suất thuế GTGT 8%</div>
          <table class="a4-table" style="font-size:10px;">
            <thead><tr><th style="width:32px">STT</th><th>Tên hàng hóa, dịch vụ</th><th style="width:130px">Giá trị HHDV mua vào chưa có thuế GTGT được khấu trừ</th><th style="width:130px">Thuế GTGT của HHDV mua vào được khấu trừ</th></tr></thead>
            <tbody>
              ${mvRows.length ? mvRows.join("") : '<tr><td colspan="4" class="text-center">Không phát sinh</td></tr>'}
              <tr style="font-weight:700;"><td colspan="2" class="text-center">Tổng cộng:</td><td class="text-right">${fmtXmlMoney(sumMvVal)}</td><td class="text-right">${fmtXmlMoney(sumMvTax)}</td></tr>
            </tbody>
          </table>
          <div style="font-size:10.5px; font-weight:700; margin:10px 0 4px;">II. Hàng hóa, dịch vụ bán ra trong kỳ</div>
          <table class="a4-table" style="font-size:10px;">
            <thead><tr><th style="width:32px">STT</th><th>Tên hàng hóa, dịch vụ</th><th style="width:110px">Giá trị HHDV chưa thuế GTGT</th><th style="width:70px">Thuế suất QĐ</th><th style="width:70px">Thuế suất sau giảm</th><th style="width:110px">Thuế GTGT được giảm</th></tr></thead>
            <tbody>
              ${brRows.length ? brRows.join("") : '<tr><td colspan="6" class="text-center">Không phát sinh</td></tr>'}
              <tr style="font-weight:700;"><td colspan="2" class="text-center">Tổng cộng:</td><td class="text-right">${fmtXmlMoney(sumBrVal)}</td><td></td><td></td><td class="text-right">${fmtXmlMoney(sumBrGiam)}</td></tr>
            </tbody>
          </table>
          ${renderOfficialFooter(doc, m)}
        </div>
      `)
      continue
    }

    if (/01_1_KHBS|BanGiaiTrinh|GiaiTrinhKHBS/i.test(tag)) {
      const itemNodes = Array.from(node.getElementsByTagName("*")).filter(
        (el) => el.children.length > 0 && (el.getElementsByTagName("maChiTieu").length || el.getElementsByTagName("tenChiTieu").length)
      )
      const gtRows = itemNodes
        .map(
          (it, idx) => `
          <tr>
            <td class="text-center">${idx + 1}</td>
            <td class="text-center">${escHtml(xVal(it, "maChiTieu") || xVal(it, "maCTieu"))}</td>
            <td>${escHtml(xVal(it, "tenChiTieu") || xVal(it, "tenCTieu"))}</td>
            <td class="text-right">${fmtXmlMoney(xNum(it, "soDaKeKhai"))}</td>
            <td class="text-right">${fmtXmlMoney(xNum(it, "soDieuChinh"))}</td>
            <td class="text-right">${fmtXmlMoney(xNum(it, "chenhLech"))}</td>
            <td class="text-right">${fmtXmlMoney(xNum(it, "dieuChinhTangGiam"))}</td>
            <td>${escHtml(xVal(it, "lyDo"))}</td>
          </tr>`
        )
        .join("")
      sections.push(`
        <div style="page-break-before:always; padding-top:4px;">
          ${renderOfficialHeader(doc, m, {
            mauSo: "01-1/KHBS",
            thongTu: "Ban hành kèm theo Thông tư số 80/2021/TT-BTC ngày 29/9/2021 của Bộ Tài chính",
            title: "BẢN GIẢI TRÌNH KHAI BỔ SUNG",
            subtitle: "Kèm theo Tờ khai bổ sung mẫu số 01/KHBS",
          })}
          <table class="a4-table" style="font-size:9.5px;">
            <thead><tr><th>STT</th><th>Mã CT</th><th>Tên chỉ tiêu điều chỉnh</th><th>Số đã kê khai</th><th>Số điều chỉnh</th><th>Chênh lệch</th><th>Điều chỉnh nghĩa vụ thuế</th><th>Lý do</th></tr></thead>
            <tbody>${gtRows || '<tr><td colspan="8" class="text-center">Không có dòng điều chỉnh</td></tr>'}</tbody>
          </table>
          ${renderOfficialFooter(doc, m)}
        </div>
      `)
      continue
    }

    const leafRows: string[] = []
    const walkLeaf = (el: Element, prefix = "") => {
      for (const ch of Array.from(el.children)) {
        if (ch.children.length > 0) walkLeaf(ch, ch.tagName)
        else {
          const v = (ch.textContent || "").trim()
          if (v) leafRows.push(`<tr><td class="mono">${escHtml(prefix ? `${prefix}.${ch.tagName}` : ch.tagName)}</td><td class="text-right">${fmtXmlMoney(v)}</td></tr>`)
        }
      }
    }
    walkLeaf(node)
    if (leafRows.length) {
      const isKhbs = /KHBS|BSung/i.test(tag)
      sections.push(`
        <div style="page-break-before:always; padding-top:4px;">
          ${renderOfficialHeader(doc, m, {
            mauSo: isKhbs ? "01/KHBS" : tag,
            thongTu: "Ban hành kèm theo Thông tư số 80/2021/TT-BTC ngày 29/9/2021 của Bộ Tài chính",
            title: isKhbs ? "TỜ KHAI BỔ SUNG (MẪU SỐ 01/KHBS)" : `PHỤ LỤC ${tag}`,
            subtitle: "",
          })}
          <table class="a4-table" style="font-size:10px;">
            <thead><tr><th>Chỉ tiêu / Mã thẻ XML</th><th style="width:160px">Giá trị</th></tr></thead>
            <tbody>${leafRows.slice(0, 80).join("")}</tbody>
          </table>
          ${renderOfficialFooter(doc, m)}
        </div>
      `)
    }
  }
  return sections.join("")
}

function render01GtgtHtml(doc: Document, m: Partial<ToKhaiMeta>) {
  const isNew = Number(m.year) >= 2022 || doc.getElementsByTagName("ct23a").length > 0
  const thongTu = isNew
    ? "Ban hành kèm theo Thông tư số 80/2021/TT-BTC ngày 29/9/2021 của Bộ Tài chính"
    : "Ban hành kèm theo Thông tư số 26/2015/TT-BTC ngày 27/02/2015 của Bộ Tài chính"
  const ct = doc.getElementsByTagName("CTieuTKhaiChinh")[0] || doc
  const n = (t: string) => xNum(ct, t)
  const ct21 = n("ct21"), ct22 = n("ct22")
  const ct23 = n("ct23"), ct23a = n("ct23a"), ct24 = n("ct24"), ct24a = n("ct24a"), ct25 = n("ct25")
  const ct26 = n("ct26"), ct27 = n("ct27"), ct28 = n("ct28")
  const ct29 = n("ct29"), ct30 = n("ct30"), ct31 = n("ct31")
  const ct32 = n("ct32"), ct32a = n("ct32a"), ct33 = n("ct33")
  const ct34 = n("ct34") || ct26 + ct27
  const ct35 = n("ct35") || ct28
  const ct36 = n("ct36") || ct35 - ct25
  const ct37 = n("ct37"), ct38 = n("ct38"), ct39a = n("ct39a") || n("ct39")
  const ct40a = n("ct40a"), ct40b = n("ct40b"), ct40 = n("ct40")
  const ct41 = n("ct41"), ct42 = n("ct42"), ct43 = n("ct43")

  const row = (stt: string, label: string, ma1: string, v1: string | number, ma2: string, v2: number, bold = false) => `
    <tr style="${bold ? "font-weight:700; background:#f8fafc;" : ""}">
      <td class="text-center">${stt}</td>
      <td>${label}</td>
      <td class="text-center">${ma1 || ""}</td>
      <td class="text-right">${ma1 ? (typeof v1 === "string" ? v1 : fmtXmlMoney(v1)) : ""}</td>
      <td class="text-center">${ma2 || ""}</td>
      <td class="text-right">${ma2 ? fmtXmlMoney(v2) : ""}</td>
    </tr>`

  return `
    ${renderOfficialHeader(doc, m, {
      mauSo: "01/GTGT",
      thongTu,
      title: "TỜ KHAI THUẾ GIÁ TRỊ GIA TĂNG (MẪU SỐ 01/GTGT)",
      subtitle: "Áp dụng đối với người nộp thuế tính thuế theo phương pháp khấu trừ có hoạt động sản xuất kinh doanh",
    })}
    <div style="text-align:right; font-size:10px; font-style:italic; margin-bottom:3px;">Đơn vị tiền: đồng Việt Nam</div>
    <table class="a4-table" style="font-size:10px;">
      <thead>
        <tr>
          <th style="width:28px">STT</th><th>Chỉ tiêu</th><th style="width:38px">Mã CT</th>
          <th style="width:105px">Giá trị HHDV (chưa có thuế GTGT)</th><th style="width:38px">Mã CT</th><th style="width:105px">Thuế GTGT</th>
        </tr>
      </thead>
      <tbody>
        ${row("A", 'Không phát sinh hoạt động mua, bán trong kỳ (đánh dấu "X")', "[21]", ct21 ? "X" : "", "", 0, true)}
        ${row("B", "Thuế giá trị gia tăng còn được khấu trừ kỳ trước chuyển sang", "", 0, "[22]", ct22, true)}
        ${row("C", "Kê khai thuế giá trị gia tăng phải nộp ngân sách nhà nước", "", 0, "", 0, true)}
        ${row("I", "Hàng hóa, dịch vụ mua vào trong kỳ", "", 0, "", 0, true)}
        ${row("1", "Giá trị và thuế giá trị gia tăng của hàng hóa, dịch vụ mua vào", "[23]", ct23, "[24]", ct24)}
        ${isNew ? row("", "Trong đó: hàng hóa, dịch vụ nhập khẩu", "[23a]", ct23a, "[24a]", ct24a) : ""}
        ${row("2", "Thuế giá trị gia tăng của hàng hóa, dịch vụ mua vào được khấu trừ kỳ này", "", 0, "[25]", ct25, true)}
        ${row("II", "Hàng hóa, dịch vụ bán ra trong kỳ", "", 0, "", 0, true)}
        ${row("1", "Hàng hóa, dịch vụ bán ra không chịu thuế giá trị gia tăng", "[26]", ct26, "", 0)}
        ${row("2", "Hàng hóa, dịch vụ bán ra chịu thuế giá trị gia tăng ([27]=[29]+[30]+[32]+[32a])", "[27]", ct27, "[28]", ct28)}
        ${row("a", "Hàng hóa, dịch vụ bán ra chịu thuế suất 0%", "[29]", ct29, "", 0)}
        ${row("b", "Hàng hóa, dịch vụ bán ra chịu thuế suất 5%", "[30]", ct30, "[31]", ct31)}
        ${row("c", "Hàng hóa, dịch vụ bán ra chịu thuế suất 10%", "[32]", ct32, "[33]", ct33)}
        ${row("d", "Hàng hóa, dịch vụ bán ra không tính thuế", "[32a]", ct32a, "", 0)}
        ${row("3", "Tổng doanh thu và thuế GTGT của HHDV bán ra ([34]=[26]+[27]; [35]=[28])", "[34]", ct34, "[35]", ct35, true)}
        ${row("III", "Thuế GTGT phát sinh trong kỳ ([36]=[35]-[25])", "", 0, "[36]", ct36, true)}
        ${row("IV", "Điều chỉnh tăng, giảm thuế GTGT còn được khấu trừ của các kỳ trước", "", 0, "", 0, true)}
        ${row("1", "Điều chỉnh giảm", "", 0, "[37]", ct37)}
        ${row("2", "Điều chỉnh tăng", "", 0, "[38]", ct38)}
        ${row("V", "Thuế GTGT nhận bàn giao được khấu trừ trong kỳ", "", 0, isNew ? "[39a]" : "[39]", ct39a)}
        ${row("VI", "Xác định nghĩa vụ thuế GTGT phải nộp trong kỳ", "", 0, "", 0, true)}
        ${row("1", "Thuế GTGT phải nộp của hoạt động SXKD trong kỳ", "", 0, "[40a]", ct40a)}
        ${row("2", "Thuế GTGT mua vào của dự án đầu tư được bù trừ với thuế GTGT phải nộp", "", 0, "[40b]", ct40b)}
        ${row("3", "Thuế GTGT còn phải nộp trong kỳ ([40]=[40a]-[40b])", "", 0, "[40]", ct40, true)}
        ${row("4", "Thuế GTGT chưa khấu trừ hết kỳ này", "", 0, "[41]", ct41, true)}
        ${row("4.1", "Tổng số thuế GTGT đề nghị hoàn ([42] <= [41])", "", 0, "[42]", ct42)}
        ${row("4.2", "Thuế GTGT còn được khấu trừ chuyển kỳ sau ([43]=[41]-[42])", "", 0, "[43]", ct43, true)}
      </tbody>
    </table>
    ${renderOfficialFooter(doc, m)}
    ${renderGtgtAppendices(doc, m)}
  `
}

function render05KkTncnHtml(doc: Document, m: Partial<ToKhaiMeta>) {
  const ct = doc.getElementsByTagName("CTieuTKhaiChinh")[0] || doc
  const labels = [
    ["1", "Tổng số người lao động", "[16]", "ct16", "Người"],
    ["", "- Trong đó: Cá nhân cư trú có hợp đồng lao động", "[17]", "ct17", "Người"],
    ["2", "Tổng số cá nhân đã khấu trừ thuế ([18]=[19]+[20])", "[18]", "ct18", "Người"],
    ["", "a) Cá nhân cư trú", "[19]", "ct19", "Người"],
    ["", "b) Cá nhân không cư trú", "[20]", "ct20", "Người"],
    ["3", "Tổng thu nhập chịu thuế (TNCT) trả cho cá nhân ([21]=[22]+[23])", "[21]", "ct21", "VNĐ"],
    ["", "a) Cá nhân cư trú", "[22]", "ct22", "VNĐ"],
    ["", "b) Cá nhân không cư trú", "[23]", "ct23", "VNĐ"],
    ["4", "Tổng TNCT trả cho cá nhân thuộc diện phải khấu trừ thuế ([26]=[27]+[28])", "[26]", "ct26", "VNĐ"],
    ["", "a) Cá nhân cư trú", "[27]", "ct27", "VNĐ"],
    ["", "b) Cá nhân không cư trú", "[28]", "ct28", "VNĐ"],
    ["5", "Tổng số thuế TNCN đã khấu trừ ([29]=[30]+[31])", "[29]", "ct29", "VNĐ"],
    ["", "a) Cá nhân cư trú", "[30]", "ct30", "VNĐ"],
    ["", "b) Cá nhân không cư trú", "[31]", "ct31", "VNĐ"],
    ["6", "Tổng TNCT từ đầu tư vốn, chuyển nhượng chứng khoán...", "[32]", "ct32", "VNĐ"],
  ]
  const rows = labels
    .map(
      ([stt, text, ma, tag, dvt]) => `
      <tr style="${stt ? "font-weight:700;" : ""}">
        <td class="text-center">${stt}</td><td>${text}</td><td class="text-center">${ma}</td>
        <td class="text-center">${dvt}</td><td class="text-right">${fmtXmlMoney(xNum(ct, tag))}</td>
      </tr>`
    )
    .join("")

  return `
    ${renderOfficialHeader(doc, m, {
      mauSo: "05/KK-TNCN",
      thongTu: "Ban hành kèm theo Thông tư số 80/2021/TT-BTC ngày 29/9/2021 của Bộ Tài chính",
      title: "TỜ KHAI KHẤU TRỪ THUẾ THU NHẬP CÁ NHÂN (MẪU 05/KK-TNCN)",
      subtitle: "Áp dụng cho tổ chức, cá nhân trả các khoản thu nhập từ tiền lương, tiền công",
    })}
    <table class="a4-table" style="font-size:10.5px;">
      <thead><tr><th style="width:32px">STT</th><th>Chỉ tiêu</th><th style="width:45px">Mã CT</th><th style="width:52px">ĐVT</th><th style="width:120px">Số lượng / Số tiền</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    ${renderOfficialFooter(doc, m)}
  `
}

function renderExtraPlucNodes(doc: Document, m: Partial<ToKhaiMeta>, skipRegex: RegExp | null = null) {
  const plucRoot = doc.getElementsByTagName("PLuc")[0]
  if (!plucRoot) return ""
  const out: string[] = []
  for (const node of Array.from(plucRoot.children)) {
    if (skipRegex && skipRegex.test(node.tagName)) continue
    const rows: string[] = []
    const walk = (el: Element, prefix = "") => {
      for (const ch of Array.from(el.children)) {
        if (ch.children.length > 0) walk(ch, ch.tagName)
        else {
          const v = (ch.textContent || "").trim()
          if (v) rows.push(`<tr><td class="mono">${escHtml(prefix ? `${prefix}.${ch.tagName}` : ch.tagName)}</td><td class="text-right">${fmtXmlMoney(v)}</td></tr>`)
        }
      }
    }
    walk(node)
    if (rows.length) {
      out.push(`
        <div style="page-break-before:always; padding-top:4px;">
          ${renderOfficialHeader(doc, m, {
            mauSo: node.tagName.replace(/_/g, "/"),
            thongTu: "Phụ lục kèm theo Tờ khai điện tử",
            title: `PHỤ LỤC ${node.tagName.replace(/_/g, " ")}`,
            subtitle: "",
          })}
          <table class="a4-table" style="font-size:10px;">
            <thead><tr><th>Chỉ tiêu</th><th style="width:150px">Giá trị</th></tr></thead>
            <tbody>${rows.slice(0, 80).join("")}</tbody>
          </table>
          ${renderOfficialFooter(doc, m)}
        </div>
      `)
    }
  }
  return out.join("")
}

function render05QttTncnHtml(doc: Document, m: Partial<ToKhaiMeta>) {
  const ct = doc.getElementsByTagName("CTieuTKhaiChinh")[0] || doc
  const labels: [string, string, string, string, boolean][] = [
    ["I", "Nghĩa vụ khấu trừ thuế của tổ chức, cá nhân trả thu nhập", "", "", true],
    ["1", "Tổng số người lao động", "[16]", "ct16", false],
    ["2", "Tổng số cá nhân có thu nhập từ tiền lương, tiền công đã khấu trừ thuế", "[17]", "ct17", false],
    ["3", "Tổng thu nhập chịu thuế (TNCT) trả cho cá nhân", "[18]", "ct18", true],
    ["4", "Tổng TNCT trả cho cá nhân thuộc diện phải khấu trừ thuế", "[22]", "ct22", false],
    ["5", "Tổng số thuế TNCN đã khấu trừ", "[25]", "ct25", true],
    ["II", "Nghĩa vụ quyết toán thay cho cá nhân ủy quyền", "", "", true],
    ["1", "Tổng số cá nhân ủy quyền cho tổ chức, cá nhân trả thu nhập quyết toán thay", "[29]", "ct29", false],
    ["2", "Tổng số thuế TNCN phải nộp", "[30]", "ct30", false],
    ["3", "Tổng số thuế TNCN đã khấu trừ", "[31]", "ct31", false],
    ["4", "Tổng số thuế TNCN còn phải nộp", "[33]", "ct33", true],
    ["5", "Tổng số thuế TNCN đã nộp thừa", "[34]", "ct34", false],
    ["6", "Tổng số thuế TNCN đã khấu trừ (quyết toán)", "[36]", "ct36", false],
    ["7", "Số thuế TNCN đã khấu trừ tại tổ chức trước khi điều chuyển", "[37]", "ct37", false],
    ["8", "Tổng số thuế TNCN phải nộp", "[38]", "ct38", true],
  ]
  const rows = labels
    .map(
      ([stt, text, ma, tag, bold]) => `
      <tr style="${bold ? "font-weight:700; background:#f8fafc;" : ""}">
        <td class="text-center">${stt}</td><td>${text}</td><td class="text-center">${ma}</td>
        <td class="text-right">${tag ? fmtXmlMoney(xNum(ct, tag)) : ""}</td>
      </tr>`
    )
    .join("")

  const bkRows: string[] = []
  const bkItems = doc.getElementsByTagName("BKQuyetToanTNCN")
  for (let i = 0; i < bkItems.length; i++) {
    const it = bkItems[i]
    bkRows.push(`
      <tr>
        <td class="text-center">${i + 1}</td>
        <td>${escHtml(xVal(it, "hoVaTen"))}</td>
        <td class="text-center">${escHtml(xVal(it, "mst") || xVal(it, "soCMND") || xVal(it, "soCCCD"))}</td>
        <td class="text-right">${fmtXmlMoney(xNum(it, "ct11") || xNum(it, "tongTNCT"))}</td>
        <td class="text-right">${fmtXmlMoney(xNum(it, "ct15") || xNum(it, "thueDaKhauTru"))}</td>
        <td class="text-right">${fmtXmlMoney(xNum(it, "ct19") || xNum(it, "thuePhaiNop"))}</td>
      </tr>`)
  }
  const extraPluc = renderExtraPlucNodes(doc, m, /05_1|BKQuyetToan/i)

  return `
    ${renderOfficialHeader(doc, m, {
      mauSo: "05/QTT-TNCN",
      thongTu: "Ban hành kèm theo Thông tư số 80/2021/TT-BTC ngày 29/9/2021 của Bộ Tài chính",
      title: "TỜ KHAI QUYẾT TOÁN THUẾ THU NHẬP CÁ NHÂN (MẪU SỐ 05/QTT-TNCN)",
      subtitle: "Áp dụng đối với tổ chức, cá nhân trả thu nhập chịu thuế từ tiền lương, tiền công",
    })}
    <table class="a4-table" style="font-size:10px;">
      <thead><tr><th style="width:32px">STT</th><th>Chỉ tiêu</th><th style="width:48px">Mã CT</th><th style="width:130px">Số tiền / Số người</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    ${renderOfficialFooter(doc, m)}
    ${
      bkRows.length
        ? `<div style="page-break-before:always; padding-top:4px;">
            ${renderOfficialHeader(doc, m, {
              mauSo: "05-1/BK-QTT-TNCN",
              thongTu: "Ban hành kèm theo Thông tư số 80/2021/TT-BTC ngày 29/9/2021 của Bộ Tài chính",
              title: "BẢNG KÊ CHI TIẾT CÁ NHÂN THUỘC DIỆN TÍNH THUẾ THEO BIỂU LŨY TIẾN",
              subtitle: "Phụ lục kèm theo Tờ khai 05/QTT-TNCN",
            })}
            <table class="a4-table" style="font-size:9.5px;">
              <thead><tr><th style="width:32px">STT</th><th>Họ và tên</th><th style="width:105px">MST / CCCD</th><th>Tổng TNCT</th><th>Thuế đã khấu trừ</th><th>Thuế phải nộp</th></tr></thead>
              <tbody>${bkRows.join("")}</tbody>
            </table>
            ${renderOfficialFooter(doc, m)}
          </div>`
        : ""
    }
    ${extraPluc}
  `
}

function render03TndnHtml(doc: Document, m: Partial<ToKhaiMeta>) {
  const isNew = Number(m.year) >= 2021
  const thongTu = isNew
    ? "Ban hành kèm theo Thông tư số 80/2021/TT-BTC ngày 29/9/2021 của Bộ Tài chính"
    : "Ban hành kèm theo Thông tư số 151/2014/TT-BTC ngày 10/10/2014 của Bộ Tài chính"
  const ct = doc.getElementsByTagName("CTieuTKhaiChinh")[0] || doc
  const items: [string, string, string, string, boolean][] = [
    ["A", "Kết quả kinh doanh ghi nhận theo báo cáo tài chính", "", "", true],
    ["1", "Tổng lợi nhuận kế toán trước thuế thu nhập doanh nghiệp", "A1", "ctA1", true],
    ["B", "Xác định thu nhập chịu thuế theo Luật thuế TNDN", "", "", true],
    ["1", "Điều chỉnh tăng tổng lợi nhuận trước thuế TNDN", "B1", "ctB1", false],
    ["2", "Điều chỉnh giảm tổng lợi nhuận trước thuế TNDN", "B8", "ctB8", false],
    ["3", "Tổng thu nhập chịu thuế (B12 = A1 + B1 - B8)", "B12", "ctB12", true],
    ["4", "Thu nhập chịu thuế từ hoạt động SXKD", "B13", "ctB13", false],
    ["C", "Xác định thuế TNDN phải nộp từ hoạt động sản xuất kinh doanh", "", "", true],
    ["1", "Thu nhập chịu thuế (C1 = B13)", "C1", "ctC1", false],
    ["2", "Thu nhập miễn thuế", "C2", "ctC2", false],
    ["3", "Chuyển lỗ và bù trừ lãi, lỗ (C3 = C3a + C3b)", "C3", "ctC3", false],
    ["4", "Thu nhập tính thuế (C4 = C1 - C2 - C3)", "C4", "ctC4", true],
    ["5", "Trích lập quỹ khoa học công nghệ (nếu có)", "C5", "ctC5", false],
    ["6", "Thu nhập tính thuế sau khi đã trích lập quỹ KHCN (C6 = C4 - C5)", "C6", "ctC6", false],
    ["6.1", "+ Thu nhập tính thuế áp dụng thuế suất ưu đãi / 17%", "C7", "ctC7", false],
    ["6.2", "+ Thu nhập tính thuế tính theo thuế suất không ưu đãi", "C8", "ctC8", false],
    ["8", "Thuế TNDN phải nộp của hoạt động SXKD", "C17", "ctC17", true],
    ["E", "Tổng số thuế TNDN phải nộp (E = E1 + E2 + E5)", "E", "ctE", true],
    ["G", "Tổng số thuế TNDN đã tạm nộp trong năm", "G", "ctG", true],
    ["H", "Chênh lệch giữa số thuế phải nộp và số thuế đã tạm nộp", "H1", "ctH1", true],
    ["I", "Số thuế TNDN còn phải nộp đến thời hạn nộp hồ sơ quyết toán thuế", "I", "ctI", true],
  ]
  const rows = items
    .map(
      ([stt, text, ma, tag, bold]) => `
      <tr style="${bold ? "font-weight:700; background:#f8fafc;" : ""}">
        <td class="text-center">${stt}</td><td>${text}</td><td class="text-center">${ma}</td>
        <td class="text-right">${tag ? fmtXmlMoney(xNum(ct, tag)) : ""}</td>
      </tr>`
    )
    .join("")

  let pl1aHtml = ""
  const pl1a = doc.getElementsByTagName("PLuc_03_1A")[0] || doc.getElementsByTagName("PL03_1A")[0]
  if (pl1a) {
    const plRows: string[] = []
    for (const ch of Array.from(pl1a.children)) {
      if (ch.children.length === 0 && (ch.textContent || "").trim()) {
        plRows.push(`<tr><td class="mono text-center">${escHtml(ch.tagName)}</td><td class="text-right">${fmtXmlMoney(ch.textContent!.trim())}</td></tr>`)
      }
    }
    if (plRows.length) {
      pl1aHtml = `
        <div style="page-break-before:always; padding-top:4px;">
          ${renderOfficialHeader(doc, m, {
            mauSo: "03-1A/TNDN",
            thongTu,
            title: "PHỤ LỤC KẾT QUẢ HOẠT ĐỘNG SẢN XUẤT KINH DOANH",
            subtitle: "Kèm theo tờ khai quyết toán thuế TNDN mẫu số 03/TNDN",
          })}
          <table class="a4-table" style="font-size:10px;">
            <thead><tr><th>Mã chỉ tiêu</th><th style="width:160px">Số tiền (VNĐ)</th></tr></thead>
            <tbody>${plRows.join("")}</tbody>
          </table>
          ${renderOfficialFooter(doc, m)}
        </div>`
    }
  }
  const extraPluc = renderExtraPlucNodes(doc, m, /03_1A/i)

  return `
    ${renderOfficialHeader(doc, m, {
      mauSo: "03/TNDN",
      thongTu,
      title: "TỜ KHAI QUYẾT TOÁN THUẾ THU NHẬP DOANH NGHIỆP (MẪU SỐ 03/TNDN)",
      subtitle: "Áp dụng đối với phương pháp doanh thu - chi phí",
    })}
    <table class="a4-table" style="font-size:10px;">
      <thead><tr><th style="width:32px">STT</th><th>Chỉ tiêu</th><th style="width:45px">Mã CT</th><th style="width:130px">Số tiền (VNĐ)</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    ${renderOfficialFooter(doc, m)}
    ${pl1aHtml}${extraPluc}
  `
}

function renderBctcHtml(doc: Document, m: Partial<ToKhaiMeta>) {
  const isTt133 = (m.formCode || "").includes("133")
  const mauSo = isTt133 ? "B01a - DNN" : "B-01/DNN"
  const thongTu = isTt133
    ? "Ban hành theo Thông tư số 133/2016/TT-BTC ngày 26/8/2016 của Bộ Tài chính"
    : "Ban hành theo Thông tư số 200/2014/TT-BTC / QĐ 48/2006/QĐ-BTC của Bộ Tài chính"

  const bctcFooter = () => `
    <div style="margin-top:12px; font-size:10px; page-break-inside:avoid;">
      <div style="text-align:right; font-style:italic; margin-bottom:6px;">Lập ngày ${escHtml(formatVnDate(m.submitDate || "") || "...")}</div>
      <div style="display:flex; justify-content:space-between; text-align:center; font-weight:700;">
        <div style="width:32%;">NGƯỜI LẬP BIỂU</div>
        <div style="width:32%;">KẾ TOÁN TRƯỞNG</div>
        <div style="width:32%;">NGƯỜI ĐẠI DIỆN THEO PHÁP LUẬT</div>
      </div>
      ${renderOfficialFooter(doc, m)}
    </div>`

  const extractCtTable = (parentTag: string, sectionTitle: string, col1Label: string, col2Label: string, pageBreak = false) => {
    const node = doc.getElementsByTagName(parentTag)[0]
    if (!node) return ""
    const rows: { tag: string; v: string }[] = []
    const walk = (el: Element) => {
      for (const ch of Array.from(el.children)) {
        if (ch.children.length > 0) walk(ch)
        else if (/^ct\d+/i.test(ch.tagName)) rows.push({ tag: ch.tagName, v: (ch.textContent || "").trim() })
      }
    }
    walk(node)
    if (!rows.length) return ""
    const cn = node.getElementsByTagName("SoCuoiNam")[0] || node.getElementsByTagName("NamNay")[0]
    const dn = node.getElementsByTagName("SoDauNam")[0] || node.getElementsByTagName("NamTruoc")[0]
    let tbody = ""
    if (cn && dn) {
      for (const ch of Array.from(cn.children)) {
        if (ch.children.length > 0) continue
        const code = ch.tagName.replace(/^ct/i, "")
        const vCn = Number((ch.textContent || "").trim()) || 0
        const vDn = xNum(dn, ch.tagName)
        tbody += `<tr><td class="mono text-center">${escHtml(code)}</td><td class="text-right">${fmtXmlMoney(vCn)}</td><td class="text-right">${fmtXmlMoney(vDn)}</td></tr>`
      }
    } else {
      tbody = rows.map((r) => `<tr><td class="mono text-center">${escHtml(r.tag)}</td><td class="text-right" colspan="2">${fmtXmlMoney(r.v)}</td></tr>`).join("")
    }
    return `
      <div style="${pageBreak ? "page-break-before:always; padding-top:4px;" : "margin-top:8px;"}">
        <div style="font-weight:700; font-size:11.5px; margin-bottom:4px; text-transform:uppercase;">${sectionTitle}</div>
        <table class="a4-table" style="font-size:10px;">
          <thead><tr><th style="width:90px">Mã số</th><th>${col1Label}</th><th>${col2Label}</th></tr></thead>
          <tbody>${tbody}</tbody>
        </table>
      </div>`
  }

  let f01Html = ""
  const cdtkNode = doc.getElementsByTagName("PLuc_CDTK")[0] || doc.getElementsByTagName("PL_CDTK")[0] || doc.getElementsByTagName("BangCanDoiTaiKhoan")[0]
  if (cdtkNode) {
    const tkRows: string[] = []
    for (const ch of Array.from(cdtkNode.children)) {
      if (ch.children.length === 0) continue
      const soHieu = xVal(ch, "soHieuTK") || xVal(ch, "maTK") || ch.tagName
      const tenTk = xVal(ch, "tenTK") || ""
      if (soHieu || tenTk) {
        tkRows.push(`
          <tr>
            <td class="text-center">${escHtml(soHieu)}</td><td>${escHtml(tenTk)}</td>
            <td class="text-right">${fmtXmlMoney(xNum(ch, "soDuDauKyNo") || xNum(ch, "duDauNo"))}</td>
            <td class="text-right">${fmtXmlMoney(xNum(ch, "soDuDauKyCo") || xNum(ch, "duDauCo"))}</td>
            <td class="text-right">${fmtXmlMoney(xNum(ch, "soPhatSinhNo") || xNum(ch, "psNo"))}</td>
            <td class="text-right">${fmtXmlMoney(xNum(ch, "soPhatSinhCo") || xNum(ch, "psCo"))}</td>
            <td class="text-right">${fmtXmlMoney(xNum(ch, "soDuCuoiKyNo") || xNum(ch, "duCuoiNo"))}</td>
            <td class="text-right">${fmtXmlMoney(xNum(ch, "soDuCuoiKyCo") || xNum(ch, "duCuoiCo"))}</td>
          </tr>`)
      }
    }
    if (tkRows.length) {
      f01Html = `
        <div style="page-break-before:always; padding-top:4px;">
          ${renderOfficialHeader(doc, m, { mauSo: "F01 - DNN", thongTu, title: "BẢNG CÂN ĐỐI TÀI KHOẢN", subtitle: "Đơn vị tiền: đồng Việt Nam" })}
          <table class="a4-table" style="font-size:9px;">
            <thead>
              <tr><th rowspan="2">Số hiệu</th><th rowspan="2">Tên tài khoản</th><th colspan="2">Số dư đầu năm</th><th colspan="2">Số phát sinh trong năm</th><th colspan="2">Số dư cuối năm</th></tr>
              <tr><th>Nợ</th><th>Có</th><th>Nợ</th><th>Có</th><th>Nợ</th><th>Có</th></tr>
            </thead>
            <tbody>${tkRows.join("")}</tbody>
          </table>
        </div>`
    }
  }

  const b01 =
    extractCtTable("PLuc_CDKT", "I. Bảng cân đối kế toán / Báo cáo tình hình tài chính", "Số cuối năm", "Số đầu năm", false) ||
    extractCtTable("CTieuTKhaiChinh", "I. Báo cáo tình hình tài chính", "Số cuối năm", "Số đầu năm", false)
  const b02 = extractCtTable("PLuc_KQKD", "II. Báo cáo kết quả hoạt động kinh doanh", "Năm nay", "Năm trước", true)
  const b03 =
    extractCtTable("PLuc_LCTT_TT", "III. Báo cáo lưu chuyển tiền tệ (Trực tiếp)", "Năm nay", "Năm trước", true) ||
    extractCtTable("PLuc_LCTT_GT", "III. Báo cáo lưu chuyển tiền tệ (Gián tiếp)", "Năm nay", "Năm trước", true)

  return `
    ${renderOfficialHeader(doc, m, {
      mauSo,
      thongTu,
      title: isTt133 ? "BÁO CÁO TÌNH HÌNH TÀI CHÍNH (THÔNG TƯ 133/2016/TT-BTC)" : "BẢNG CÂN ĐỐI KẾ TOÁN (THÔNG TƯ 200 / QĐ 48)",
      subtitle: "Đơn vị tiền: đồng Việt Nam",
    })}
    ${b01}${b02}${b03}${f01Html}
    ${bctcFooter()}
    ${renderExtraPlucNodes(doc, m, /CDKT|KQKD|LCTT|CDTK/i)}
  `
}

function renderBc26AcHtml(doc: Document, m: Partial<ToKhaiMeta>) {
  const items = doc.getElementsByTagName("ChiTiet")
  const rows: string[] = []
  for (let i = 0; i < items.length; i++) {
    const it = items[i]
    rows.push(`
      <tr>
        <td class="text-center">${i + 1}</td>
        <td>${escHtml(xVal(it, "tenLoaiHDon"))}</td>
        <td class="text-center">${escHtml(xVal(it, "kyHieuMauHDon"))}</td>
        <td class="text-center">${escHtml(xVal(it, "kyHieuHDon"))}</td>
        <td class="text-right">${fmtXmlMoney(xNum(it, "tongSo"))}</td>
        <td class="text-center">${escHtml(xVal(it, "tuSoTonDauKy"))}</td>
        <td class="text-center">${escHtml(xVal(it, "denSoTonDauKy"))}</td>
        <td class="text-center">${escHtml(xVal(it, "tuSoPhatHanh"))}</td>
        <td class="text-center">${escHtml(xVal(it, "denSoPhatHanh"))}</td>
        <td class="text-right">${fmtXmlMoney(xNum(it, "cong"))}</td>
        <td class="text-right">${fmtXmlMoney(xNum(it, "soLuongDaSDung"))}</td>
        <td class="text-right">${fmtXmlMoney(xNum(it, "xoaBoSoLuong"))}</td>
        <td class="text-right">${fmtXmlMoney(xNum(it, "matSoLuong"))}</td>
        <td class="text-right">${fmtXmlMoney(xNum(it, "huySoLuong"))}</td>
        <td class="text-center">${escHtml(xVal(it, "tuSoTonCuoiKy"))}</td>
        <td class="text-center">${escHtml(xVal(it, "denSoTonCuoiKy"))}</td>
        <td class="text-right">${fmtXmlMoney(xNum(it, "tonCuoiKySoLuong"))}</td>
      </tr>`)
  }
  return `
    ${renderOfficialHeader(doc, m, {
      mauSo: "BC26/AC",
      thongTu: "Ban hành kèm theo Thông tư số 39/2014/TT-BTC ngày 31/3/2014 của Bộ Tài chính",
      title: "BÁO CÁO TÌNH HÌNH SỬ DỤNG HÓA ĐƠN (BC26/AC)",
      subtitle: "Đơn vị tính: Số",
    })}
    <table class="a4-table" style="font-size:9.5px;">
      <thead><tr><th>STT</th><th>Tên loại hóa đơn</th><th>Ký hiệu mẫu</th><th>Ký hiệu HĐ</th><th>Tổng số</th><th>Tồn ĐK từ</th><th>Tồn ĐK đến</th><th>Mua/PH từ</th><th>Mua/PH đến</th><th>Tổng SD/XB/M/H</th><th>Đã SD</th><th>Xóa bỏ</th><th>Mất</th><th>Hủy</th><th>Tồn CK từ</th><th>Tồn CK đến</th><th>SL Tồn CK</th></tr></thead>
      <tbody>${rows.length ? rows.join("") : '<tr><td colspan="17" class="text-center">Không phát sinh hóa đơn</td></tr>'}</tbody>
    </table>
    ${renderOfficialFooter(doc, m)}
  `
}

function renderTb01AcHtml(doc: Document, m: Partial<ToKhaiMeta>) {
  const items = doc.getElementsByTagName("ChiTiet")
  const rows: string[] = []
  for (let i = 0; i < items.length; i++) {
    const it = items[i]
    rows.push(`
      <tr>
        <td class="text-center">${i + 1}</td>
        <td>${escHtml(xVal(it, "tenLoaiHDon"))}</td>
        <td class="text-center">${escHtml(xVal(it, "kyHieuMauHDon"))}</td>
        <td class="text-center">${escHtml(xVal(it, "kyHieuHDon"))}</td>
        <td class="text-right">${fmtXmlMoney(xNum(it, "soLuong"))}</td>
        <td class="text-center">${escHtml(xVal(it, "tuSo"))}</td>
        <td class="text-center">${escHtml(xVal(it, "denSo"))}</td>
        <td class="text-center">${escHtml(xVal(it, "ngayBatDauSDung"))}</td>
        <td>${escHtml(xVal(it, "tenDNIn"))}</td>
        <td class="text-center">${escHtml(xVal(it, "mstDNIn"))}</td>
      </tr>`)
  }
  return `
    ${renderOfficialHeader(doc, m, {
      mauSo: "TB01/AC",
      thongTu: "Ban hành kèm theo Thông tư số 26/2015/TT-BTC ngày 27/2/2015 của Bộ Tài chính",
      title: "THÔNG BÁO PHÁT HÀNH HÓA ĐƠN",
      subtitle: "Dành cho tổ chức, cá nhân kinh doanh đặt in, tự in",
    })}
    <table class="a4-table" style="font-size:10px;">
      <thead><tr><th>STT</th><th>Tên loại hóa đơn</th><th>Mẫu số</th><th>Ký hiệu</th><th>Số lượng</th><th>Từ số</th><th>Đến số</th><th>Ngày BĐ sử dụng</th><th>DN in / cung cấp PM</th><th>MST DN in</th></tr></thead>
      <tbody>${rows.length ? rows.join("") : '<tr><td colspan="10" class="text-center">Không có dòng chi tiết</td></tr>'}</tbody>
    </table>
    ${renderOfficialFooter(doc, m)}
  `
}

function render01MbaiHtml(doc: Document, m: Partial<ToKhaiMeta>) {
  const ct = doc.getElementsByTagName("CTieuTKhaiChinh")[0] || doc
  const von = xNum(ct, "vonDieuLe") || xNum(ct, "ct20")
  const muc = xNum(ct, "mucLePhi") || xNum(ct, "tongSoTien")
  return `
    ${renderOfficialHeader(doc, m, {
      mauSo: "01/MBAI",
      thongTu: "Kèm theo Nghị định số 139/2016/NĐ-CP ngày 04/10/2016 của Chính phủ",
      title: "TỜ KHAI LỆ PHÍ MÔN BÀI (01/MBAI)",
      subtitle: "Đơn vị tiền: Đồng Việt Nam",
    })}
    <table class="a4-table" style="font-size:10.5px;">
      <thead><tr><th>STT</th><th>Nội dung kê khai</th><th>Vốn điều lệ / Doanh thu</th><th>Bậc môn bài</th><th>Mức lệ phí phải nộp</th></tr></thead>
      <tbody>
        <tr>
          <td class="text-center">1</td>
          <td>Người nộp lệ phí môn bài: ${escHtml(m.tenNNT)}</td>
          <td class="text-right">${fmtXmlMoney(von)}</td>
          <td class="text-center">${escHtml(xVal(ct, "bacMonBai") || "Bậc 1")}</td>
          <td class="text-right"><strong>${fmtXmlMoney(muc)}</strong></td>
        </tr>
      </tbody>
    </table>
    ${renderOfficialFooter(doc, m)}
  `
}

export function renderRecordA4Html(rec: TaxRecord): { html: string; landscape: boolean } {
  if (rec.category === "GNT") {
    const m = rec.meta as Partial<GntMeta>
    const isCk = (m.hthucNop || "").toUpperCase() === "CK"
    const isVnd = (m.maNguyenTe || "VND").toUpperCase() === "VND"
    const isUsd = (m.maNguyenTe || "").toUpperCase() === "USD"
    const isNsnn = (m.maLoaiThue || "01") === "01"

    const rowsHtml = (m.rows || [])
      .map(
        (r, idx) => `
        <tr>
          <td class="text-center" style="vertical-align:middle">${idx + 1}</td>
          <td class="text-center" style="vertical-align:middle">${escHtml(r.soTkTbQd)}</td>
          <td class="text-center" style="vertical-align:middle">${escHtml(r.kyThue)}</td>
          <td>${escHtml(r.ndungNop)}${r.ghiChu ? ` ;Ghi chú : ${escHtml(r.ghiChu)}` : ""}</td>
          <td class="text-right" style="vertical-align:middle">${!isVnd ? formatMoney(r.tienPnop) : ""}</td>
          <td class="text-right" style="vertical-align:middle">${isVnd ? formatMoney(r.tienPnop) : ""}</td>
          <td class="text-center" style="vertical-align:middle">${escHtml(r.maChuong)}</td>
          <td class="text-center" style="vertical-align:middle">${escHtml(r.maNdkt)}</td>
        </tr>`
      )
      .join("")

    const sigs = m.signatures?.length ? m.signatures : [{ cn: m.tenNnop || "", dateTime: m.submitDate || "" }]
    const sigsHtml = sigs
      .map(
        (s) => `
        <div style="display:flex; align-items:flex-start; gap:8px; margin-bottom:6px; color:#15803d; font-family:'Inter',Arial,sans-serif; font-size:12px; font-style:italic;">
          <div>
            <div>Ký điện tử bởi: ${escHtml(s.cn)}</div>
            <div>Ngày ký: ${escHtml(s.dateTime)}.</div>
          </div>
        </div>`
      )
      .join("")

    const words = numberToVietnameseWords(m.tongTien || 0).replace(/\s+chẵn$/i, "")
    const html = `
      <div style="display:grid; grid-template-columns: 150px 1fr 185px; gap:8px; align-items:start; font-size:12px;">
        <div style="text-align:center; padding-top:16px;">Không ghi vào khu<br/>vực này</div>
        <div style="text-align:center; line-height:1.5;">
          <div style="font-size:13.5px; font-weight:bold; text-transform:uppercase;">GIẤY NỘP TIỀN VÀO NGÂN SÁCH NHÀ NƯỚC</div>
          <div>Tiền mặt [${isCk ? " " : "X"}] &nbsp; Chuyển khoản [${isCk ? "X" : " "}]</div>
          <div>Loại tiền: &nbsp; VND [${isVnd ? "X" : " "}] &nbsp; USD [${isUsd ? "X" : " "}] &nbsp; Khác:....</div>
          <div style="font-style:italic;">(Đánh dấu X vào ô tương ứng)</div>
        </div>
        <div style="text-align:center; line-height:1.35; font-size:11.5px;">
          <strong>Mẫu số C1- 02/NS</strong><br/>(ban hành kèm theo Thông tư số<br/>84/2016/TT-BTC<br/>của Bộ Tài Chính)<br/>
          <div style="text-align:left; margin-top:4px;">
            Mã hiệu: ${escHtml(m.maHieuCtu)}<br/>
            Số: ${escHtml(m.soCtu || m.maHieuCtu)}<br/>
            <div style="margin-top:6px;">Số tham chiếu: ${escHtml(m.maThamChieu)}</div>
          </div>
        </div>
      </div>
      <div style="margin-top:14px; font-size:12px; line-height:1.45;">
        <div style="display:grid; grid-template-columns: 1.55fr 1fr; gap:8px;"><div>Người nộp thuế: ${escHtml(m.tenNnop)}</div><div>Mã số thuế: ${escHtml(m.mst)}</div></div>
        <div>Địa chỉ: ${escHtml(m.diaChi)}</div>
        <div style="display:grid; grid-template-columns: 1.55fr 1fr; gap:8px;"><div>Quận/Huyện: ${escHtml(m.tenHuyenNnop)}</div><div>Tỉnh, TP: ${escHtml(m.tenTinhNnop)}</div></div>
        <div style="display:grid; grid-template-columns: 1.55fr 1fr; gap:8px;"><div>Người nộp thay: ${escHtml(m.tenNthay)}</div><div>Mã số thuế: ${escHtml(m.mstNthay)}</div></div>
        <div>Địa chỉ: ${escHtml(m.diachiNthay)}</div>
        <div style="display:grid; grid-template-columns: 1.55fr 1fr; gap:8px;"><div>Quận/Huyện: ${escHtml(m.tenHuyenNthay)}</div><div>Tỉnh, TP: ${escHtml(m.tenTinhNthay)}</div></div>
        <div style="display:grid; grid-template-columns: 1.55fr 1fr; gap:8px;"><div>Đề nghị NH (KBNN): ${escHtml(m.tenNhang)}</div><div>trích TK số: ${escHtml(m.stkNhang)}</div></div>
        <div>hoặc thu tiền mặt để nộp NSNN theo:</div>
        <div style="display:flex; gap:36px;"><span>Nộp vào cho NSNN [${isNsnn ? "X" : " "}]</span><span>TK tạm thu [${!isNsnn ? "X" : " "}]</span><span>TK thu hồi hoàn thuế GTGT [ ]</span></div>
        <div style="display:grid; grid-template-columns: 1.55fr 1fr; gap:8px;"><div>Vào tài khoản của KBNN: ${escHtml(m.tenKbac)}</div><div>Tỉnh, TP: ${escHtml(m.tenTinhKbac)}</div></div>
        <div>Mở tại NHTM ủy nhiệm thu: ${escHtml(m.tenNhangUnt)}</div>
        <div style="display:grid; grid-template-columns: 1.55fr 1fr; gap:8px;"><div>Tại cơ quan quản lý thu: ${escHtml(m.tenCqThu || m.tenCqt)}</div><div>Mã CQ thu: ${escHtml(m.maCqThu)}</div></div>
      </div>
      <table class="a4-table" style="margin-top:8px; font-size:11.5px;">
        <thead>
          <tr><th colspan="6">Phần dành cho NNT ghi khi nộp tiền vào NSNN</th><th colspan="2">Phần dành cho NH ủy nhiệm thu/ NH phối hợp thu/KBNN ghi</th></tr>
          <tr><th style="width:30px">STT</th><th style="width:72px">Số tờ khai/ Số quyết định / Số thông báo</th><th style="width:74px">Kỳ thuế/ Ngày quyết định/ Ngày thông báo</th><th>Nội dung các khoản nộp NSNN</th><th style="width:66px">Số nguyên tệ</th><th style="width:78px">Số tiền VND</th><th style="width:52px">Mã chương</th><th style="width:52px">Mã tiểu Mục</th></tr>
        </thead>
        <tbody>
          ${rowsHtml}
          <tr><td colspan="4" class="text-center"><strong>Tổng tiền</strong></td><td class="text-right"><strong>${!isVnd ? formatMoney(m.tongTien || 0) : ""}</strong></td><td class="text-right"><strong>${isVnd ? formatMoney(m.tongTien || 0) : ""}</strong></td><td></td><td></td></tr>
        </tbody>
      </table>
      <div style="margin-top:8px; font-size:12px;"><em>Tổng số tiền ghi bằng chữ: &nbsp; ${escHtml(words)}</em></div>
      <table class="a4-table" style="margin-top:8px; font-size:11.5px;">
        <tbody>
          <tr><td style="width:18%"><strong>PHẦN KBNN GHI</strong></td><td colspan="2"></td></tr>
          <tr><td rowspan="3"></td><td style="width:52%">Mã CQ thu:</td><td>Nợ TK:</td></tr>
          <tr><td>Mã ĐBHC:</td><td>Có TK:</td></tr>
          <tr><td colspan="2">Mã nguồn NSNN:</td></tr>
        </tbody>
      </table>
      <div style="margin-top:16px; border-top:1px solid #cbd5e1; padding-top:10px;">${sigsHtml}</div>
    `
    return { html, landscape: false }
  }

  const m = rec.meta as Partial<ToKhaiMeta>
  const doc = new DOMParser().parseFromString(rec.rawXml, "text/xml")
  const fc = m.formCode || ""
  if (rec.category === "TK") {
    if (fc === "01-GTGT") return { html: render01GtgtHtml(doc, m), landscape: false }
    if (fc === "05-KK-TNCN") return { html: render05KkTncnHtml(doc, m), landscape: false }
    if (fc === "05-QTT-TNCN") return { html: render05QttTncnHtml(doc, m), landscape: false }
    if (fc === "03-TNDN") return { html: render03TndnHtml(doc, m), landscape: false }
    if (fc.startsWith("BCTC")) return { html: renderBctcHtml(doc, m), landscape: false }
    if (fc === "BC26-AC") return { html: renderBc26AcHtml(doc, m), landscape: true }
    if (fc === "TB01-AC") return { html: renderTb01AcHtml(doc, m), landscape: true }
    if (fc === "01-MBAI") return { html: render01MbaiHtml(doc, m), landscape: false }
  }

  const ctieu = doc.getElementsByTagName("CTieuTKhaiChinh")[0]
  let rowsHtml = ""
  if (ctieu) {
    let idx = 1
    for (const child of Array.from(ctieu.children)) {
      const val = (child.textContent || "").trim()
      if (!val || child.children.length > 0) continue
      rowsHtml += `<tr><td class="text-center">${idx++}</td><td class="mono">${escHtml(child.tagName)}</td><td class="text-right">${fmtXmlMoney(val)}</td></tr>`
    }
  }
  const html = `
    ${renderOfficialHeader(doc, m, {
      mauSo: m.formCode || "TỜ KHAI",
      thongTu: "Hồ sơ khai thuế điện tử eTax / HTKK",
      title: m.tenTKhai || "TỜ KHAI / THÔNG BÁO THUẾ ĐIỆN TỬ",
      subtitle: "",
    })}
    ${
      rowsHtml
        ? `<table class="a4-table" style="font-size:10.5px;"><thead><tr><th style="width:40px">STT</th><th>Mã chỉ tiêu XML</th><th>Giá trị</th></tr></thead><tbody>${rowsHtml}</tbody></table>`
        : `<div style="padding:10px; border:1px solid #cbd5e1; font-size:11.5px;"><strong>Nội dung:</strong> ${escHtml(xVal(doc, "noiDung") || xVal(doc, "tenTBao") || rec.summary)}</div>`
    }
    ${renderOfficialFooter(doc, m)}
  `
  return { html, landscape: false }
}
