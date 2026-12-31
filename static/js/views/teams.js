import { esc, formatExactINR, formatINR, roleClass } from "../format.js";
import { renderTeamsBoardOverlay } from "./live.js";

const ROLES = ["Batsman", "Bowler", "All-Rounder", "Wicketkeeper"];
let wallMode = false;

export function renderTeamsView(container, store) {
  const s = store.state;
  if (!s) {
    container.innerHTML = `<div class="page-wrap"><div class="card" style="padding:36px;text-align:center">Loading team dashboards…</div></div>`;
    return;
  }

  if (wallMode) {
    container.innerHTML = `<div class="teams-wall-mode">${renderTeamsBoardOverlay(store, { showHeaderActions: true })}</div>`;
    container.querySelector("#tw-close")?.addEventListener("click", () => {
      wallMode = false;
      renderTeamsView(container, store);
    });
    return;
  }

  const settings = s.settings || {};
  const minSq = settings.min_squad_size || 6;
  const maxSq = settings.max_squad_size || 15;
  const reservePrice = settings.min_reserve_price || 20_00_000;
  const players = s.players || [];

  const totalPursePool = (s.teams || []).reduce((acc, t) => acc + Number(t.purse_total || 0), 0);
  const totalSpent = (s.teams || []).reduce((acc, t) => acc + Number(t.purse_spent || 0), 0);
  const totalRemaining = totalPursePool - totalSpent;

  container.innerHTML = `
    <div class="page-wrap">
      <div class="page-header">
        <div>
          <div class="page-eyebrow">Franchise Owner Dashboard</div>
          <h1 class="page-title">Teams &amp; Squads</h1>
          <p class="page-sub">
            Live purses, role-wise squads, mandatory slot tracking (${minSq} min / ${maxSq} max), and Smart Max Bid Calculator
            (reserving ${formatINR(reservePrice)} per remaining mandatory slot).
          </p>
        </div>
        <div class="header-actions">
          <button class="btn btn-sm btn-electric" id="btn-teams-wall">⛶ One-Screen Board</button>
          <a href="/api/export/csv" class="btn btn-sm btn-ghost">📊 Export CSV</a>
          <a href="/api/export/pdf" class="btn btn-sm btn-primary">📄 Export PDF</a>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="k">Combined Purse</div>
          <div class="v tabular">${formatINR(totalPursePool, { compact: true })}</div>
        </div>
        <div class="kpi-card">
          <div class="k">Total Spent</div>
          <div class="v tabular" style="color:var(--saffron)">${formatINR(totalSpent, { compact: true })}</div>
        </div>
        <div class="kpi-card">
          <div class="k">Total Remaining</div>
          <div class="v tabular" style="color:var(--emerald)">${formatINR(totalRemaining, { compact: true })}</div>
        </div>
        <div class="kpi-card">
          <div class="k">Squad Target</div>
          <div class="v tabular">${minSq}–${maxSq} <span style="font-size:1rem;color:var(--text-muted)">players</span></div>
        </div>
      </div>

      <div class="teams-grid">
        ${(s.teams || []).map((t) => {
          const squad = players.filter((p) => p.status === "SOLD" && p.team_id === t.id);
          const pctSpent = t.purse_total > 0 ? Math.min(100, (t.purse_spent / t.purse_total) * 100) : 0;
          const pctLeft = 100 - pctSpent;

          const dots = [];
          for (let i = 0; i < maxSq; i++) {
            const cls = i < t.squad_count ? "filled" : i < minSq ? "mandatory" : "";
            dots.push(`<span class="slot-dot ${cls}" title="${i < t.squad_count ? "Filled" : i < minSq ? "Mandatory slot" : "Optional slot"}"></span>`);
          }

          return `
            <article class="team-card" style="--tc:${esc(t.primary_color)}">
              <div class="team-poster-banner">
                <img src="${esc(t.captain_photo || t.logo_url)}" alt="${esc(t.captain || t.name)}" />
                <div class="team-poster-scrim">
                  <div class="team-poster-top">
                    <span class="team-poster-capt-pill">★ Capt: ${esc(t.captain || t.owner || "")}</span>
                    <span class="team-code-pill">${esc(t.short_code)}</span>
                  </div>
                  <h2 class="team-card-title" style="font-size:2.35rem;text-shadow:0 4px 16px rgba(0,0,0,0.8)">${esc(t.name)}</h2>
                  <div class="team-card-owner" style="color:var(--gold-soft);font-weight:600">${esc(t.owner || `Capt: ${t.captain || ""}`)}</div>
                </div>
              </div>

              <div class="team-card-body">
                <div class="purse-metrics">
                  <div class="purse-box" title="${formatExactINR(t.purse_remaining)}">
                    <div class="pk">Remaining Purse</div>
                    <div class="pv tabular" style="color:var(--gold-soft);font-size:2.35rem">${formatINR(t.purse_remaining)}</div>
                    <div style="font-size:0.71rem;color:var(--text-muted)">${pctLeft.toFixed(1)}% available</div>
                  </div>
                  <div class="purse-box" title="${formatExactINR(t.purse_spent)}">
                    <div class="pk">Spent Amount</div>
                    <div class="pv tabular" style="color:#fff">${formatINR(t.purse_spent)}</div>
                    <div style="font-size:0.71rem;color:var(--text-muted)">${pctSpent.toFixed(1)}% of ${formatINR(t.purse_total, { compact: true })}</div>
                  </div>
                </div>

                <div>
                  <div style="display:flex;justify-content:space-between;font-size:0.72rem;color:var(--text-muted);margin-bottom:5px;text-transform:uppercase;letter-spacing:.08em">
                    <span>Purse Utilization</span>
                    <span class="tabular">${pctSpent.toFixed(1)}% Spent</span>
                  </div>
                  <div class="progress-track">
                    <div class="progress-fill" style="width:${pctSpent.toFixed(1)}%"></div>
                  </div>
                </div>

                <!-- Smart Max Bid Calculator -->
                <div class="max-bid-callout">
                  <div>
                    <div class="lbl">Smart Max Allowable Bid</div>
                    <div class="hint">
                      ${t.is_squad_full
                        ? "Maximum squad size reached."
                        : t.reserve_after_buy > 0
                          ? `Reserves ${formatINR(t.reserve_after_buy)} for ${Math.max(0, minSq - t.squad_count - 1)} remaining mandatory slot(s).`
                          : "Minimum squad met — full remaining purse available!"}
                    </div>
                  </div>
                  <div class="val tabular">${t.is_squad_full ? "FULL" : formatINR(t.max_allowable_bid)}</div>
                </div>

                <!-- Min/Max Squad Tracker -->
                <div>
                  <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.75rem;margin-bottom:7px">
                    <span style="font-weight:700;color:var(--text-soft)">Squad Size: <strong class="tabular" style="color:#fff">${t.squad_count} / ${maxSq}</strong></span>
                    <span class="badge ${t.meets_min_squad ? "badge-sold" : "badge-upcoming"}">
                      ${t.meets_min_squad ? "Min Met ✓" : `${t.mandatory_slots_left} mandatory left`}
                    </span>
                  </div>
                  <div class="slot-dots">${dots.join("")}</div>
                  <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:9px">
                    ${ROLES.map((r) => `<span class="badge ${roleClass(r)}">${r === "All-Rounder" ? "AR" : r === "Wicketkeeper" ? "WK" : r.slice(0, 3)}: ${t.role_counts?.[r] || 0}</span>`).join("")}
                  </div>
                </div>

                <!-- Squad List grouped by Role -->
                <div style="border-top:1px solid var(--border);padding-top:10px;flex:1">
                  ${squad.length === 0
                    ? `<div style="text-align:center;color:var(--text-muted);padding:16px 6px;font-size:0.86rem">No players signed yet.</div>`
                    : ROLES.map((role) => {
                        const group = squad
                          .filter((p) => p.role === role)
                          .sort((a, b) => (b.sold_price || 0) - (a.sold_price || 0));
                        if (!group.length) return "";
                        return `
                          <div class="role-group">
                            <div class="role-group-head">
                              <span>${role}s (${group.length})</span>
                              <span>Price</span>
                            </div>
                            ${group.map((p) => `
                              <div class="squad-row">
                                <div>
                                  <div class="pn">${esc(p.name)}</div>
                                  <div class="pd">${esc(p.department_year)}</div>
                                </div>
                                <div class="pp tabular">${formatINR(p.sold_price)}</div>
                              </div>
                            `).join("")}
                          </div>
                        `;
                      }).join("")}
                </div>
              </div>
            </article>
          `;
        }).join("")}
      </div>
    </div>
  `;

  container.querySelector("#btn-teams-wall")?.addEventListener("click", () => {
    wallMode = true;
    renderTeamsView(container, store);
  });
}
