# Swarajya League SSGMCE — Live Player Auction Web App

A real-time, IPL-broadcast-style Sports Player Auction application built with **FastAPI + WebSockets** and a dark-mode sports broadcast UI. Works completely offline on local Wi-Fi with zero external database setup.

## Quick Start

```powershell
cd C:\Users\ASUS\.gemini\antigravity\scratch\swarajya-league-auction
python server.py
```

(Or double-click **`start.bat`** on Windows.)

### Default Admin Password
- **`swarajya2026`**
- Override via environment variable before launching:
  ```powershell
  $env:ADMIN_PASSWORD="YourStrongPassword"
  python server.py
  ```

## Views & URLs

| Route | View | Description |
| --- | --- | --- |
| `/` | Hub | Live status overview, quick links, and shareable Wi-Fi URL for mobile devices |
| `/live` | Projector Display | Full-screen broadcast stage, player card, leading bid/team glow, SVG countdown timer, bottom 5-team purse ticker, confetti & `SOLD!` stamp overlay (press `F` for fullscreen) |
| `/admin` | Master Control Room | Password-protected dashboard: random/manual player picker, timer controls, quick bid increments (`+₹10L` to `+₹5Cr`), custom bids, `SOLD` / `UNSOLD`, `Undo Last Action`, player CRUD, CSV/Excel import, 5-team branding customization, rules & sound toggles |
| `/teams` | Team Dashboards | All 5 teams showing Remaining vs Spent progress bar, role-wise squads, min/max slot tracker, and **Smart Max Bid Calculator** |
| `/players` | Player Pool & Stats | Searchable, filterable, sortable table with status, prices, buying team, re-auction for Unsold players, and CSV/PDF exports |

## Key Features

- **5 Teams × ₹110 Crore** starting purse (customizable names, short codes, owners, logos via URL or file upload, and theme colors).
- **Exact Integer Rupee Math** with Indian Cr/L display (`₹12.50 Cr`, `₹80 L`, `₹110 Cr`).
- **Automatic Purse Deduction & Smart Max Bid Guard**: Prevents exceeding remaining purse or spending reserve needed for mandatory remaining squad slots.
- **Real-Time WebSocket Sync**: `/live`, `/teams`, `/players`, and `/admin` stay synchronized instantaneously without refreshing.
- **Server-Authoritative Timer**: Start, pause, reset, or override duration (`15s`/`20s`/`30s`/`45s`/`60s` or custom).
- **Undo Last Action**: Stack of up to 50 reversible actions with automatic purse refund.
- **CSV & Excel (`.xlsx`) Import**: Drag-and-drop with live preview before importing; sample template included (`sample_players.csv`).
- **One-Click Exports**: Download formatted **PDF** report (`/api/export/pdf`) and **CSV** spreadsheet (`/api/export/csv`).
- **Built-in Web Audio SFX**: Synthesized gavel slam (`SOLD`), bid chime, urgent timer ticks, and unsold buzz — with per-device toggles.

## Data Persistence
All live auction data is saved atomically to `data/auction_state.json`. Uploaded images are stored in `data/uploads/`.

## Deploy on Render (via GitHub)

This repository includes `requirements.txt`, `render.yaml`, and `.python-version` for one-click Render deployment.

1. Push this folder to a GitHub repository (public or private).
2. Log in to [Render](https://render.com) → **New +** → **Blueprint** (or **Web Service**).
3. Connect your GitHub repository.
   - If using **Blueprint**, Render automatically reads `render.yaml`.
   - If using **Web Service**, set:
     - **Runtime:** Python 3
     - **Build Command:** `pip install -r requirements.txt`
     - **Start Command:** `uvicorn server:app --host 0.0.0.0 --port $PORT`
     - **Environment Variable:** `ADMIN_PASSWORD` = your strong password
4. Click **Deploy** — once live, Render gives you a public `https://...onrender.com` URL with automatic `wss://` WebSocket sync!

> **Note:** On Render's Free plan, idle services spin down after 15 minutes and local disk files (`data/auction_state.json`) reset on restarts/redeploys. For a live event, open `/live` a couple minutes early to wake the server, export PDF/CSV backups periodically, or attach a Render Persistent Disk with `DATA_DIR=/var/data`.

