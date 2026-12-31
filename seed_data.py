"""Default seed data for Swarajya Tennis Cricket League 2027 — SSGMCE Player Auction."""

from __future__ import annotations

import copy
import json
import time
import urllib.parse
from pathlib import Path
from typing import Any, Dict, List

DEFAULT_PURSE = 110_00_00_000  # ₹110 Crore in integer Rupees
DEFAULT_MIN_SQUAD = 11         # 82 players / 5 teams ≈ 16 players per team
DEFAULT_MAX_SQUAD = 18
DEFAULT_RESERVE_PRICE = 20_00_000  # ₹20 Lakh (lowest registered base price)
DEFAULT_TIMER_SECONDS = 30

BASE_DIR = Path(__file__).resolve().parent
REGISTERED_PLAYERS_FILE = BASE_DIR / "registered_players_2027.json"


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
    """Load the official 82 registered SSGMCE students for Swarajya 2027."""
    if REGISTERED_PLAYERS_FILE.exists():
        data = json.loads(REGISTERED_PLAYERS_FILE.read_text(encoding="utf-8"))
        return copy.deepcopy(data)
    return []


def create_initial_state() -> Dict[str, Any]:
    return {
        "meta": {
            "title": "Swarajya League SSGMCE",
            "season": "Season 2027",
            "venue": "SSGMCE Cricket Team Presents • Shegaon",
            "handle": "swarajyaleaguessgmce",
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
            "quick_increments": [10_00_000, 20_00_000, 50_00_000, 1_00_00_000, 2_00_00_000, 5_00_00_000],
        },
        "teams": create_default_teams(),
        "players": create_default_players(),
        "current_auction": {
            "player_id": None,
            "current_bid": 0,
            "leading_team_id": None,
            "bid_count": 0,
            "status": "IDLE",  # IDLE | LIVE | PAUSED | SOLD_REVEAL | UNSOLD_REVEAL | REVIEW_SOLD | REVIEW_UNSOLD
            "last_result": None,
            "stage_order": [],  # Ordered list of player_ids shown on stage for Previous navigation
            "timer": {
                "duration": DEFAULT_TIMER_SECONDS,
                "remaining": float(DEFAULT_TIMER_SECONDS),
                "running": False,
                "end_time": None,
            },
        },
        "bid_log": [],
        "history": [],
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
