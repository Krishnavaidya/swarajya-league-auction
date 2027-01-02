"""Zero-dependency pure-Python PDF 1.4 report generator for Swarajya League SSGMCE."""

from __future__ import annotations

import datetime
from typing import Any, Dict, List, Tuple


PAGE_W = 595.28  # A4 portrait width (pt)
PAGE_H = 841.89  # A4 portrait height (pt)
MARGIN = 36.0


def fmt_rs(amount: int) -> str:
    """Format rupees in Indian Cr / L notation using ASCII-safe 'Rs.' for Helvetica PDF font."""
    amt = int(amount or 0)
    if amt >= 1_00_00_000:
        cr = amt / 1_00_00_000
        return f"Rs. {cr:.2f} Cr" if cr % 1 else f"Rs. {int(cr)} Cr"
    if amt >= 1_00_000:
        lk = amt / 1_00_000
        return f"Rs. {lk:.2f} L" if lk % 1 else f"Rs. {int(lk)} L"
    if amt == 0:
        return "Rs. 0"
    return f"Rs. {amt:,}"


def _esc(text: Any) -> str:
    s = str(text or "")
    # Replace common Unicode chars unsupported by WinAnsi/Helvetica
    s = s.replace("₹", "Rs. ").replace("—", "-").replace("–", "-").replace("•", "|").replace("’", "'").replace("“", '"').replace("”", '"')
    s = s.encode("latin-1", "replace").decode("latin-1")
    return s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def _hex_to_rgb(hex_color: str, fallback: Tuple[float, float, float] = (0.04, 0.08, 0.18)) -> Tuple[float, float, float]:
    h = (hex_color or "").lstrip("#")
    if len(h) != 6:
        return fallback
    try:
        return (int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0)
    except ValueError:
        return fallback


class _PDFCanvas:
    def __init__(self) -> None:
        self.pages: List[List[str]] = []
        self.cur: List[str] = []
        self.y = PAGE_H - MARGIN
        self.new_page()

    def new_page(self) -> None:
        if self.cur:
            self.pages.append(self.cur)
        self.cur = []
        self.y = PAGE_H - MARGIN

    def rect(self, x: float, y: float, w: float, h: float, fill: Tuple[float, float, float] | None = None, stroke: Tuple[float, float, float] | None = None, lw: float = 0.7) -> None:
        parts = ["q", f"{lw:.2f} w"]
        if fill:
            parts.append(f"{fill[0]:.3f} {fill[1]:.3f} {fill[2]:.3f} rg")
        if stroke:
            parts.append(f"{stroke[0]:.3f} {stroke[1]:.3f} {stroke[2]:.3f} RG")
        parts.append(f"{x:.2f} {y:.2f} {w:.2f} {h:.2f} re")
        if fill and stroke:
            parts.append("B")
        elif fill:
            parts.append("f")
        elif stroke:
            parts.append("S")
        parts.append("Q")
        self.cur.append(" ".join(parts))

    def text(self, x: float, y: float, msg: Any, size: float = 9.5, font: str = "F1", color: Tuple[float, float, float] = (0.1, 0.12, 0.18), align: str = "left", max_chars: int = 0) -> None:
        s = str(msg or "")
        if max_chars and len(s) > max_chars:
            s = s[: max_chars - 2] + ".."
        safe = _esc(s)
        # Approximate text width for right/center alignment
        char_w = size * (0.56 if font == "F2" else 0.51)
        est_w = len(s) * char_w
        tx = x
        if align == "right":
            tx = x - est_w
        elif align == "center":
            tx = x - est_w / 2.0
        self.cur.append(
            f"BT /{font} {size:.1f} Tf {color[0]:.3f} {color[1]:.3f} {color[2]:.3f} rg "
            f"1 0 0 1 {tx:.2f} {y:.2f} Tm ({safe}) Tj ET"
        )

    def ensure_space(self, needed: float) -> bool:
        if self.y - needed < 42:
            self.new_page()
            return True
        return False

    def finalize_bytes(self) -> bytes:
        if self.cur:
            self.pages.append(self.cur)
            self.cur = []

        # Add footer page numbers to all pages
        total = len(self.pages)
        for idx, stream_cmds in enumerate(self.pages, start=1):
            stream_cmds.append("q 0.5 w 0.80 0.82 0.88 RG 36 30 m 559.28 30 l S Q")
            stream_cmds.append(
                f"BT /F1 8 Tf 0.45 0.49 0.58 rg 1 0 0 1 36 19 Tm "
                f"({_esc('Swarajya League SSGMCE - Official Auction Report')}) Tj ET"
            )
            stream_cmds.append(
                f"BT /F2 8 Tf 0.35 0.39 0.48 rg 1 0 0 1 505 19 Tm "
                f"(Page {idx} of {total}) Tj ET"
            )

        # Build PDF object graph
        objs: List[bytes] = []

        def add_obj(data: bytes) -> int:
            objs.append(data)
            return len(objs)

        f1_id = add_obj(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>")
        f2_id = add_obj(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>")

        page_ids: List[int] = []
        pages_placeholder_id = add_obj(b"")  # placeholder

        for cmds in self.pages:
            raw_stream = "\n".join(cmds).encode("latin-1", "replace")
            content_id = add_obj(
                f"<< /Length {len(raw_stream)} >>\nstream\n".encode("ascii")
                + raw_stream
                + b"\nendstream"
            )
            page_id = add_obj(
                f"<< /Type /Page /Parent {pages_placeholder_id} 0 R "
                f"/MediaBox [0 0 {PAGE_W:.2f} {PAGE_H:.2f}] "
                f"/Resources << /Font << /F1 {f1_id} 0 R /F2 {f2_id} 0 R >> >> "
                f"/Contents {content_id} 0 R >>".encode("ascii")
            )
            page_ids.append(page_id)

        kids = " ".join(f"{pid} 0 R" for pid in page_ids)
        objs[pages_placeholder_id - 1] = f"<< /Type /Pages /Kids [{kids}] /Count {len(page_ids)} >>".encode("ascii")
        catalog_id = add_obj(f"<< /Type /Catalog /Pages {pages_placeholder_id} 0 R >>".encode("ascii"))

        out = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
        offsets = [0]
        for idx, obj in enumerate(objs, start=1):
            offsets.append(len(out))
            out.extend(f"{idx} 0 obj\n".encode("ascii"))
            out.extend(obj)
            out.extend(b"\nendobj\n")

        xref_pos = len(out)
        out.extend(f"xref\n0 {len(objs) + 1}\n".encode("ascii"))
        out.extend(b"0000000000 65535 f \n")
        for off in offsets[1:]:
            out.extend(f"{off:010d} 00000 n \n".encode("ascii"))
        out.extend(
            f"trailer\n<< /Size {len(objs) + 1} /Root {catalog_id} 0 R >>\n"
            f"startxref\n{xref_pos}\n%%EOF\n".encode("ascii")
        )
        return bytes(out)


def generate_auction_pdf(state: Dict[str, Any]) -> bytes:
    pdf = _PDFCanvas()
    navy = (0.04, 0.08, 0.19)
    saffron = (1.0, 0.42, 0.10)
    gold = (0.96, 0.72, 0.23)
    light_bg = (0.95, 0.96, 0.98)
    border = (0.83, 0.86, 0.91)
    ink = (0.10, 0.13, 0.20)
    muted = (0.38, 0.43, 0.52)

    meta = state.get("meta", {})
    settings = state.get("settings", {})
    teams = state.get("teams", [])
    players = state.get("players", [])
    team_map = {t["id"]: t for t in teams}

    sold_players = [p for p in players if p.get("status") == "SOLD"]
    unsold_players = [p for p in players if p.get("status") == "UNSOLD"]
    upcoming_players = [p for p in players if p.get("status") in ("UPCOMING", "LIVE")]
    total_spent = sum(int(p.get("sold_price") or 0) for p in sold_players)
    highest_sale = max((int(p.get("sold_price") or 0) for p in sold_players), default=0)

    # Top Hero Banner
    banner_h = 74
    pdf.rect(0, PAGE_H - banner_h, PAGE_W, banner_h, fill=navy)
    pdf.rect(0, PAGE_H - banner_h, PAGE_W, 4, fill=saffron)
    pdf.text(MARGIN, PAGE_H - 30, meta.get("title", "Swarajya League SSGMCE").upper(), size=20, font="F2", color=gold)
    pdf.text(MARGIN, PAGE_H - 47, f"Official Auction Summary & Final Squads Report  |  {meta.get('season', 'Season 2026')}", size=9.5, font="F1", color=(0.86, 0.90, 0.97))
    now_str = datetime.datetime.now().strftime("%d %b %Y, %I:%M %p")
    pdf.text(PAGE_W - MARGIN, PAGE_H - 30, "GENERATED", size=7.5, font="F2", color=(0.70, 0.76, 0.88), align="right")
    pdf.text(PAGE_W - MARGIN, PAGE_H - 44, now_str, size=8.5, font="F1", color=(1, 1, 1), align="right")
    pdf.y = PAGE_H - banner_h - 18

    # KPI Summary Strip
    card_w = (PAGE_W - 2 * MARGIN - 30) / 4
    kpis = [
        ("TOTAL PLAYERS", f"{len(players)}  ({len(sold_players)} Sold)"),
        ("UNSOLD / LEFT", f"{len(unsold_players)} Unsold | {len(upcoming_players)} Open"),
        ("TOTAL SPENT", fmt_rs(total_spent)),
        ("HIGHEST BID", fmt_rs(highest_sale) if highest_sale else "N/A"),
    ]
    for i, (label, val) in enumerate(kpis):
        cx = MARGIN + i * (card_w + 10)
        pdf.rect(cx, pdf.y - 42, card_w, 42, fill=light_bg, stroke=border, lw=0.6)
        pdf.rect(cx, pdf.y - 3, card_w, 3, fill=saffron if i % 2 == 0 else gold)
        pdf.text(cx + 8, pdf.y - 16, label, size=6.8, font="F2", color=muted)
        pdf.text(cx + 8, pdf.y - 32, val, size=10.5, font="F2", color=ink)
    pdf.y -= 60

    # Team Purse Summary Table
    pdf.text(MARGIN, pdf.y, "FRANCHISE PURSE & SQUAD SUMMARY", size=11, font="F2", color=navy)
    pdf.y -= 10
    cols = [
        ("TEAM", 168, "left"),
        ("SQUAD", 52, "center"),
        ("TOTAL PURSE", 84, "right"),
        ("SPENT", 84, "right"),
        ("REMAINING", 85, "right"),
        ("MAX BID", 50, "right"),
    ]
    table_w = PAGE_W - 2 * MARGIN
    pdf.rect(MARGIN, pdf.y - 20, table_w, 20, fill=navy)
    cx = MARGIN
    for label, w, align in cols:
        tx = cx + 6 if align == "left" else (cx + w / 2 if align == "center" else cx + w - 6)
        pdf.text(tx, pdf.y - 13, label, size=7.5, font="F2", color=gold, align=align)
        cx += w
    pdf.y -= 20

    min_sq = int(settings.get("min_squad_size", 6))
    reserve = int(settings.get("min_reserve_price", 20_00_000))

    for r_idx, team in enumerate(teams):
        squad = [p for p in sold_players if p.get("team_id") == team["id"]]
        spent = int(team["purse_total"]) - int(team["purse_remaining"])
        needed = max(0, min_sq - len(squad) - 1)
        max_bid = max(0, int(team["purse_remaining"]) - needed * reserve)
        row_bg = (1, 1, 1) if r_idx % 2 == 0 else light_bg
        pdf.rect(MARGIN, pdf.y - 21, table_w, 21, fill=row_bg, stroke=border, lw=0.4)
        swatch = _hex_to_rgb(team.get("primary_color", "#ff6b1a"))
        pdf.rect(MARGIN, pdf.y - 21, 4, 21, fill=swatch)
        capt = team.get("captain") or ""
        label_name = f"{team['name']} ({team['short_code']})" + (f" - {capt}" if capt else "")
        vals = [
            (label_name, "left"),
            (f"{len(squad)}/{settings.get('max_squad_size', 15)}", "center"),
            (fmt_rs(team["purse_total"]), "right"),
            (fmt_rs(spent), "right"),
            (fmt_rs(team["purse_remaining"]), "right"),
            (fmt_rs(max_bid), "right"),
        ]
        cx = MARGIN
        for (val, align), (_, w, _) in zip(vals, cols):
            tx = cx + 9 if align == "left" else (cx + w / 2 if align == "center" else cx + w - 6)
            pdf.text(tx, pdf.y - 14, val, size=7.9 if align == "left" else 8.4, font="F2" if align in ("left", "right") and val == vals[4][0] else "F1", color=ink, align=align, max_chars=36 if align == "left" else 28)
            cx += w
        pdf.y -= 21

    pdf.y -= 22

    # Team Squad Sections
    pdf.text(MARGIN, pdf.y, "COMPLETE TEAM SQUADS", size=11.5, font="F2", color=navy)
    pdf.y -= 14

    for team in teams:
        squad = sorted(
            [p for p in sold_players if p.get("team_id") == team["id"]],
            key=lambda p: (p.get("role", ""), -(int(p.get("sold_price") or 0))),
        )
        needed_h = 46 + max(1, len(squad)) * 17
        pdf.ensure_space(min(needed_h, 160))

        tcolor = _hex_to_rgb(team.get("primary_color", "#ff6b1a"))
        pdf.rect(MARGIN, pdf.y - 24, table_w, 24, fill=navy)
        pdf.rect(MARGIN, pdf.y - 24, 6, 24, fill=tcolor)
        capt_tag = f"  |  Capt: {team['captain']}" if team.get("captain") else ""
        pdf.text(MARGIN + 12, pdf.y - 15, f"{team['name'].upper()}  [{team['short_code']}]{capt_tag}", size=9.2, font="F2", color=(1, 1, 1), max_chars=52)
        spent = int(team["purse_total"]) - int(team["purse_remaining"])
        pdf.text(
            PAGE_W - MARGIN - 8,
            pdf.y - 15,
            f"Players: {len(squad)}  |  Spent: {fmt_rs(spent)}  |  Left: {fmt_rs(team['purse_remaining'])}",
            size=7.8,
            font="F2",
            color=gold,
            align="right",
        )
        pdf.y -= 24

        # Subheader
        scols = [("PLAYER", 180, "left"), ("ROLE", 90, "left"), ("DEPT / YEAR", 92, "left"), ("BASE", 80, "right"), ("SOLD PRICE", 81, "right")]
        pdf.rect(MARGIN, pdf.y - 16, table_w, 16, fill=(0.90, 0.92, 0.96), stroke=border, lw=0.4)
        cx = MARGIN
        for label, w, align in scols:
            tx = cx + 6 if align == "left" else cx + w - 6
            pdf.text(tx, pdf.y - 11, label, size=7, font="F2", color=muted, align=align)
            cx += w
        pdf.y -= 16

        if not squad:
            pdf.rect(MARGIN, pdf.y - 18, table_w, 18, fill=(1, 1, 1), stroke=border, lw=0.4)
            pdf.text(MARGIN + 8, pdf.y - 12, "No players acquired yet.", size=8, font="F1", color=muted)
            pdf.y -= 18
        else:
            for idx, p in enumerate(squad):
                if pdf.ensure_space(20):
                    pdf.rect(MARGIN, pdf.y - 18, table_w, 18, fill=navy)
                    pdf.rect(MARGIN, pdf.y - 18, 6, 18, fill=tcolor)
                    pdf.text(MARGIN + 12, pdf.y - 12, f"{team['name']} (cont.)", size=8.5, font="F2", color=(1, 1, 1))
                    pdf.y -= 18
                bg = (1, 1, 1) if idx % 2 == 0 else light_bg
                pdf.rect(MARGIN, pdf.y - 17, table_w, 17, fill=bg, stroke=border, lw=0.35)
                row_vals = [
                    (f"#{p.get('lot_no', '')}  {p['name']}", "left", "F2", 31),
                    (p.get("role", ""), "left", "F1", 16),
                    (p.get("department_year", ""), "left", "F1", 18),
                    (fmt_rs(p.get("base_price", 0)), "right", "F1", 16),
                    (fmt_rs(p.get("sold_price", 0)), "right", "F2", 16),
                ]
                cx = MARGIN
                for (val, align, fnt, mc), (_, w, _) in zip(row_vals, scols):
                    tx = cx + 6 if align == "left" else cx + w - 6
                    pdf.text(tx, pdf.y - 12, val, size=8.1, font=fnt, color=ink, align=align, max_chars=mc)
                    cx += w
                pdf.y -= 17

        pdf.y -= 16

    # Unsold Players Section
    if unsold_players:
        pdf.ensure_space(56)
        pdf.text(MARGIN, pdf.y, f"UNSOLD PLAYERS ({len(unsold_players)})", size=10.5, font="F2", color=(0.75, 0.16, 0.16))
        pdf.y -= 12
        ucols = [("PLAYER", 200, "left"), ("ROLE", 100, "left"), ("DEPT / YEAR", 123, "left"), ("BASE PRICE", 100, "right")]
        pdf.rect(MARGIN, pdf.y - 16, table_w, 16, fill=(0.98, 0.92, 0.92), stroke=border, lw=0.4)
        cx = MARGIN
        for label, w, align in ucols:
            tx = cx + 6 if align == "left" else cx + w - 6
            pdf.text(tx, pdf.y - 11, label, size=7, font="F2", color=(0.55, 0.16, 0.16), align=align)
            cx += w
        pdf.y -= 16
        for idx, p in enumerate(unsold_players):
            pdf.ensure_space(18)
            bg = (1, 1, 1) if idx % 2 == 0 else light_bg
            pdf.rect(MARGIN, pdf.y - 16, table_w, 16, fill=bg, stroke=border, lw=0.35)
            vals = [
                (f"#{p.get('lot_no', '')}  {p['name']}", "left", 36),
                (p.get("role", ""), "left", 18),
                (p.get("department_year", ""), "left", 22),
                (fmt_rs(p.get("base_price", 0)), "right", 18),
            ]
            cx = MARGIN
            for (val, align, mc), (_, w, _) in zip(vals, ucols):
                tx = cx + 6 if align == "left" else cx + w - 6
                pdf.text(tx, pdf.y - 11, val, size=8, font="F1", color=ink, align=align, max_chars=mc)
                cx += w
            pdf.y -= 16

    # Note if upcoming remain
    if upcoming_players:
        pdf.ensure_space(32)
        pdf.y -= 10
        pdf.text(MARGIN, pdf.y, f"Note: {len(upcoming_players)} player(s) are still UPCOMING / LIVE in the auction pool.", size=8.2, font="F1", color=muted)

    return pdf.finalize_bytes()


def generate_players_pdf(state: Dict[str, Any]) -> bytes:
    """Generate a clean PDF containing ONLY the complete list of all players."""
    pdf = _PDFCanvas()
    navy = (0.04, 0.08, 0.19)
    saffron = (1.0, 0.42, 0.10)
    gold = (0.96, 0.72, 0.23)
    light_bg = (0.95, 0.96, 0.98)
    border = (0.83, 0.86, 0.91)
    ink = (0.10, 0.13, 0.20)
    muted = (0.38, 0.43, 0.52)
    green = (0.02, 0.55, 0.36)
    red = (0.75, 0.16, 0.16)

    meta = state.get("meta", {})
    teams = state.get("teams", [])
    team_map = {t["id"]: t for t in teams}
    players = sorted(state.get("players", []), key=lambda p: int(p.get("lot_no") or 0))

    sold_cnt = sum(1 for p in players if p.get("status") == "SOLD")
    unsold_cnt = sum(1 for p in players if p.get("status") == "UNSOLD")
    open_cnt = len(players) - sold_cnt - unsold_cnt

    table_w = PAGE_W - 2 * MARGIN
    cols = [
        ("LOT", 32, "center"),
        ("PLAYER NAME", 150, "left"),
        ("ROLE", 72, "left"),
        ("YEAR / CLASS", 86, "left"),
        ("BASE", 58, "right"),
        ("FINAL", 58, "right"),
        ("TEAM / STATUS", 67.28, "center"),
    ]

    def draw_header(first_page: bool = False) -> None:
        if first_page:
            banner_h = 68
            pdf.rect(0, PAGE_H - banner_h, PAGE_W, banner_h, fill=navy)
            pdf.rect(0, PAGE_H - banner_h, PAGE_W, 4, fill=saffron)
            pdf.text(MARGIN, PAGE_H - 28, f"{meta.get('title', 'Swarajya League SSGMCE').upper()} - ALL PLAYERS", size=16.5, font="F2", color=gold)
            pdf.text(
                MARGIN,
                PAGE_H - 46,
                f"Total: {len(players)}  |  Sold: {sold_cnt}  |  Unsold: {unsold_cnt}  |  Upcoming/Live: {open_cnt}  |  {meta.get('season', 'Season 2027')}",
                size=8.8,
                font="F1",
                color=(0.86, 0.90, 0.97),
            )
            now_str = datetime.datetime.now().strftime("%d %b %Y, %I:%M %p")
            pdf.text(PAGE_W - MARGIN, PAGE_H - 28, now_str, size=8, font="F1", color=(1, 1, 1), align="right")
            pdf.y = PAGE_H - banner_h - 14
        else:
            pdf.y = PAGE_H - MARGIN

        pdf.rect(MARGIN, pdf.y - 19, table_w, 19, fill=navy)
        cx = MARGIN
        for label, w, align in cols:
            tx = cx + 5 if align == "left" else (cx + w / 2 if align == "center" else cx + w - 5)
            pdf.text(tx, pdf.y - 12.5, label, size=7.2, font="F2", color=gold, align=align)
            cx += w
        pdf.y -= 19

    draw_header(first_page=True)

    for idx, p in enumerate(players):
        if pdf.ensure_space(18):
            draw_header(first_page=False)
        status = (p.get("status") or "UPCOMING").upper()
        team = team_map.get(p.get("team_id") or "")
        bg = (1, 1, 1) if idx % 2 == 0 else light_bg
        pdf.rect(MARGIN, pdf.y - 16.5, table_w, 16.5, fill=bg, stroke=border, lw=0.35)

        yr_cls = p.get("department_year") or p.get("class_branch") or ""
        team_status = f"{team['short_code']} (SOLD)" if (status == "SOLD" and team) else status
        status_color = green if status == "SOLD" else (red if status == "UNSOLD" else muted)

        row_vals = [
            (str(p.get("lot_no", idx + 1)), "center", "F1", ink, 5),
            (p.get("name", ""), "left", "F2", ink, 27),
            (p.get("role", ""), "left", "F1", ink, 13),
            (yr_cls, "left", "F1", muted, 17),
            (fmt_rs(p.get("base_price", 0)), "right", "F1", ink, 11),
            (fmt_rs(p["sold_price"]) if p.get("sold_price") else "-", "right", "F2" if p.get("sold_price") else "F1", ink, 11),
            (team_status, "center", "F2", status_color, 13),
        ]
        cx = MARGIN
        for (val, align, fnt, col, mc), (_, w, _) in zip(row_vals, cols):
            tx = cx + 5 if align == "left" else (cx + w / 2 if align == "center" else cx + w - 5)
            pdf.text(tx, pdf.y - 11.5, val, size=7.6, font=fnt, color=col, align=align, max_chars=mc)
            cx += w
        pdf.y -= 16.5

    return pdf.finalize_bytes()
