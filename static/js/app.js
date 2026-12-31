import { audio } from "./audio.js";
import { fireConfetti } from "./confetti.js";
import { formatINR } from "./format.js";
import { store } from "./store.js";
import { renderAdminView, updateAdminTimerDOM } from "./views/admin.js";
import { renderHomeView } from "./views/home.js";
import { flashLiveBid, renderLiveView, updateLiveTimerDOM } from "./views/live.js";
import { renderPlayersView } from "./views/players.js";
import { renderPresentView, stepDeck } from "./views/present.js";
import { renderTeamsView } from "./views/teams.js";

const mainEl = document.getElementById("app-main");
const connBadge = document.getElementById("conn-badge");
const soundBtn = document.getElementById("sound-toggle-btn");
const soundIcon = document.getElementById("sound-icon");
const soundLabel = document.getElementById("sound-label");
const toastRoot = document.getElementById("toast-root");
const modalRoot = document.getElementById("modal-root");

let currentRoute = location.pathname;
let lastTickPlayed = null;

function normalizeRoute(path) {
  if (path === "/live" || path === "/present" || path === "/admin" || path === "/teams" || path === "/players") return path;
  return "/";
}

function toast(message, type = "info") {
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = message;
  toastRoot.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transition = "opacity 0.25s ease";
    setTimeout(() => el.remove(), 260);
  }, 3400);
}

function openModal(title, bodyHTML, wide = false) {
  modalRoot.hidden = false;
  modalRoot.innerHTML = `
    <div class="modal-box ${wide ? "wide" : ""}" role="dialog" aria-modal="true">
      <div class="modal-head">
        <h3>${title}</h3>
        <button class="btn btn-sm btn-ghost" id="modal-close-x" aria-label="Close">✕</button>
      </div>
      <div>${bodyHTML}</div>
    </div>
  `;
  modalRoot.querySelector("#modal-close-x")?.addEventListener("click", closeModal);
  modalRoot.onclick = (e) => {
    if (e.target === modalRoot) closeModal();
  };
}

function closeModal() {
  modalRoot.hidden = true;
  modalRoot.innerHTML = "";
}

function syncSoundUI() {
  const on = audio.prefs.enabled;
  soundIcon.textContent = on ? "🔊" : "🔇";
  soundLabel.textContent = on ? "SFX" : "Muted";
  soundBtn.classList.toggle("muted", !on);
}

function toggleSound() {
  const on = audio.toggleEnabled();
  syncSoundUI();
  toast(on ? "Sound effects enabled" : "Sound effects muted", "info");
  return on;
}

function isFullscreen() {
  return Boolean(document.fullscreenElement || document.body.classList.contains("live-fullscreen"));
}

async function toggleFullscreen() {
  const next = !isFullscreen();
  document.body.classList.toggle("live-fullscreen", next);
  try {
    if (next && document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen();
    } else if (!next && document.fullscreenElement && document.exitFullscreen) {
      await document.exitFullscreen();
    }
  } catch {
    // Fallback CSS fullscreen already applied
  }
  if (currentRoute === "/live") render();
}

document.addEventListener("fullscreenchange", () => {
  if (!document.fullscreenElement) {
    document.body.classList.remove("live-fullscreen");
    if (currentRoute === "/live") render();
  }
});

document.addEventListener("keydown", (e) => {
  const inInput = ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName);
  if (e.key === "Escape" && !modalRoot.hidden) {
    closeModal();
    return;
  }
  if (inInput) return;

  if ((currentRoute === "/live" || currentRoute === "/present") && (e.key === "f" || e.key === "F")) {
    toggleFullscreen();
    return;
  }
  if (currentRoute === "/present") {
    if (e.key === "ArrowRight" || e.key === " ") {
      e.preventDefault();
      stepDeck(mainEl, store, helpers, 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      stepDeck(mainEl, store, helpers, -1);
    }
    return;
  }
  if (store.adminToken && (currentRoute === "/admin" || currentRoute === "/live")) {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      store.api("/api/admin/player/prev", { method: "POST" }).catch((err) => toast(err.message, "error"));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      store.api("/api/admin/player/next", { method: "POST" }).catch((err) => toast(err.message, "error"));
    } else if (currentRoute === "/admin" && (e.key === "r" || e.key === "R")) {
      store.api("/api/admin/player/random", { method: "POST", body: {} }).catch((err) => toast(err.message, "error"));
    } else if (currentRoute === "/admin" && (e.key === "u" || e.key === "U")) {
      store.api("/api/admin/undo", { method: "POST" }).catch((err) => toast(err.message, "error"));
    } else if (currentRoute === "/admin" && e.key === " ") {
      e.preventDefault();
      const running = store.state?.current_auction?.timer?.running;
      store.api("/api/admin/timer", { method: "POST", body: { action: running ? "pause" : "start" } }).catch(() => {});
    }
  }
});

function navigate(path) {
  const next = normalizeRoute(path);
  if (next !== currentRoute) {
    history.pushState({}, "", next);
    currentRoute = next;
    document.body.classList.remove("live-fullscreen");
    render();
    window.scrollTo({ top: 0, behavior: "instant" });
  }
}

const helpers = {
  toast,
  openModal,
  closeModal,
  navigate,
  audio,
  toggleSound,
  syncSoundUI,
  toggleFullscreen,
  isFullscreen,
};

function updateNavActive() {
  document.querySelectorAll(".nav-link").forEach((a) => {
    a.classList.toggle("active", a.dataset.route === currentRoute);
  });
}

function render() {
  updateNavActive();
  const title = store.state?.meta?.title || "Swarajya League SSGMCE";
  document.title =
    currentRoute === "/live" ? `LIVE — ${title}` :
    currentRoute === "/present" ? `Presentation Deck — ${title}` :
    currentRoute === "/admin" ? `Admin — ${title}` :
    currentRoute === "/teams" ? `Teams — ${title}` :
    currentRoute === "/players" ? `Players — ${title}` :
    `${title} — Live Player Auction`;

  // Preserve scroll/focus during admin edits or search typing on live WebSocket updates
  const activeEl = document.activeElement;
  if (activeEl && ["INPUT", "TEXTAREA", "SELECT"].includes(activeEl.tagName)) {
    if (currentRoute === "/admin" && activeEl.closest("#settings-form, .js-team-form")) return;
    if (activeEl.id === "f-search" || activeEl.id === "queue-search" || activeEl.id === "custom-bid-amt") return;
  }

  if (currentRoute === "/live") renderLiveView(mainEl, store, helpers);
  else if (currentRoute === "/present") renderPresentView(mainEl, store, helpers);
  else if (currentRoute === "/admin") renderAdminView(mainEl, store, helpers);
  else if (currentRoute === "/teams") renderTeamsView(mainEl, store, helpers);
  else if (currentRoute === "/players") renderPlayersView(mainEl, store, helpers);
  else renderHomeView(mainEl, store, helpers);
}

// Intercept SPA links
document.addEventListener("click", (e) => {
  const link = e.target.closest("a[data-link]");
  if (!link) return;
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
  e.preventDefault();
  navigate(link.getAttribute("href"));
});

window.addEventListener("popstate", () => {
  currentRoute = normalizeRoute(location.pathname);
  render();
});

soundBtn.addEventListener("click", toggleSound);

// Real-time store updates
store.onChange((_state, connected) => {
  connBadge.className = `conn-badge ${connected ? "online" : "offline"}`;
  connBadge.querySelector(".conn-text").textContent = connected ? "Live" : "Offline";
  render();
});

// Real-time broadcast events (SFX + Confetti + Visual Flash!)
store.onEvent((ev) => {
  if (!ev) return;
  if (ev.kind === "SOLD" && !ev.review) {
    audio.playSold();
    fireConfetti(ev.team_color || "#10b981");
    setTimeout(() => fireConfetti(ev.team_color || "#f5b93b"), 450);
    toast(`SOLD! ${ev.player_name} → ${ev.team_name} for ${formatINR(ev.price)}`, "success");
  } else if (ev.kind === "UNSOLD" && !ev.review) {
    audio.playUnsold();
    toast(`${ev.player_name} went UNSOLD.`, "info");
  } else if (ev.kind === "REVIEW") {
    // Silent review of previous SOLD/UNSOLD player (no confetti/gavel replay)
  } else if (ev.kind === "BID") {
    audio.playBid();
    if (currentRoute === "/live") flashLiveBid(mainEl);
  } else if (ev.kind === "AUTH_EXPIRED") {
    toast("Admin session expired — please log in again.", "error");
    if (currentRoute === "/admin") render();
  } else if (ev.kind === "UNDO") {
    toast(`Reverted: ${ev.label}`, "info");
  }
});

// Server timer sync & urgent audio ticks
store.onTimer((_timer, expired, tick) => {
  if (currentRoute === "/live") updateLiveTimerDOM(mainEl, store);
  if (currentRoute === "/admin") updateAdminTimerDOM(mainEl, store);
  if (expired) {
    audio.playBuzzer();
    lastTickPlayed = null;
  } else if (typeof tick === "number" && tick !== lastTickPlayed && tick > 0) {
    lastTickPlayed = tick;
    if (tick <= 5 || tick === 10) audio.playTick(tick <= 5);
  }
});

// Smooth 60fps local animation loop for countdown ring while running
setInterval(() => {
  if (!store.state?.current_auction?.timer?.running) return;
  if (currentRoute === "/live") updateLiveTimerDOM(mainEl, store);
  if (currentRoute === "/admin") updateAdminTimerDOM(mainEl, store);
}, 120);

currentRoute = normalizeRoute(location.pathname);
syncSoundUI();
render();
store.init();
