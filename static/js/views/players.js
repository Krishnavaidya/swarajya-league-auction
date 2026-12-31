import { esc, formatINR, getPlayerAvatar, roleClass, statusClass } from "../format.js";

const filterState = {
  search: "",
  status: "ALL",
  role: "ALL",
  dept: "ALL",
  sort: "lot",
};

export function renderPlayersView(container, store, { toast, navigate }) {
  const s = store.state;
  if (!s) {
    container.innerHTML = `<div class="page-wrap"><div class="card" style="padding:36px;text-align:center">Loading player pool…</div></div>`;
    return;
  }

  const players = s.players || [];
  const teams = s.teams || [];
  const teamMap = Object.fromEntries(teams.map((t) => [t.id, t]));
  const sum = s.summary || {};
  const isAdmin = Boolean(store.adminToken);

  const depts = [...new Set(players.map((p) => p.department || "SSGMCE"))].sort();

  const applyFilter = () => {
    const q = filterState.search.trim().toLowerCase();
    let list = players.filter((p) => {
      if (filterState.status !== "ALL" && p.status !== filterState.status) return false;
      if (filterState.role !== "ALL" && p.role !== filterState.role) return false;
      if (filterState.dept !== "ALL" && (p.department || "SSGMCE") !== filterState.dept) return false;
      if (q) {
        const hay = `${p.name} ${p.department_year} ${p.role} ${p.stats?.highlight || ""} ${teamMap[p.team_id]?.name || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    switch (filterState.sort) {
      case "base_desc":
        list.sort((a, b) => (b.base_price || 0) - (a.base_price || 0));
        break;
      case "sold_desc":
        list.sort((a, b) => (b.sold_price || 0) - (a.sold_price || 0));
        break;
      case "name":
        list.sort((a, b) => a.name.localeCompare(b.name));
        break;
      case "status":
        list.sort((a, b) => a.status.localeCompare(b.status) || a.lot_no - b.lot_no);
        break;
      default:
        list.sort((a, b) => (a.lot_no || 0) - (b.lot_no || 0));
    }
    return list;
  };

  const renderRows = () => {
    const list = applyFilter();
    const tbody = container.querySelector("#players-tbody");
    const countEl = container.querySelector("#players-count");
    if (countEl) countEl.textContent = `${list.length} of ${players.length} players`;
    if (!tbody) return;

    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="9" style="text-align:center;color:var(--text-muted);padding:34px">No players match your current filters.</td></tr>`;
      return;
    }

    tbody.innerHTML = list.map((p) => {
      const team = p.team_id ? teamMap[p.team_id] : null;
      const st = p.stats || {};
      return `
        <tr>
          <td class="tabular" style="font-family:var(--font-mono);color:var(--text-muted);font-weight:700">#${esc(p.lot_no)}</td>
          <td>
            <div class="player-cell">
              <img class="player-thumb" loading="lazy" src="${esc(getPlayerAvatar(p))}" alt="${esc(p.name)}" onerror="this.src='${esc(getPlayerAvatar({ ...p, photo_url: '' }))}'" />
              <div>
                <div style="font-weight:700;display:flex;align-items:center;gap:6px">
                  ${esc(p.name)}
                  ${p.is_marquee ? `<span class="badge badge-marquee" style="padding:1px 6px;font-size:0.62rem">★</span>` : ""}
                </div>
                <div style="font-size:0.74rem;color:var(--text-muted)">${esc(st.highlight || "")}</div>
              </div>
            </div>
          </td>
          <td>${esc(p.department_year)}</td>
          <td><span class="badge ${roleClass(p.role)}">${esc(p.role)}</span></td>
          <td class="tabular" style="font-size:0.8rem;color:var(--text-soft)">${(st.matches || st.runs || st.wickets) ? `${st.matches || 0}M &bull; ${st.runs || 0}R &bull; ${st.wickets || 0}W` : esc(p.academic_year || p.year || "—")}</td>
          <td class="tabular" style="font-family:var(--font-mono)">${formatINR(p.base_price)}</td>
          <td class="tabular" style="font-family:var(--font-mono);font-weight:700;color:${p.sold_price ? "var(--gold-soft)" : "var(--text-muted)"}">
            ${p.sold_price ? formatINR(p.sold_price) : "—"}
          </td>
          <td>
            ${team
              ? `<span style="display:inline-flex;align-items:center;gap:6px;font-weight:700;color:${esc(team.primary_color)}">
                  <img src="${esc(team.logo_url)}" alt="" style="width:20px;height:20px;object-fit:contain" />
                  ${esc(team.short_code)}
                </span>`
              : `<span style="color:var(--text-muted)">—</span>`}
          </td>
          <td>
            <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap">
              <span class="badge ${statusClass(p.status)}">${esc(p.status)}</span>
              ${p.status === "UNSOLD" ? `
                <button class="btn btn-sm btn-ghost js-reauction" data-id="${esc(p.id)}" title="Return player to auction pool for re-auction">
                  ↺ Re-auction
                </button>
              ` : ""}
              ${p.status === "UPCOMING" && isAdmin ? `
                <button class="btn btn-sm btn-primary js-queue-live" data-id="${esc(p.id)}">
                  Send Live
                </button>
              ` : ""}
            </div>
          </td>
        </tr>
      `;
    }).join("");

    tbody.querySelectorAll(".js-reauction").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!store.adminToken) {
          toast("Please log in as Admin to re-auction players.", "info");
          navigate("/admin");
          return;
        }
        try {
          await store.api("/api/admin/player/reauction", {
            method: "POST",
            body: { player_id: btn.dataset.id, send_to_stage: false },
          });
          toast("Player returned to UPCOMING pool for re-auction!", "success");
        } catch (err) {
          toast(err.message, "error");
        }
      });
    });

    tbody.querySelectorAll(".js-queue-live").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await store.api("/api/admin/player/select", {
            method: "POST",
            body: { player_id: btn.dataset.id },
          });
          toast("Player sent to live stage!", "success");
        } catch (err) {
          toast(err.message, "error");
        }
      });
    });
  };

  container.innerHTML = `
    <div class="page-wrap">
      <div class="page-header">
        <div>
          <div class="page-eyebrow">Swarajya League SSGMCE Roster</div>
          <h1 class="page-title">Player Pool &amp; Stats</h1>
          <p class="page-sub">Search, filter, inspect stats, re-auction unsold players, and export full auction results.</p>
        </div>
        <div class="header-actions">
          ${sum.unsold_count > 0 && isAdmin ? `<button class="btn btn-sm btn-ghost" id="btn-reauction-all">↺ Re-auction All Unsold (${sum.unsold_count})</button>` : ""}
          <a href="/api/export/csv" class="btn btn-sm btn-ghost">📊 Export CSV</a>
          <a href="/api/export/pdf" class="btn btn-sm btn-primary">📄 Export PDF</a>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card"><div class="k">Total Pool</div><div class="v tabular">${sum.total_players || 0}</div></div>
        <div class="kpi-card"><div class="k">Sold</div><div class="v tabular" style="color:var(--emerald)">${sum.sold_count || 0}</div></div>
        <div class="kpi-card"><div class="k">Unsold</div><div class="v tabular" style="color:#fda4af">${sum.unsold_count || 0}</div></div>
        <div class="kpi-card"><div class="k">Upcoming</div><div class="v tabular" style="color:var(--electric)">${sum.upcoming_count || 0}</div></div>
        <div class="kpi-card"><div class="k">Highest Bid</div><div class="v tabular" style="color:var(--gold-soft)">${sum.highest_sale ? formatINR(sum.highest_sale.price, { compact: true }) : "—"}</div></div>
        <div class="kpi-card"><div class="k">Avg Sale</div><div class="v tabular">${sum.avg_sale_price ? formatINR(sum.avg_sale_price, { compact: true }) : "—"}</div></div>
      </div>

      <div class="card filter-bar">
        <input class="input" id="f-search" type="search" placeholder="Search player, dept, specialty, team…" value="${esc(filterState.search)}" />
        <select class="select" id="f-status">
          <option value="ALL" ${filterState.status === "ALL" ? "selected" : ""}>All Status</option>
          <option value="UPCOMING" ${filterState.status === "UPCOMING" ? "selected" : ""}>Upcoming</option>
          <option value="LIVE" ${filterState.status === "LIVE" ? "selected" : ""}>Live</option>
          <option value="SOLD" ${filterState.status === "SOLD" ? "selected" : ""}>Sold</option>
          <option value="UNSOLD" ${filterState.status === "UNSOLD" ? "selected" : ""}>Unsold</option>
        </select>
        <select class="select" id="f-role">
          <option value="ALL" ${filterState.role === "ALL" ? "selected" : ""}>All Roles</option>
          <option value="Batsman" ${filterState.role === "Batsman" ? "selected" : ""}>Batsman</option>
          <option value="Bowler" ${filterState.role === "Bowler" ? "selected" : ""}>Bowler</option>
          <option value="All-Rounder" ${filterState.role === "All-Rounder" ? "selected" : ""}>All-Rounder</option>
          <option value="Wicketkeeper" ${filterState.role === "Wicketkeeper" ? "selected" : ""}>Wicketkeeper</option>
        </select>
        <select class="select" id="f-dept">
          <option value="ALL" ${filterState.dept === "ALL" ? "selected" : ""}>All Departments</option>
          ${depts.map((d) => `<option value="${esc(d)}" ${filterState.dept === d ? "selected" : ""}>${esc(d)}</option>`).join("")}
        </select>
        <select class="select" id="f-sort">
          <option value="lot" ${filterState.sort === "lot" ? "selected" : ""}>Sort: Lot #</option>
          <option value="base_desc" ${filterState.sort === "base_desc" ? "selected" : ""}>Base Price (High→Low)</option>
          <option value="sold_desc" ${filterState.sort === "sold_desc" ? "selected" : ""}>Sold Price (High→Low)</option>
          <option value="name" ${filterState.sort === "name" ? "selected" : ""}>Name (A–Z)</option>
          <option value="status" ${filterState.sort === "status" ? "selected" : ""}>Status</option>
        </select>
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-size:0.8rem;color:var(--text-muted)">
        <span id="players-count"></span>
        <span>Tip: Unsold players can be re-queued right from this table.</span>
      </div>

      <div class="card table-scroll">
        <table class="data-table">
          <thead>
            <tr>
              <th>Lot</th>
              <th>Player</th>
              <th>Dept / Year</th>
              <th>Role</th>
              <th>Stats</th>
              <th>Base Price</th>
              <th>Final Price</th>
              <th>Team</th>
              <th>Status / Action</th>
            </tr>
          </thead>
          <tbody id="players-tbody"></tbody>
        </table>
      </div>
    </div>
  `;

  container.querySelector("#f-search")?.addEventListener("input", (e) => {
    filterState.search = e.target.value;
    renderRows();
  });
  container.querySelector("#f-status")?.addEventListener("change", (e) => {
    filterState.status = e.target.value;
    renderRows();
  });
  container.querySelector("#f-role")?.addEventListener("change", (e) => {
    filterState.role = e.target.value;
    renderRows();
  });
  container.querySelector("#f-dept")?.addEventListener("change", (e) => {
    filterState.dept = e.target.value;
    renderRows();
  });
  container.querySelector("#f-sort")?.addEventListener("change", (e) => {
    filterState.sort = e.target.value;
    renderRows();
  });
  container.querySelector("#btn-reauction-all")?.addEventListener("click", async () => {
    try {
      const res = await store.api("/api/admin/player/reauction-all", { method: "POST" });
      toast(`Re-queued ${res.count} unsold players back to the pool.`, "success");
    } catch (err) {
      toast(err.message, "error");
    }
  });

  renderRows();
}
