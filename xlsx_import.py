"""Zero-dependency CSV and Excel (.xlsx) parser for Swarajya League SSGMCE player import."""

from __future__ import annotations

import csv
import io
import re
import uuid
import xml.etree.ElementTree as ET
import zipfile
from typing import Any, Dict, List, Optional, Tuple


ROLE_MAP = {
    "bat": "Batsman",
    "batsman": "Batsman",
    "batter": "Batsman",
    "bowl": "Bowler",
    "bowler": "Bowler",
    "ar": "All-Rounder",
    "allrounder": "All-Rounder",
    "all-rounder": "All-Rounder",
    "all rounder": "All-Rounder",
    "wk": "Wicketkeeper",
    "wicketkeeper": "Wicketkeeper",
    "wicket keeper": "Wicketkeeper",
    "wicket-keeper": "Wicketkeeper",
    "keeper": "Wicketkeeper",
    "wk-bat": "Wicketkeeper",
}

COLUMN_ALIASES = {
    "name": ["name", "player name", "player", "full name", "fullname"],
    "photo_url": ["photo url", "photo", "image", "image url", "avatar", "pic", "picture", "photo_url"],
    "department_year": ["department/year", "dept/year", "branch/year", "department year", "dept year", "class", "department_year"],
    "department": ["department", "dept", "branch", "stream"],
    "year": ["year", "yr", "sem", "semester"],
    "role": ["role", "category", "role/category", "position", "specialization", "type"],
    "base_price": ["base price", "base", "price", "starting price", "base_price", "baseprice", "min bid"],
    "matches": ["matches", "mat", "m", "games"],
    "runs": ["runs", "r", "total runs"],
    "wickets": ["wickets", "wkts", "w", "total wickets"],
    "highlight": ["stats", "stat", "highlight", "summary", "note", "notes", "specialty", "description"],
    "is_marquee": ["marquee", "star", "is_marquee", "featured"],
}


def parse_indian_price(raw: Any, default_rupees: int = 20_00_000) -> int:
    """Parse flexible price inputs like '₹1.5 Cr', '50L', '80 L', '5000000', '2 Cr', '1.25'."""
    if raw is None:
        return default_rupees
    text = str(raw).strip()
    if not text:
        return default_rupees

    low = text.lower().replace(",", "").replace("₹", "").replace("rs.", "").replace("rs", "").replace("inr", "").strip()
    match = re.search(r"(-?\d+(?:\.\d+)?)", low)
    if not match:
        return default_rupees
    val = float(match.group(1))
    if val <= 0:
        return default_rupees

    if "cr" in low or "crore" in low:
        return int(round(val * 1_00_00_000))
    if "lakh" in low or "lac" in low or re.search(r"\d\s*l\b", low) or low.endswith("l"):
        return int(round(val * 1_00_000))
    if "k" in low:
        return int(round(val * 1_000))

    # Heuristic for bare numbers:
    # >= 100000 -> already Rupees (e.g. 2000000 or 15000000)
    # 5..999 -> Lakhs (e.g. 20, 50, 75, 100, 150)
    # < 5 -> Crores (e.g. 0.5, 1, 1.5, 2)
    if val >= 100_000:
        return int(round(val))
    if val >= 5:
        return int(round(val * 1_00_000))
    return int(round(val * 1_00_00_000))


def normalize_role(raw: Any) -> str:
    text = str(raw or "").strip().lower()
    if not text:
        return "All-Rounder"
    if text in ROLE_MAP:
        return ROLE_MAP[text]
    for key, val in ROLE_MAP.items():
        if key in text:
            return val
    return "All-Rounder"


def _col_ref_to_index(ref: str) -> int:
    letters = "".join(ch for ch in ref if ch.isalpha()).upper()
    idx = 0
    for ch in letters:
        idx = idx * 26 + (ord(ch) - ord("A") + 1)
    return max(0, idx - 1)


def _read_xlsx_rows(data: bytes) -> List[List[str]]:
    """Read the first worksheet of an .xlsx file using stdlib zipfile + xml."""
    with zipfile.ZipFile(io.BytesIO(data)) as zf:
        names = set(zf.namelist())
        shared_strings: List[str] = []
        if "xl/sharedStrings.xml" in names:
            ss_root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
            for si in ss_root.findall(".//m:si", ns):
                parts = [t.text or "" for t in si.findall(".//m:t", ns)]
                shared_strings.append("".join(parts))

        # Find first sheet XML
        sheet_path = "xl/worksheets/sheet1.xml"
        if sheet_path not in names:
            candidates = sorted(n for n in names if n.startswith("xl/worksheets/sheet") and n.endswith(".xml"))
            if not candidates:
                raise ValueError("No worksheet found inside the Excel (.xlsx) file.")
            sheet_path = candidates[0]

        root = ET.fromstring(zf.read(sheet_path))
        ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
        rows: List[List[str]] = []
        for row_el in root.findall(".//m:sheetData/m:row", ns):
            cells_map: Dict[int, str] = {}
            max_col = -1
            for c_el in row_el.findall("m:c", ns):
                ref = c_el.attrib.get("r", "")
                col_idx = _col_ref_to_index(ref) if ref else (max_col + 1)
                cell_type = c_el.attrib.get("t", "")
                val = ""
                if cell_type == "inlineStr":
                    val = "".join(t.text or "" for t in c_el.findall(".//m:t", ns))
                else:
                    v_el = c_el.find("m:v", ns)
                    if v_el is not None and v_el.text is not None:
                        if cell_type == "s":
                            s_idx = int(v_el.text)
                            val = shared_strings[s_idx] if 0 <= s_idx < len(shared_strings) else ""
                        elif cell_type == "b":
                            val = "true" if v_el.text == "1" else "false"
                        else:
                            val = v_el.text
                cells_map[col_idx] = val.strip()
                if col_idx > max_col:
                    max_col = col_idx
            if max_col >= 0:
                row = [cells_map.get(i, "") for i in range(max_col + 1)]
                if any(cell != "" for cell in row):
                    rows.append(row)
        return rows


def _read_csv_rows(data: bytes) -> List[List[str]]:
    text = None
    for enc in ("utf-8-sig", "utf-8", "cp1252", "latin-1"):
        try:
            text = data.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    if text is None:
        raise ValueError("Unable to decode CSV file encoding.")
    sample = text[:4096]
    delimiter = ","
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=",\t;")
        delimiter = dialect.delimiter
    except csv.Error:
        if "\t" in sample and sample.count("\t") > sample.count(","):
            delimiter = "\t"
    reader = csv.reader(io.StringIO(text), delimiter=delimiter)
    return [[c.strip() for c in row] for row in reader if any(c.strip() for c in row)]


def _map_headers(headers: List[str]) -> Dict[str, int]:
    mapping: Dict[str, int] = {}
    cleaned = [re.sub(r"\s+", " ", h.strip().lower()) for h in headers]
    for field, aliases in COLUMN_ALIASES.items():
        for alias in aliases:
            for idx, col in enumerate(cleaned):
                if col == alias and idx not in mapping.values():
                    mapping[field] = idx
                    break
            if field in mapping:
                break
    # Fuzzy fallback for key fields
    for field, keywords in [
        ("name", ["name", "player"]),
        ("photo_url", ["photo", "image", "pic"]),
        ("department_year", ["dept", "department", "branch", "year"]),
        ("role", ["role", "category"]),
        ("base_price", ["base", "price"]),
    ]:
        if field not in mapping:
            for idx, col in enumerate(cleaned):
                if idx not in mapping.values() and any(k in col for k in keywords):
                    mapping[field] = idx
                    break
    return mapping


def parse_players_file(filename: str, data: bytes, start_lot_no: int = 1) -> Tuple[List[Dict[str, Any]], List[str]]:
    """Parse CSV or XLSX player upload into normalized player dicts + warnings."""
    ext = (filename or "").lower().rsplit(".", 1)[-1]
    warnings: List[str] = []

    if ext == "xlsx":
        rows = _read_xlsx_rows(data)
    elif ext in ("csv", "tsv", "txt"):
        rows = _read_csv_rows(data)
    elif ext == "xls":
        raise ValueError("Legacy .xls binary format is not supported. Please save as .xlsx or .csv and upload again.")
    else:
        # Try XLSX zip magic header, else CSV
        if data[:2] == b"PK":
            rows = _read_xlsx_rows(data)
        else:
            rows = _read_csv_rows(data)

    if len(rows) < 2:
        raise ValueError("The uploaded file must include a header row and at least one player row.")

    headers = rows[0]
    col_map = _map_headers(headers)
    if "name" not in col_map:
        raise ValueError(f"Could not find a 'Name' column in headers: {headers}")

    def get_cell(row: List[str], field: str) -> str:
        idx = col_map.get(field)
        if idx is None or idx >= len(row):
            return ""
        return row[idx].strip()

    parsed: List[Dict[str, Any]] = []
    for row_num, row in enumerate(rows[1:], start=2):
        name = get_cell(row, "name")
        if not name:
            warnings.append(f"Row {row_num}: skipped (empty name).")
            continue

        dept_year = get_cell(row, "department_year")
        dept = get_cell(row, "department")
        year = get_cell(row, "year")
        if dept_year and not dept:
            parts = [p.strip() for p in re.split(r"[-/|]", dept_year, maxsplit=1)]
            dept = parts[0]
            if len(parts) > 1 and not year:
                year = parts[1]
        elif not dept_year:
            dept_year = " - ".join(p for p in [dept, year] if p) or "SSGMCE"

        role = normalize_role(get_cell(row, "role"))
        base_price = parse_indian_price(get_cell(row, "base_price"), default_rupees=20_00_000)

        def parse_int(field: str) -> int:
            raw = get_cell(row, field)
            m = re.search(r"\d+", raw)
            return int(m.group(0)) if m else 0

        marquee_raw = get_cell(row, "is_marquee").lower()
        is_marquee = marquee_raw in ("1", "true", "yes", "y", "marquee", "star")

        lot_no = start_lot_no + len(parsed)
        parsed.append(
            {
                "id": f"p-{lot_no:03d}-{uuid.uuid4().hex[:6]}",
                "lot_no": lot_no,
                "name": name,
                "photo_url": get_cell(row, "photo_url"),
                "department_year": dept_year,
                "department": dept or "SSGMCE",
                "year": year,
                "role": role,
                "base_price": base_price,
                "is_marquee": is_marquee,
                "stats": {
                    "matches": parse_int("matches"),
                    "runs": parse_int("runs"),
                    "wickets": parse_int("wickets"),
                    "highlight": get_cell(row, "highlight") or "Imported Player",
                },
                "status": "UPCOMING",
                "sold_price": None,
                "team_id": None,
                "sold_at": None,
            }
        )

    return parsed, warnings
