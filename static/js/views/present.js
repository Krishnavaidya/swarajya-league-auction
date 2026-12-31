import { esc, formatINR, getPlayerAvatar, roleClass } from "../format.js";

const deckState = {
  index: 0, // 0 = Cover Slide, 1 = 5 Franchises & Captains, 2..N+1 = Player Slides
  syncLive: false,
  roleFilter: "ALL",
};

function getSlides(store) {
  const players = (store.state?.players || [])
    .filter((p) => deckState.roleFilter === "ALL" || p.role === deckState.roleFilter)
    .sort((a, b) => (a.lot_no || 0) - (b.lot_no || 0));
  return players;
}

export function stepDeck(container, store, helpers, delta) {
  const players = getSlides(store);
  const total = 2 + players.length;
  deckState.index = (deckState.index + delta + total) % total;
  renderPresentView(container, store, helpers);
}

export function renderPresentView(container, store, helpers) {
  const { toast, toggleFullscreen, isFullscreen, navigate } = helpers;
  const s = store.state;
  if (!s) {
    container.innerHTML = `<div class="ppt-shell"><div class="ppt-stage" style="display:grid;place-items:center"><h2>Loading Presentation…</h2></div></div>`;
    return;
  }

  const players = getSlides(store);
  const total = 2 + players.length;
  if (deckState.index >= total) deckState.index = 0;
  if (deckState.index < 0) deckState.index = 0;

  const isAdmin = Boolean(store.adminToken);
  const teamMap = Object.fromEntries((s.teams || []).map((t) => [t.id, t]));

  let slideHTML = "";
  let curPlayer = null;

  if (deckState.index === 0) {
    // Cover Slide (matches Swarajya_2027_Auction_Presentation.pptx Slide 1)
    slideHTML = `
      <div class="ppt-slide ppt-cover">
        <div class="ppt-bar-top"></div>
        <div class="ppt-cover-body">
          <img src="/static/assets/ssgmce-crest.png" alt="SSGMCE Crest" class="ppt-crest-lg" />
          <div class="ppt-presents">SSGMCE CRICKET TEAM PRESENTS</div>
          <div class="logo-plate ppt-logo-hero">
            <img src="/static/assets/swarajya-logo.png" alt="Swarajya Tennis Cricket League" />
          </div>
          <div class="ppt-cover-sub">OFFICIAL PLAYER AUCTION PRESENTATION &bull; ${s.players?.length || 0} REGISTERED PLAYERS</div>
          <div class="ppt-handle">swarajyaleaguessgmce</div>
        </div>
        <div class="ppt-bar-bottom"></div>
      </div>
    `;
  } else if (deckState.index === 1) {
    // Slide 1: 5 Franchises & Captains
    slideHTML = `
      <div class="ppt-slide ppt-teams-slide">
        <div class="ppt-bar-top"></div>
        <div class="ppt-header">
          <div class="ppt-header-left">
            <img src="/static/assets/ssgmce-crest.png" alt="SSGMCE" class="ppt-crest-sm" />
            <div>
              <div class="ppt-h-gold">SSGMCE CRICKET TEAM PRESENTS</div>
              <div class="ppt-h-sub">SWARAJYA TENNIS CRICKET LEAGUE 2027 &bull; THE 5 FRANCHISES</div>
            </div>
          </div>
          <div class="ppt-header-right">
            <span class="brand-logo-wrap" style="padding:3px 10px"><img src="/static/assets/swarajya-logo.png" style="height:26px" alt="" /></span>
            <span class="ppt-lot-pill">₹110 CR PURSE</span>
          </div>
        </div>
        <div class="ppt-captains-grid">
          ${(s.teams || []).map((t) => `
            <div class="ppt-capt-card" style="--tc:${esc(t.primary_color)}">
              <div class="ppt-capt-photo">
                <img src="${esc(t.captain_photo || t.logo_url)}" alt="${esc(t.captain || t.name)}" />
                <span class="capt-card-code">${esc(t.short_code)}</span>
              </div>
              <div class="ppt-capt-meta">
                <div class="ppt-capt-team">${esc(t.name)}</div>
                <div class="ppt-capt-name">Capt: ${esc(t.captain || "")}</div>
                <div class="ppt-capt-purse tabular">${formatINR(t.purse_remaining, { compact: true })} left &bull; ${t.squad_count} players</div>
              </div>
            </div>
          `).join("")}
        </div>
        <div class="ppt-footer">swarajyaleaguessgmce &bull; SSGMCE Cricket Team &bull; Swarajya Tennis Cricket League 2027</div>
      </div>
    `;
  } else {
    curPlayer = players[deckState.index - 2];
    const team = curPlayer?.team_id ? teamMap[curPlayer.team_id] : null;
    const lotStr = String(curPlayer.lot_no || deckState.index - 1).padStart(2, "0");
    slideHTML = `
      <div class="ppt-slide ppt-player-slide">
        <div class="ppt-bar-top"></div>
        <div class="ppt-header">
          <div class="ppt-header-left">
            <img src="/static/assets/ssgmce-crest.png" alt="SSGMCE" class="ppt-crest-sm" />
            <div>
              <div class="ppt-h-gold">SSGMCE CRICKET TEAM PRESENTS</div>
              <div class="ppt-h-sub">SWARAJYA TENNIS CRICKET LEAGUE 2027 &bull; PLAYER AUCTION</div>
            </div>
          </div>
          <div class="ppt-header-right">
            <span class="brand-logo-wrap" style="padding:3px 10px"><img src="/static/assets/swarajya-logo.png" style="height:26px" alt="" /></span>
            <span class="ppt-lot-pill">LOT #${lotStr}</span>
          </div>
        </div>

        <div class="ppt-player-grid">
          <div class="ppt-photo-frame">
            <img src="${esc(getPlayerAvatar(curPlayer))}" alt="${esc(curPlayer.name)}" onerror="this.src='${esc(getPlayerAvatar({ ...curPlayer, photo_url: '' }))}'" />
            ${curPlayer.status === "SOLD" && team ? `
              <div class="ppt-status-stamp sold">
                SOLD &bull; ${esc(team.short_code)} &bull; ${formatINR(curPlayer.sold_price)}
              </div>
            ` : curPlayer.status === "UNSOLD" ? `
              <div class="ppt-status-stamp unsold">UNSOLD</div>
            ` : curPlayer.status === "LIVE" ? `
              <div class="ppt-status-stamp live">● LIVE BIDDING</div>
            ` : ""}
          </div>

          <div class="ppt-details">
            <div class="ppt-role-pill">${esc((curPlayer.role_detail || curPlayer.role || "").toUpperCase())}</div>
            <h1 class="ppt-player-name">${esc(curPlayer.name.toUpperCase())}</h1>

            <div class="ppt-info-row">
              <div class="ppt-info-box">
                <div class="k">ACADEMIC YEAR</div>
                <div class="v">${esc(curPlayer.academic_year || curPlayer.year || "SSGMCE")}</div>
              </div>
              <div class="ppt-info-box">
                <div class="k">CLASS / BRANCH</div>
                <div class="v">${esc(curPlayer.class_branch || curPlayer.department_year || "SSGMCE")}</div>
              </div>
            </div>

            <div class="ppt-base-box">
              <span class="k">AUCTION BASE PRICE</span>
              <span class="v tabular">${formatINR(curPlayer.base_price)}</span>
            </div>

            ${curPlayer.status === "SOLD" && team ? `
              <div class="ppt-sold-banner" style="--tc:${esc(team.primary_color)}">
                <img src="${esc(team.logo_url)}" alt="" />
                <div>
                  <div class="sk">SOLD TO ${esc(team.name.toUpperCase())}</div>
                  <div class="sv tabular">${formatINR(curPlayer.sold_price)}</div>
                </div>
              </div>
            ` : ""}
          </div>
        </div>

        <div class="ppt-footer">swarajyaleaguessgmce &bull; SSGMCE Cricket Team &bull; Swarajya Tennis Cricket League 2027</div>
      </div>
    `;
  }

  container.innerHTML = `
    <div class="ppt-shell">
      <div class="ppt-stage">
        ${slideHTML}
      </div>

      <div class="ppt-controls">
        <div class="ppt-ctrl-group">
          <button class="btn btn-sm btn-ghost" id="ppt-prev" title="Previous Slide (←)">⬅ Previous</button>
          <span class="ppt-counter tabular">${deckState.index + 1} / ${total}</span>
          <button class="btn btn-sm btn-primary" id="ppt-next" title="Next Slide (→ / Space)">Next ➡</button>
        </div>

        <div class="ppt-ctrl-group">
          <select class="select" id="ppt-role-filter" style="width:auto;padding:6px 10px;font-size:0.8rem">
            <option value="ALL" ${deckState.roleFilter === "ALL" ? "selected" : ""}>All Roles (${s.players?.length || 0})</option>
            <option value="Batsman" ${deckState.roleFilter === "Batsman" ? "selected" : ""}>Batsmen</option>
            <option value="Bowler" ${deckState.roleFilter === "Bowler" ? "selected" : ""}>Bowlers</option>
            <option value="All-Rounder" ${deckState.roleFilter === "All-Rounder" ? "selected" : ""}>All-Rounders</option>
            <option value="Wicketkeeper" ${deckState.roleFilter === "Wicketkeeper" ? "selected" : ""}>Wicketkeepers</option>
          </select>

          <select class="select" id="ppt-jump" style="width:auto;max-width:210px;padding:6px 10px;font-size:0.8rem">
            <option value="0" ${deckState.index === 0 ? "selected" : ""}>Slide 1: Cover</option>
            <option value="1" ${deckState.index === 1 ? "selected" : ""}>Slide 2: 5 Captains</option>
            ${players.map((p, i) => `
              <option value="${i + 2}" ${deckState.index === i + 2 ? "selected" : ""}>
                Lot #${String(p.lot_no).padStart(2, "0")} — ${esc(p.name)}${p.status === "SOLD" ? " ✓" : p.status === "UNSOLD" ? " ✕" : ""}
              </option>
            `).join("")}
          </select>
        </div>

        <div class="ppt-ctrl-group">
          ${curPlayer ? `
            <button class="btn btn-sm btn-electric" id="ppt-send-live" ${isAdmin ? "" : "title='Login as Admin first'"}>
              ${curPlayer.status === "SOLD" || curPlayer.status === "UNSOLD" ? "Show on /live" : "⚡ Auction This Player"}
            </button>
          ` : ""}
          <button class="btn btn-sm btn-ghost" id="ppt-fs">${isFullscreen() ? "⤫ Exit" : "⛶ Fullscreen (F)"}</button>
        </div>
      </div>
    </div>
  `;

  container.querySelector("#ppt-prev")?.addEventListener("click", () => stepDeck(container, store, helpers, -1));
  container.querySelector("#ppt-next")?.addEventListener("click", () => stepDeck(container, store, helpers, 1));
  container.querySelector("#ppt-fs")?.addEventListener("click", () => toggleFullscreen());
  container.querySelector("#ppt-role-filter")?.addEventListener("change", (e) => {
    deckState.roleFilter = e.target.value;
    deckState.index = deckState.roleFilter === "ALL" ? 0 : 2;
    renderPresentView(container, store, helpers);
  });
  container.querySelector("#ppt-jump")?.addEventListener("change", (e) => {
    deckState.index = Number(e.target.value);
    renderPresentView(container, store, helpers);
  });
  container.querySelector("#ppt-send-live")?.addEventListener("click", async () => {
    if (!curPlayer) return;
    if (!store.adminToken) {
      toast("Log in as Admin to send players to the live auction stage.", "info");
      navigate("/admin");
      return;
    }
    try {
      if (curPlayer.status === "SOLD" || curPlayer.status === "UNSOLD") {
        await store.api("/api/admin/stage/review", { method: "POST", body: { player_id: curPlayer.id } });
        toast(`Showing ${curPlayer.name} (${curPlayer.status}) on /live screen!`, "info");
      } else {
        await store.api("/api/admin/player/select", { method: "POST", body: { player_id: curPlayer.id } });
        toast(`${curPlayer.name} is now LIVE on stage!`, "success");
      }
    } catch (err) {
      toast(err.message, "error");
    }
  });
}
