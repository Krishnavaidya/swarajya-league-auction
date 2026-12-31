import { esc, formatINR } from "../format.js";

export function renderHomeView(container, store, { toast }) {
  const s = store.state;
  const sum = s?.summary || {};
  const meta = s?.meta || {};
  const isLocal = ["localhost", "127.0.0.1"].includes(location.hostname);
  const lanUrl = isLocal && store.info ? `http://${store.info.lan_ip}:${store.info.port}` : location.origin;
  const livePlayer = s?.current_auction?.player_id ? store.getPlayerById(s.current_auction.player_id) : null;

  container.innerHTML = `
    <div class="page-wrap">
      <section class="hero-arena">
        <div>
          <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-bottom:16px">
            <img src="/static/assets/ssgmce-crest.png" alt="SSGMCE" style="height:64px;width:auto;filter:drop-shadow(0 6px 16px rgba(0,0,0,0.5))" />
            <span class="logo-plate">
              <img src="/static/assets/swarajya-logo.png" alt="Swarajya Tennis Cricket League" style="height:70px" />
            </span>
          </div>
          <div class="hero-pill">
            <span class="nav-dot-live"></span>
            ${esc(meta.season || "Season 2027")} &bull; ${sum.total_players || 82} Registered Players &bull; SSGMCE
          </div>
          <h1 class="hero-title" style="font-size:clamp(2.2rem,4.6vw,3.9rem)">
            SWARAJYA LEAGUE
            <span>SSGMCE AUCTION</span>
          </h1>
          <p class="hero-desc">
            Real-time, broadcast-grade sports player auction powered by live WebSocket sync.
            5 franchises, ₹${Math.round((s?.settings?.starting_purse || 110_00_00_000) / 1_00_00_000)} Cr purse each,
            instant purse deduction, smart max-bid protection, and one-click reports.
          </p>
          <div class="hero-cta">
            <a href="/live" data-link class="btn btn-primary btn-lg">📺 Live Projector</a>
            <a href="/present" data-link class="btn btn-lg">🎞️ Presentation Deck</a>
            <a href="/admin" data-link class="btn btn-electric btn-lg">🎛️ Admin Room</a>
          </div>
        </div>
        <div class="hero-stats-box">
          <div class="hero-mini-stat">
            <div class="k">Franchises</div>
            <div class="v tabular">${s?.teams?.length || 5}</div>
          </div>
          <div class="hero-mini-stat">
            <div class="k">Starting Purse</div>
            <div class="v tabular">${formatINR(s?.settings?.starting_purse || 110_00_00_000, { compact: true })}</div>
          </div>
          <div class="hero-mini-stat">
            <div class="k">Players Sold</div>
            <div class="v tabular">${sum.sold_count || 0}<span style="font-size:1.1rem;color:var(--text-muted)"> / ${sum.total_players || 0}</span></div>
          </div>
          <div class="hero-mini-stat">
            <div class="k">Total Spent</div>
            <div class="v tabular">${formatINR(sum.total_spent || 0, { compact: true })}</div>
          </div>
          ${livePlayer ? `
            <div class="hero-mini-stat" style="grid-column:span 2;border-color:rgba(245,185,59,0.45);background:rgba(245,185,59,0.08)">
              <div class="k" style="color:var(--gold-soft)">● Currently On Stage</div>
              <div style="display:flex;align-items:baseline;justify-content:space-between;gap:10px;margin-top:6px">
                <strong style="font-family:var(--font-display);font-size:1.55rem;letter-spacing:.03em;text-transform:uppercase">${esc(livePlayer.name)}</strong>
                <span class="tabular" style="font-family:var(--font-mono);color:var(--gold-soft);font-weight:700">
                  ${s.current_auction.current_bid > 0 ? formatINR(s.current_auction.current_bid) : `Base ${formatINR(livePlayer.base_price)}`}
                </span>
              </div>
            </div>
          ` : ""}
        </div>
      </section>

      <section style="margin-bottom:10px">
        <div style="display:flex;align-items:baseline;justify-content:space-between;margin-bottom:12px">
          <h2 style="margin:0;font-family:var(--font-display);font-size:1.75rem;letter-spacing:.04em;text-transform:uppercase">
            The 5 Franchises &amp; Captains
          </h2>
          <a href="/teams" data-link style="color:var(--gold-soft);font-size:0.86rem;font-weight:700;text-decoration:none">View Full Squads &rarr;</a>
        </div>
        <div class="captain-showcase">
          ${(s?.teams || []).map((t) => `
            <a href="/teams" data-link class="capt-card" style="--tc:${esc(t.primary_color)}">
              <div class="capt-card-img">
                <img src="${esc(t.captain_photo || t.logo_url)}" alt="${esc(t.captain || t.name)}" />
                <span class="capt-card-code">${esc(t.short_code)}</span>
              </div>
              <div class="capt-card-info">
                <div class="capt-card-team">${esc(t.name)}</div>
                <div class="capt-card-name">Capt: ${esc(t.captain || t.owner || "")}</div>
                <div class="capt-card-purse tabular">Purse: ${formatINR(t.purse_remaining, { compact: true })} &bull; ${t.squad_count} players</div>
              </div>
            </a>
          `).join("")}
        </div>
      </section>

      <section class="hub-grid" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr))">
        <a href="/live" data-link class="hub-card" style="--accent: var(--saffron)">
          <div class="hub-icon">📺</div>
          <h3>Live Projector</h3>
          <p>Full-screen broadcast display with player spotlight, live bid ticker, countdown ring, and confetti SOLD stamp.</p>
          <span class="hub-route">/live &rarr;</span>
        </a>
        <a href="/present" data-link class="hub-card" style="--accent: #f43f5e">
          <div class="hub-icon">🎞️</div>
          <h3>Presentation Deck</h3>
          <p>Slide-by-slide auction deck styled after your official PPTX — 82 real player cards, 5 captains, keyboard arrows &amp; live jump.</p>
          <span class="hub-route">/present &rarr;</span>
        </a>
        <a href="/admin" data-link class="hub-card" style="--accent: var(--electric)">
          <div class="hub-icon">🎛️</div>
          <h3>Admin Control</h3>
          <p>Password-protected master console with Previous/Next lots, bid increments, SOLD/UNSOLD, undo, import &amp; team branding.</p>
          <span class="hub-route">/admin &rarr;</span>
        </a>
        <a href="/teams" data-link class="hub-card" style="--accent: var(--gold)">
          <div class="hub-icon">🛡️</div>
          <h3>Team Dashboards</h3>
          <p>Track all 5 franchises with remaining purse vs spent bars, squads grouped by role, slot tracker, and Smart Max Bid calculator.</p>
          <span class="hub-route">/teams &rarr;</span>
        </a>
        <a href="/players" data-link class="hub-card" style="--accent: var(--emerald)">
          <div class="hub-icon">📋</div>
          <h3>Player Pool</h3>
          <p>Searchable, filterable roster of all 82 registered students showing status, prices, buying team, re-auction &amp; PDF/CSV export.</p>
          <span class="hub-route">/players &rarr;</span>
        </a>
      </section>

      <section class="lan-banner">
        <div>
          <div style="font-size:0.74rem;font-weight:800;letter-spacing:0.16em;color:var(--electric);text-transform:uppercase">
            📡 ${isLocal ? "Live Audience & Team Owner Mobile Link" : "Public Live Auction Link"}
          </div>
          <div style="color:var(--text-soft);font-size:0.9rem;margin-top:3px">
            ${isLocal
              ? "Devices connected to the same Wi-Fi network can open this URL to watch the auction update live:"
              : "Share this link with team owners, audience phones, and the stage projector for real-time updates:"}
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
          <span class="lan-url">${esc(lanUrl)}</span>
          <button class="btn btn-sm btn-electric" id="copy-lan-btn">Copy Link</button>
          <a href="/api/export/pdf" class="btn btn-sm btn-ghost">📄 Export PDF</a>
          <a href="/api/export/csv" class="btn btn-sm btn-ghost">📊 Export CSV</a>
        </div>
      </section>
    </div>
  `;

  container.querySelector("#copy-lan-btn")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(lanUrl);
      toast("Network link copied! Share with phones on the same Wi-Fi.", "success");
    } catch {
      toast(lanUrl, "info");
    }
  });
}
