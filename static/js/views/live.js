import { esc, formatINR, getPlayerAvatar, roleClass } from "../format.js";

const RING_R = 82;
const RING_C = 2 * Math.PI * RING_R;

export function renderLiveView(container, store, { toggleFullscreen, isFullscreen, audio, toggleSound, toast }) {
  const s = store.state;
  if (!s) {
    container.innerHTML = `<div class="live-stage"><div class="idle-billboard"><h1>Loading Live Stage…</h1></div></div>`;
    return;
  }

  const ca = s.current_auction || {};
  const meta = s.meta || {};
  const settings = s.settings || {};
  const player = ca.player_id ? store.getPlayerById(ca.player_id) : null;
  const leadTeam = ca.leading_team_id ? store.getTeamById(ca.leading_team_id) : null;
  const sum = s.summary || {};
  const isAdmin = Boolean(store.adminToken);

  const highestBidText = sum.highest_sale ? `${formatINR(sum.highest_sale.price)} (${esc(sum.highest_sale.name)})` : "—";
  const recentLogs = (s.bid_log || []).filter((l) => ["BID", "SOLD", "UNSOLD", "STAGE"].includes(l.type)).slice(0, 6);

  const rem = store.getLiveTimerRemaining();
  const dur = Math.max(1, Number(ca.timer?.duration || settings.default_timer_seconds || 30));
  const frac = Math.max(0, Math.min(1, rem / dur));
  const whole = Math.ceil(rem);
  const timerColor = whole <= 5 ? "#ef4444" : whole <= 10 ? "#ff6b1a" : "#f5b93b";
  const isUrgent = Boolean(ca.timer?.running && whole > 0 && whole <= 5);

  const reveal =
    (ca.status === "SOLD_REVEAL" || ca.status === "UNSOLD_REVEAL") && ca.last_result
      ? ca.last_result
      : null;

  const hasCricketStats = Boolean(
    player && ((player.stats?.matches || 0) > 0 || (player.stats?.runs || 0) > 0 || (player.stats?.wickets || 0) > 0)
  );

  container.innerHTML = `
    <div class="live-stage">
      <div class="live-topbar">
        <div class="live-brand-pill" style="gap:11px">
          <img src="/static/assets/ssgmce-crest.png" alt="SSGMCE" style="height:30px;width:auto" />
          <span class="brand-logo-wrap" style="padding:3px 10px">
            <img src="/static/assets/swarajya-logo.png" alt="Swarajya Tennis Cricket League" style="height:26px;display:block" />
          </span>
          <span class="live-pill-tag"><span class="nav-dot-live"></span> ${ca.status === "LIVE" ? "LIVE AUCTION" : ca.status === "PAUSED" ? "PAUSED" : "BROADCAST"}</span>
        </div>
        <div class="live-floating-controls">
          ${isAdmin ? `<button class="icon-pill" id="live-prev-btn" title="Previous Player (←)">⬅ Prev</button><button class="icon-pill" id="live-next-btn" title="Next Player (→)">Next ➡</button>` : ""}
          <a href="/present" data-link class="icon-pill" style="text-decoration:none">🎞️ Deck</a>
          <button class="icon-pill" id="live-sfx-btn">${audio.prefs.enabled ? "🔊 SFX On" : "🔇 SFX Off"}</button>
          <button class="icon-pill" id="live-fs-btn">${isFullscreen() ? "⤫ Exit" : "⛶ Fullscreen (F)"}</button>
          <a href="/admin" data-link class="icon-pill" style="text-decoration:none">🎛️ Admin</a>
        </div>
      </div>

      ${player ? `
        <div class="live-main-grid">
          <!-- Player Spotlight Card -->
          <div class="spotlight-card">
            <div class="spotlight-photo-wrap">
              <img src="${esc(getPlayerAvatar(player))}" alt="${esc(player.name)}" style="object-position:center 18%" onerror="this.src='${esc(getPlayerAvatar({ ...player, photo_url: '' }))}'" />
              <span class="lot-chip">LOT #${String(player.lot_no || 0).padStart(2, "0")}</span>
              ${player.is_marquee ? `<span class="marquee-chip">★ Marquee</span>` : ""}
            </div>
            <div class="spotlight-info">
              <h2 class="spotlight-name">${esc(player.name)}</h2>
              <div class="spotlight-tags">
                <span class="badge ${roleClass(player.role)}">${esc(player.role_detail || player.role)}</span>
                <span class="badge badge-upcoming">${esc(player.academic_year || player.year || "")}</span>
              </div>
              ${hasCricketStats ? `
                <div class="spotlight-stats">
                  <div class="stat-chip"><div class="sk">Matches</div><div class="sv tabular">${esc(player.stats?.matches ?? 0)}</div></div>
                  <div class="stat-chip"><div class="sk">Runs</div><div class="sv tabular">${esc(player.stats?.runs ?? 0)}</div></div>
                  <div class="stat-chip"><div class="sk">Wickets</div><div class="sv tabular">${esc(player.stats?.wickets ?? 0)}</div></div>
                </div>
              ` : `
                <div class="spotlight-stats" style="grid-template-columns:1fr 1fr">
                  <div class="stat-chip">
                    <div class="sk">Academic Year</div>
                    <div class="sv" style="font-size:1.2rem;font-family:var(--font-body);font-weight:700">${esc(player.academic_year || player.year || "SSGMCE")}</div>
                  </div>
                  <div class="stat-chip">
                    <div class="sk">Class / Branch</div>
                    <div class="sv" style="font-size:1.2rem;font-family:var(--font-body);font-weight:700">${esc(player.class_branch || player.department || "SSGMCE")}</div>
                  </div>
                </div>
              `}
              ${player.stats?.highlight ? `<div class="spotlight-highlight">${esc(player.stats.highlight)}</div>` : ""}
            </div>
          </div>

          <!-- Giant Bid & Timer Arena -->
          <div class="bid-arena">
            <div class="bid-hero-panel" id="live-bid-panel" style="--lead-color: ${esc(leadTeam?.primary_color || '#f5b93b')}">
              <div>
                <div class="bid-label">${ca.current_bid > 0 ? "Current Highest Bid" : "Opening Base Price"}</div>
                <div class="bid-amount tabular" id="live-bid-amount">
                  ${formatINR(ca.current_bid > 0 ? ca.current_bid : player.base_price)}
                </div>
                <div class="bid-meta-row">
                  <div class="bid-meta-pill">Base Price: <strong>${formatINR(player.base_price)}</strong></div>
                  <div class="bid-meta-pill">Bids Placed: <strong>${ca.bid_count || 0}</strong></div>
                  <div class="bid-meta-pill">Sold So Far: <strong>${sum.sold_count || 0}/${sum.total_players || 0}</strong></div>
                </div>
                ${leadTeam ? `
                  <div class="leading-team-banner">
                    <img src="${esc(leadTeam.logo_url)}" alt="${esc(leadTeam.name)}" />
                    <div>
                      <div class="lt-k">Leading Bidder</div>
                      <div class="lt-name" style="color:${esc(leadTeam.primary_color)}">${esc(leadTeam.name)}</div>
                      <div class="lt-sub tabular">${leadTeam.captain ? `Capt: ${esc(leadTeam.captain)} &bull; ` : ""}Remaining: ${formatINR(leadTeam.purse_remaining)} &bull; Squad: ${leadTeam.squad_count}/${settings.max_squad_size || 15}</div>
                    </div>
                  </div>
                ` : `
                  <div class="leading-team-banner" style="--lead-color: rgba(255,255,255,0.22)">
                    <div style="width:62px;height:62px;border-radius:14px;display:grid;place-items:center;font-size:1.9rem;background:rgba(245,185,59,0.14);border:1px solid rgba(245,185,59,0.35)">🔨</div>
                    <div>
                      <div class="lt-k">Awaiting Opening Bid</div>
                      <div class="lt-name" style="color:var(--text-soft)">Place First Bid</div>
                      <div class="lt-sub">Opening paddle starts at ${formatINR(player.base_price)}</div>
                    </div>
                  </div>
                `}
              </div>

              <!-- Circular SVG Timer -->
              <div class="timer-ring-box ${isUrgent ? "urgent" : ""}" id="live-timer-box" style="--timer-color:${timerColor}">
                <svg viewBox="0 0 200 200">
                  <circle class="timer-ring-bg" cx="100" cy="100" r="${RING_R}" />
                  <circle class="timer-ring-fg" id="live-timer-arc" cx="100" cy="100" r="${RING_R}"
                    stroke-dasharray="${RING_C.toFixed(2)}"
                    stroke-dashoffset="${((1 - frac) * RING_C).toFixed(2)}" />
                </svg>
                <div class="timer-center">
                  <div class="timer-num tabular" id="live-timer-num">${whole}</div>
                  <div class="timer-status" id="live-timer-status">${ca.timer?.running ? "SECONDS" : whole === 0 ? "TIME UP" : "PAUSED"}</div>
                </div>
              </div>
            </div>

            <!-- Broadcast Tape -->
            <div class="live-feed-strip">
              <div class="live-feed-label">LIVE TAPE</div>
              <div class="live-feed-items">
                ${recentLogs.length
                  ? recentLogs.map((l) => `<span><strong style="color:${l.type === 'SOLD' ? '#6ee7b7' : l.type === 'UNSOLD' ? '#fda4af' : 'var(--gold-soft)'}">[${esc(l.type)}]</strong> ${esc(l.message)}</span>`).join("")
                  : `<span>Waiting for the auctioneer to kick off bidding…</span>`}
              </div>
            </div>
          </div>
        </div>
      ` : `
        <div class="idle-billboard">
          <img src="/static/assets/ssgmce-crest.png" alt="SSGMCE Crest" style="height:76px;margin-bottom:14px;filter:drop-shadow(0 6px 18px rgba(0,0,0,0.5))" />
          <div class="logo-plate" style="margin-bottom:18px;padding:14px 28px">
            <img src="/static/assets/swarajya-logo.png" alt="Swarajya Tennis Cricket League" style="height:clamp(68px,11vw,118px)" />
          </div>
          <div class="hero-pill">${esc(meta.season || "Season 2027")} &bull; ${esc(meta.venue || "SSGMCE Cricket Team Presents")}</div>
          <h1 style="font-size:clamp(2.2rem,4.6vw,3.9rem)">${esc(meta.title || "Swarajya League SSGMCE")}</h1>
          <p style="font-size:1.15rem;color:var(--text-soft);max-width:650px;margin:8px 0 0">
            Ready for the next player to hit the auction hammer. Watch this screen for live bids, countdown timers, and SOLD celebrations!
          </p>
          <div class="idle-stats">
            <div class="idle-stat-card">
              <div class="k">Players Sold</div>
              <div class="v tabular">${sum.sold_count || 0} / ${sum.total_players || 0}</div>
            </div>
            <div class="idle-stat-card">
              <div class="k">Remaining Pool</div>
              <div class="v tabular">${sum.upcoming_count || 0}</div>
            </div>
            <div class="idle-stat-card">
              <div class="k">Total Purse Spent</div>
              <div class="v tabular">${formatINR(sum.total_spent || 0, { compact: true })}</div>
            </div>
            <div class="idle-stat-card">
              <div class="k">Unsold Players</div>
              <div class="v tabular">${sum.unsold_count || 0}</div>
            </div>
          </div>
          ${sum.highest_sale ? `
            <div style="margin-top:20px;padding:10px 20px;border-radius:999px;background:rgba(245,185,59,0.12);border:1px solid rgba(245,185,59,0.4);color:var(--gold-soft);font-weight:700">
              🏆 Top Sale So Far: ${highestBidText}
            </div>
          ` : ""}
        </div>
      `}

      <!-- Bottom 5-Team Purse Ticker -->
      <div class="team-ticker">
        ${(s.teams || []).map((t) => {
          const isLead = leadTeam?.id === t.id && ca.status !== "SOLD_REVEAL" && ca.status !== "UNSOLD_REVEAL";
          const pctRem = t.purse_total > 0 ? Math.max(0, Math.min(100, (t.purse_remaining / t.purse_total) * 100)) : 0;
          return `
            <div class="ticker-card ${isLead ? "leading" : ""}" style="--tc:${esc(t.primary_color)}">
              <div class="ticker-top">
                <img src="${esc(t.logo_url)}" alt="${esc(t.short_code)}" />
                <div class="ticker-name">${esc(t.name)}</div>
                ${isLead ? `<span class="ticker-lead-tag">LEAD</span>` : ""}
              </div>
              <div class="ticker-purse">
                <span class="amt tabular">${formatINR(t.purse_remaining, { compact: true })}</span>
                <span class="sq tabular">${t.squad_count}/${settings.max_squad_size || 15}</span>
              </div>
              <div class="mini-bar"><span style="width:${pctRem.toFixed(1)}%"></span></div>
            </div>
          `;
        }).join("")}
      </div>

      ${reveal ? renderRevealOverlay(reveal, isAdmin, s.undo?.count > 0) : ""}
    </div>
  `;

  container.querySelector("#live-fs-btn")?.addEventListener("click", () => toggleFullscreen());
  container.querySelector("#live-sfx-btn")?.addEventListener("click", (e) => {
    const on = toggleSound();
    e.currentTarget.textContent = on ? "🔊 SFX On" : "🔇 SFX Off";
  });

  const callAdmin = async (url, msg) => {
    try {
      await store.api(url, { method: "POST" });
      if (msg && toast) toast(msg, "info");
    } catch (err) {
      if (toast) toast(err.message, "error");
    }
  };
  container.querySelector("#live-prev-btn")?.addEventListener("click", () => callAdmin("/api/admin/player/prev"));
  container.querySelector("#live-next-btn")?.addEventListener("click", () => callAdmin("/api/admin/player/next"));
  container.querySelector("#rev-prev")?.addEventListener("click", () => callAdmin("/api/admin/player/prev"));
  container.querySelector("#rev-next")?.addEventListener("click", () => callAdmin("/api/admin/player/next"));
  container.querySelector("#rev-undo")?.addEventListener("click", () => callAdmin("/api/admin/undo", "Sale undone — purse refunded!"));
  container.querySelector("#rev-clear")?.addEventListener("click", () => callAdmin("/api/admin/stage/clear"));
}

function renderRevealOverlay(r, isAdmin, canUndo) {
  const actionsBar = isAdmin
    ? `
      <div class="reveal-actions">
        <button class="btn btn-sm btn-ghost" id="rev-prev">⬅ Previous Player</button>
        ${canUndo ? `<button class="btn btn-sm btn-danger" id="rev-undo">↩ Undo</button>` : ""}
        <button class="btn btn-sm btn-primary" id="rev-next">Next Player ➡</button>
        <button class="btn btn-sm btn-ghost" id="rev-clear">Clear Screen</button>
      </div>
    `
    : "";

  if (r.type === "SOLD") {
    return `
      <div class="reveal-overlay">
        <div class="reveal-card" style="--rc:${esc(r.team_color || '#10b981')}">
          <div style="margin-bottom:14px">
            <span class="logo-plate" style="padding:5px 14px;border-radius:12px">
              <img src="/static/assets/swarajya-logo.png" alt="Swarajya" style="height:32px" />
            </span>
          </div>
          <div class="stamp-badge">SOLD!</div>
          <div class="reveal-player">${esc(r.player_name)}</div>
          <div style="margin-bottom:8px"><span class="badge ${roleClass(r.player_role)}">${esc(r.player_role || "")}</span></div>
          <div style="font-size:0.85rem;font-weight:800;letter-spacing:0.22em;color:var(--text-muted);text-transform:uppercase;margin-top:8px">${r.review ? "PREVIOUSLY SOLD TO" : "SOLD TO"}</div>
          <div class="reveal-team-row">
            ${r.team_logo ? `<img src="${esc(r.team_logo)}" alt="${esc(r.team_code)}" style="border-radius:10px" />` : ""}
            <div style="text-align:left">
              <div style="font-family:var(--font-display);font-size:1.85rem;font-weight:800;letter-spacing:0.04em;text-transform:uppercase;line-height:1;color:${esc(r.team_color || '#f5b93b')}">${esc(r.team_name)}</div>
              ${r.team_captain ? `<div style="font-size:0.78rem;color:var(--text-soft);font-weight:600">Capt: ${esc(r.team_captain)}</div>` : ""}
            </div>
          </div>
          <div class="reveal-price tabular">${formatINR(r.price)}</div>
          ${actionsBar}
        </div>
      </div>
    `;
  }
  return `
    <div class="reveal-overlay">
      <div class="reveal-card" style="--rc:#ef4444">
        <div class="stamp-badge">UNSOLD</div>
        <div class="reveal-player">${esc(r.player_name)}</div>
        <div style="margin-bottom:10px"><span class="badge ${roleClass(r.player_role)}">${esc(r.player_role || "")}</span></div>
        <div style="color:var(--text-soft);font-size:1.1rem">Base Price: <strong class="tabular">${formatINR(r.base_price)}</strong> — Available for Re-Auction</div>
        ${actionsBar}
      </div>
    </div>
  `;
}

/** Lightweight DOM update for smooth 60fps countdown without re-rendering full page */
export function updateLiveTimerDOM(container, store) {
  const numEl = container.querySelector("#live-timer-num");
  const arcEl = container.querySelector("#live-timer-arc");
  const boxEl = container.querySelector("#live-timer-box");
  const stEl = container.querySelector("#live-timer-status");
  if (!numEl || !arcEl || !store.state) return;

  const t = store.state.current_auction?.timer;
  const dur = Math.max(1, Number(t?.duration || 30));
  const rem = store.getLiveTimerRemaining();
  const whole = Math.ceil(rem);
  const frac = Math.max(0, Math.min(1, rem / dur));
  const color = whole <= 5 ? "#ef4444" : whole <= 10 ? "#ff6b1a" : "#f5b93b";

  numEl.textContent = String(whole);
  arcEl.style.strokeDashoffset = ((1 - frac) * RING_C).toFixed(2);
  if (boxEl) {
    boxEl.style.setProperty("--timer-color", color);
    boxEl.classList.toggle("urgent", Boolean(t?.running && whole > 0 && whole <= 5));
  }
  if (stEl) {
    stEl.textContent = t?.running ? "SECONDS" : whole === 0 ? "TIME UP" : "PAUSED";
  }
}

export function flashLiveBid(container) {
  const panel = container.querySelector("#live-bid-panel");
  if (!panel) return;
  panel.classList.remove("bid-flash");
  void panel.offsetWidth;
  panel.classList.add("bid-flash");
}
