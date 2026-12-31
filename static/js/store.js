// Central WebSocket + REST store for real-time auction synchronization

const TOKEN_KEY = "swarajya_admin_token";

class AuctionStore {
  constructor() {
    this.state = null;
    this.connected = false;
    this.info = null;
    this.listeners = new Set();
    this.eventListeners = new Set();
    this.timerListeners = new Set();
    this.ws = null;
    this.reconnectDelay = 800;
    this.pingTimer = null;
    this.adminToken = localStorage.getItem(TOKEN_KEY) || "";
    this.clockOffset = 0; // server_time - local_time (seconds)
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onEvent(fn) {
    this.eventListeners.add(fn);
    return () => this.eventListeners.delete(fn);
  }

  onTimer(fn) {
    this.timerListeners.add(fn);
    return () => this.timerListeners.delete(fn);
  }

  emitChange() {
    for (const fn of this.listeners) fn(this.state, this.connected);
  }

  emitEvent(ev) {
    for (const fn of this.eventListeners) fn(ev);
  }

  emitTimer(timer, expired, tick) {
    for (const fn of this.timerListeners) fn(timer, expired, tick);
  }

  setToken(token) {
    this.adminToken = token || "";
    if (this.adminToken) localStorage.setItem(TOKEN_KEY, this.adminToken);
    else localStorage.removeItem(TOKEN_KEY);
  }

  getTeamById(id) {
    return this.state?.teams?.find((t) => t.id === id) || null;
  }

  getPlayerById(id) {
    return this.state?.players?.find((p) => p.id === id) || null;
  }

  getLiveTimerRemaining() {
    const t = this.state?.current_auction?.timer;
    if (!t) return 0;
    if (t.running && t.end_time) {
      const serverNow = Date.now() / 1000 + this.clockOffset;
      return Math.max(0, Number(t.end_time) - serverNow);
    }
    return Math.max(0, Number(t.remaining || 0));
  }

  async init() {
    try {
      const [stateRes, infoRes] = await Promise.all([fetch("/api/state"), fetch("/api/info")]);
      if (stateRes.ok) {
        const s = await stateRes.json();
        if (s.server_time) this.clockOffset = s.server_time - Date.now() / 1000;
        this.state = s;
      }
      if (infoRes.ok) {
        this.info = await infoRes.json();
      }
    } catch {
      // will retry via WS
    }
    this.emitChange();
    this.connectWS();
  }

  connectWS() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return;
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${proto}//${location.host}/ws`);
    this.ws = ws;

    ws.onopen = () => {
      this.connected = true;
      this.reconnectDelay = 800;
      this.emitChange();
      clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) ws.send("ping");
      }, 25000);
    };

    ws.onmessage = (msg) => {
      let data;
      try {
        data = JSON.parse(msg.data);
      } catch {
        return;
      }
      if (data.type === "state_update" && data.state) {
        if (data.state.server_time) this.clockOffset = data.state.server_time - Date.now() / 1000;
        this.state = data.state;
        this.emitChange();
        if (data.event) this.emitEvent(data.event);
      } else if (data.type === "timer_update" && this.state) {
        if (data.server_time) this.clockOffset = data.server_time - Date.now() / 1000;
        this.state.current_auction.timer = data.timer;
        this.emitTimer(data.timer, Boolean(data.expired), data.tick);
      } else if (data.type === "pong" && data.server_time) {
        this.clockOffset = data.server_time - Date.now() / 1000;
      }
    };

    ws.onclose = () => {
      this.connected = false;
      clearInterval(this.pingTimer);
      this.emitChange();
      setTimeout(() => this.connectWS(), this.reconnectDelay);
      this.reconnectDelay = Math.min(8000, Math.round(this.reconnectDelay * 1.5));
    };

    ws.onerror = () => {
      ws.close();
    };
  }

  async api(path, opts = {}) {
    const headers = { ...(opts.headers || {}) };
    if (this.adminToken) headers["X-Admin-Token"] = this.adminToken;
    let body = opts.body;
    if (body && !(body instanceof FormData)) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(body);
    }
    const res = await fetch(path, { ...opts, headers, body });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401 && path !== "/api/admin/login") {
        this.setToken("");
        this.emitEvent({ kind: "AUTH_EXPIRED" });
      }
      throw new Error(data.detail || `Request failed (${res.status})`);
    }
    if (data.state) {
      if (data.state.server_time) this.clockOffset = data.state.server_time - Date.now() / 1000;
      this.state = data.state;
      this.emitChange();
    }
    return data;
  }

  async verifyAdmin() {
    if (!this.adminToken) return false;
    try {
      await this.api("/api/admin/verify");
      return true;
    } catch {
      return false;
    }
  }
}

export const store = new AuctionStore();
