#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Tool đổi tên & sắp xếp Tờ khai Thuế XML/PDF & Thông báo CQT (eTax / HTKK)
Theo chuẩn:
  - Tờ khai:   {Năm}_{Kỳ}_{MãTờKhai}_{TrạngThái}_{NgàyNộp}.{ext}
  - Thông báo: {Năm}_{Kỳ}_{MãTờKhai}_{TrạngThái}_{NgàyNộp}_TB_{LoạiTB}.{ext}

Ví dụ:
  2026_Q1_01-GTGT_ChinhThuc_2026-04-24.xml
  2026_Q3_TB_TiepNhan_01-GTGT_ChinhThuc_2026-10-17.xml
  2026_Q3_TB_ChapNhan_01-GTGT_ChinhThuc_2026-10-17.pdf
  2026_Q2_TB_ChapNhan_01-GTGT_BS_L1_2026-10-30.xml
"""

from __future__ import annotations

import argparse
import csv
import os
import re
import shutil
import sys
import unicodedata
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional, Tuple


# Bảng ánh xạ mã tờ khai (maTKhai) -> tên viết tắt chuẩn
MA_TO_KHAI_MAP: Dict[str, str] = {
    "842": "01-GTGT",
    "01/GTGT": "01-GTGT",
    "843": "02-GTGT",
    "02/GTGT": "02-GTGT",
    "422": "05-KK-TNCN",
    "864": "05-KK-TNCN",
    "05/KK-TNCN": "05-KK-TNCN",
    "865": "05-QTT-TNCN",
    "05/QTT-TNCN": "05-QTT-TNCN",
    "858": "03-TNDN",
    "03/TNDN": "03-TNDN",
    "854": "01A-TNDN",
    "855": "01B-TNDN",
    "111": "BC26-AC",
    "BC26/AC": "BC26-AC",
    "601": "BCTC-TT200",
    "602": "BCTC-TT133",
    "403": "BCTC-QD48",
    "685": "BCTC-TT133",
}

ROMAN_TO_INT = {"I": 1, "II": 2, "III": 3, "IV": 4}


@dataclass
class RenamePlanItem:
    source_path: Path
    target_path: Path
    status: str  # "DOI_TEN", "DA_CHUAN", "LOI_HTML", "BO_QUA"
    note: str
    kind: str  # "XML", "KEM_PDF", "KEM_DINHKEM", "TB_TIEPNHAN", "TB_CHAPNHAN", ...
    year: str = ""
    period: str = ""
    form_code: str = ""
    submit_status: str = ""
    submit_date: str = ""


def strip_accents(text: str) -> str:
    text = text.replace("đ", "d").replace("Đ", "D")
    nfkd = unicodedata.normalize("NFKD", text)
    return "".join(ch for ch in nfkd if not unicodedata.combining(ch))


def extract_tag(xml_text: str, tag_name: str) -> str:
    """Trích xuất giá trị thẻ XML với ranh giới thẻ chính xác (<tag\\b[^>]*>)."""
    pattern = re.compile(
        rf"<{re.escape(tag_name)}\b[^>]*>(.*?)</{re.escape(tag_name)}>",
        re.IGNORECASE | re.DOTALL,
    )
    match = pattern.search(xml_text)
    if not match:
        return ""
    return re.sub(r"\s+", " ", match.group(1)).strip()


def is_corrupted_html_xml(content_head: str) -> bool:
    stripped = content_head.lstrip("\ufeff \t\r\n").lower()
    return stripped.startswith("<!doctype html") or stripped.startswith("<html")


def has_digital_signature(xml_text: str) -> bool:
    """Kiểm tra file XML có chữ ký số hay không (phân biệt bản đã ký eTax vs bản xuất HTKK)."""
    if re.search(r"<(?:ds:)?Signature\b", xml_text, re.IGNORECASE):
        return True
    if re.search(r"<(?:ds:)?SignatureValue\b[^>]*>\s*[^<\s]+", xml_text, re.IGNORECASE):
        return True
    if re.search(r"<(?:ds:)?X509Certificate\b[^>]*>\s*[^<\s]+", xml_text, re.IGNORECASE):
        return True
    return False


def detect_form_code(ma_tkhai: str, ten_tkhai: str, mo_ta: str = "") -> str:
    ma_clean = ma_tkhai.strip().upper()
    if ma_clean in MA_TO_KHAI_MAP:
        return MA_TO_KHAI_MAP[ma_clean]

    combined = f"{ten_tkhai} {mo_ta}".upper()
    combined_ascii = strip_accents(combined).upper()

    if "BAO CAO TAI CHINH" in combined_ascii:
        if "133" in combined:
            return "BCTC-TT133"
        if "200" in combined:
            return "BCTC-TT200"
        if "48" in combined:
            return "BCTC-QD48"
        return "BCTC"

    # Nhận diện mẫu số phổ biến trong văn bản
    for pat in (
        r"MẪU\s*SỐ\s*[:\-]?\s*([0-9A-Z]+/[0-9A-Z\-]+)",
        r"\b(01/GTGT|02/GTGT|05/KK-TNCN|05/QTT-TNCN|03/TNDN|01A/TNDN|01B/TNDN|BC26/AC)\b",
        r"\b(\d{2}/[A-Z\-]+|BC\d+/[A-Z]+)\b",
    ):
        m = re.search(pat, combined)
        if m:
            return m.group(1).replace("/", "-")

    # Fallback từ tên tiếng Việt không dấu nếu không ghi mã mẫu số
    if "GIA TRI GIA TANG" in combined_ascii:
        return "01-GTGT"
    if "QUYET TOAN" in combined_ascii and "THU NHAP CA NHAN" in combined_ascii:
        return "05-QTT-TNCN"
    if "THU NHAP CA NHAN" in combined_ascii:
        return "05-KK-TNCN"
    if "THU NHAP DOANH NGHIEP" in combined_ascii:
        return "03-TNDN"

    if ma_clean:
        return re.sub(r"[^0-9A-Za-z\-]+", "-", ma_clean).strip("-")
    return "TO-KHAI"


def _is_quarter_range(tu_ngay: str, den_ngay: str) -> bool:
    return bool(
        re.match(r"^01/(01|04|07|10)/\d{4}$", tu_ngay.strip())
        and re.match(r"^(31/03|30/06|30/09|31/12)/\d{4}$", den_ngay.strip())
    )


def detect_year_and_period(
    kieu_ky: str, ky_kkhai: str, tu_ngay: str = "", den_ngay: str = ""
) -> Tuple[str, str]:
    kieu = kieu_ky.strip().upper()
    ky = ky_kkhai.strip()
    year = ""
    period = ""

    m_slash = re.match(r"^(\d{1,2})/(\d{4})$", ky)
    m_year = re.match(r"^(\d{4})$", ky)

    if m_slash:
        num = int(m_slash.group(1))
        year = m_slash.group(2)
        if kieu == "Q" or (kieu == "" and 1 <= num <= 4 and _is_quarter_range(tu_ngay, den_ngay)):
            period = f"Q{num}"
        elif kieu == "T" or 1 <= num <= 12:
            period = f"T{num:02d}"
        else:
            period = f"K{num}"
    elif m_year:
        year = m_year.group(1)
        period = "CaNam"
    else:
        for dt_str in (den_ngay, tu_ngay):
            ym = re.search(r"(\d{4})", dt_str)
            if ym:
                year = ym.group(1)
                break
        if kieu == "N":
            period = "CaNam"
        elif ky:
            period = re.sub(r"[^0-9A-Za-z\-]+", "", strip_accents(ky)) or "Ky"
        else:
            period = "CaNam"

    return year or "KhongRoNam", period or "Ky"


def normalize_date(date_str: str, fallback_path: Path) -> str:
    s = date_str.strip()
    m1 = re.match(r"^(\d{4})-(\d{2})-(\d{2})", s)
    if m1:
        return f"{m1.group(1)}-{m1.group(2)}-{m1.group(3)}"
    m2 = re.match(r"^(\d{2})/(\d{2})/(\d{4})", s)
    if m2:
        return f"{m2.group(3)}-{m2.group(2)}-{m2.group(1)}"
    m3 = re.search(r"ng[aà]y\s+(\d{1,2})\s+th[aá]ng\s+(\d{1,2})\s+n[aă]m\s+(\d{4})", s, re.IGNORECASE)
    if m3:
        return f"{m3.group(3)}-{int(m3.group(2)):02d}-{int(m3.group(1)):02d}"
    mtime = datetime.fromtimestamp(fallback_path.stat().st_mtime)
    return mtime.strftime("%Y-%m-%d")


def detect_notification_type(text: str) -> Optional[str]:
    """Nhận diện loại Thông báo CQT: TB_TiepNhan, TB_ChapNhan, TB_KhongChapNhan, TB_CQT."""
    norm = re.sub(r"\s+", " ", strip_accents(text).lower())

    if "khong chap nhan" in norm or "tu choi ho so" in norm:
        return "TB_KhongChapNhan"
    if (
        "chap nhan viec nop" in norm
        or "chap nhan ho so" in norm
        or "chap nhan to khai" in norm
        or "v/v chap nhan" in norm
        or "v/v: chap nhan" in norm
    ):
        return "TB_ChapNhan"
    if (
        "tiep nhan ho so" in norm
        or "tiep nhan to khai" in norm
        or "xac nhan nop ho so" in norm
        or "xac nhan da nop ho so" in norm
        or "v/v tiep nhan" in norm
        or "v/v: tiep nhan" in norm
    ):
        return "TB_TiepNhan"
    if "thong bao" in norm and ("co quan thue" in norm or "cuc thue" in norm or "chi cuc thue" in norm or "thue co so" in norm or "tong cuc thue" in norm):
        return "TB_CQT"
    return None


def parse_period_from_text(text: str) -> Tuple[str, str]:
    """Trích xuất (Năm, Kỳ) từ nội dung văn bản thông báo PDF/XML."""
    norm = re.sub(r"\s+", " ", strip_accents(text))

    # Quý: "Quý 1 năm 2026", "Quý I/2026", "Q1/2026", "1/2026" (khi có chữ Quý)
    m_q = re.search(
        r"(?:Quy|Q)\s*([1-4]|I{1,3}|IV)\s*(?:nam|\/|-|\s)\s*(\d{4})",
        norm,
        re.IGNORECASE,
    )
    if m_q:
        q_raw = m_q.group(1).upper()
        q_num = ROMAN_TO_INT.get(q_raw, q_raw)
        return m_q.group(2), f"Q{q_num}"

    # Tháng: "Tháng 03 năm 2026", "Tháng 3/2026"
    m_t = re.search(
        r"Thang\s*(\d{1,2})\s*(?:nam|\/|-|\s)\s*(\d{4})",
        norm,
        re.IGNORECASE,
    )
    if m_t:
        return m_t.group(2), f"T{int(m_t.group(1)):02d}"

    # Kỳ tính thuế: 1/2026 hoặc 03/2026
    m_k = re.search(r"Ky\s*(?:tinh\s*thue|ke\s*khai)\s*[:\-]?\s*(\d{1,2})/(\d{4})", norm, re.IGNORECASE)
    if m_k:
        num = int(m_k.group(1))
        yr = m_k.group(2)
        if 1 <= num <= 4:
            # Kiểm tra thêm xem có từ ngày - đến ngày theo quý không
            m_rng = re.search(r"(\d{2}/\d{2}/\d{4})\s*(?:den|->|-)\s*(?:ngay\s*)?(\d{2}/\d{2}/\d{4})", norm, re.IGNORECASE)
            if m_rng and _is_quarter_range(m_rng.group(1), m_rng.group(2)):
                return yr, f"Q{num}"
        return yr, f"T{num:02d}"

    # Cả năm: "Kỳ tính thuế: Năm 2025" hoặc "Kỳ tính thuế: 2025"
    m_y = re.search(r"Ky\s*(?:tinh\s*thue|ke\s*khai)\s*[:\-]?\s*(?:Nam\s*)?(\d{4})\b", norm, re.IGNORECASE)
    if m_y:
        return m_y.group(1), "CaNam"

    # Từ ngày 01/01/2026 đến ngày 31/03/2026
    m_range = re.search(
        r"Tu\s*ngay\s*(\d{2})/(\d{2})/(\d{4})\s*den\s*(?:ngay\s*)?(\d{2})/(\d{2})/(\d{4})",
        norm,
        re.IGNORECASE,
    )
    if m_range:
        m1, y1 = int(m_range.group(2)), m_range.group(3)
        m2, y2 = int(m_range.group(5)), m_range.group(6)
        if y1 == y2:
            if m1 in (1, 4, 7, 10) and m2 - m1 == 2:
                return y1, f"Q{(m1 - 1) // 3 + 1}"
            if m1 == 1 and m2 == 12:
                return y1, "CaNam"
            if m1 == m2:
                return y1, f"T{m1:02d}"

    return "KhongRoNam", "Ky"


def parse_submit_status_from_text(
    text: str, loai_tkhai: str = "", so_lan: int = 0
) -> str:
    loai_norm = strip_accents(loai_tkhai).strip().lower()
    if loai_norm == "b" or "bo sung" in loai_norm:
        return f"BS_L{max(1, so_lan)}"
    if loai_norm == "c" or "chinh thuc" in loai_norm:
        return "ChinhThuc"

    norm = re.sub(r"\s+", " ", strip_accents(text).lower())
    m_loai = re.search(r"loai\s*to\s*khai\s*[:\-]?\s*(chinh\s*thuc|bo\s*sung)", norm)
    if m_loai:
        if "chinh" in m_loai.group(1):
            return "ChinhThuc"
        m_num = re.search(
            r"(?:lan\s*nop\s*hoac\s*lan\s*bo\s*sung|lan\s*bo\s*sung|bo\s*sung\s*lan(?:\s*thu)?)\s*[:\-]?\s*(\d+)",
            norm,
        )
        lan = int(m_num.group(1)) if m_num else 1
        return f"BS_L{max(1, lan)}"

    m_bs = re.search(r"bo sung lan(?:\s*thu)?\s*[:\-]?\s*(\d+)", norm)
    if m_bs and int(m_bs.group(1)) > 0:
        return f"BS_L{int(m_bs.group(1))}"
    return "ChinhThuc"


def extract_pdf_text(pdf_path: Path, max_pages: int = 2) -> str:
    try:
        import pdfplumber

        parts: List[str] = []
        with pdfplumber.open(str(pdf_path)) as pdf:
            for page in pdf.pages[:max_pages]:
                txt = page.extract_text() or ""
                if txt:
                    parts.append(txt)
        return "\n".join(parts)
    except Exception:
        return ""


def collect_companion_files(xml_path: Path) -> List[Tuple[Path, str]]:
    """Tìm file .pdf hoặc _DinhKem* đi kèm cùng tên gốc với file XML."""
    companions: List[Tuple[Path, str]] = []
    stem = xml_path.stem
    parent = xml_path.parent
    for entry in parent.iterdir():
        if not entry.is_file() or entry == xml_path:
            continue
        if entry.name.startswith("~$"):
            continue
        if entry.suffix.lower() == ".pdf" and entry.stem == stem:
            companions.append((entry, "KEM_PDF"))
        elif entry.name.startswith(f"{stem}_DinhKem"):
            companions.append((entry, "KEM_DINHKEM"))
    return companions


def build_rename_plan(
    root_dir: Path,
    organize_by_year: bool = True,
    include_companions: bool = True,
) -> List[RenamePlanItem]:
    plan: List[RenamePlanItem] = []
    xml_files: List[Path] = []
    pdf_files: List[Path] = []

    for dirpath, dirnames, filenames in os.walk(root_dir):
        dirnames[:] = [d for d in dirnames if d != "File_Loi_Can_Tai_Lai"]
        for fname in filenames:
            if fname.startswith("~$"):
                continue
            fpath = Path(dirpath) / fname
            ext = fpath.suffix.lower()
            if ext == ".xml":
                xml_files.append(fpath)
            elif ext == ".pdf":
                pdf_files.append(fpath)

    decl_records: List[dict] = []
    notif_xml_records: List[dict] = []
    paired_pdf_paths: set[Path] = set()

    # 1. Phân loại các file XML (Tờ khai vs Thông báo CQT vs Lỗi HTML)
    for xml_path in sorted(xml_files):
        try:
            raw_text = xml_path.read_text(encoding="utf-8", errors="replace")
        except Exception as exc:
            plan.append(
                RenamePlanItem(
                    source_path=xml_path,
                    target_path=xml_path,
                    status="BO_QUA",
                    note=f"Không đọc được file: {exc}",
                    kind="XML",
                )
            )
            continue

        if is_corrupted_html_xml(raw_text[:512]):
            err_dir = root_dir / "File_Loi_Can_Tai_Lai"
            plan.append(
                RenamePlanItem(
                    source_path=xml_path,
                    target_path=err_dir / xml_path.name,
                    status="LOI_HTML",
                    note="File XML chứa mã HTML (lỗi hết phiên eTax, cần tải lại)",
                    kind="LOI",
                )
            )
            continue

        ten_tbao = extract_tag(raw_text, "tenTBao")
        trich_yeu = extract_tag(raw_text, "trichYeu")
        loai_tbao_tag = extract_tag(raw_text, "loaiTBao")
        notif_type = detect_notification_type(f"{ten_tbao} {trich_yeu} {loai_tbao_tag}")
        ma_gd = extract_tag(raw_text, "maGiaoDichDTu") or extract_tag(raw_text, "maGDich")

        if notif_type or "<TBao" in raw_text[:600] or "<ThongBao" in raw_text[:600]:
            notif_type = notif_type or "TB_CQT"
            ma_tkhai = extract_tag(raw_text, "maTKhai")
            ten_tkhai = (
                extract_tag(raw_text, "tokhai-phuluc")
                or extract_tag(raw_text, "tenTKhai")
                or extract_tag(raw_text, "tenHSo")
            )
            kieu_ky = extract_tag(raw_text, "kieuKy")
            ky_kkhai = (
                extract_tag(raw_text, "kyTinhThue")
                or extract_tag(raw_text, "kyKKhai")
                or extract_tag(raw_text, "kyTTinh")
            )
            tu_ngay = extract_tag(raw_text, "kyKKhaiTuNgay")
            den_ngay = extract_tag(raw_text, "kyKKhaiDenNgay")
            loai_tkhai = (
                extract_tag(raw_text, "loaiToKhai")
                or extract_tag(raw_text, "loaiTKhai")
            )
            so_lan_str = (
                extract_tag(raw_text, "lanNop")
                or extract_tag(raw_text, "soLan")
            )
            so_lan = int(so_lan_str) if so_lan_str.isdigit() else 0
            ngay_tb = (
                extract_tag(raw_text, "ngayTBao")
                or extract_tag(raw_text, "ngayGui")
                or extract_tag(raw_text, "ngayLap")
                or extract_tag(raw_text, "ngayTiepNhan")
            )

            form_code = detect_form_code(ma_tkhai, f"{ten_tkhai} {trich_yeu}")
            # Kiểm tra dạng "Q3/2026" trong kyTinhThue trước
            m_q_slash = re.match(r"^Q([1-4])/(\d{4})$", ky_kkhai.strip(), re.IGNORECASE)
            if m_q_slash:
                year, period = m_q_slash.group(2), f"Q{m_q_slash.group(1)}"
            elif ky_kkhai:
                year, period = detect_year_and_period(kieu_ky, ky_kkhai, tu_ngay, den_ngay)
            else:
                year, period = parse_period_from_text(raw_text)

            submit_status = parse_submit_status_from_text(raw_text, loai_tkhai, so_lan)
            tb_date = normalize_date(ngay_tb, xml_path)

            notif_xml_records.append(
                {
                    "path": xml_path,
                    "notif_type": notif_type,
                    "form_code": form_code,
                    "year": year,
                    "period": period,
                    "submit_status": submit_status,
                    "tb_date": tb_date,
                    "ma_gd": ma_gd,
                }
            )
            continue

        # File XML Tờ khai thông thường
        ma_tkhai = extract_tag(raw_text, "maTKhai")
        ten_tkhai = extract_tag(raw_text, "tenTKhai")
        mo_ta = extract_tag(raw_text, "moTaBMau")
        loai_tkhai = extract_tag(raw_text, "loaiTKhai").upper()
        so_lan_str = extract_tag(raw_text, "soLan")
        so_lan = int(so_lan_str) if so_lan_str.isdigit() else 0
        kieu_ky = extract_tag(raw_text, "kieuKy")
        ky_kkhai = extract_tag(raw_text, "kyKKhai")
        tu_ngay = extract_tag(raw_text, "kyKKhaiTuNgay")
        den_ngay = extract_tag(raw_text, "kyKKhaiDenNgay")
        ngay_lap = extract_tag(raw_text, "ngayLapTKhai")
        ngay_ky = extract_tag(raw_text, "ngayKy")

        form_code = detect_form_code(ma_tkhai, ten_tkhai, mo_ta)
        year, period = detect_year_and_period(kieu_ky, ky_kkhai, tu_ngay, den_ngay)
        submit_date = normalize_date(ngay_lap or ngay_ky, xml_path)
        is_signed = has_digital_signature(raw_text)

        decl_records.append(
            {
                "path": xml_path,
                "form_code": form_code,
                "year": year,
                "period": period,
                "loai": loai_tkhai,
                "so_lan": so_lan,
                "submit_date": submit_date,
                "ngay_ky": normalize_date(ngay_ky or ngay_lap, xml_path),
                "ma_gd": ma_gd,
                "is_signed": is_signed,
            }
        )

    # Nhóm BCTC để đánh số Lan1, Lan2_NopLai
    bctc_groups: Dict[Tuple[str, str, str], List[dict]] = {}
    for rec in decl_records:
        if rec["form_code"].startswith("BCTC"):
            key = (rec["year"], rec["period"], rec["form_code"])
            bctc_groups.setdefault(key, []).append(rec)

    for items in bctc_groups.values():
        items.sort(key=lambda r: (r["submit_date"], r["ngay_ky"], r["path"].name))
        for idx, rec in enumerate(items, start=1):
            if rec["loai"] == "B" or rec["so_lan"] > 0:
                rec["submit_status"] = f"BS_L{max(1, rec['so_lan'])}"
            elif idx == 1:
                rec["submit_status"] = "Lan1"
            else:
                rec["submit_status"] = f"Lan{idx}_NopLai"

    for rec in decl_records:
        if "submit_status" not in rec:
            if rec["loai"] == "B" or rec["so_lan"] > 0:
                rec["submit_status"] = f"BS_L{max(1, rec['so_lan'])}"
            else:
                rec["submit_status"] = "ChinhThuc"
        rec["base_name"] = (
            f"{rec['year']}_{rec['period']}_{rec['form_code']}_"
            f"{rec['submit_status']}_{rec['submit_date']}"
        )

    # Bảng tra cứu nhanh để ghép Thông báo với Tờ khai gốc (ưu tiên bản đã ký số)
    decl_by_gd: Dict[str, dict] = {
        r["ma_gd"]: r for r in decl_records if r.get("ma_gd")
    }
    decl_by_key: Dict[Tuple[str, str, str, str], dict] = {}
    for r in decl_records:
        k = (r["year"], r["period"], r["form_code"], r["submit_status"])
        if k not in decl_by_key or r["is_signed"]:
            decl_by_key[k] = r

    all_source_paths = (
        {r["path"] for r in decl_records}
        | {r["path"] for r in notif_xml_records}
        | set(pdf_files)
    )
    used_targets: set[Path] = set()

    def unique_target(candidate: Path) -> Tuple[Path, bool]:
        if candidate not in used_targets and (
            not candidate.exists() or candidate in all_source_paths
        ):
            used_targets.add(candidate)
            return candidate, False
        stem = candidate.stem
        suffix = candidate.suffix
        parent = candidate.parent
        counter = 2
        while True:
            alt = parent / f"{stem}_{counter}{suffix}"
            if alt not in used_targets and not alt.exists():
                used_targets.add(alt)
                return alt, True
            counter += 1

    # 2. Lập kế hoạch cho Tờ khai XML + file đính kèm cùng tên gốc
    for rec in decl_records:
        xml_path: Path = rec["path"]
        is_signed: bool = rec["is_signed"]
        dest_dir = (
            (root_dir / f"Nam_{rec['year']}") if organize_by_year else xml_path.parent
        )

        if not is_signed:
            # File XML chưa ký (xuất từ HTKK): giữ nguyên tên gốc để import lại HTKK không lỗi, vẫn gom vào Nam_YYYY
            raw_target = dest_dir / xml_path.name
            if xml_path.resolve() == raw_target.resolve():
                used_targets.add(raw_target)
                plan.append(
                    RenamePlanItem(
                        source_path=xml_path,
                        target_path=raw_target,
                        status="DA_CHUAN",
                        note="XML chưa ký (HTKK) - giữ nguyên tên gốc",
                        kind="XML_HTKK",
                        year=rec["year"],
                        period=rec["period"],
                        form_code=rec["form_code"],
                        submit_status=rec["submit_status"],
                        submit_date=rec["submit_date"],
                    )
                )
                final_base = xml_path.stem
            else:
                target_path, had_collision = unique_target(raw_target)
                note = (
                    f"XML chưa ký (HTKK) - giữ tên gốc, chuyển vào Nam_{rec['year']}"
                    + (" (tránh trùng)" if had_collision else "")
                )
                plan.append(
                    RenamePlanItem(
                        source_path=xml_path,
                        target_path=target_path,
                        status="DOI_TEN",
                        note=note,
                        kind="XML_HTKK",
                        year=rec["year"],
                        period=rec["period"],
                        form_code=rec["form_code"],
                        submit_status=rec["submit_status"],
                        submit_date=rec["submit_date"],
                    )
                )
                final_base = target_path.stem
        else:
            base_name: str = rec["base_name"]
            raw_target = dest_dir / f"{base_name}{xml_path.suffix.lower()}"

            if xml_path.resolve() == raw_target.resolve():
                used_targets.add(raw_target)
                plan.append(
                    RenamePlanItem(
                        source_path=xml_path,
                        target_path=raw_target,
                        status="DA_CHUAN",
                        note="Tên và vị trí đã đúng chuẩn",
                        kind="XML",
                        year=rec["year"],
                        period=rec["period"],
                        form_code=rec["form_code"],
                        submit_status=rec["submit_status"],
                        submit_date=rec["submit_date"],
                    )
                )
                final_base = base_name
            else:
                target_path, had_collision = unique_target(raw_target)
                note = (
                    "Đổi tên theo chuẩn (thêm hậu tố tránh trùng)"
                    if had_collision
                    else "Đổi tên theo chuẩn"
                )
                plan.append(
                    RenamePlanItem(
                        source_path=xml_path,
                        target_path=target_path,
                        status="DOI_TEN",
                        note=note,
                        kind="XML",
                        year=rec["year"],
                        period=rec["period"],
                        form_code=rec["form_code"],
                        submit_status=rec["submit_status"],
                        submit_date=rec["submit_date"],
                    )
                )
                final_base = target_path.stem
                rec["base_name"] = final_base

        if include_companions:
            for comp_path, comp_kind in collect_companion_files(xml_path):
                if comp_kind == "KEM_PDF":
                    paired_pdf_paths.add(comp_path)
                    comp_raw = dest_dir / f"{final_base}.pdf"
                else:
                    suffix_part = comp_path.name[len(xml_path.stem) :]
                    comp_raw = dest_dir / f"{final_base}{suffix_part}"

                if comp_path.resolve() == comp_raw.resolve():
                    used_targets.add(comp_raw)
                    plan.append(
                        RenamePlanItem(
                            source_path=comp_path,
                            target_path=comp_raw,
                            status="DA_CHUAN",
                            note="File đính kèm đã đúng chuẩn",
                            kind=comp_kind,
                            year=rec["year"],
                            period=rec["period"],
                            form_code=rec["form_code"],
                            submit_status=rec["submit_status"],
                            submit_date=rec["submit_date"],
                        )
                    )
                else:
                    comp_target, _ = unique_target(comp_raw)
                    plan.append(
                        RenamePlanItem(
                            source_path=comp_path,
                            target_path=comp_target,
                            status="DOI_TEN",
                            note="Đổi tên đồng bộ theo file XML gốc",
                            kind=comp_kind,
                            year=rec["year"],
                            period=rec["period"],
                            form_code=rec["form_code"],
                            submit_status=rec["submit_status"],
                            submit_date=rec["submit_date"],
                        )
                    )

    # Hàm helper lập kế hoạch cho file Thông báo (XML hoặc PDF)
    def add_notification_item(
        src_path: Path,
        notif_type: str,
        year: str,
        period: str,
        form_code: str,
        submit_status: str,
        tb_date: str,
        ma_gd: str = "",
    ) -> None:
        matched = decl_by_gd.get(ma_gd) if ma_gd else None
        if not matched:
            matched = decl_by_key.get((year, period, form_code, submit_status))

        if matched:
            eff_year = matched["year"]
            eff_period = matched["period"]
            eff_form = matched["form_code"]
            eff_status = matched["submit_status"]
        else:
            eff_year = year
            eff_period = period
            eff_form = form_code
            eff_status = submit_status

        eff_date = tb_date
        base = f"{eff_year}_{eff_period}_{notif_type}_{eff_form}_{eff_status}_{eff_date}"

        dest_dir = (
            (root_dir / f"Nam_{eff_year}")
            if (organize_by_year and eff_year != "KhongRoNam")
            else src_path.parent
        )
        raw_target = dest_dir / f"{base}{src_path.suffix.lower()}"

        if src_path.resolve() == raw_target.resolve():
            used_targets.add(raw_target)
            plan.append(
                RenamePlanItem(
                    source_path=src_path,
                    target_path=raw_target,
                    status="DA_CHUAN",
                    note=f"Thông báo ({notif_type}) đã đúng chuẩn",
                    kind=notif_type.upper(),
                    year=eff_year,
                    period=eff_period,
                    form_code=eff_form,
                    submit_status=eff_status,
                    submit_date=eff_date,
                )
            )
        else:
            target_path, had_collision = unique_target(raw_target)
            note = (
                f"Đổi tên thông báo {notif_type} (thêm hậu tố tránh trùng)"
                if had_collision
                else f"Đổi tên thông báo {notif_type}"
            )
            plan.append(
                RenamePlanItem(
                    source_path=src_path,
                    target_path=target_path,
                    status="DOI_TEN",
                    note=note,
                    kind=notif_type.upper(),
                    year=eff_year,
                    period=eff_period,
                    form_code=eff_form,
                    submit_status=eff_status,
                    submit_date=eff_date,
                )
            )

    # 3. Thông báo dạng XML
    for nrec in notif_xml_records:
        add_notification_item(
            src_path=nrec["path"],
            notif_type=nrec["notif_type"],
            year=nrec["year"],
            period=nrec["period"],
            form_code=nrec["form_code"],
            submit_status=nrec["submit_status"],
            tb_date=nrec["tb_date"],
            ma_gd=nrec["ma_gd"],
        )

    # 4. Các file PDF còn lại (Thông báo tiếp nhận / chấp nhận PDF, hoặc PDF tờ khai lẻ)
    for pdf_path in sorted(pdf_files):
        if pdf_path in paired_pdf_paths:
            continue
        pdf_text = extract_pdf_text(pdf_path, max_pages=2)
        if not pdf_text.strip():
            continue

        notif_type = detect_notification_type(pdf_text)
        if not notif_type:
            continue

        year, period = parse_period_from_text(pdf_text)
        form_code = detect_form_code("", pdf_text)
        submit_status = parse_submit_status_from_text(pdf_text)

        m_gd = re.search(
            r"M[aã]\s*giao\s*d[iị]ch(?:\s*[đd]i[eệ]n\s*t[uử])?\s*[:\-]?\s*([A-Za-z0-9]+)",
            pdf_text,
            re.IGNORECASE,
        )
        ma_gd = m_gd.group(1).strip() if m_gd else ""

        m_date = re.search(
            r"(?:ng[aà]y\s+\d{1,2}\s+th[aá]ng\s+\d{1,2}\s+n[aă]m\s+\d{4}|\d{2}/\d{2}/\d{4})",
            pdf_text,
            re.IGNORECASE,
        )
        tb_date = normalize_date(m_date.group(0) if m_date else "", pdf_path)

        add_notification_item(
            src_path=pdf_path,
            notif_type=notif_type,
            year=year,
            period=period,
            form_code=form_code,
            submit_status=submit_status,
            tb_date=tb_date,
            ma_gd=ma_gd,
        )

    return plan


def execute_plan(
    root_dir: Path, plan: List[RenamePlanItem], write_csv: bool = True
) -> Tuple[int, int, Optional[Path]]:
    changed = 0
    errors_isolated = 0

    for item in plan:
        if item.status in ("DOI_TEN", "LOI_HTML"):
            item.target_path.parent.mkdir(parents=True, exist_ok=True)
            shutil.move(str(item.source_path), str(item.target_path))
            if item.status == "LOI_HTML":
                errors_isolated += 1
            else:
                changed += 1

    csv_path: Optional[Path] = None
    if write_csv and plan:
        ts = datetime.now().strftime("%Y%m%d_%H%M%S")
        csv_path = root_dir / f"Bang_Doi_Chieu_{ts}.csv"
        with csv_path.open("w", encoding="utf-8-sig", newline="") as f:
            writer = csv.writer(f)
            writer.writerow(
                [
                    "Trạng thái",
                    "Loại",
                    "Năm",
                    "Kỳ",
                    "Mẫu tờ khai",
                    "Lần nộp",
                    "Ngày nộp / TB",
                    "Đường dẫn gốc",
                    "Đường dẫn mới",
                    "Ghi chú",
                ]
            )
            for item in plan:
                writer.writerow(
                    [
                        item.status,
                        item.kind,
                        item.year,
                        item.period,
                        item.form_code,
                        item.submit_status,
                        item.submit_date,
                        str(item.source_path),
                        str(item.target_path),
                        item.note,
                    ]
                )

    return changed, errors_isolated, csv_path


def run_gui(initial_dir: Path) -> None:
    import tkinter as tk
    from tkinter import filedialog, messagebox, ttk

    root = tk.Tk()
    root.title("Tool Đổi Tên Tờ Khai Thuế & Thông Báo (XML/PDF)")
    root.geometry("1040x600")
    root.minsize(860, 480)

    folder_var = tk.StringVar(value=str(initial_dir))
    organize_var = tk.BooleanVar(value=True)
    companions_var = tk.BooleanVar(value=True)
    csv_var = tk.BooleanVar(value=True)
    current_plan: List[RenamePlanItem] = []

    top_frame = ttk.Frame(root, padding=12)
    top_frame.pack(fill=tk.X)

    ttk.Label(top_frame, text="Thư mục tờ khai:").grid(row=0, column=0, sticky=tk.W)
    ttk.Entry(top_frame, textvariable=folder_var, width=76).grid(
        row=0, column=1, padx=8, sticky=tk.EW
    )

    def browse_folder() -> None:
        chosen = filedialog.askdirectory(initialdir=folder_var.get() or str(initial_dir))
        if chosen:
            folder_var.set(chosen)
            preview()

    ttk.Button(top_frame, text="Chọn thư mục...", command=browse_folder).grid(
        row=0, column=2
    )
    top_frame.columnconfigure(1, weight=1)

    opt_frame = ttk.Frame(root, padding=(12, 0, 12, 8))
    opt_frame.pack(fill=tk.X)
    ttk.Checkbutton(
        opt_frame, text="Gom vào thư mục Nam_YYYY", variable=organize_var
    ).pack(side=tk.LEFT, padx=(0, 16))
    ttk.Checkbutton(
        opt_frame, text="Đổi tên kèm PDF / _DinhKem*", variable=companions_var
    ).pack(side=tk.LEFT, padx=(0, 16))
    ttk.Checkbutton(
        opt_frame, text="Xuất nhật ký Bang_Doi_Chieu_*.csv", variable=csv_var
    ).pack(side=tk.LEFT)

    btn_frame = ttk.Frame(root, padding=(12, 0, 12, 8))
    btn_frame.pack(fill=tk.X)

    status_var = tk.StringVar(value="Nhấn 'Xem trước (Dry-Run)' để kiểm tra.")

    cols = ("status", "kind", "old_name", "new_name", "note")
    tree = ttk.Treeview(root, columns=cols, show="headings", height=18)
    tree.heading("status", text="Trạng thái")
    tree.heading("kind", text="Loại")
    tree.heading("old_name", text="File gốc")
    tree.heading("new_name", text="Tên mới / Đích")
    tree.heading("note", text="Ghi chú")
    tree.column("status", width=90, anchor=tk.CENTER)
    tree.column("kind", width=110, anchor=tk.CENTER)
    tree.column("old_name", width=260)
    tree.column("new_name", width=330)
    tree.column("note", width=220)

    scroll_y = ttk.Scrollbar(root, orient=tk.VERTICAL, command=tree.yview)
    tree.configure(yscrollcommand=scroll_y.set)
    tree.pack(side=tk.LEFT, fill=tk.BOTH, expand=True, padx=(12, 0), pady=(0, 12))
    scroll_y.pack(side=tk.RIGHT, fill=tk.Y, padx=(0, 12), pady=(0, 12))

    def preview() -> None:
        nonlocal current_plan
        target_dir = Path(folder_var.get().strip())
        if not target_dir.is_dir():
            messagebox.showerror("Lỗi", "Thư mục không tồn tại!")
            return
        for row in tree.get_children():
            tree.delete(row)

        current_plan = build_rename_plan(
            target_dir,
            organize_by_year=organize_var.get(),
            include_companions=companions_var.get(),
        )
        for item in current_plan:
            try:
                old_rel = str(item.source_path.relative_to(target_dir))
            except ValueError:
                old_rel = item.source_path.name
            try:
                new_rel = str(item.target_path.relative_to(target_dir))
            except ValueError:
                new_rel = item.target_path.name
            tree.insert("", tk.END, values=(item.status, item.kind, old_rel, new_rel, item.note))

        to_rename = sum(1 for i in current_plan if i.status == "DOI_TEN")
        already_ok = sum(1 for i in current_plan if i.status == "DA_CHUAN")
        html_err = sum(1 for i in current_plan if i.status == "LOI_HTML")
        status_var.set(
            f"Tổng: {len(current_plan)} file | Cần đổi tên: {to_rename} | "
            f"Đã chuẩn: {already_ok} | Lỗi HTML: {html_err}"
        )

    def apply_changes() -> None:
        preview()
        if not current_plan:
            messagebox.showinfo("Thông báo", "Không tìm thấy file XML/Thông báo nào.")
            return
        pending = sum(1 for i in current_plan if i.status in ("DOI_TEN", "LOI_HTML"))
        if pending == 0:
            messagebox.showinfo("Thông báo", "Tất cả file đã đúng chuẩn, không cần đổi tên.")
            return
        if not messagebox.askyesno(
            "Xác nhận",
            f"Bạn có chắc muốn đổi tên / sắp xếp {pending} file?",
        ):
            return
        target_dir = Path(folder_var.get().strip())
        changed, isolated, csv_path = execute_plan(
            target_dir, current_plan, write_csv=csv_var.get()
        )
        preview()
        msg = f"Hoàn tất!\n- Đã đổi tên/di chuyển: {changed} file\n- File lỗi HTML tách riêng: {isolated} file"
        if csv_path:
            msg += f"\n- Nhật ký: {csv_path.name}"
        messagebox.showinfo("Thành công", msg)

    ttk.Button(btn_frame, text="Xem trước (Dry-Run)", command=preview).pack(
        side=tk.LEFT, padx=(0, 8)
    )
    ttk.Button(btn_frame, text="Thực hiện đổi tên", command=apply_changes).pack(
        side=tk.LEFT, padx=(0, 16)
    )
    ttk.Label(btn_frame, textvariable=status_var).pack(side=tk.LEFT)

    preview()
    root.mainloop()


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Tool đổi tên & sắp xếp Tờ khai Thuế & Thông báo XML/PDF."
    )
    parser.add_argument(
        "folder",
        nargs="?",
        default=None,
        help="Thư mục chứa file XML/PDF (mặc định mở giao diện nếu bỏ trống).",
    )
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Thực hiện đổi tên thật (mặc định chỉ xem trước Dry-Run).",
    )
    parser.add_argument(
        "--no-organize",
        action="store_true",
        help="Không gom vào thư mục Nam_YYYY, chỉ đổi tên tại chỗ.",
    )
    parser.add_argument(
        "--no-companions",
        action="store_true",
        help="Không đổi tên kèm file PDF / _DinhKem*.",
    )
    parser.add_argument(
        "--no-csv",
        action="store_true",
        help="Không xuất file Bang_Doi_Chieu_*.csv.",
    )
    args = parser.parse_args()

    default_dir = Path(__file__).resolve().parent
    if args.folder is None and not args.apply:
        run_gui(default_dir)
        return 0

    target_dir = Path(args.folder or default_dir).resolve()
    if not target_dir.is_dir():
        print(f"Lỗi: Thư mục không tồn tại: {target_dir}", file=sys.stderr)
        return 1

    plan = build_rename_plan(
        target_dir,
        organize_by_year=not args.no_organize,
        include_companions=not args.no_companions,
    )
    for item in plan:
        print(f"[{item.status}][{item.kind}] {item.source_path.name} -> {item.target_path.name} ({item.note})")

    if args.apply:
        changed, isolated, csv_path = execute_plan(
            target_dir, plan, write_csv=not args.no_csv
        )
        print(f"Hoàn tất: {changed} file đã đổi tên, {isolated} file lỗi HTML.")
        if csv_path:
            print(f"Nhật ký CSV: {csv_path}")
    else:
        print("Chế độ xem trước (Dry-Run). Thêm --apply để thực hiện đổi tên.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
