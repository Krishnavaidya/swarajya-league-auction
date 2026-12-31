// Indian currency formatting, role styling, HTML escaping, and SVG player avatar fallbacks

export function esc(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Format integer Rupees in crisp Indian Crores / Lakhs notation.
 * Examples: 1100000000 -> "₹110 Cr", 125000000 -> "₹12.50 Cr", 8000000 -> "₹80 L"
 */
export function formatINR(amount, opts = {}) {
  const n = Math.round(Number(amount) || 0);
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs === 0) return "₹0";
  if (abs >= 1_00_00_000) {
    const cr = abs / 1_00_00_000;
    if (opts.compact) {
      return `${sign}₹${Number.isInteger(cr) ? cr : cr.toFixed(cr * 10 % 1 === 0 ? 1 : 2)} Cr`;
    }
    return `${sign}₹${Number.isInteger(cr) ? cr : cr.toFixed(2)} Cr`;
  }
  if (abs >= 1_00_000) {
    const lk = abs / 1_00_000;
    return `${sign}₹${Number.isInteger(lk) ? lk : lk.toFixed(1)} L`;
  }
  return `${sign}₹${abs.toLocaleString("en-IN")}`;
}

export function formatExactINR(amount) {
  const n = Math.round(Number(amount) || 0);
  return `₹${n.toLocaleString("en-IN")}`;
}

export function parsePriceInput(raw) {
  if (raw == null) return 0;
  const s = String(raw).trim().toLowerCase().replace(/[₹,\s]/g, "");
  if (!s) return 0;
  const m = s.match(/(\d+(?:\.\d+)?)/);
  if (!m) return 0;
  const num = parseFloat(m[1]);
  if (s.includes("cr") || s.includes("crore")) return Math.round(num * 1_00_00_000);
  if (s.includes("lakh") || s.includes("lac") || s.endsWith("l")) return Math.round(num * 1_00_000);
  if (num >= 100000) return Math.round(num);
  if (num >= 5) return Math.round(num * 1_00_000);
  return Math.round(num * 1_00_00_000);
}

export function roleClass(role) {
  const r = String(role || "").toLowerCase();
  if (r.includes("bat")) return "badge-batsman";
  if (r.includes("bowl")) return "badge-bowler";
  if (r.includes("keep") || r === "wk") return "badge-wicketkeeper";
  return "badge-all-rounder";
}

export function statusClass(status) {
  const s = String(status || "").toUpperCase();
  if (s === "SOLD") return "badge-sold";
  if (s === "UNSOLD") return "badge-unsold";
  if (s === "LIVE") return "badge-live";
  return "badge-upcoming";
}

export function formatTime(ts) {
  if (!ts) return "";
  const d = new Date(ts * 1000);
  return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
}

const ROLE_COLORS = {
  Batsman: ["#f5b93b", "#ff6b1a"],
  Bowler: ["#22d3ee", "#3b82f6"],
  "All-Rounder": ["#ff6b1a", "#ec4899"],
  Wicketkeeper: ["#10b981", "#06b6d4"],
};

export function getPlayerAvatar(player) {
  if (player?.photo_url && String(player.photo_url).trim()) {
    return String(player.photo_url).trim();
  }
  const role = player?.role || "All-Rounder";
  const [c1, c2] = ROLE_COLORS[role] || ["#f5b93b", "#ff6b1a"];
  const parts = String(player?.name || "SL").trim().split(/\s+/);
  const initials = ((parts[0]?.[0] || "") + (parts[1]?.[0] || parts[0]?.[1] || "")).toUpperCase();
  const lot = player?.lot_no ? `#${player.lot_no}` : "";
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 320 360'>
    <defs>
      <linearGradient id='bg' x1='0' y1='0' x2='1' y2='1'>
        <stop offset='0%' stop-color='#132245'/>
        <stop offset='100%' stop-color='#060c1d'/>
      </linearGradient>
      <radialGradient id='glow' cx='50%' cy='34%' r='52%'>
        <stop offset='0%' stop-color='${c1}' stop-opacity='0.42'/>
        <stop offset='100%' stop-color='${c2}' stop-opacity='0'/>
      </radialGradient>
      <linearGradient id='acc' x1='0' y1='0' x2='1' y2='1'>
        <stop offset='0%' stop-color='${c1}'/>
        <stop offset='100%' stop-color='${c2}'/>
      </linearGradient>
    </defs>
    <rect width='320' height='360' fill='url(#bg)'/>
    <rect width='320' height='360' fill='url(#glow)'/>
    <path d='M0 290 L320 240 L320 360 L0 360 Z' fill='${c1}' fill-opacity='0.09'/>
    <circle cx='160' cy='128' r='54' fill='#0d1936' stroke='url(#acc)' stroke-width='4'/>
    <path d='M68 320 C68 238 112 204 160 204 C208 204 252 238 252 320 Z' fill='#0d1936' stroke='url(#acc)' stroke-width='4'/>
    <text x='160' y='142' font-family='Arial Black, Impact, sans-serif' font-size='44' font-weight='900' fill='#ffffff' text-anchor='middle' letter-spacing='2'>${initials}</text>
    <text x='160' y='282' font-family='Arial, sans-serif' font-size='18' font-weight='700' fill='${c1}' text-anchor='middle' letter-spacing='4'>${role.toUpperCase()}</text>
    ${lot ? `<text x='160' y='314' font-family='Consolas, monospace' font-size='16' font-weight='700' fill='#94a3b8' text-anchor='middle'>LOT ${lot}</text>` : ""}
  </svg>`;
  return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
}
