"""FastAPI + WebSocket real-time server for Swarajya League SSGMCE Player Auction."""

from __future__ import annotations

import asyncio
import copy
import csv
import hashlib
import hmac
import io
import json
import os
import random
import re
import secrets
import socket
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Dict, List, Optional, Set

import uvicorn
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Query, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from pdf_export import fmt_rs, generate_auction_pdf, generate_players_pdf
from seed_data import (
    DEFAULT_MAX_SQUAD,
    DEFAULT_MIN_SQUAD,
    DEFAULT_PURSE,
    DEFAULT_RESERVE_PRICE,
    clone_for_history,
    create_initial_state,
    make_team_crest,
)
from xlsx_import import normalize_role, parse_indian_price, parse_players_file

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
DATA_DIR = Path(os.environ.get("DATA_DIR", str(BASE_DIR / "data")))
UPLOADS_DIR = DATA_DIR / "uploads"
STATE_FILE = DATA_DIR / "auction_state.json"
SECRET_FILE = DATA_DIR / ".auth_secret"

DATA_DIR.mkdir(parents=True, exist_ok=True)
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)

ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "swarajya2026")
MAX_HISTORY = 50
TOKEN_TTL_SECONDS = 60 * 60 * 24  # 24 hours


def _load_or_create_secret() -> bytes:
    env_secret = os.environ.get("AUTH_SECRET", "").strip()
    if len(env_secret) >= 16:
        return env_secret.encode("utf-8")
    if SECRET_FILE.exists():
        raw = SECRET_FILE.read_bytes().strip()
        if len(raw) >= 32:
            return raw
    sec = secrets.token_hex(32).encode("ascii")
    SECRET_FILE.write_bytes(sec)
    return sec


AUTH_SECRET = _load_or_create_secret()


def create_token() -> Dict[str, Any]:
    exp = int(time.time()) + TOKEN_TTL_SECONDS
    payload = f"admin:{exp}"
    sig = hmac.new(AUTH_SECRET, payload.encode("utf-8"), hashlib.sha256).hexdigest()
    return {"token": f"{exp}.{sig}", "expires_at": exp}


def verify_token(token: str) -> bool:
    if not token or "." not in token:
        return False
    parts = token.split(".", 1)
    if len(parts) != 2:
        return False
    exp_s, sig = parts
    try:
        exp = int(exp_s)
    except ValueError:
        return False
    if exp < int(time.time()):
        return False
    expected = hmac.new(AUTH_SECRET, f"admin:{exp}".encode("utf-8"), hashlib.sha256).hexdigest()
    return hmac.compare_digest(sig, expected)


def require_admin(
    x_admin_token: Optional[str] = Header(default=None),
    authorization: Optional[str] = Header(default=None),
) -> str:
    # Password protection disabled per auction organizer request
    return "open"


def get_lan_ip() -> str:
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        sock.connect(("8.8.8.8", 80))
        ip = sock.getsockname()[0]
        sock.close()
        return ip
    except Exception:
        return "127.0.0.1"


# ---------------------------------------------------------------------------
# State Persistence & Computed Metrics
# ---------------------------------------------------------------------------


def load_state() -> Dict[str, Any]:
    if STATE_FILE.exists():
        try:
            loaded = json.loads(STATE_FILE.read_text(encoding="utf-8"))
            if isinstance(loaded, dict) and "teams" in loaded and "players" in loaded:
                loaded.setdefault("history", [])
                loaded.setdefault("bid_log", [])
                loaded.setdefault("settings", {})
                loaded.setdefault("meta", {})
                # Ensure timer paused cleanly on restart if past end_time
                timer = loaded.setdefault("current_auction", {}).setdefault("timer", {})
                if timer.get("running") and timer.get("end_time"):
                    rem = max(0.0, float(timer["end_time"]) - time.time())
                    timer["remaining"] = round(rem, 2)
                    if rem <= 0:
                        timer["running"] = False
                        timer["end_time"] = None
                return loaded
        except Exception:
            pass
    fresh = create_initial_state()
    save_state(fresh)
    return fresh


def save_state(state: Dict[str, Any]) -> None:
    state.setdefault("meta", {})["updated_at"] = time.time()
    tmp = STATE_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(STATE_FILE)


STATE_LOCK = asyncio.Lock()
STATE: Dict[str, Any] = load_state()


def push_history(state: Dict[str, Any], label: str) -> None:
    hist = state.setdefault("history", [])
    hist.append(clone_for_history(state, label))
    if len(hist) > MAX_HISTORY:
        del hist[:-MAX_HISTORY]


def add_log(state: Dict[str, Any], event_type: str, message: str, extra: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    entry = {
        "id": uuid.uuid4().hex[:10],
        "type": event_type,
        "message": message,
        "ts": time.time(),
    }
    if extra:
        entry.update(extra)
    log = state.setdefault("bid_log", [])
    log.insert(0, entry)
    if len(log) > 250:
        del log[250:]
    return entry


def find_team(state: Dict[str, Any], team_id: str) -> Dict[str, Any]:
    for t in state["teams"]:
        if t["id"] == team_id:
            return t
    raise HTTPException(status_code=404, detail=f"Team not found: {team_id}")


def find_player(state: Dict[str, Any], player_id: str) -> Dict[str, Any]:
    for p in state["players"]:
        if p["id"] == player_id:
            return p
    raise HTTPException(status_code=404, detail=f"Player not found: {player_id}")


def team_squad(state: Dict[str, Any], team_id: str) -> List[Dict[str, Any]]:
    return [p for p in state["players"] if p.get("status") == "SOLD" and p.get("team_id") == team_id]


def compute_team_view(state: Dict[str, Any], team: Dict[str, Any]) -> Dict[str, Any]:
    settings = state["settings"]
    min_sq = int(settings.get("min_squad_size", DEFAULT_MIN_SQUAD))
    max_sq = int(settings.get("max_squad_size", DEFAULT_MAX_SQUAD))
    reserve_price = int(settings.get("min_reserve_price", DEFAULT_RESERVE_PRICE))

    squad = team_squad(state, team["id"])
    squad_count = len(squad)
    purse_total = int(team["purse_total"])
    purse_remaining = int(team["purse_remaining"])
    purse_spent = max(0, purse_total - purse_remaining)

    mandatory_left = max(0, min_sq - squad_count)
    # Reserve needed for remaining mandatory slots AFTER acquiring 1 player right now
    reserve_after_buy = max(0, min_sq - squad_count - 1) * reserve_price
    is_full = squad_count >= max_sq
    max_allowable_bid = 0 if is_full else max(0, purse_remaining - reserve_after_buy)

    role_counts = {"Batsman": 0, "Bowler": 0, "All-Rounder": 0, "Wicketkeeper": 0}
    for p in squad:
        r = p.get("role", "All-Rounder")
        role_counts[r] = role_counts.get(r, 0) + 1

    return {
        **team,
        "purse_spent": purse_spent,
        "squad_count": squad_count,
        "mandatory_slots_left": mandatory_left,
        "reserve_after_buy": reserve_after_buy,
        "max_allowable_bid": max_allowable_bid,
        "is_squad_full": is_full,
        "meets_min_squad": squad_count >= min_sq,
        "role_counts": role_counts,
    }


def build_public_state(state: Dict[str, Any]) -> Dict[str, Any]:
    """Build client-friendly state snapshot without the raw undo history stack."""
    ca = copy.deepcopy(state["current_auction"])
    timer = ca["timer"]
    if timer.get("running") and timer.get("end_time"):
        timer["remaining"] = round(max(0.0, float(timer["end_time"]) - time.time()), 2)

    teams_view = [compute_team_view(state, t) for t in state["teams"]]
    players = state["players"]

    sold_players = [p for p in players if p.get("status") == "SOLD"]
    unsold_players = [p for p in players if p.get("status") == "UNSOLD"]
    upcoming_players = [p for p in players if p.get("status") == "UPCOMING"]
    total_spent = sum(int(p.get("sold_price") or 0) for p in sold_players)
    highest_player = max(sold_players, key=lambda p: int(p.get("sold_price") or 0), default=None)

    history = state.get("history", [])
    return {
        "meta": state["meta"],
        "settings": state["settings"],
        "server_time": time.time(),
        "teams": teams_view,
        "players": players,
        "current_auction": ca,
        "bid_log": state.get("bid_log", [])[:120],
        "undo": {
            "count": len(history),
            "label": history[-1]["label"] if history else None,
        },
        "summary": {
            "total_players": len(players),
            "sold_count": len(sold_players),
            "unsold_count": len(unsold_players),
            "upcoming_count": len(upcoming_players),
            "total_spent": total_spent,
            "avg_sale_price": int(total_spent / len(sold_players)) if sold_players else 0,
            "highest_sale": {
                "player_id": highest_player["id"],
                "name": highest_player["name"],
                "team_id": highest_player["team_id"],
                "price": highest_player["sold_price"],
            }
            if highest_player
            else None,
        },
    }


def _recalc_team_purses(state: Dict[str, Any]) -> None:
    """Recompute every team's remaining purse strictly from sold players to guarantee zero drift."""
    for team in state["teams"]:
        spent = sum(
            int(p.get("sold_price") or 0)
            for p in state["players"]
            if p.get("status") == "SOLD" and p.get("team_id") == team["id"]
        )
        team["purse_remaining"] = int(team["purse_total"]) - spent


def _pause_timer(state: Dict[str, Any]) -> None:
    timer = state["current_auction"]["timer"]
    if timer.get("running") and timer.get("end_time"):
        timer["remaining"] = round(max(0.0, float(timer["end_time"]) - time.time()), 2)
    timer["running"] = False
    timer["end_time"] = None


def _reset_timer(state: Dict[str, Any], duration: Optional[int] = None, auto_start: bool = False) -> None:
    dur = int(duration if duration is not None else state["settings"].get("default_timer_seconds", 30))
    dur = max(5, min(600, dur))
    timer = state["current_auction"]["timer"]
    timer["duration"] = dur
    timer["remaining"] = float(dur)
    if auto_start:
        timer["running"] = True
        timer["end_time"] = time.time() + dur
    else:
        timer["running"] = False
        timer["end_time"] = None


# ---------------------------------------------------------------------------
# WebSocket Connection Manager + Server-Authoritative Timer Task
# ---------------------------------------------------------------------------


class ConnectionManager:
    def __init__(self) -> None:
        self.active: Set[WebSocket] = set()

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        self.active.add(ws)

    def disconnect(self, ws: WebSocket) -> None:
        self.active.discard(ws)

    async def broadcast(self, message: Dict[str, Any]) -> None:
        if not self.active:
            return
        data = json.dumps(message, ensure_ascii=False)
        dead: List[WebSocket] = []
        for ws in list(self.active):
            try:
                await ws.send_text(data)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.active.discard(ws)


ws_manager = ConnectionManager()


async def broadcast_state(event: Optional[Dict[str, Any]] = None) -> None:
    payload: Dict[str, Any] = {
        "type": "state_update",
        "state": build_public_state(STATE),
    }
    if event:
        payload["event"] = event
    await ws_manager.broadcast(payload)


async def timer_loop() -> None:
    last_whole_sec: Optional[int] = None
    while True:
        await asyncio.sleep(0.2)
        async with STATE_LOCK:
            timer = STATE["current_auction"]["timer"]
            if not timer.get("running") or not timer.get("end_time"):
                last_whole_sec = None
                continue
            rem = max(0.0, float(timer["end_time"]) - time.time())
            timer["remaining"] = round(rem, 2)
            whole = int(rem + 0.999) if rem > 0 else 0
            expired = rem <= 0.0
            if expired:
                timer["running"] = False
                timer["end_time"] = None
                timer["remaining"] = 0.0
                save_state(STATE)
                await ws_manager.broadcast(
                    {
                        "type": "timer_update",
                        "timer": copy.deepcopy(timer),
                        "server_time": time.time(),
                        "expired": True,
                        "tick": 0,
                    }
                )
                last_whole_sec = None
            elif last_whole_sec != whole:
                last_whole_sec = whole
                await ws_manager.broadcast(
                    {
                        "type": "timer_update",
                        "timer": copy.deepcopy(timer),
                        "server_time": time.time(),
                        "expired": False,
                        "tick": whole,
                    }
                )


@asynccontextmanager
async def lifespan(_app: FastAPI):
    task = asyncio.create_task(timer_loop())
    try:
        yield
    finally:
        task.cancel()


app = FastAPI(title="Swarajya League SSGMCE Auction", lifespan=lifespan)
app.add_middleware(GZipMiddleware, minimum_size=500)
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
app.mount("/uploads", StaticFiles(directory=str(UPLOADS_DIR)), name="uploads")


# Cache static image assets aggressively for snappy mobile & projector loading
@app.middleware("http")
async def add_cache_headers(request, call_next):
    resp = await call_next(request)
    path = request.url.path
    if path.startswith("/static/assets/"):
        resp.headers["Cache-Control"] = "public, max-age=86400"
    elif path.startswith("/static/"):
        resp.headers["Cache-Control"] = "public, max-age=60"
    return resp


# ---------------------------------------------------------------------------
# Request Schemas
# ---------------------------------------------------------------------------


class LoginReq(BaseModel):
    password: str


class SelectPlayerReq(BaseModel):
    player_id: str
    auto_start_timer: bool = False


class RandomPlayerReq(BaseModel):
    role: Optional[str] = None
    marquee_only: bool = False
    include_unsold: bool = False
    auto_start_timer: bool = False


class TimerReq(BaseModel):
    action: str  # start | pause | reset | set
    seconds: Optional[int] = None


class BidReq(BaseModel):
    team_id: str
    increment: Optional[int] = None
    amount: Optional[int] = None


class SellReq(BaseModel):
    team_id: Optional[str] = None
    final_price: Optional[int] = None


class ReauctionReq(BaseModel):
    player_id: str
    send_to_stage: bool = False


class PlayerUpsertReq(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    photo_url: str = ""
    department_year: str = "SSGMCE"
    role: str = "All-Rounder"
    base_price: Any = 20_00_000
    is_marquee: bool = False
    matches: int = 0
    runs: int = 0
    wickets: int = 0
    highlight: str = ""


class TeamUpdateReq(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)
    short_code: str = Field(..., min_length=1, max_length=6)
    captain: str = ""
    owner: str = ""
    primary_color: str = "#ff6b1a"
    secondary_color: str = "#f5b93b"
    logo_url: str = ""
    captain_photo: str = ""
    purse_total: Optional[int] = None


class SettingsUpdateReq(BaseModel):
    title: Optional[str] = None
    season: Optional[str] = None
    venue: Optional[str] = None
    min_squad_size: Optional[int] = None
    max_squad_size: Optional[int] = None
    min_reserve_price: Optional[int] = None
    strict_max_bid: Optional[bool] = None
    default_timer_seconds: Optional[int] = None
    auto_reset_timer_on_bid: Optional[bool] = None
    starting_purse: Optional[int] = None
    quick_increments: Optional[List[int]] = None


class ResetReq(BaseModel):
    mode: str = "auction"  # auction | factory


# ---------------------------------------------------------------------------
# WebSocket & Public API Endpoints
# ---------------------------------------------------------------------------


@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket) -> None:
    await ws_manager.connect(ws)
    try:
        async with STATE_LOCK:
            await ws.send_text(
                json.dumps({"type": "state_update", "state": build_public_state(STATE)}, ensure_ascii=False)
            )
        while True:
            raw = await ws.receive_text()
            if raw == "ping":
                await ws.send_text(json.dumps({"type": "pong", "server_time": time.time()}))
    except WebSocketDisconnect:
        ws_manager.disconnect(ws)
    except Exception:
        ws_manager.disconnect(ws)


@app.get("/api/state")
async def get_state() -> JSONResponse:
    async with STATE_LOCK:
        return JSONResponse(build_public_state(STATE))


@app.get("/api/info")
async def get_info() -> JSONResponse:
    port = int(os.environ.get("PORT", "8000"))
    return JSONResponse(
        {
            "lan_ip": get_lan_ip(),
            "port": port,
            "connected_clients": len(ws_manager.active),
            "title": STATE["meta"].get("title", "Swarajya League SSGMCE"),
        }
    )


# ---------------------------------------------------------------------------
# Admin Auth
# ---------------------------------------------------------------------------


@app.post("/api/admin/login")
async def admin_login(body: LoginReq) -> JSONResponse:
    return JSONResponse({"token": "open", "expires_at": int(time.time()) + TOKEN_TTL_SECONDS})


@app.get("/api/admin/verify")
async def admin_verify() -> JSONResponse:
    return JSONResponse({"ok": True})


# ---------------------------------------------------------------------------
# Auction Stage & Bidding Controls
# ---------------------------------------------------------------------------


def _record_stage_visit(ca: Dict[str, Any], player_id: str) -> None:
    order = ca.setdefault("stage_order", [])
    if not order or order[-1] != player_id:
        if player_id in order:
            order.remove(player_id)
        order.append(player_id)
    if len(order) > 150:
        del order[:-150]


def _set_review_result(state: Dict[str, Any], player: Dict[str, Any]) -> None:
    """Display an already SOLD or UNSOLD player on stage cleanly for review (without altering purse)."""
    ca = state["current_auction"]
    _pause_timer(state)
    ca["player_id"] = player["id"]
    if player.get("status") == "SOLD":
        team = find_team(state, player["team_id"]) if player.get("team_id") else None
        ca["current_bid"] = int(player.get("sold_price") or player["base_price"])
        ca["leading_team_id"] = team["id"] if team else None
        ca["status"] = "SOLD_REVEAL"
        ca["last_result"] = {
            "type": "SOLD",
            "player_id": player["id"],
            "player_name": player["name"],
            "player_role": player["role"],
            "team_id": team["id"] if team else None,
            "team_name": team["name"] if team else "Unknown",
            "team_code": team["short_code"] if team else "",
            "team_captain": team.get("captain", "") if team else "",
            "team_color": team["primary_color"] if team else "#10b981",
            "team_logo": team["logo_url"] if team else "",
            "price": int(player.get("sold_price") or player["base_price"]),
            "review": True,
            "ts": time.time(),
        }
    elif player.get("status") == "UNSOLD":
        ca["current_bid"] = 0
        ca["leading_team_id"] = None
        ca["status"] = "UNSOLD_REVEAL"
        ca["last_result"] = {
            "type": "UNSOLD",
            "player_id": player["id"],
            "player_name": player["name"],
            "player_role": player["role"],
            "base_price": player["base_price"],
            "review": True,
            "ts": time.time(),
        }


def _put_player_on_stage(state: Dict[str, Any], player: Dict[str, Any], auto_start: bool = False) -> None:
    # Return any previously LIVE (unsold/unfinalized) player back to UPCOMING
    prev_id = state["current_auction"].get("player_id")
    if prev_id and prev_id != player["id"]:
        for p in state["players"]:
            if p["id"] == prev_id and p.get("status") == "LIVE":
                p["status"] = "UPCOMING"

    ca = state["current_auction"]
    _record_stage_visit(ca, player["id"])
    player["status"] = "LIVE"
    ca["player_id"] = player["id"]
    ca["current_bid"] = 0
    ca["leading_team_id"] = None
    ca["bid_count"] = 0
    ca["status"] = "LIVE"
    ca["last_result"] = None
    _reset_timer(state, auto_start=auto_start)


@app.post("/api/admin/player/select")
async def select_player(body: SelectPlayerReq, _token: str = Depends(require_admin)) -> JSONResponse:
    async with STATE_LOCK:
        player = find_player(STATE, body.player_id)
        if player["status"] == "SOLD":
            raise HTTPException(status_code=400, detail=f"{player['name']} is already SOLD.")
        push_history(STATE, f"Queued {player['name']}")
        _put_player_on_stage(STATE, player, auto_start=body.auto_start_timer)
        add_log(STATE, "STAGE", f"#{player['lot_no']} {player['name']} ({player['role']}) is now on stage — Base {fmt_rs(player['base_price'])}", {"player_id": player["id"]})
        STATE["meta"]["version"] = STATE["meta"].get("version", 1) + 1
        save_state(STATE)
        event = {"kind": "PLAYER_SELECTED", "player_id": player["id"], "player_name": player["name"]}
        await broadcast_state(event)
        return JSONResponse({"ok": True, "state": build_public_state(STATE)})


@app.post("/api/admin/player/random")
async def random_player(body: RandomPlayerReq, _token: str = Depends(require_admin)) -> JSONResponse:
    async with STATE_LOCK:
        allowed_statuses = {"UPCOMING", "UNSOLD"} if body.include_unsold else {"UPCOMING"}
        candidates = [p for p in STATE["players"] if p.get("status") in allowed_statuses]
        if body.role and body.role != "ALL":
            candidates = [p for p in candidates if p.get("role") == body.role]
        if body.marquee_only:
            marquee_cands = [p for p in candidates if p.get("is_marquee")]
            if marquee_cands:
                candidates = marquee_cands
        if not candidates:
            raise HTTPException(status_code=400, detail="No matching players left in the pool.")
        picked = random.choice(candidates)
        push_history(STATE, f"Random pick: {picked['name']}")
        _put_player_on_stage(STATE, picked, auto_start=body.auto_start_timer)
        add_log(STATE, "STAGE", f"Random Pick: #{picked['lot_no']} {picked['name']} ({picked['role']}) — Base {fmt_rs(picked['base_price'])}", {"player_id": picked["id"]})
        STATE["meta"]["version"] = STATE["meta"].get("version", 1) + 1
        save_state(STATE)
        await broadcast_state({"kind": "PLAYER_SELECTED", "player_id": picked["id"], "player_name": picked["name"], "random": True})
        return JSONResponse({"ok": True, "picked": picked, "state": build_public_state(STATE)})


@app.post("/api/admin/player/prev")
async def prev_player(_token: str = Depends(require_admin)) -> JSONResponse:
    """Jump back to the previous player (by stage history or lot order) to review or re-open."""
    async with STATE_LOCK:
        ca = STATE["current_auction"]
        players = STATE["players"]
        if not players:
            raise HTTPException(status_code=400, detail="Player pool is empty.")
        cur_id = ca.get("player_id")
        target = None

        # Prefer previous player in stage_order (actual auction history!)
        order = ca.get("stage_order", [])
        if cur_id in order:
            idx = order.index(cur_id)
            if idx > 0:
                prev_id = order[idx - 1]
                target = next((p for p in players if p["id"] == prev_id), None)
        elif order:
            target = next((p for p in players if p["id"] == order[-1]), None)

        # Fallback: previous lot_no in sorted player list
        if target is None:
            sorted_p = sorted(players, key=lambda p: int(p.get("lot_no") or 0))
            if cur_id:
                cur_idx = next((i for i, p in enumerate(sorted_p) if p["id"] == cur_id), 0)
                target = sorted_p[(cur_idx - 1) % len(sorted_p)]
            else:
                target = sorted_p[-1]

        # Return any unfinalized LIVE player back to UPCOMING before switching
        if cur_id and cur_id != target["id"]:
            for p in players:
                if p["id"] == cur_id and p.get("status") == "LIVE":
                    p["status"] = "UPCOMING"

        if target["status"] in ("SOLD", "UNSOLD"):
            _set_review_result(STATE, target)
            add_log(STATE, "STAGE", f"Reviewing previous player: #{target['lot_no']} {target['name']} ({target['status']})", {"player_id": target["id"]})
            ev = {"kind": "REVIEW", "player_id": target["id"], "status": target["status"]}
        else:
            _put_player_on_stage(STATE, target, auto_start=False)
            add_log(STATE, "STAGE", f"Moved back to #{target['lot_no']} {target['name']}", {"player_id": target["id"]})
            ev = {"kind": "PLAYER_SELECTED", "player_id": target["id"], "player_name": target["name"]}

        STATE["meta"]["version"] = STATE["meta"].get("version", 1) + 1
        save_state(STATE)
        await broadcast_state(ev)
        return JSONResponse({"ok": True, "player": target, "state": build_public_state(STATE)})


@app.post("/api/admin/player/next")
async def next_player(_token: str = Depends(require_admin)) -> JSONResponse:
    """Advance cleanly to the next UPCOMING player by lot order (great right after SOLD/UNSOLD)."""
    async with STATE_LOCK:
        ca = STATE["current_auction"]
        sorted_p = sorted(STATE["players"], key=lambda p: int(p.get("lot_no") or 0))
        upcoming = [p for p in sorted_p if p.get("status") == "UPCOMING"]
        if not upcoming:
            raise HTTPException(status_code=400, detail="No upcoming players left! You can re-auction unsold players.")

        cur_id = ca.get("player_id")
        cur_lot = 0
        if cur_id:
            cur_p = next((p for p in sorted_p if p["id"] == cur_id), None)
            cur_lot = int(cur_p.get("lot_no") or 0) if cur_p else 0

        after_cur = [p for p in upcoming if int(p.get("lot_no") or 0) > cur_lot]
        target = after_cur[0] if after_cur else upcoming[0]

        push_history(STATE, f"Next lot: #{target['lot_no']} {target['name']}")
        _put_player_on_stage(STATE, target, auto_start=False)
        add_log(STATE, "STAGE", f"Next lot on stage: #{target['lot_no']} {target['name']} ({target['role']}) — Base {fmt_rs(target['base_price'])}", {"player_id": target["id"]})
        STATE["meta"]["version"] = STATE["meta"].get("version", 1) + 1
        save_state(STATE)
        await broadcast_state({"kind": "PLAYER_SELECTED", "player_id": target["id"], "player_name": target["name"]})
        return JSONResponse({"ok": True, "player": target, "state": build_public_state(STATE)})


@app.post("/api/admin/stage/review")
async def review_player(body: SelectPlayerReq, _token: str = Depends(require_admin)) -> JSONResponse:
    """Show any SOLD or UNSOLD player's broadcast card again on /live without changing purses."""
    async with STATE_LOCK:
        player = find_player(STATE, body.player_id)
        if player["status"] in ("SOLD", "UNSOLD"):
            _set_review_result(STATE, player)
            ev = {"kind": "REVIEW", "player_id": player["id"], "status": player["status"]}
        else:
            _put_player_on_stage(STATE, player, auto_start=False)
            ev = {"kind": "PLAYER_SELECTED", "player_id": player["id"], "player_name": player["name"]}
        save_state(STATE)
        await broadcast_state(ev)
        return JSONResponse({"ok": True, "state": build_public_state(STATE)})


@app.post("/api/admin/stage/clear")
async def clear_stage(_token: str = Depends(require_admin)) -> JSONResponse:
    async with STATE_LOCK:
        ca = STATE["current_auction"]
        prev_id = ca.get("player_id")
        if prev_id:
            for p in STATE["players"]:
                if p["id"] == prev_id and p.get("status") == "LIVE":
                    p["status"] = "UPCOMING"
        ca["player_id"] = None
        ca["current_bid"] = 0
        ca["leading_team_id"] = None
        ca["bid_count"] = 0
        ca["status"] = "IDLE"
        ca["last_result"] = None
        _reset_timer(STATE, auto_start=False)
        save_state(STATE)
        await broadcast_state({"kind": "STAGE_CLEARED"})
        return JSONResponse({"ok": True, "state": build_public_state(STATE)})


@app.post("/api/admin/timer")
async def control_timer(body: TimerReq, _token: str = Depends(require_admin)) -> JSONResponse:
    async with STATE_LOCK:
        ca = STATE["current_auction"]
        timer = ca["timer"]
        action = body.action.lower()
        if action == "start":
            if timer.get("remaining", 0) <= 0.1:
                timer["remaining"] = float(timer.get("duration") or STATE["settings"].get("default_timer_seconds", 30))
            timer["running"] = True
            timer["end_time"] = time.time() + float(timer["remaining"])
            if ca.get("player_id") and ca.get("status") == "PAUSED":
                ca["status"] = "LIVE"
        elif action == "pause":
            _pause_timer(STATE)
            if ca.get("player_id") and ca.get("status") == "LIVE":
                ca["status"] = "PAUSED"
        elif action == "reset":
            _reset_timer(STATE, duration=body.seconds, auto_start=False)
        elif action == "set":
            secs = max(5, min(600, int(body.seconds or 30)))
            was_running = bool(timer.get("running"))
            timer["duration"] = secs
            timer["remaining"] = float(secs)
            timer["end_time"] = (time.time() + secs) if was_running else None
        else:
            raise HTTPException(status_code=400, detail=f"Unknown timer action: {action}")
        save_state(STATE)
        await ws_manager.broadcast(
            {
                "type": "timer_update",
                "timer": copy.deepcopy(timer),
                "server_time": time.time(),
                "expired": False,
                "tick": int(timer["remaining"] + 0.999) if timer["remaining"] > 0 else 0,
            }
        )
        await broadcast_state()
        return JSONResponse({"ok": True, "timer": timer})


@app.post("/api/admin/bid")
async def place_bid(body: BidReq, _token: str = Depends(require_admin)) -> JSONResponse:
    async with STATE_LOCK:
        ca = STATE["current_auction"]
        player_id = ca.get("player_id")
        if not player_id or ca.get("status") not in ("LIVE", "PAUSED"):
            raise HTTPException(status_code=400, detail="No player is currently live on the auction stage.")
        player = find_player(STATE, player_id)
        team = find_team(STATE, body.team_id)
        tview = compute_team_view(STATE, team)

        if tview["is_squad_full"]:
            raise HTTPException(status_code=400, detail=f"{team['name']} has already reached the maximum squad size ({STATE['settings']['max_squad_size']}).")

        current_bid = int(ca.get("current_bid") or 0)
        leading_id = ca.get("leading_team_id")

        if leading_id == team["id"] and body.amount is None:
            raise HTTPException(status_code=400, detail=f"{team['name']} is already the highest bidder!")

        if body.amount is not None:
            new_bid = int(body.amount)
            min_required = int(player["base_price"]) if current_bid == 0 else current_bid + 1
            if new_bid < min_required:
                raise HTTPException(
                    status_code=400,
                    detail=f"Bid must be at least {fmt_rs(min_required)}.",
                )
        elif current_bid == 0:
            # First bid opens at base price!
            new_bid = int(player["base_price"])
        else:
            inc = int(body.increment or STATE["settings"]["quick_increments"][0])
            new_bid = current_bid + max(1_00_000, inc)

        # Strict purse check — NEVER allowed to exceed remaining purse
        if new_bid > tview["purse_remaining"]:
            raise HTTPException(
                status_code=400,
                detail=f"{team['name']} only has {fmt_rs(tview['purse_remaining'])} left in purse.",
            )

        # Smart Max Bid check (keeps enough reserve for remaining mandatory squad slots)
        if STATE["settings"].get("strict_max_bid", True) and new_bid > tview["max_allowable_bid"]:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Blocked by Smart Max Bid! {team['name']} max allowable bid is "
                    f"{fmt_rs(tview['max_allowable_bid'])} "
                    f"(must reserve {fmt_rs(tview['reserve_after_buy'])} for remaining mandatory slots)."
                ),
            )

        push_history(STATE, f"Bid {fmt_rs(new_bid)} by {team['short_code']} on {player['name']}")
        ca["current_bid"] = new_bid
        ca["leading_team_id"] = team["id"]
        ca["bid_count"] = int(ca.get("bid_count") or 0) + 1
        ca["status"] = "LIVE"

        if STATE["settings"].get("auto_reset_timer_on_bid", True):
            _reset_timer(STATE, auto_start=True)

        add_log(
            STATE,
            "BID",
            f"{team['name']} bid {fmt_rs(new_bid)} for {player['name']}",
            {"team_id": team["id"], "player_id": player["id"], "amount": new_bid},
        )
        STATE["meta"]["version"] = STATE["meta"].get("version", 1) + 1
        save_state(STATE)
        event = {
            "kind": "BID",
            "team_id": team["id"],
            "team_name": team["name"],
            "team_code": team["short_code"],
            "team_color": team["primary_color"],
            "player_id": player["id"],
            "player_name": player["name"],
            "amount": new_bid,
        }
        await broadcast_state(event)
        return JSONResponse({"ok": True, "state": build_public_state(STATE)})


@app.post("/api/admin/sell")
async def sell_player(body: SellReq, _token: str = Depends(require_admin)) -> JSONResponse:
    async with STATE_LOCK:
        ca = STATE["current_auction"]
        player_id = ca.get("player_id")
        if not player_id:
            raise HTTPException(status_code=400, detail="No player is currently on stage.")
        player = find_player(STATE, player_id)
        if player.get("status") == "SOLD":
            raise HTTPException(status_code=400, detail=f"{player['name']} is already SOLD.")

        team_id = body.team_id or ca.get("leading_team_id")
        if not team_id:
            raise HTTPException(status_code=400, detail="Select a winning team before marking SOLD.")
        team = find_team(STATE, team_id)
        tview = compute_team_view(STATE, team)

        if tview["is_squad_full"]:
            raise HTTPException(status_code=400, detail=f"{team['name']} squad is already full!")

        final_price = int(body.final_price if body.final_price is not None else (ca.get("current_bid") or player["base_price"]))
        if final_price < int(player["base_price"]):
            raise HTTPException(status_code=400, detail=f"Final price cannot be below base price ({fmt_rs(player['base_price'])}).")
        if final_price > tview["purse_remaining"]:
            raise HTTPException(status_code=400, detail=f"{team['name']} has insufficient purse ({fmt_rs(tview['purse_remaining'])} remaining).")
        if STATE["settings"].get("strict_max_bid", True) and final_price > tview["max_allowable_bid"]:
            raise HTTPException(
                status_code=400,
                detail=f"Exceeds {team['name']}'s Smart Max Bid of {fmt_rs(tview['max_allowable_bid'])}.",
            )

        push_history(STATE, f"SOLD {player['name']} to {team['short_code']} ({fmt_rs(final_price)})")
        player["status"] = "SOLD"
        player["team_id"] = team["id"]
        player["sold_price"] = final_price
        player["sold_at"] = time.time()

        _recalc_team_purses(STATE)
        _pause_timer(STATE)
        ca["current_bid"] = final_price
        ca["leading_team_id"] = team["id"]
        ca["status"] = "SOLD_REVEAL"
        ca["last_result"] = {
            "type": "SOLD",
            "player_id": player["id"],
            "player_name": player["name"],
            "player_role": player["role"],
            "team_id": team["id"],
            "team_name": team["name"],
            "team_code": team["short_code"],
            "team_captain": team.get("captain", ""),
            "team_color": team["primary_color"],
            "team_logo": team["logo_url"],
            "price": final_price,
            "ts": time.time(),
        }

        add_log(
            STATE,
            "SOLD",
            f"SOLD! {player['name']} → {team['name']} for {fmt_rs(final_price)}",
            {"team_id": team["id"], "player_id": player["id"], "amount": final_price},
        )
        STATE["meta"]["version"] = STATE["meta"].get("version", 1) + 1
        save_state(STATE)
        event = {"kind": "SOLD", **ca["last_result"]}
        await broadcast_state(event)
        return JSONResponse({"ok": True, "state": build_public_state(STATE)})


@app.post("/api/admin/unsold")
async def mark_unsold(_token: str = Depends(require_admin)) -> JSONResponse:
    async with STATE_LOCK:
        ca = STATE["current_auction"]
        player_id = ca.get("player_id")
        if not player_id:
            raise HTTPException(status_code=400, detail="No player is currently on stage.")
        player = find_player(STATE, player_id)
        if player.get("status") == "SOLD":
            raise HTTPException(status_code=400, detail="Player is already SOLD. Use Undo to reverse first.")

        push_history(STATE, f"UNSOLD {player['name']}")
        player["status"] = "UNSOLD"
        player["team_id"] = None
        player["sold_price"] = None
        player["sold_at"] = None

        _pause_timer(STATE)
        ca["status"] = "UNSOLD_REVEAL"
        ca["last_result"] = {
            "type": "UNSOLD",
            "player_id": player["id"],
            "player_name": player["name"],
            "player_role": player["role"],
            "base_price": player["base_price"],
            "ts": time.time(),
        }
        add_log(STATE, "UNSOLD", f"UNSOLD: {player['name']} (Base {fmt_rs(player['base_price'])})", {"player_id": player["id"]})
        STATE["meta"]["version"] = STATE["meta"].get("version", 1) + 1
        save_state(STATE)
        await broadcast_state({"kind": "UNSOLD", **ca["last_result"]})
        return JSONResponse({"ok": True, "state": build_public_state(STATE)})


@app.post("/api/admin/undo")
async def undo_last_action(_token: str = Depends(require_admin)) -> JSONResponse:
    async with STATE_LOCK:
        hist = STATE.get("history", [])
        if not hist:
            raise HTTPException(status_code=400, detail="Nothing to undo.")
        snap = hist.pop()
        STATE["teams"] = snap["teams"]
        STATE["players"] = snap["players"]
        STATE["current_auction"] = snap["current_auction"]
        _pause_timer(STATE)
        _recalc_team_purses(STATE)
        add_log(STATE, "UNDO", f"Undid action: {snap['label']}")
        STATE["meta"]["version"] = STATE["meta"].get("version", 1) + 1
        save_state(STATE)
        await broadcast_state({"kind": "UNDO", "label": snap["label"]})
        return JSONResponse({"ok": True, "undone": snap["label"], "state": build_public_state(STATE)})


@app.post("/api/admin/player/reauction")
async def reauction_player(body: ReauctionReq, _token: str = Depends(require_admin)) -> JSONResponse:
    async with STATE_LOCK:
        player = find_player(STATE, body.player_id)
        if player.get("status") != "UNSOLD":
            raise HTTPException(status_code=400, detail="Only UNSOLD players can be re-auctioned.")
        push_history(STATE, f"Re-auction {player['name']}")
        player["status"] = "UPCOMING"
        player["team_id"] = None
        player["sold_price"] = None
        player["sold_at"] = None
        if body.send_to_stage:
            _put_player_on_stage(STATE, player, auto_start=False)
        add_log(STATE, "REAUCTION", f"{player['name']} returned to auction pool for re-auction.", {"player_id": player["id"]})
        STATE["meta"]["version"] = STATE["meta"].get("version", 1) + 1
        save_state(STATE)
        await broadcast_state({"kind": "PLAYER_SELECTED" if body.send_to_stage else "REAUCTION", "player_name": player["name"]})
        return JSONResponse({"ok": True, "state": build_public_state(STATE)})


@app.post("/api/admin/player/reauction-all")
async def reauction_all(_token: str = Depends(require_admin)) -> JSONResponse:
    async with STATE_LOCK:
        unsold = [p for p in STATE["players"] if p.get("status") == "UNSOLD"]
        if not unsold:
            raise HTTPException(status_code=400, detail="No UNSOLD players to re-auction.")
        push_history(STATE, f"Re-queued {len(unsold)} unsold players")
        for p in unsold:
            p["status"] = "UPCOMING"
            p["team_id"] = None
            p["sold_price"] = None
            p["sold_at"] = None
        add_log(STATE, "REAUCTION", f"Returned all {len(unsold)} unsold players back to the auction pool.")
        save_state(STATE)
        await broadcast_state({"kind": "REAUCTION", "count": len(unsold)})
        return JSONResponse({"ok": True, "count": len(unsold), "state": build_public_state(STATE)})


# ---------------------------------------------------------------------------
# Player CRUD & CSV/Excel Import
# ---------------------------------------------------------------------------


@app.post("/api/admin/players")
async def create_player(body: PlayerUpsertReq, _token: str = Depends(require_admin)) -> JSONResponse:
    async with STATE_LOCK:
        max_lot = max((int(p.get("lot_no") or 0) for p in STATE["players"]), default=0)
        parts = [x.strip() for x in re.split(r"[-/|]", body.department_year, maxsplit=1)]
        dept = parts[0] if parts and parts[0] else "SSGMCE"
        year = parts[1] if len(parts) > 1 else ""
        player = {
            "id": f"p-{max_lot + 1:03d}-{uuid.uuid4().hex[:6]}",
            "lot_no": max_lot + 1,
            "name": body.name.strip(),
            "photo_url": body.photo_url.strip(),
            "department_year": body.department_year.strip() or "SSGMCE",
            "department": dept,
            "year": year,
            "role": normalize_role(body.role),
            "base_price": parse_indian_price(body.base_price, default_rupees=20_00_000),
            "is_marquee": bool(body.is_marquee),
            "stats": {
                "matches": int(body.matches or 0),
                "runs": int(body.runs or 0),
                "wickets": int(body.wickets or 0),
                "highlight": body.highlight.strip() or "Player Pool Entry",
            },
            "status": "UPCOMING",
            "sold_price": None,
            "team_id": None,
            "sold_at": None,
        }
        STATE["players"].append(player)
        add_log(STATE, "PLAYER", f"Added player #{player['lot_no']} {player['name']} ({player['role']}, Base {fmt_rs(player['base_price'])})")
        save_state(STATE)
        await broadcast_state()
        return JSONResponse({"ok": True, "player": player, "state": build_public_state(STATE)})


@app.put("/api/admin/players/{player_id}")
async def update_player(player_id: str, body: PlayerUpsertReq, _token: str = Depends(require_admin)) -> JSONResponse:
    async with STATE_LOCK:
        player = find_player(STATE, player_id)
        parts = [x.strip() for x in re.split(r"[-/|]", body.department_year, maxsplit=1)]
        player["name"] = body.name.strip()
        player["photo_url"] = body.photo_url.strip()
        player["department_year"] = body.department_year.strip() or "SSGMCE"
        player["department"] = parts[0] if parts and parts[0] else "SSGMCE"
        player["year"] = parts[1] if len(parts) > 1 else ""
        player["role"] = normalize_role(body.role)
        player["base_price"] = parse_indian_price(body.base_price, default_rupees=int(player["base_price"]))
        player["is_marquee"] = bool(body.is_marquee)
        player["stats"] = {
            "matches": int(body.matches or 0),
            "runs": int(body.runs or 0),
            "wickets": int(body.wickets or 0),
            "highlight": body.highlight.strip(),
        }
        add_log(STATE, "PLAYER", f"Updated player {player['name']}.")
        save_state(STATE)
        await broadcast_state()
        return JSONResponse({"ok": True, "player": player, "state": build_public_state(STATE)})


@app.delete("/api/admin/players/{player_id}")
async def delete_player(player_id: str, _token: str = Depends(require_admin)) -> JSONResponse:
    async with STATE_LOCK:
        player = find_player(STATE, player_id)
        push_history(STATE, f"Deleted {player['name']}")
        if STATE["current_auction"].get("player_id") == player_id:
            STATE["current_auction"]["player_id"] = None
            STATE["current_auction"]["status"] = "IDLE"
            STATE["current_auction"]["current_bid"] = 0
            STATE["current_auction"]["leading_team_id"] = None
            _reset_timer(STATE, auto_start=False)
        STATE["players"] = [p for p in STATE["players"] if p["id"] != player_id]
        _recalc_team_purses(STATE)
        add_log(STATE, "PLAYER", f"Removed player {player['name']} from pool.")
        save_state(STATE)
        await broadcast_state()
        return JSONResponse({"ok": True, "state": build_public_state(STATE)})


@app.post("/api/admin/players/import")
async def import_players(
    file: UploadFile = File(...),
    mode: str = Form(default="preview"),  # preview | append | replace_unsold
    _token: str = Depends(require_admin),
) -> JSONResponse:
    data = await file.read()
    if len(data) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File too large (max 5 MB).")
    async with STATE_LOCK:
        start_lot = 1 if mode == "replace_unsold" else (max((int(p.get("lot_no") or 0) for p in STATE["players"]), default=0) + 1)
        try:
            parsed, warnings = parse_players_file(file.filename or "players.csv", data, start_lot_no=start_lot)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=str(exc))

        if mode == "preview":
            return JSONResponse({"ok": True, "count": len(parsed), "warnings": warnings, "preview": parsed})

        push_history(STATE, f"Imported {len(parsed)} players")
        if mode == "replace_unsold":
            sold = [p for p in STATE["players"] if p.get("status") == "SOLD"]
            # Renumber imported after sold
            next_lot = max((int(p.get("lot_no") or 0) for p in sold), default=0) + 1
            for p in parsed:
                p["lot_no"] = next_lot
                next_lot += 1
            STATE["players"] = sold + parsed
            if STATE["current_auction"].get("player_id") not in {p["id"] for p in STATE["players"]}:
                STATE["current_auction"]["player_id"] = None
                STATE["current_auction"]["status"] = "IDLE"
                STATE["current_auction"]["current_bid"] = 0
                STATE["current_auction"]["leading_team_id"] = None
        else:
            STATE["players"].extend(parsed)

        add_log(STATE, "IMPORT", f"Imported {len(parsed)} player(s) from {file.filename} ({mode}).")
        save_state(STATE)
        await broadcast_state({"kind": "IMPORT", "count": len(parsed)})
        return JSONResponse({"ok": True, "imported": len(parsed), "warnings": warnings, "state": build_public_state(STATE)})


# ---------------------------------------------------------------------------
# Team Customization, Image Upload, Settings & Reset
# ---------------------------------------------------------------------------


@app.put("/api/admin/teams/{team_id}")
async def update_team(team_id: str, body: TeamUpdateReq, _token: str = Depends(require_admin)) -> JSONResponse:
    async with STATE_LOCK:
        team = find_team(STATE, team_id)
        team["name"] = body.name.strip()
        team["short_code"] = body.short_code.strip().upper()[:6]
        if body.captain or body.owner:
            team["captain"] = body.captain.strip() or team.get("captain", "")
            team["owner"] = body.owner.strip() or (f"Capt: {team['captain']}" if team["captain"] else "")
        team["primary_color"] = body.primary_color.strip() or "#ff6b1a"
        team["secondary_color"] = body.secondary_color.strip() or "#f5b93b"
        if body.captain_photo.strip():
            team["captain_photo"] = body.captain_photo.strip()
        if body.purse_total is not None and int(body.purse_total) >= 1_00_00_000:
            team["purse_total"] = int(body.purse_total)
            _recalc_team_purses(STATE)
        logo = body.logo_url.strip()
        if not logo:
            logo = team.get("captain_photo") or make_team_crest(team["short_code"], team["primary_color"], team["secondary_color"])
        team["logo_url"] = logo
        add_log(STATE, "TEAM", f"Updated team branding: {team['name']} ({team['short_code']})")
        save_state(STATE)
        await broadcast_state()
        return JSONResponse({"ok": True, "team": compute_team_view(STATE, team), "state": build_public_state(STATE)})


ALLOWED_IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".svg", ".gif"}


@app.post("/api/admin/upload")
async def upload_image(file: UploadFile = File(...), _token: str = Depends(require_admin)) -> JSONResponse:
    ext = Path(file.filename or "img.png").suffix.lower()
    if ext not in ALLOWED_IMAGE_EXTS:
        raise HTTPException(status_code=400, detail=f"Unsupported image type '{ext}'. Allowed: PNG, JPG, WEBP, SVG, GIF.")
    data = await file.read()
    if len(data) > 2_500_000:
        raise HTTPException(status_code=400, detail="Image too large (max 2.5 MB).")
    safe_name = f"{uuid.uuid4().hex}{ext}"
    out_path = UPLOADS_DIR / safe_name
    out_path.write_bytes(data)
    return JSONResponse({"ok": True, "url": f"/uploads/{safe_name}"})


@app.put("/api/admin/settings")
async def update_settings(body: SettingsUpdateReq, _token: str = Depends(require_admin)) -> JSONResponse:
    async with STATE_LOCK:
        s = STATE["settings"]
        m = STATE["meta"]
        if body.title is not None:
            m["title"] = body.title.strip() or "Swarajya League SSGMCE"
        if body.season is not None:
            m["season"] = body.season.strip()
        if body.venue is not None:
            m["venue"] = body.venue.strip()
        if body.min_squad_size is not None:
            s["min_squad_size"] = max(1, min(30, int(body.min_squad_size)))
        if body.max_squad_size is not None:
            s["max_squad_size"] = max(s["min_squad_size"], min(40, int(body.max_squad_size)))
        if body.min_reserve_price is not None:
            s["min_reserve_price"] = max(0, int(body.min_reserve_price))
        if body.strict_max_bid is not None:
            s["strict_max_bid"] = bool(body.strict_max_bid)
        if body.default_timer_seconds is not None:
            s["default_timer_seconds"] = max(5, min(300, int(body.default_timer_seconds)))
        if body.auto_reset_timer_on_bid is not None:
            s["auto_reset_timer_on_bid"] = bool(body.auto_reset_timer_on_bid)
        if body.starting_purse is not None and int(body.starting_purse) >= 1_00_00_000:
            new_purse = int(body.starting_purse)
            s["starting_purse"] = new_purse
            for t in STATE["teams"]:
                t["purse_total"] = new_purse
            _recalc_team_purses(STATE)
        if body.quick_increments is not None and len(body.quick_increments) > 0:
            s["quick_increments"] = [max(1_00_000, int(v)) for v in body.quick_increments[:8]]
        save_state(STATE)
        await broadcast_state()
        return JSONResponse({"ok": True, "state": build_public_state(STATE)})


@app.post("/api/admin/reset")
async def reset_auction(body: ResetReq, _token: str = Depends(require_admin)) -> JSONResponse:
    async with STATE_LOCK:
        if body.mode == "factory":
            fresh = create_initial_state()
            STATE.clear()
            STATE.update(fresh)
        else:
            for t in STATE["teams"]:
                # Preserve each franchise's individual configured starting purse (e.g., Sindhudurg ₹108 Cr)
                total = int(t.get("purse_total") or STATE["settings"].get("starting_purse", DEFAULT_PURSE))
                t["purse_total"] = total
                t["purse_remaining"] = total
            for p in STATE["players"]:
                p["status"] = "UPCOMING"
                p["sold_price"] = None
                p["team_id"] = None
                p["sold_at"] = None
            STATE["current_auction"] = {
                "player_id": None,
                "current_bid": 0,
                "leading_team_id": None,
                "bid_count": 0,
                "status": "IDLE",
                "last_result": None,
                "timer": {
                    "duration": int(STATE["settings"].get("default_timer_seconds", 30)),
                    "remaining": float(STATE["settings"].get("default_timer_seconds", 30)),
                    "running": False,
                    "end_time": None,
                },
            }
            STATE["bid_log"] = []
            STATE["history"] = []
            add_log(STATE, "RESET", "Auction reset — all players back to UPCOMING and all team purses restored.")
        save_state(STATE)
        await broadcast_state({"kind": "RESET", "mode": body.mode})
        return JSONResponse({"ok": True, "state": build_public_state(STATE)})


# ---------------------------------------------------------------------------
# Exports (CSV, PDF, Sample Template)
# ---------------------------------------------------------------------------


@app.get("/api/export/csv")
async def export_csv() -> Response:
    async with STATE_LOCK:
        pub = build_public_state(STATE)
    team_map = {t["id"]: t for t in pub["teams"]}
    buf = io.StringIO()
    writer = csv.writer(buf)

    writer.writerow(["SWARAJYA LEAGUE SSGMCE - AUCTION REPORT"])
    writer.writerow(["Season", pub["meta"].get("season", "")])
    writer.writerow([])
    writer.writerow(["TEAM SUMMARY"])
    writer.writerow(["Team Name", "Short Code", "Owner", "Squad Size", "Total Purse (INR)", "Spent (INR)", "Remaining (INR)", "Remaining Formatted", "Max Allowable Bid (INR)"])
    for t in pub["teams"]:
        writer.writerow([
            t["name"], t["short_code"], t.get("owner", ""), t["squad_count"],
            t["purse_total"], t["purse_spent"], t["purse_remaining"],
            fmt_rs(t["purse_remaining"]).replace("Rs. ", "₹"), t["max_allowable_bid"],
        ])

    writer.writerow([])
    writer.writerow(["FULL PLAYER POOL & RESULTS"])
    writer.writerow(["Lot #", "Name", "Department/Year", "Role", "Status", "Base Price (INR)", "Final Price (INR)", "Buying Team", "Matches", "Runs", "Wickets", "Stats"])
    for p in pub["players"]:
        t = team_map.get(p.get("team_id") or "")
        st = p.get("stats", {})
        writer.writerow([
            p.get("lot_no", ""), p["name"], p.get("department_year", ""), p.get("role", ""),
            p.get("status", ""), p.get("base_price", 0), p.get("sold_price") or "",
            t["name"] if t else "", st.get("matches", 0), st.get("runs", 0),
            st.get("wickets", 0), st.get("highlight", ""),
        ])

    content = ("\ufeff" + buf.getvalue()).encode("utf-8")
    return Response(
        content=content,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="Swarajya_League_SSGMCE_Auction_Report.csv"'},
    )


@app.get("/api/export/pdf")
async def export_pdf() -> Response:
    async with STATE_LOCK:
        pdf_bytes = generate_auction_pdf(STATE)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="Swarajya_League_SSGMCE_Auction_Report.pdf"'},
    )


@app.get("/api/export/players/csv")
async def export_players_only_csv() -> Response:
    """Export a clean CSV containing ONLY the list of all players."""
    async with STATE_LOCK:
        pub = build_public_state(STATE)
    team_map = {t["id"]: t for t in pub["teams"]}
    players = sorted(pub["players"], key=lambda p: int(p.get("lot_no") or 0))
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([
        "Lot #",
        "Player Name",
        "Academic Year",
        "Class / Branch",
        "Department",
        "Role",
        "Status",
        "Base Price (INR)",
        "Base Price",
        "Final Price (INR)",
        "Final Price",
        "Buying Team",
        "Captain",
    ])
    for p in players:
        t = team_map.get(p.get("team_id") or "")
        writer.writerow([
            p.get("lot_no", ""),
            p.get("name", ""),
            p.get("academic_year") or p.get("year") or "",
            p.get("class_branch") or p.get("department_year") or "",
            p.get("department", ""),
            p.get("role", ""),
            p.get("status", ""),
            p.get("base_price", 0),
            fmt_rs(p.get("base_price", 0)).replace("Rs. ", "₹"),
            p.get("sold_price") or "",
            fmt_rs(p["sold_price"]).replace("Rs. ", "₹") if p.get("sold_price") else "",
            t["name"] if t else "",
            t.get("captain", "") if t else "",
        ])
    content = ("\ufeff" + buf.getvalue()).encode("utf-8")
    return Response(
        content=content,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="Swarajya_League_SSGMCE_All_Players.csv"'},
    )


@app.get("/api/export/players/pdf")
async def export_players_only_pdf() -> Response:
    """Export a clean PDF containing ONLY the list of all players."""
    async with STATE_LOCK:
        pdf_bytes = generate_players_pdf(STATE)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="Swarajya_League_SSGMCE_All_Players.pdf"'},
    )


@app.get("/api/export/sample-csv")
async def export_sample_csv() -> FileResponse:
    return FileResponse(
        path=str(BASE_DIR / "sample_players.csv"),
        media_type="text/csv",
        filename="Swarajya_League_Sample_Players.csv",
    )


# ---------------------------------------------------------------------------
# SPA Routes
# ---------------------------------------------------------------------------


@app.get("/", response_class=HTMLResponse)
@app.get("/live", response_class=HTMLResponse)
@app.get("/present", response_class=HTMLResponse)
@app.get("/admin", response_class=HTMLResponse)
@app.get("/teams", response_class=HTMLResponse)
@app.get("/players", response_class=HTMLResponse)
async def spa_index() -> FileResponse:
    return FileResponse(str(STATIC_DIR / "index.html"))


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8000"))
    lan_ip = get_lan_ip()
    print("=" * 64)
    print("  SWARAJYA LEAGUE SSGMCE — LIVE PLAYER AUCTION SERVER")
    print("=" * 64)
    print(f"  Local URL   : http://localhost:{port}")
    print(f"  Network URL : http://{lan_ip}:{port}  (share on same Wi-Fi)")
    print(f"  Live Screen : http://localhost:{port}/live")
    print(f"  Admin Room  : http://localhost:{port}/admin")
    print(f"  Teams View  : http://localhost:{port}/teams")
    print(f"  Player Pool : http://localhost:{port}/players")
    print(f"  Admin Pass  : {ADMIN_PASSWORD}  (override with ADMIN_PASSWORD env)")
    print("=" * 64)
    uvicorn.run(app, host="0.0.0.0", port=port, log_level="info")
