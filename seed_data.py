"""Default seed data for Swarajya League SSGMCE Player Auction."""

from __future__ import annotations

import copy
import time
import urllib.parse
import uuid
from typing import Any, Dict, List

DEFAULT_PURSE = 110_00_00_000  # ₹110 Crore in integer Rupees
DEFAULT_MIN_SQUAD = 6
DEFAULT_MAX_SQUAD = 15
DEFAULT_RESERVE_PRICE = 20_00_000  # ₹20 Lakh per remaining mandatory slot
DEFAULT_TIMER_SECONDS = 30


def _make_crest_data_url(short_code: str, primary: str, secondary: str, bg: str = "#0a1124") -> str:
    """Create a crisp inline SVG team crest encoded as a data URI."""
    svg = f"""<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 120'>
  <defs>
    <linearGradient id='g' x1='0' y1='0' x2='1' y2='1'>
      <stop offset='0%' stop-color='{primary}'/>
      <stop offset='100%' stop-color='{secondary}'/>
    </linearGradient>
    <linearGradient id='bg' x1='0' y1='0' x2='0' y2='1'>
      <stop offset='0%' stop-color='#152242'/>
      <stop offset='100%' stop-color='{bg}'/>
    </linearGradient>
  </defs>
  <path d='M60 6 L108 24 L102 74 Q60 112 60 114 Q60 112 18 74 L12 24 Z' fill='url(#bg)' stroke='url(#g)' stroke-width='6' stroke-linejoin='round'/>
  <path d='M60 16 L98 30 L93 70 Q60 100 60 102 Q60 100 27 70 L22 30 Z' fill='none' stroke='{secondary}' stroke-opacity='0.35' stroke-width='2'/>
  <polygon points='60,24 64,34 75,34 66,40 69,50 60,44 51,50 54,40 45,34 56,34' fill='url(#g)'/>
  <text x='60' y='80' font-family='Arial Black, Impact, sans-serif' font-size='28' font-weight='900' fill='#ffffff' text-anchor='middle' letter-spacing='1'>{short_code}</text>
  <rect x='34' y='86' width='52' height='4' rx='2' fill='url(#g)'/>
</svg>"""
    return "data:image/svg+xml;utf8," + urllib.parse.quote(svg)


def create_default_teams() -> List[Dict[str, Any]]:
    return [
        {
            "id": "team-1",
            "name": "Shivneri Strikers",
            "short_code": "SS",
            "captain": "Krishna Vaidya",
            "owner": "Capt: Krishna Vaidya",
            "captain_photo": "/static/assets/captains/krishna-vaidya.jpg",
            "logo_url": "/static/assets/captains/krishna-vaidya.jpg",
            "primary_color": "#dc2626",
            "secondary_color": "#f5b93b",
            "purse_total": DEFAULT_PURSE,
            "purse_remaining": DEFAULT_PURSE,
        },
        {
            "id": "team-2",
            "name": "Bhawani Blasters",
            "short_code": "BB",
            "captain": "Nayan Bhajbhuje",
            "owner": "Capt: Nayan Bhajbhuje",
            "captain_photo": "/static/assets/captains/nayan-bhajbhuje.jpg",
            "logo_url": "/static/assets/captains/nayan-bhajbhuje.jpg",
            "primary_color": "#16a34a",
            "secondary_color": "#eab308",
            "purse_total": DEFAULT_PURSE,
            "purse_remaining": DEFAULT_PURSE,
        },
        {
            "id": "team-3",
            "name": "Sahyadri Warriors",
            "short_code": "SW",
            "captain": "Abhishek Kanherkar",
            "owner": "Capt: Abhishek Kanherkar",
            "captain_photo": "/static/assets/captains/abhishek-kanherkar.jpg",
            "logo_url": "/static/assets/captains/abhishek-kanherkar.jpg",
            "primary_color": "#2563eb",
            "secondary_color": "#f5b93b",
            "purse_total": DEFAULT_PURSE,
            "purse_remaining": DEFAULT_PURSE,
        },
        {
            "id": "team-4",
            "name": "Raigad Royals",
            "short_code": "RR",
            "captain": "Pratik Vyawhare",
            "owner": "Capt: Pratik Vyawhare",
            "captain_photo": "/static/assets/captains/pratik-vyawhare.jpg",
            "logo_url": "/static/assets/captains/pratik-vyawhare.jpg",
            "primary_color": "#e11d74",
            "secondary_color": "#22d3ee",
            "purse_total": DEFAULT_PURSE,
            "purse_remaining": DEFAULT_PURSE,
        },
        {
            "id": "team-5",
            "name": "Sindhudurg",
            "short_code": "SDG",
            "captain": "Ajinkya Surange",
            "owner": "Capt: Ajinkya Surange",
            "captain_photo": "/static/assets/captains/ajinkya-surange.jpg",
            "logo_url": "/static/assets/captains/ajinkya-surange.jpg",
            "primary_color": "#ff6b1a",
            "secondary_color": "#f5b93b",
            "purse_total": DEFAULT_PURSE,
            "purse_remaining": DEFAULT_PURSE,
        },
    ]


def create_default_players() -> List[Dict[str, Any]]:
    # Tuple format: (name, dept_year, role, base_price_rupees, marquee, matches, runs, wickets, extra_stat)
    entries = [
        # Marquee / High Base Price Stars
        ("Aarav Deshmukh", "CSE - BE", "All-Rounder", 2_00_00_000, True, 42, 1480, 48, "SR 154.2 | Econ 6.8"),
        ("Rohan Kulkarni", "IT - BE", "Batsman", 2_00_00_000, True, 38, 1720, 4, "SR 162.5 | Avg 49.1"),
        ("Siddharth Patil", "EXTC - BE", "Bowler", 1_50_00_000, True, 35, 290, 64, "Econ 6.1 | Best 5/14"),
        ("Pranav Joshi", "MECH - BE", "Wicketkeeper", 1_50_00_000, True, 34, 1295, 0, "SR 148.0 | 32 Dismissals"),
        ("Vikramaditya Pawar", "CSE - TY", "All-Rounder", 1_50_00_000, True, 29, 980, 39, "SR 145.6 | Econ 7.1"),

        # Batsmen
        ("Omkar Shinde", "IT - TY", "Batsman", 1_00_00_000, False, 26, 1085, 2, "SR 141.3 | 9 Fifties"),
        ("Tanmay Gavande", "CSE - SY", "Batsman", 75_00_000, False, 19, 760, 0, "SR 138.8 | HS 94*"),
        ("Nikhil Wankhade", "MECH - TY", "Batsman", 75_00_000, False, 24, 845, 3, "SR 134.5 | Avg 38.4"),
        ("Harshal Ingle", "CIVIL - BE", "Batsman", 50_00_000, False, 22, 690, 1, "SR 129.0 | Opener"),
        ("Sanket More", "ELEC - TY", "Batsman", 50_00_000, False, 20, 620, 0, "SR 136.2 | Finisher"),
        ("Devansh Rajput", "CSE - FY", "Batsman", 30_00_000, False, 12, 410, 0, "SR 142.0 | U-19 State"),
        ("Kunal Jadhav", "EXTC - SY", "Batsman", 20_00_000, False, 14, 385, 0, "SR 124.7 | Anchor"),

        # Bowlers
        ("Tejas Bhosale", "MECH - BE", "Bowler", 1_00_00_000, False, 31, 180, 52, "Econ 6.4 | Express Pace"),
        ("Shubham Tayade", "CIVIL - TY", "Bowler", 75_00_000, False, 25, 145, 41, "Econ 6.6 | Leg Spinner"),
        ("Aniket Chavan", "ELEC - BE", "Bowler", 75_00_000, False, 27, 160, 44, "Econ 6.9 | Death Specialist"),
        ("Ritesh Sawant", "IT - SY", "Bowler", 50_00_000, False, 18, 95, 29, "Econ 7.2 | Left-Arm Fast"),
        ("Mayur Mahajan", "EXTC - TY", "Bowler", 50_00_000, False, 21, 120, 31, "Econ 6.7 | Off Spinner"),
        ("Gaurav Rane", "CSE - SY", "Bowler", 30_00_000, False, 15, 78, 22, "Econ 7.4 | Swing Bowler"),
        ("Piyush Dhage", "MECH - FY", "Bowler", 20_00_000, False, 11, 45, 17, "Econ 7.1 | Yorker Ace"),

        # All-Rounders
        ("Yashwant Nimbalkar", "IT - BE", "All-Rounder", 1_00_00_000, False, 30, 890, 33, "SR 147.0 | Med-Fast"),
        ("Aditya Gokhale", "CSE - TY", "All-Rounder", 1_00_00_000, False, 28, 820, 29, "SR 139.4 | Off Spin"),
        ("Saurabh Kadam", "EXTC - BE", "All-Rounder", 75_00_000, False, 26, 680, 31, "SR 135.8 | Econ 7.0"),
        ("Akash Kale", "ELEC - SY", "All-Rounder", 50_00_000, False, 18, 495, 21, "SR 132.5 | Hard Hitter"),
        ("Chinmay Borkar", "CIVIL - TY", "All-Rounder", 50_00_000, False, 21, 510, 24, "SR 128.9 | Seam All-Rnd"),
        ("Parth Solanki", "IT - FY", "All-Rounder", 30_00_000, False, 13, 320, 14, "SR 140.2 | Dynamic"),
        ("Rushikesh Shelke", "MECH - SY", "All-Rounder", 20_00_000, False, 14, 305, 16, "SR 126.4 | Utility"),

        # Wicketkeepers
        ("Vedant Suryavanshi", "CSE - TY", "Wicketkeeper", 1_00_00_000, False, 27, 940, 0, "SR 144.6 | 24 Stumpings"),
        ("Karan Mane", "IT - TY", "Wicketkeeper", 75_00_000, False, 23, 710, 0, "SR 139.0 | 19 Catches"),
        ("Darshan Thakur", "EXTC - SY", "Wicketkeeper", 50_00_000, False, 17, 515, 0, "SR 133.4 | Top Order"),
        ("Abhishek Sonar", "CIVIL - FY", "Wicketkeeper", 30_00_000, False, 12, 340, 0, "SR 137.1 | Safe Hands"),
    ]

    players: List[Dict[str, Any]] = []
    for idx, (name, dept_year, role, base_price, marquee, matches, runs, wickets, extra) in enumerate(entries, start=1):
        # Parse department & year cleanly for filtering
        parts = [p.strip() for p in dept_year.split("-")]
        dept = parts[0] if parts else dept_year
        year = parts[1] if len(parts) > 1 else ""
        players.append(
            {
                "id": f"p-{idx:03d}-{uuid.uuid4().hex[:6]}",
                "lot_no": idx,
                "name": name,
                "photo_url": "",
                "department_year": dept_year,
                "department": dept,
                "year": year,
                "role": role,
                "base_price": int(base_price),
                "is_marquee": marquee,
                "stats": {
                    "matches": matches,
                    "runs": runs,
                    "wickets": wickets,
                    "highlight": extra,
                },
                "status": "UPCOMING",  # UPCOMING | LIVE | SOLD | UNSOLD
                "sold_price": None,
                "team_id": None,
                "sold_at": None,
            }
        )
    return players


def create_initial_state() -> Dict[str, Any]:
    return {
        "meta": {
            "title": "Swarajya League SSGMCE",
            "season": "Season 2026",
            "venue": "SSGMCE Main Auditorium, Shegaon",
            "updated_at": time.time(),
            "version": 1,
        },
        "settings": {
            "starting_purse": DEFAULT_PURSE,
            "min_squad_size": DEFAULT_MIN_SQUAD,
            "max_squad_size": DEFAULT_MAX_SQUAD,
            "min_reserve_price": DEFAULT_RESERVE_PRICE,
            "strict_max_bid": True,
            "default_timer_seconds": DEFAULT_TIMER_SECONDS,
            "auto_reset_timer_on_bid": True,
            "quick_increments": [10_00_000, 25_00_000, 50_00_000, 1_00_00_000, 2_00_00_000, 5_00_00_000],
        },
        "teams": create_default_teams(),
        "players": create_default_players(),
        "current_auction": {
            "player_id": None,
            "current_bid": 0,
            "leading_team_id": None,
            "bid_count": 0,
            "status": "IDLE",  # IDLE | LIVE | PAUSED | SOLD_REVEAL | UNSOLD_REVEAL
            "last_result": None,  # { type: "SOLD"|"UNSOLD", player_id, player_name, team_id, price, ts }
            "timer": {
                "duration": DEFAULT_TIMER_SECONDS,
                "remaining": float(DEFAULT_TIMER_SECONDS),
                "running": False,
                "end_time": None,
            },
        },
        "bid_log": [],
        "history": [],  # Stack of snapshots for Undo
    }


def make_team_crest(short_code: str, primary: str, secondary: str) -> str:
    return _make_crest_data_url(short_code, primary, secondary)


def clone_for_history(state: Dict[str, Any], label: str) -> Dict[str, Any]:
    return {
        "label": label,
        "ts": time.time(),
        "teams": copy.deepcopy(state["teams"]),
        "players": copy.deepcopy(state["players"]),
        "current_auction": copy.deepcopy(state["current_auction"]),
        "bid_log_len": len(state["bid_log"]),
    }
