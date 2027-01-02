import { esc, formatINR, formatTime, getPlayerAvatar, parsePriceInput, roleClass, statusClass } from "../format.js";

const ui = {
  tab: "live", // live | teams | players | settings
  queueTab: "UPCOMING", // UPCOMING | UNSOLD | SOLD
  queueSearch: "",
  selectedIncrement: 50_00_000, // default +₹50 L
  verified: false,
  checking: false,
  importPreview: null,
  importFile: null,
  randomRole: "ALL",
};

function openPlayerModal(store, helpers, player = null, allowSendLive = false) {
  const { toast, openModal, closeModal } = helpers;
  const isEdit = Boolean(player);
  openModal(
    isEdit ? `Edit Player — ${player.name}` : "Add New Player",
    `
      <form id="player-form">
        <div class="form-grid-2" style="margin-bottom:12px">
          <div class="field">
            <label>Player Name *</label>
            <input class="input" id="pf-name" value="${esc(player?.name || "")}" placeholder="e.g. Rohan Deshmukh" autofocus required />
          </div>
          <div class="field">
            <label>Department / Year</label>
            <input class="input" id="pf-dept" value="${esc(player?.department_year || "CSE - TE")}" placeholder="e.g. EXTC U1 - TE" />
          </div>
        </div>
        <div class="form-grid-2" style="margin-bottom:10px">
          <div class="field">
            <label>Role / Category</label>
            <select class="select" id="pf-role">
              ${["Batsman", "Bowler", "All-Rounder", "Wicketkeeper"].map((r) => `<option value="${r}" ${player?.role === r ? "selected" : ""}>${r}</option>`).join("")}
            </select>
          </div>
          <div class="field">
            <label>Base Price (e.g. "20 L", "50 L", "1 Cr")</label>
            <input class="input tabular" id="pf-base" value="${esc(player ? formatINR(player.base_price) : "20 L")}" required />
          </div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px">
          ${["₹20 L", "₹50 L", "₹1 Cr", "₹2 Cr"].map((p) => `<button type="button" class="inc-chip js-pf-base" data-val="${p}">${p}</button>`).join("")}
        </div>
        <div class="field" style="margin-bottom:12px">
          <label>Photo URL (optional — or upload image)</label>
          <div style="display:flex;gap:8px">
            <input class="input" id="pf-photo" value="${esc(player?.photo_url || "")}" placeholder="https://... or /uploads/..." />
            <label class="btn btn-sm btn-ghost" style="cursor:pointer;white-space:nowrap">
              Upload <input type="file" id="pf-photo-file" accept="image/*" hidden />
            </label>
          </div>
        </div>
        <div class="form-grid-2" style="margin-bottom:12px">
          <div class="field">
            <label>Matches</label>
            <input class="input" id="pf-matches" type="number" min="0" value="${player?.stats?.matches ?? 0}" />
          </div>
          <div class="field">
            <label>Runs</label>
            <input class="input" id="pf-runs" type="number" min="0" value="${player?.stats?.runs ?? 0}" />
          </div>
        </div>
        <div class="form-grid-2" style="margin-bottom:12px">
          <div class="field">
            <label>Wickets</label>
            <input class="input" id="pf-wickets" type="number" min="0" value="${player?.stats?.wickets ?? 0}" />
          </div>
          <div class="field">
            <label>Highlight / Specialty</label>
            <input class="input" id="pf-highlight" value="${esc(player?.stats?.highlight || "")}" placeholder="e.g. Fast Bowler | CSE" />
          </div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:16px;margin-bottom:16px">
          <label style="display:flex;align-items:center;gap:8px;font-size:0.88rem;color:var(--gold-soft);cursor:pointer">
            <input type="checkbox" id="pf-marquee" ${player?.is_marquee ? "checked" : ""} /> ★ Marquee Player
          </label>
          ${!isEdit && allowSendLive ? `
            <label style="display:flex;align-items:center;gap:8px;font-size:0.88rem;color:var(--electric);cursor:pointer">
              <input type="checkbox" id="pf-send-live" /> ⚡ Send straight to live stage
            </label>
          ` : ""}
        </div>
        <div style="display:flex;justify-content:flex-end;gap:10px">
          <button type="button" class="btn btn-ghost" id="pf-cancel">Cancel</button>
          <button type="submit" class="btn btn-emerald btn-lg">${isEdit ? "Save Changes" : "+ Add Player"}</button>
        </div>
      </form>
    `
  );

  document.querySelectorAll(".js-pf-base").forEach((b) => {
    b.addEventListener("click", () => {
      document.querySelector("#pf-base").value = b.dataset.val;
    });
  });

  document.querySelector("#pf-cancel")?.addEventListener("click", closeModal);
  document.querySelector("#pf-photo-file")?.addEventListener("change", async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const fd = new FormData();
    fd.append("file", f);
    try {
      const res = await store.api("/api/admin/upload", { method: "POST", body: fd });
      document.querySelector("#pf-photo").value = res.url;
      toast("Photo uploaded!", "success");
    } catch (err) {
      toast(err.message, "error");
    }
  });

  document.querySelector("#player-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
      name: document.querySelector("#pf-name").value,
      department_year: document.querySelector("#pf-dept").value,
      role: document.querySelector("#pf-role").value,
      base_price: document.querySelector("#pf-base").value,
      photo_url: document.querySelector("#pf-photo").value,
      matches: Number(document.querySelector("#pf-matches").value || 0),
      runs: Number(document.querySelector("#pf-runs").value || 0),
      wickets: Number(document.querySelector("#pf-wickets").value || 0),
      highlight: document.querySelector("#pf-highlight").value,
      is_marquee: document.querySelector("#pf-marquee").checked,
    };
    const sendLive = Boolean(document.querySelector("#pf-send-live")?.checked);
    try {
      if (isEdit) {
        await store.api(`/api/admin/players/${player.id}`, { method: "PUT", body: payload });
        toast(`Updated ${payload.name}.`, "success");
      } else {
        const res = await store.api("/api/admin/players", { method: "POST", body: payload });
        if (sendLive && res.player?.id) {
          await store.api("/api/admin/player/select", { method: "POST", body: { player_id: res.player.id } });
          toast(`Added ${payload.name} & sent LIVE to stage!`, "success");
        } else {
          toast(`Added ${payload.name} to player pool!`, "success");
        }
      }
      closeModal();
    } catch (err) {
      toast(err.message, "error");
    }
  });
}

export async function renderAdminView(container, store, helpers) {
  const { toast } = helpers;

  const s = store.state;
  if (!s) {
    container.innerHTML = `<div class="page-wrap"><div class="card" style="padding:36px;text-align:center">Syncing with auction server…</div></div>`;
    return;
  }

  const increments = s.settings?.quick_increments || [10_00_000, 25_00_000, 50_00_000, 1_00_00_000, 2_00_00_000, 5_00_00_000];
  if (!increments.includes(ui.selectedIncrement)) {
    ui.selectedIncrement = increments[0];
  }

  container.innerHTML = `
    <div class="page-wrap">
      <div class="page-header">
        <div>
          <div class="page-eyebrow">Master Controller &bull; Open Access</div>
          <h1 class="page-title">Auctioneer Control Room</h1>
        </div>
        <div class="header-actions">
          <button class="btn btn-sm btn-emerald" id="adm-quick-add-btn">+ Add Player</button>
          <button class="btn btn-sm ${s.undo?.count ? "btn-primary" : "btn-ghost"}" id="adm-undo-btn" ${s.undo?.count ? "" : "disabled"} title="${esc(s.undo?.label || "No reversible action")}">
            ↩ Undo${s.undo?.label ? `: ${esc(s.undo.label.slice(0, 26))}${s.undo.label.length > 26 ? "…" : ""}` : ""}
          </button>
          <a href="/live" target="_blank" class="btn btn-sm btn-electric">📺 Projector Window</a>
          <a href="/api/export/csv" class="btn btn-sm btn-ghost">📊 CSV</a>
          <a href="/api/export/pdf" class="btn btn-sm btn-ghost">📄 PDF</a>
        </div>
      </div>

      <div class="admin-tabs">
        <button class="tab-btn ${ui.tab === "live" ? "active" : ""}" data-tab="live">⚡ Live Auction</button>
        <button class="tab-btn ${ui.tab === "players" ? "active" : ""}" data-tab="players">👥 Manage Players &amp; Import</button>
        <button class="tab-btn ${ui.tab === "teams" ? "active" : ""}" data-tab="teams">🛡️ Customize 5 Teams</button>
        <button class="tab-btn ${ui.tab === "settings" ? "active" : ""}" data-tab="settings">⚙️ Rules &amp; Audio</button>
      </div>

      <div id="admin-tab-body"></div>
    </div>
  `;

  container.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      ui.tab = btn.dataset.tab;
      renderAdminView(container, store, helpers);
    });
  });

  container.querySelector("#adm-quick-add-btn")?.addEventListener("click", () => {
    openPlayerModal(store, helpers, null, true);
  });

  container.querySelector("#adm-undo-btn")?.addEventListener("click", async () => {
    try {
      const res = await store.api("/api/admin/undo", { method: "POST" });
      toast(`Undid: ${res.undone}`, "info");
    } catch (err) {
      toast(err.message, "error");
    }
  });

  const body = container.querySelector("#admin-tab-body");
  if (ui.tab === "live") renderLiveTab(body, store, helpers, increments);
  else if (ui.tab === "players") renderPlayersTab(body, store, helpers);
  else if (ui.tab === "teams") renderTeamsTab(body, store, helpers);
  else renderSettingsTab(body, store, helpers);
}

function renderLogin(container, store, helpers) {
  const { toast } = helpers;
  container.innerHTML = `
    <div class="login-screen">
      <form class="login-card" id="admin-login-form">
        <div style="margin-bottom:16px">
          <span class="logo-plate" style="padding:8px 18px;border-radius:14px">
            <img src="/static/assets/swarajya-logo.png" alt="Swarajya Tennis Cricket League" style="height:50px" />
          </span>
        </div>
        <h2 style="margin:0;font-family:var(--font-display);font-size:2.2rem;letter-spacing:.04em;text-transform:uppercase">Admin Control Room</h2>
        <p style="color:var(--text-soft);font-size:0.9rem;margin:8px 0 22px">
          Enter the Auctioneer Master Password to manage bidding, teams, players, and live stage sync.
        </p>
        <div class="field" style="text-align:left;margin-bottom:14px">
          <label for="admin-pass">Master Password</label>
          <input class="input" id="admin-pass" type="password" placeholder="Enter admin password" autofocus required />
        </div>
        <button class="btn btn-primary btn-lg" type="submit" style="width:100%">Unlock Control Room</button>
        <div style="margin-top:16px;padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.04);border:1px solid var(--border);font-size:0.78rem;color:var(--text-muted)">
          Default local password: <code style="color:var(--gold-soft);font-family:var(--font-mono)">swarajya2026</code><br />
          Set <code style="color:var(--electric);font-family:var(--font-mono)">ADMIN_PASSWORD</code> env variable to customize.
        </div>
      </form>
    </div>
  `;

  container.querySelector("#admin-login-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const pass = container.querySelector("#admin-pass").value;
    try {
      const res = await store.api("/api/admin/login", { method: "POST", body: { password: pass } });
      store.setToken(res.token);
      ui.verified = true;
      toast("Control Room unlocked! Ready to run the auction.", "success");
      renderAdminView(container, store, helpers);
    } catch (err) {
      toast(err.message, "error");
    }
  });
}

/* ==========================================================================
   TAB 1: LIVE AUCTION CONSOLE
   ========================================================================== */
function renderLiveTab(body, store, helpers, increments) {
  const { toast, openModal, closeModal } = helpers;
  const s = store.state;
  const ca = s.current_auction || {};
  const settings = s.settings || {};
  const activePlayer = ca.player_id ? store.getPlayerById(ca.player_id) : null;
  const leadTeam = ca.leading_team_id ? store.getTeamById(ca.leading_team_id) : null;
  const isBiddingOpen = Boolean(activePlayer && (ca.status === "LIVE" || ca.status === "PAUSED"));
  const rem = Math.ceil(store.getLiveTimerRemaining());

  const nextBidFor = () => (ca.current_bid > 0 ? ca.current_bid + ui.selectedIncrement : (activePlayer?.base_price || 0));

  const queuePlayers = (s.players || []).filter((p) => {
    if (ui.queueTab === "UPCOMING" && p.status !== "UPCOMING" && p.status !== "LIVE") return false;
    if (ui.queueTab === "UNSOLD" && p.status !== "UNSOLD") return false;
    if (ui.queueTab === "SOLD" && p.status !== "SOLD") return false;
    if (ui.queueSearch.trim()) {
      const q = ui.queueSearch.trim().toLowerCase();
      return `${p.name} ${p.role} ${p.department_year}`.toLowerCase().includes(q);
    }
    return true;
  });

  body.innerHTML = `
    <div class="admin-grid">
      <!-- Left: Stage & Bidding Panel -->
      <div>
        <div class="card stage-ctrl-card">
          ${activePlayer ? `
            <div class="stage-active-row">
              <img class="stage-active-photo" src="${esc(getPlayerAvatar(activePlayer))}" alt="" onerror="this.src='${esc(getPlayerAvatar({ ...activePlayer, photo_url: '' }))}'" />
              <div style="min-width:180px;flex:1">
                <div style="display:flex;gap:6px;align-items:center;margin-bottom:5px;flex-wrap:wrap">
                  <span class="badge ${statusClass(ca.status === "SOLD_REVEAL" ? "SOLD" : ca.status === "UNSOLD_REVEAL" ? "UNSOLD" : "LIVE")}">
                    ${ca.status === "SOLD_REVEAL" ? "SOLD" : ca.status === "UNSOLD_REVEAL" ? "UNSOLD" : ca.status}
                  </span>
                  <span class="badge ${roleClass(activePlayer.role)}">${esc(activePlayer.role)}</span>
                  <span style="font-family:var(--font-mono);font-size:0.75rem;color:var(--text-muted)">LOT #${esc(activePlayer.lot_no)}</span>
                </div>
                <h2 style="margin:0;font-family:var(--font-display);font-size:2.1rem;line-height:1;text-transform:uppercase">${esc(activePlayer.name)}</h2>
                <div style="font-size:0.84rem;color:var(--text-soft);margin-top:4px">${esc(activePlayer.department_year)} &bull; Base: <strong class="tabular">${formatINR(activePlayer.base_price)}</strong></div>
              </div>
              <div class="stage-bid-readout">
                <div style="font-size:0.68rem;font-weight:800;letter-spacing:.14em;color:var(--text-muted);text-transform:uppercase">
                  ${ca.current_bid > 0 ? "Highest Bid" : "Base Price"}
                </div>
                <div class="val tabular">${formatINR(ca.current_bid > 0 ? ca.current_bid : activePlayer.base_price)}</div>
                <div style="font-size:0.78rem;color:${leadTeam ? esc(leadTeam.primary_color) : "var(--text-muted)"};font-weight:700">
                  ${leadTeam ? `Leading: ${esc(leadTeam.name)}` : "No bids yet"}
                </div>
              </div>
            </div>

            <!-- Quick Increment Chips -->
            <div style="font-size:0.72rem;font-weight:800;letter-spacing:.12em;color:var(--text-muted);text-transform:uppercase;margin-bottom:7px">
              Quick Bid Increment (${ca.current_bid > 0 ? `Next bid: ${formatINR(nextBidFor())}` : `First bid opens at Base ${formatINR(activePlayer.base_price)}`})
            </div>
            <div class="inc-grid">
              ${increments.map((inc) => `
                <button class="inc-chip ${ui.selectedIncrement === inc ? "active" : ""}" data-inc="${inc}">+${formatINR(inc, { compact: true })}</button>
              `).join("")}
            </div>

            <!-- 5 Team Bid Buttons -->
            <div class="team-bid-grid">
              ${(s.teams || []).map((t) => {
                const candidate = nextBidFor();
                const isLead = leadTeam?.id === t.id;
                const exceedsPurse = candidate > t.purse_remaining;
                const exceedsMax = settings.strict_max_bid && candidate > t.max_allowable_bid;
                const disabled = !isBiddingOpen || t.is_squad_full || isLead || exceedsPurse || exceedsMax;
                let reason = "";
                if (t.is_squad_full) reason = "Squad Full";
                else if (isLead) reason = "Leading ✓";
                else if (exceedsPurse) reason = "Low Purse";
                else if (exceedsMax) reason = `Max ${formatINR(t.max_allowable_bid, { compact: true })}`;
                return `
                  <button class="team-bid-btn ${isLead ? "leading" : ""}" style="--tc:${esc(t.primary_color)}" data-bid-team="${esc(t.id)}" ${disabled ? "disabled" : ""}>
                    <div class="tb-head">
                      <img src="${esc(t.logo_url)}" alt="" />
                      <span class="tb-code">${esc(t.short_code)}</span>
                      <span style="margin-left:auto;font-size:0.7rem;color:var(--text-muted)">${t.squad_count}/${settings.max_squad_size}</span>
                    </div>
                    <div class="tb-purse tabular">Purse: ${formatINR(t.purse_remaining, { compact: true })}</div>
                    <div class="tb-meta tabular">Max Bid: ${formatINR(t.max_allowable_bid, { compact: true })}</div>
                    <div class="tb-next tabular">${reason || `Bid ${formatINR(candidate, { compact: true })}`}</div>
                  </button>
                `;
              }).join("")}
            </div>

            <!-- Custom Bid Input + SOLD / UNSOLD / Clear -->
            <div class="action-bar-row" style="margin-bottom:12px">
              <select class="select" id="custom-bid-team" style="width:auto;min-width:165px" ${!isBiddingOpen ? "disabled" : ""}>
                ${(s.teams || []).map((t) => `<option value="${esc(t.id)}" ${leadTeam?.id === t.id ? "selected" : ""}>${esc(t.name)}</option>`).join("")}
              </select>
              <input class="input" id="custom-bid-amt" type="text" placeholder="Custom e.g. 8.5 Cr or 75 L" style="width:190px" ${!isBiddingOpen ? "disabled" : ""} />
              <button class="btn btn-electric btn-sm" id="btn-custom-bid" ${!isBiddingOpen ? "disabled" : ""}>Place Custom Bid</button>
            </div>

            <div class="action-bar-row">
              <button class="btn btn-emerald btn-lg" id="btn-mark-sold" ${!isBiddingOpen ? "disabled" : ""}>
                🔨 MARK SOLD${leadTeam ? ` → ${esc(leadTeam.short_code)} (${formatINR(ca.current_bid || activePlayer.base_price, { compact: true })})` : ""}
              </button>
              <button class="btn btn-danger btn-lg" id="btn-mark-unsold" ${!isBiddingOpen ? "disabled" : ""}>
                ✕ UNSOLD
              </button>
              <button class="btn btn-ghost" id="btn-prev-player" title="Go back to previous player (←)">⬅ Previous</button>
              <button class="btn btn-primary" id="btn-next-player" title="Advance to next upcoming lot (→)">Next Lot ➡</button>
              <button class="btn btn-ghost btn-sm" id="btn-clear-stage">Clear</button>
            </div>
            <div style="margin-top:8px;font-size:0.74rem;color:var(--text-muted)">
              Shortcuts: <code>←</code> Prev &bull; <code>→</code> Next Lot &bull; <code>R</code> Random &bull; <code>Space</code> Timer &bull; <code>U</code> Undo
            </div>

            <!-- Timer Controls -->
            <div class="timer-ctrl-box">
              <span class="timer-ctrl-readout tabular" id="adm-timer-readout">${rem}s</span>
              <button class="btn btn-sm btn-emerald" id="t-start">▶ Start</button>
              <button class="btn btn-sm btn-ghost" id="t-pause">⏸ Pause</button>
              <button class="btn btn-sm btn-ghost" id="t-reset">↺ Reset</button>
              <span style="width:1px;height:22px;background:var(--border);margin:0 4px"></span>
              ${[15, 20, 30, 45, 60].map((sec) => `<button class="btn btn-sm btn-ghost js-t-set" data-sec="${sec}">${sec}s</button>`).join("")}
              <input class="input" id="t-custom-sec" type="number" min="5" max="600" placeholder="sec" style="width:70px;padding:6px 8px" />
              <button class="btn btn-sm btn-ghost" id="t-custom-btn">Set</button>
            </div>
          ` : `
            <div style="text-align:center;padding:34px 18px">
              <div style="font-size:2.6rem;margin-bottom:8px">🏏</div>
              <h3 style="margin:0;font-family:var(--font-display);font-size:2rem;text-transform:uppercase;letter-spacing:.04em">Stage is Ready</h3>
              <p style="color:var(--text-soft);margin:8px 0 20px">Pick a random player or select any player from the queue on the right to start live bidding.</p>
              <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap">
                <button class="btn btn-ghost btn-lg" id="btn-empty-prev">⬅ Previous Player</button>
                <button class="btn btn-primary btn-lg" id="btn-empty-next">Next Lot ➡</button>
                <button class="btn btn-electric btn-lg" id="btn-empty-random">🎲 Pick Random</button>
              </div>
            </div>
          `}
        </div>

        <!-- Live Bid Log -->
        <div class="card" style="padding:18px">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">
            <h3 style="margin:0;font-family:var(--font-display);font-size:1.35rem;text-transform:uppercase;letter-spacing:.04em">Live Bid Log</h3>
            <span style="font-size:0.75rem;color:var(--text-muted)">${(s.bid_log || []).length} events</span>
          </div>
          <div class="log-list">
            ${(s.bid_log || []).length
              ? s.bid_log.slice(0, 40).map((l) => `
                <div class="log-entry ${esc(l.type)}">
                  <span class="log-time">${formatTime(l.ts)}</span>
                  <span><strong>${esc(l.type)}</strong> — ${esc(l.message)}</span>
                </div>
              `).join("")
              : `<div style="color:var(--text-muted);font-size:0.85rem;padding:12px">No auction events yet.</div>`}
          </div>
        </div>
      </div>

      <!-- Right: Player Queue & Random Picker -->
      <div class="card" style="padding:18px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px">
          <h3 style="margin:0;font-family:var(--font-display);font-size:1.4rem;text-transform:uppercase;letter-spacing:.04em">Player Queue</h3>
          <div style="display:flex;align-items:center;gap:8px">
            <button class="btn btn-sm btn-emerald" id="btn-queue-add-player">+ Add</button>
            <span style="font-size:0.76rem;color:var(--text-muted)">${s.summary?.upcoming_count || 0} left</span>
          </div>
        </div>

        <div style="display:flex;gap:8px;margin-bottom:10px;flex-wrap:wrap">
          <select class="select" id="rnd-role" style="flex:1;min-width:110px">
            <option value="ALL" ${ui.randomRole === "ALL" ? "selected" : ""}>Any Role</option>
            <option value="Batsman" ${ui.randomRole === "Batsman" ? "selected" : ""}>Batsman</option>
            <option value="Bowler" ${ui.randomRole === "Bowler" ? "selected" : ""}>Bowler</option>
            <option value="All-Rounder" ${ui.randomRole === "All-Rounder" ? "selected" : ""}>All-Rounder</option>
            <option value="Wicketkeeper" ${ui.randomRole === "Wicketkeeper" ? "selected" : ""}>Wicketkeeper</option>
          </select>
          <button class="btn btn-primary btn-sm" id="btn-random-pick">🎲 Random Next</button>
        </div>

        <div style="display:flex;gap:5px;margin-bottom:10px">
          <button class="btn btn-sm ${ui.queueTab === "UPCOMING" ? "btn-electric" : "btn-ghost"}" style="flex:1" data-qtab="UPCOMING">Upcoming (${s.summary?.upcoming_count || 0})</button>
          <button class="btn btn-sm ${ui.queueTab === "UNSOLD" ? "btn-electric" : "btn-ghost"}" style="flex:1" data-qtab="UNSOLD">Unsold (${s.summary?.unsold_count || 0})</button>
          <button class="btn btn-sm ${ui.queueTab === "SOLD" ? "btn-electric" : "btn-ghost"}" style="flex:1" data-qtab="SOLD">Sold (${s.summary?.sold_count || 0})</button>
        </div>

        <input class="input" id="queue-search" type="search" placeholder="Filter queue…" value="${esc(ui.queueSearch)}" style="margin-bottom:10px" />

        ${ui.queueTab === "UNSOLD" && (s.summary?.unsold_count || 0) > 0 ? `
          <button class="btn btn-sm btn-ghost" id="btn-q-reauction-all" style="width:100%;margin-bottom:10px">↺ Move All Unsold Back to Upcoming</button>
        ` : ""}

        <div class="queue-list">
          ${queuePlayers.length
            ? queuePlayers.map((p) => {
                const isLive = ca.player_id === p.id;
                const team = p.team_id ? store.getTeamById(p.team_id) : null;
                return `
                  <div class="queue-item ${isLive ? "live" : ""}">
                    <img src="${esc(getPlayerAvatar(p))}" loading="lazy" class="player-thumb" style="width:36px;height:36px" alt="" onerror="this.src='${esc(getPlayerAvatar({ ...p, photo_url: '' }))}'" />
                    <div class="queue-info">
                      <div class="qn">#${p.lot_no} ${esc(p.name)} ${p.is_marquee ? "★" : ""}</div>
                      <div class="qm">${esc(p.role)} &bull; ${esc(p.department_year)} &bull; Base ${formatINR(p.base_price, { compact: true })}</div>
                    </div>
                    ${p.status === "SOLD"
                      ? `<div style="display:flex;gap:5px;align-items:center">
                          <span class="badge badge-sold" style="font-size:0.65rem">${esc(team?.short_code || "")} ${formatINR(p.sold_price, { compact: true })}</span>
                          <button class="btn btn-sm btn-ghost js-review-live" data-id="${esc(p.id)}" title="Show on /live screen">👁</button>
                        </div>`
                      : p.status === "UNSOLD"
                        ? `<div style="display:flex;gap:5px">
                            <button class="btn btn-sm btn-ghost js-review-live" data-id="${esc(p.id)}" title="Review on /live">👁</button>
                            <button class="btn btn-sm btn-primary js-reauction-live" data-id="${esc(p.id)}">Re-auction</button>
                          </div>`
                        : `<button class="btn btn-sm ${isLive ? "btn-ghost" : "btn-primary"} js-select-live" data-id="${esc(p.id)}">${isLive ? "On Stage" : "Queue"}</button>`}
                  </div>
                `;
              }).join("")
            : `<div style="text-align:center;color:var(--text-muted);padding:26px 8px;font-size:0.86rem">No players in this list.</div>`}
        </div>
      </div>
    </div>
  `;

  // Bind live controls
  body.querySelectorAll(".inc-chip").forEach((b) => {
    b.addEventListener("click", () => {
      ui.selectedIncrement = Number(b.dataset.inc);
      renderLiveTab(body, store, helpers, increments);
    });
  });

  body.querySelectorAll("[data-bid-team]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        await store.api("/api/admin/bid", {
          method: "POST",
          body: { team_id: btn.dataset.bidTeam, increment: ui.selectedIncrement },
        });
      } catch (err) {
        toast(err.message, "error");
      }
    });
  });

  body.querySelector("#btn-custom-bid")?.addEventListener("click", async () => {
    const teamId = body.querySelector("#custom-bid-team").value;
    const raw = body.querySelector("#custom-bid-amt").value;
    const amt = parsePriceInput(raw);
    if (!amt) return toast("Enter a valid amount like '8.5 Cr' or '75 L'.", "error");
    try {
      await store.api("/api/admin/bid", { method: "POST", body: { team_id: teamId, amount: amt } });
      toast(`Custom bid placed: ${formatINR(amt)}`, "success");
    } catch (err) {
      toast(err.message, "error");
    }
  });

  body.querySelector("#btn-mark-sold")?.addEventListener("click", () => {
    if (!activePlayer) return;
    const basePrice = Number(activePlayer.base_price || 20_00_000);
    const initialPrice = leadTeam && ca.current_bid > 0 ? ca.current_bid : basePrice;
    const selectedTeamId = leadTeam?.id || s.teams?.[0]?.id;
    const title = leadTeam && ca.current_bid > 0 ? `Confirm Sale — ${activePlayer.name}` : `Mark SOLD — ${activePlayer.name}`;
    const addSteps = [10_00_000, 20_00_000, 50_00_000, 1_00_00_000, 2_00_00_000, 5_00_00_000];
    const presets = [50_00_000, 1_00_00_000, 2_00_00_000, 5_00_00_000, 10_00_00_000, 15_00_00_000].filter((v) => v >= basePrice);

    openModal(
      title,
      `
        <form id="sell-confirm-form">
          <div class="field" style="margin-bottom:12px">
            <label>Select Winning Team</label>
            <select class="select" id="sell-team-id">
              ${(s.teams || []).map((t) => `
                <option value="${esc(t.id)}" ${selectedTeamId === t.id ? "selected" : ""}>
                  ${esc(t.name)} (Left: ${formatINR(t.purse_remaining, { compact: true })} | Max: ${formatINR(t.max_allowable_bid, { compact: true })})
                </option>
              `).join("")}
            </select>
          </div>

          <div class="field" style="margin-bottom:10px">
            <label>Final Price (type e.g. "2.5 Cr", "80 L", or tap quick buttons below)</label>
            <input class="input tabular" id="sell-price-input" value="${formatINR(initialPrice)}" style="font-family:var(--font-mono);font-size:1.15rem;font-weight:700;color:var(--gold-soft)" required />
          </div>

          <div style="margin-bottom:10px">
            <div style="font-size:0.68rem;font-weight:800;letter-spacing:.12em;color:var(--text-muted);text-transform:uppercase;margin-bottom:6px">Quick Add</div>
            <div style="display:flex;flex-wrap:wrap;gap:6px">
              <button type="button" class="inc-chip active" id="sell-set-base" title="Reset to player's base price">Base (${formatINR(basePrice, { compact: true })})</button>
              ${addSteps.map((st) => `<button type="button" class="inc-chip js-sell-add" data-add="${st}">+${formatINR(st, { compact: true })}</button>`).join("")}
            </div>
          </div>

          ${presets.length ? `
            <div style="margin-bottom:12px">
              <div style="font-size:0.68rem;font-weight:800;letter-spacing:.12em;color:var(--text-muted);text-transform:uppercase;margin-bottom:6px">Jump To Price</div>
              <div style="display:flex;flex-wrap:wrap;gap:6px">
                ${presets.map((pr) => `<button type="button" class="btn btn-sm btn-ghost js-sell-set" data-set="${pr}">${formatINR(pr, { compact: true })}</button>`).join("")}
              </div>
            </div>
          ` : ""}

          <div id="sell-live-preview" style="padding:10px 13px;border-radius:11px;background:rgba(5,10,24,0.72);border:1px solid var(--border);font-size:0.84rem;margin-bottom:16px"></div>

          <div style="display:flex;justify-content:flex-end;gap:10px">
            <button type="button" class="btn btn-ghost" id="sell-cancel">Cancel</button>
            <button type="submit" class="btn btn-emerald btn-lg" id="sell-submit-btn">🔨 Confirm SOLD!</button>
          </div>
        </form>
      `
    );

    const priceInput = document.querySelector("#sell-price-input");
    const teamSel = document.querySelector("#sell-team-id");
    const previewEl = document.querySelector("#sell-live-preview");
    const submitBtn = document.querySelector("#sell-submit-btn");

    const updatePreview = () => {
      const team = store.getTeamById(teamSel.value);
      const val = parsePriceInput(priceInput.value);
      if (!team || !previewEl) return;
      const after = team.purse_remaining - val;
      const strict = s.settings?.strict_max_bid !== false;
      let msg = "";
      let ok = true;
      if (val < basePrice) {
        msg = `⚠️ Below base price (${formatINR(basePrice)}).`;
        ok = false;
      } else if (team.is_squad_full) {
        msg = `⚠️ ${esc(team.name)} squad is already FULL.`;
        ok = false;
      } else if (val > team.purse_remaining) {
        msg = `⚠️ Insufficient purse! ${esc(team.name)} only has ${formatINR(team.purse_remaining)} left.`;
        ok = false;
      } else if (strict && val > team.max_allowable_bid) {
        msg = `⚠️ Exceeds Smart Max Bid (${formatINR(team.max_allowable_bid)}) for ${esc(team.name)}.`;
        ok = false;
      } else {
        msg = `✓ <strong>${esc(team.name)}</strong> purse after sale: <strong class="tabular" style="color:var(--emerald)">${formatINR(after)}</strong> &bull; Squad: ${team.squad_count + 1}/${s.settings?.max_squad_size || 18}`;
      }
      previewEl.innerHTML = msg;
      previewEl.style.borderColor = ok ? "rgba(16,185,129,0.45)" : "rgba(239,68,68,0.55)";
      previewEl.style.color = ok ? "var(--text-soft)" : "#fca5a5";
      if (submitBtn) submitBtn.disabled = !ok;
    };

    document.querySelector("#sell-set-base")?.addEventListener("click", () => {
      priceInput.value = formatINR(basePrice);
      updatePreview();
    });
    document.querySelectorAll(".js-sell-add").forEach((btn) => {
      btn.addEventListener("click", () => {
        const cur = parsePriceInput(priceInput.value) || basePrice;
        priceInput.value = formatINR(cur + Number(btn.dataset.add));
        updatePreview();
      });
    });
    document.querySelectorAll(".js-sell-set").forEach((btn) => {
      btn.addEventListener("click", () => {
        priceInput.value = formatINR(Number(btn.dataset.set));
        updatePreview();
      });
    });
    priceInput?.addEventListener("input", updatePreview);
    teamSel?.addEventListener("change", updatePreview);
    updatePreview();

    document.querySelector("#sell-cancel")?.addEventListener("click", closeModal);
    document.querySelector("#sell-confirm-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const teamId = teamSel.value;
      const price = parsePriceInput(priceInput.value);
      try {
        await store.api("/api/admin/sell", { method: "POST", body: { team_id: teamId, final_price: price } });
        closeModal();
      } catch (err) {
        toast(err.message, "error");
      }
    });
  });

  body.querySelector("#btn-mark-unsold")?.addEventListener("click", async () => {
    try {
      await store.api("/api/admin/unsold", { method: "POST" });
      toast("Player marked UNSOLD.", "info");
    } catch (err) {
      toast(err.message, "error");
    }
  });

  body.querySelector("#btn-clear-stage")?.addEventListener("click", async () => {
    try {
      await store.api("/api/admin/stage/clear", { method: "POST" });
    } catch (err) {
      toast(err.message, "error");
    }
  });

  const goPrev = async () => {
    try {
      const res = await store.api("/api/admin/player/prev", { method: "POST" });
      toast(`Previous: #${res.player.lot_no} ${res.player.name} (${res.player.status})`, "info");
    } catch (err) {
      toast(err.message, "error");
    }
  };
  const goNext = async () => {
    try {
      const res = await store.api("/api/admin/player/next", { method: "POST" });
      toast(`Next lot: #${res.player.lot_no} ${res.player.name}`, "success");
    } catch (err) {
      toast(err.message, "error");
    }
  };
  body.querySelector("#btn-prev-player")?.addEventListener("click", goPrev);
  body.querySelector("#btn-empty-prev")?.addEventListener("click", goPrev);
  body.querySelector("#btn-next-player")?.addEventListener("click", goNext);
  body.querySelector("#btn-empty-next")?.addEventListener("click", goNext);

  body.querySelectorAll(".js-review-live").forEach((b) => {
    b.addEventListener("click", async () => {
      try {
        await store.api("/api/admin/stage/review", { method: "POST", body: { player_id: b.dataset.id } });
        toast("Showing player card on /live projector.", "info");
      } catch (err) {
        toast(err.message, "error");
      }
    });
  });

  // Timer buttons
  const sendTimer = async (action, seconds) => {
    try {
      await store.api("/api/admin/timer", { method: "POST", body: { action, seconds } });
    } catch (err) {
      toast(err.message, "error");
    }
  };
  body.querySelector("#t-start")?.addEventListener("click", () => sendTimer("start"));
  body.querySelector("#t-pause")?.addEventListener("click", () => sendTimer("pause"));
  body.querySelector("#t-reset")?.addEventListener("click", () => sendTimer("reset"));
  body.querySelectorAll(".js-t-set").forEach((b) => b.addEventListener("click", () => sendTimer("set", Number(b.dataset.sec))));
  body.querySelector("#t-custom-btn")?.addEventListener("click", () => {
    const sec = Number(body.querySelector("#t-custom-sec").value);
    if (sec >= 5 && sec <= 600) sendTimer("set", sec);
    else toast("Enter seconds between 5 and 600.", "error");
  });

  // Random pick
  const pickRandom = async () => {
    try {
      const res = await store.api("/api/admin/player/random", {
        method: "POST",
        body: { role: ui.randomRole },
      });
      toast(`Picked: ${res.picked.name} (${res.picked.role})`, "success");
    } catch (err) {
      toast(err.message, "error");
    }
  };
  body.querySelector("#btn-queue-add-player")?.addEventListener("click", () => openPlayerModal(store, helpers, null, true));
  body.querySelector("#btn-random-pick")?.addEventListener("click", pickRandom);
  body.querySelector("#btn-empty-random")?.addEventListener("click", pickRandom);
  body.querySelector("#rnd-role")?.addEventListener("change", (e) => {
    ui.randomRole = e.target.value;
  });

  body.querySelectorAll("[data-qtab]").forEach((b) => {
    b.addEventListener("click", () => {
      ui.queueTab = b.dataset.qtab;
      renderLiveTab(body, store, helpers, increments);
    });
  });

  body.querySelector("#queue-search")?.addEventListener("input", (e) => {
    ui.queueSearch = e.target.value;
    const pos = e.target.selectionStart;
    renderLiveTab(body, store, helpers, increments);
    const ni = body.querySelector("#queue-search");
    if (ni) {
      ni.focus();
      ni.setSelectionRange(pos, pos);
    }
  });

  body.querySelectorAll(".js-select-live").forEach((b) => {
    b.addEventListener("click", async () => {
      try {
        await store.api("/api/admin/player/select", { method: "POST", body: { player_id: b.dataset.id } });
      } catch (err) {
        toast(err.message, "error");
      }
    });
  });

  body.querySelectorAll(".js-reauction-live").forEach((b) => {
    b.addEventListener("click", async () => {
      try {
        await store.api("/api/admin/player/reauction", { method: "POST", body: { player_id: b.dataset.id, send_to_stage: true } });
        toast("Unsold player sent straight back to stage!", "success");
      } catch (err) {
        toast(err.message, "error");
      }
    });
  });

  body.querySelector("#btn-q-reauction-all")?.addEventListener("click", async () => {
    try {
      const res = await store.api("/api/admin/player/reauction-all", { method: "POST" });
      toast(`Moved ${res.count} unsold player(s) back to Upcoming.`, "success");
      ui.queueTab = "UPCOMING";
    } catch (err) {
      toast(err.message, "error");
    }
  });
}

/* ==========================================================================
   TAB 2: MANAGE PLAYERS & CSV / EXCEL IMPORT
   ========================================================================== */
function renderPlayersTab(body, store, helpers) {
  const { toast, openModal, closeModal } = helpers;
  const players = store.state?.players || [];

  body.innerHTML = `
    <div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;align-items:center;margin-bottom:16px">
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <button class="btn btn-primary" id="btn-add-player">+ Add Player</button>
        <button class="btn btn-electric" id="btn-import-open">📥 Import CSV / Excel (.xlsx)</button>
        <a href="/api/export/players/csv" class="btn btn-ghost">📊 Export Players CSV</a>
        <a href="/api/export/players/pdf" class="btn btn-ghost">📄 Export Players PDF</a>
        <a href="/api/export/sample-csv" class="btn btn-ghost">⬇ Sample CSV</a>
      </div>
      <span style="color:var(--text-muted);font-size:0.86rem">${players.length} total players in pool</span>
    </div>

    <div class="card table-scroll">
      <table class="data-table">
        <thead>
          <tr>
            <th>Lot</th>
            <th>Player</th>
            <th>Dept / Year</th>
            <th>Role</th>
            <th>Base Price</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          ${players.map((p) => `
            <tr>
              <td class="tabular" style="font-family:var(--font-mono)">#${p.lot_no}</td>
              <td>
                <div class="player-cell">
                  <img class="player-thumb" loading="lazy" src="${esc(getPlayerAvatar(p))}" alt="" onerror="this.src='${esc(getPlayerAvatar({ ...p, photo_url: '' }))}'" />
                  <div>
                    <div style="font-weight:700">${esc(p.name)} ${p.is_marquee ? `<span class="badge badge-marquee" style="padding:1px 5px;font-size:0.62rem">★</span>` : ""}</div>
                    <div style="font-size:0.74rem;color:var(--text-muted)">${esc(p.stats?.highlight || "")}</div>
                  </div>
                </div>
              </td>
              <td>${esc(p.department_year)}</td>
              <td><span class="badge ${roleClass(p.role)}">${esc(p.role)}</span></td>
              <td class="tabular" style="font-family:var(--font-mono)">${formatINR(p.base_price)}</td>
              <td><span class="badge ${statusClass(p.status)}">${esc(p.status)}</span></td>
              <td>
                <div style="display:flex;gap:6px">
                  <button class="btn btn-sm btn-ghost js-edit-player" data-id="${esc(p.id)}">Edit</button>
                  <button class="btn btn-sm btn-danger js-del-player" data-id="${esc(p.id)}">Delete</button>
                </div>
              </td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;

  body.querySelector("#btn-add-player")?.addEventListener("click", () => openPlayerModal(store, helpers, null, true));
  body.querySelectorAll(".js-edit-player").forEach((b) => {
    b.addEventListener("click", () => openPlayerModal(store, helpers, store.getPlayerById(b.dataset.id), false));
  });
  body.querySelectorAll(".js-del-player").forEach((b) => {
    b.addEventListener("click", async () => {
      const p = store.getPlayerById(b.dataset.id);
      if (!p || !confirm(`Delete "${p.name}"?${p.status === "SOLD" ? " Their sale amount will be refunded to the team automatically." : ""}`)) return;
      try {
        await store.api(`/api/admin/players/${p.id}`, { method: "DELETE" });
        toast(`Deleted ${p.name}.`, "info");
      } catch (err) {
        toast(err.message, "error");
      }
    });
  });

  // CSV / Excel Import Modal
  body.querySelector("#btn-import-open")?.addEventListener("click", () => {
    let selectedFile = null;
    openModal(
      "Import Players (CSV / Excel .xlsx)",
      `
        <div>
          <p style="margin-top:0;color:var(--text-soft);font-size:0.88rem">
            Upload a <strong>.csv</strong> or <strong>.xlsx</strong> file with columns:
            <code>Name</code>, <code>Photo URL</code>, <code>Department/Year</code>, <code>Role</code>, <code>Base Price</code>
            (plus optional <code>Matches</code>, <code>Runs</code>, <code>Wickets</code>, <code>Stats</code>, <code>Marquee</code>).
            Prices support formats like <code>1.5 Cr</code>, <code>50 L</code>, or <code>5000000</code>.
          </p>
          <div class="dropzone" id="imp-drop">
            <div style="font-size:2rem;margin-bottom:6px">📂</div>
            <div style="font-weight:700">Click to select CSV or Excel (.xlsx) file</div>
            <div style="font-size:0.8rem;color:var(--text-muted);margin-top:4px">or drag and drop here</div>
            <input type="file" id="imp-file" accept=".csv,.xlsx,.tsv" hidden />
          </div>
          <div id="imp-preview-area" style="margin-top:16px"></div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:18px;flex-wrap:wrap">
            <a href="/api/export/sample-csv" class="btn btn-sm btn-ghost">⬇ Download Sample CSV</a>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button class="btn btn-ghost" id="imp-cancel">Close</button>
              <button class="btn btn-electric" id="imp-replace" disabled>Replace Unsold Pool</button>
              <button class="btn btn-primary" id="imp-append" disabled>Append to Pool</button>
            </div>
          </div>
        </div>
      `,
      true
    );

    const drop = document.querySelector("#imp-drop");
    const fileInput = document.querySelector("#imp-file");
    const prevArea = document.querySelector("#imp-preview-area");
    const appendBtn = document.querySelector("#imp-append");
    const replaceBtn = document.querySelector("#imp-replace");

    const runPreview = async (file) => {
      selectedFile = file;
      prevArea.innerHTML = `<div style="color:var(--text-soft)">Parsing ${esc(file.name)}…</div>`;
      const fd = new FormData();
      fd.append("file", file);
      fd.append("mode", "preview");
      try {
        const res = await store.api("/api/admin/players/import", { method: "POST", body: fd });
        appendBtn.disabled = res.count === 0;
        replaceBtn.disabled = res.count === 0;
        prevArea.innerHTML = `
          <div style="margin-bottom:8px;font-weight:700;color:var(--emerald)">✓ Ready to import ${res.count} player(s) from ${esc(file.name)}</div>
          ${res.warnings?.length ? `<div style="font-size:0.78rem;color:#fcd34d;margin-bottom:8px">${res.warnings.map(esc).join("<br/>")}</div>` : ""}
          <div class="table-scroll" style="max-height:240px;border:1px solid var(--border)">
            <table class="data-table" style="min-width:560px">
              <thead><tr><th>Name</th><th>Dept/Year</th><th>Role</th><th>Base Price</th><th>Stats</th></tr></thead>
              <tbody>
                ${res.preview.slice(0, 15).map((p) => `
                  <tr>
                    <td><strong>${esc(p.name)}</strong></td>
                    <td>${esc(p.department_year)}</td>
                    <td><span class="badge ${roleClass(p.role)}">${esc(p.role)}</span></td>
                    <td class="tabular">${formatINR(p.base_price)}</td>
                    <td style="font-size:0.78rem;color:var(--text-soft)">${esc(p.stats?.highlight || "")}</td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
          ${res.count > 15 ? `<div style="font-size:0.76rem;color:var(--text-muted);margin-top:6px">Showing first 15 of ${res.count} rows.</div>` : ""}
        `;
      } catch (err) {
        appendBtn.disabled = true;
        replaceBtn.disabled = true;
        prevArea.innerHTML = `<div style="color:#fda4af;font-weight:600">✕ ${esc(err.message)}</div>`;
      }
    };

    const doImport = async (mode) => {
      if (!selectedFile) return;
      const fd = new FormData();
      fd.append("file", selectedFile);
      fd.append("mode", mode);
      try {
        const res = await store.api("/api/admin/players/import", { method: "POST", body: fd });
        toast(`Imported ${res.imported} players successfully!`, "success");
        closeModal();
      } catch (err) {
        toast(err.message, "error");
      }
    };

    drop.addEventListener("click", () => fileInput.click());
    drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("dragover"); });
    drop.addEventListener("dragleave", () => drop.classList.remove("dragover"));
    drop.addEventListener("drop", (e) => {
      e.preventDefault();
      drop.classList.remove("dragover");
      if (e.dataTransfer.files?.[0]) runPreview(e.dataTransfer.files[0]);
    });
    fileInput.addEventListener("change", (e) => {
      if (e.target.files?.[0]) runPreview(e.target.files[0]);
    });
    appendBtn.addEventListener("click", () => doImport("append"));
    replaceBtn.addEventListener("click", () => {
      if (confirm("Replace all unsold/upcoming players with the imported file? Already SOLD players will be preserved.")) {
        doImport("replace_unsold");
      }
    });
    document.querySelector("#imp-cancel")?.addEventListener("click", closeModal);
  });
}

/* ==========================================================================
   TAB 3: CUSTOMIZE 5 TEAMS (Names, Logos, Theme Colors)
   ========================================================================== */
function renderTeamsTab(body, store, helpers) {
  const { toast } = helpers;
  const teams = store.state?.teams || [];

  body.innerHTML = `
    <p style="color:var(--text-soft);margin-top:0;margin-bottom:16px">
      Customize each of the 5 franchises — name, short code, owner, theme colors, and logo (URL or upload PNG/JPG/SVG). Leave Logo URL blank to auto-generate a matching SVG crest!
    </p>
    <div class="team-edit-grid">
      ${teams.map((t) => `
        <form class="card js-team-form" data-id="${esc(t.id)}" style="padding:18px;border-top:4px solid ${esc(t.primary_color)}">
          <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px">
            <img src="${esc(t.logo_url)}" id="tprev-${esc(t.id)}" style="width:52px;height:52px;object-fit:contain;border-radius:12px;background:rgba(4,8,20,0.6);padding:4px;border:1px solid var(--border)" alt="" />
            <div>
              <div style="font-family:var(--font-display);font-size:1.45rem;font-weight:800;text-transform:uppercase">${esc(t.name)}</div>
              <div class="tabular" style="font-size:0.78rem;color:var(--gold-soft)">Remaining: ${formatINR(t.purse_remaining)} / ${formatINR(t.purse_total)}</div>
            </div>
          </div>
          <div class="form-grid-2" style="margin-bottom:10px">
            <div class="field">
              <label>Team Name</label>
              <input class="input" name="name" value="${esc(t.name)}" required />
            </div>
            <div class="field">
              <label>Short Code</label>
              <input class="input" name="short_code" maxlength="6" value="${esc(t.short_code)}" required />
            </div>
          </div>
          <div class="form-grid-2" style="margin-bottom:10px">
            <div class="field">
              <label>Captain Name</label>
              <input class="input" name="captain" value="${esc(t.captain || "")}" />
            </div>
            <div class="field">
              <label>Owner / Tagline</label>
              <input class="input" name="owner" value="${esc(t.owner || "")}" />
            </div>
          </div>
          <div class="field" style="margin-bottom:10px">
            <label>Total Starting Purse (Cr)</label>
            <input class="input tabular" name="purse_total_cr" type="number" step="0.5" min="1" value="${(Number(t.purse_total || 110_00_00_000) / 1_00_00_000)}" />
          </div>
          <div class="form-grid-2" style="margin-bottom:10px">
            <div class="field">
              <label>Primary Color</label>
              <input class="input" name="primary_color" type="color" value="${esc(t.primary_color)}" style="height:40px;padding:3px" />
            </div>
            <div class="field">
              <label>Secondary Color</label>
              <input class="input" name="secondary_color" type="color" value="${esc(t.secondary_color)}" style="height:40px;padding:3px" />
            </div>
          </div>
          <div class="field" style="margin-bottom:14px">
            <label>Logo URL (blank = auto crest)</label>
            <div style="display:flex;gap:8px">
              <input class="input" name="logo_url" value="${t.logo_url?.startsWith("data:") ? "" : esc(t.logo_url || "")}" placeholder="Auto crest or https://..." />
              <label class="btn btn-sm btn-ghost" style="cursor:pointer;white-space:nowrap">
                Upload <input type="file" class="js-logo-upload" data-id="${esc(t.id)}" accept="image/*" hidden />
              </label>
            </div>
          </div>
          <button type="submit" class="btn btn-primary btn-sm" style="width:100%">Save ${esc(t.short_code)} Branding</button>
        </form>
      `).join("")}
    </div>
  `;

  body.querySelectorAll(".js-logo-upload").forEach((inp) => {
    inp.addEventListener("change", async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const fd = new FormData();
      fd.append("file", f);
      try {
        const res = await store.api("/api/admin/upload", { method: "POST", body: fd });
        const form = inp.closest("form");
        form.querySelector("[name=logo_url]").value = res.url;
        const prev = body.querySelector(`#tprev-${inp.dataset.id}`);
        if (prev) prev.src = res.url;
        toast("Logo uploaded! Click Save to apply.", "success");
      } catch (err) {
        toast(err.message, "error");
      }
    });
  });

  body.querySelectorAll(".js-team-form").forEach((form) => {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const id = form.dataset.id;
      const purseCr = Number(form.querySelector("[name=purse_total_cr]").value);
      const payload = {
        name: form.querySelector("[name=name]").value,
        short_code: form.querySelector("[name=short_code]").value,
        captain: form.querySelector("[name=captain]").value,
        owner: form.querySelector("[name=owner]").value,
        primary_color: form.querySelector("[name=primary_color]").value,
        secondary_color: form.querySelector("[name=secondary_color]").value,
        logo_url: form.querySelector("[name=logo_url]").value,
        purse_total: purseCr > 0 ? Math.round(purseCr * 1_00_00_000) : null,
      };
      try {
        await store.api(`/api/admin/teams/${id}`, { method: "PUT", body: payload });
        toast(`Saved branding for ${payload.name}!`, "success");
      } catch (err) {
        toast(err.message, "error");
      }
    });
  });
}

/* ==========================================================================
   TAB 4: AUCTION RULES, SOUND TOGGLES, EXPORTS & RESET
   ========================================================================== */
function renderSettingsTab(body, store, helpers) {
  const { toast, audio, syncSoundUI } = helpers;
  const s = store.state;
  const st = s.settings || {};
  const meta = s.meta || {};

  body.innerHTML = `
    <div class="admin-grid">
      <form class="card" id="settings-form" style="padding:22px">
        <h3 style="margin-top:0;font-family:var(--font-display);font-size:1.6rem;text-transform:uppercase">League &amp; Auction Rules</h3>
        <div class="form-grid-2" style="margin-bottom:12px">
          <div class="field"><label>League Title</label><input class="input" name="title" value="${esc(meta.title || "")}" /></div>
          <div class="field"><label>Season</label><input class="input" name="season" value="${esc(meta.season || "")}" /></div>
        </div>
        <div class="field" style="margin-bottom:12px"><label>Venue</label><input class="input" name="venue" value="${esc(meta.venue || "")}" /></div>
        <div class="form-grid-2" style="margin-bottom:12px">
          <div class="field"><label>Min Squad Size</label><input class="input" name="min_squad_size" type="number" min="1" max="25" value="${st.min_squad_size || 6}" /></div>
          <div class="field"><label>Max Squad Size</label><input class="input" name="max_squad_size" type="number" min="1" max="35" value="${st.max_squad_size || 15}" /></div>
        </div>
        <div class="form-grid-2" style="margin-bottom:12px">
          <div class="field"><label>Starting Purse per Team (Cr)</label><input class="input" name="starting_purse_cr" type="number" step="1" min="1" value="${Math.round((st.starting_purse || 110_00_00_000) / 1_00_00_000)}" /></div>
          <div class="field"><label>Reserve per Mandatory Slot (L)</label><input class="input" name="reserve_lakh" type="number" step="5" min="0" value="${Math.round((st.min_reserve_price || 20_00_000) / 1_00_000)}" /></div>
        </div>
        <div class="field" style="margin-bottom:12px"><label>Default Countdown Timer (Seconds)</label><input class="input" name="default_timer_seconds" type="number" min="5" max="300" value="${st.default_timer_seconds || 30}" /></div>
        <label style="display:flex;align-items:center;gap:9px;margin-bottom:10px;cursor:pointer">
          <input type="checkbox" name="strict_max_bid" ${st.strict_max_bid ? "checked" : ""} />
          <span>Enforce Smart Max Bid Guard (prevent teams from spending mandatory slot reserve)</span>
        </label>
        <label style="display:flex;align-items:center;gap:9px;margin-bottom:18px;cursor:pointer">
          <input type="checkbox" name="auto_reset_timer_on_bid" ${st.auto_reset_timer_on_bid ? "checked" : ""} />
          <span>Auto-reset &amp; restart countdown timer whenever a new bid is placed</span>
        </label>
        <button type="submit" class="btn btn-primary">Save Settings</button>
      </form>

      <div style="display:flex;flex-direction:column;gap:16px">
        <div class="card" style="padding:20px">
          <h3 style="margin-top:0;font-family:var(--font-display);font-size:1.45rem;text-transform:uppercase">Sound Effects (This Device)</h3>
          <label style="display:flex;align-items:center;gap:9px;margin-bottom:10px;cursor:pointer">
            <input type="checkbox" id="sfx-master" ${audio.prefs.enabled ? "checked" : ""} /> Master Sound Effects Enabled
          </label>
          <label style="display:flex;align-items:center;gap:9px;margin-bottom:10px;cursor:pointer">
            <input type="checkbox" id="sfx-gavel" ${audio.prefs.gavel ? "checked" : ""} /> Gavel Slam ("SOLD" / "UNSOLD")
          </label>
          <label style="display:flex;align-items:center;gap:9px;margin-bottom:10px;cursor:pointer">
            <input type="checkbox" id="sfx-bid" ${audio.prefs.bid ? "checked" : ""} /> Bid Increment Chime
          </label>
          <label style="display:flex;align-items:center;gap:9px;margin-bottom:14px;cursor:pointer">
            <input type="checkbox" id="sfx-tick" ${audio.prefs.tick ? "checked" : ""} /> Countdown Timer Ticks
          </label>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-sm btn-ghost" id="test-bid">Test Bid</button>
            <button type="button" class="btn btn-sm btn-emerald" id="test-sold">Test Gavel (SOLD)</button>
            <button type="button" class="btn btn-sm btn-ghost" id="test-tick">Test Tick</button>
          </div>
        </div>

        <div class="card" style="padding:20px">
          <h3 style="margin-top:0;font-family:var(--font-display);font-size:1.45rem;text-transform:uppercase">Exports &amp; Reset</h3>
          <div style="font-size:0.74rem;font-weight:700;letter-spacing:.1em;color:var(--text-muted);text-transform:uppercase;margin-bottom:6px">Full Auction Report (Teams + Squads)</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
            <a href="/api/export/pdf" class="btn btn-primary btn-sm">📄 Full Report PDF</a>
            <a href="/api/export/csv" class="btn btn-electric btn-sm">📊 Full Report CSV</a>
          </div>
          <div style="font-size:0.74rem;font-weight:700;letter-spacing:.1em;color:var(--text-muted);text-transform:uppercase;margin-bottom:6px">All Players List Only</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:18px">
            <a href="/api/export/players/pdf" class="btn btn-ghost btn-sm">📄 All Players PDF</a>
            <a href="/api/export/players/csv" class="btn btn-ghost btn-sm">📊 All Players CSV</a>
          </div>
          <div style="border-top:1px solid var(--border);padding-top:14px;display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn btn-danger btn-sm" id="btn-reset-auction">Reset Auction Sales</button>
            <button class="btn btn-ghost btn-sm" id="btn-reset-factory">Factory Reset Demo Data</button>
          </div>
          <p style="font-size:0.78rem;color:var(--text-muted);margin-bottom:0;margin-top:8px">
            "Reset Auction Sales" keeps your customized 5 teams &amp; imported players, restoring all purses to starting amount.
          </p>
        </div>
      </div>
    </div>
  `;

  body.querySelector("#settings-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const payload = {
      title: f.title.value,
      season: f.season.value,
      venue: f.venue.value,
      min_squad_size: Number(f.min_squad_size.value),
      max_squad_size: Number(f.max_squad_size.value),
      starting_purse: Math.round(Number(f.starting_purse_cr.value) * 1_00_00_000),
      min_reserve_price: Math.round(Number(f.reserve_lakh.value) * 1_00_000),
      default_timer_seconds: Number(f.default_timer_seconds.value),
      strict_max_bid: f.strict_max_bid.checked,
      auto_reset_timer_on_bid: f.auto_reset_timer_on_bid.checked,
    };
    try {
      await store.api("/api/admin/settings", { method: "PUT", body: payload });
      toast("Auction settings saved!", "success");
    } catch (err) {
      toast(err.message, "error");
    }
  });

  // Sound toggles
  body.querySelector("#sfx-master")?.addEventListener("change", (e) => {
    audio.setPref("enabled", e.target.checked);
    syncSoundUI();
  });
  body.querySelector("#sfx-gavel")?.addEventListener("change", (e) => audio.setPref("gavel", e.target.checked));
  body.querySelector("#sfx-bid")?.addEventListener("change", (e) => audio.setPref("bid", e.target.checked));
  body.querySelector("#sfx-tick")?.addEventListener("change", (e) => audio.setPref("tick", e.target.checked));
  body.querySelector("#test-bid")?.addEventListener("click", () => audio.playBid());
  body.querySelector("#test-sold")?.addEventListener("click", () => audio.playSold());
  body.querySelector("#test-tick")?.addEventListener("click", () => audio.playTick(true));

  body.querySelector("#btn-reset-auction")?.addEventListener("click", async () => {
    if (!confirm("Reset ALL sales, bids, and logs? Your custom teams and player pool will be kept.")) return;
    try {
      await store.api("/api/admin/reset", { method: "POST", body: { mode: "auction" } });
      toast("Auction reset! All team purses restored.", "info");
    } catch (err) {
      toast(err.message, "error");
    }
  });

  body.querySelector("#btn-reset-factory")?.addEventListener("click", async () => {
    if (!confirm("FACTORY RESET restores the 5 default Swarajya League teams and 30 seed players. Continue?")) return;
    try {
      await store.api("/api/admin/reset", { method: "POST", body: { mode: "factory" } });
      toast("Factory reset complete.", "info");
    } catch (err) {
      toast(err.message, "error");
    }
  });
}

export function updateAdminTimerDOM(container, store) {
  const el = container.querySelector("#adm-timer-readout");
  if (!el || !store.state) return;
  el.textContent = `${Math.ceil(store.getLiveTimerRemaining())}s`;
}
