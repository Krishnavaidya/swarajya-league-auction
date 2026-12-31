// Pure Web Audio API Sports Auction Sound Engine (works completely offline)

const STORAGE_KEY = "swarajya_sfx_settings";

const defaults = {
  enabled: true,
  gavel: true,
  bid: true,
  tick: true,
};

function loadPrefs() {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") };
  } catch {
    return { ...defaults };
  }
}

class AuctionAudio {
  constructor() {
    this.prefs = loadPrefs();
    this.ctx = null;
  }

  savePrefs() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.prefs));
    } catch {
      // ignore storage errors
    }
  }

  ensureCtx() {
    if (!this.prefs.enabled) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggleEnabled() {
    this.prefs.enabled = !this.prefs.enabled;
    this.savePrefs();
    if (this.prefs.enabled) {
      this.ensureCtx();
      this.playBid();
    }
    return this.prefs.enabled;
  }

  setPref(key, val) {
    this.prefs[key] = Boolean(val);
    this.savePrefs();
  }

  /** Crisp rising sports broadcast double-chime for a new bid */
  playBid() {
    if (!this.prefs.enabled || !this.prefs.bid) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now + i * 0.055);
      gain.gain.setValueAtTime(0.001, now + i * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.18, now + i * 0.055 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.055 + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.055);
      osc.stop(now + i * 0.055 + 0.24);
    });
  }

  /** Gavel slam + triumphant stadium chord for SOLD! */
  playSold() {
    if (!this.prefs.enabled || !this.prefs.gavel) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Sub-bass gavel thump
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = "sine";
    sub.frequency.setValueAtTime(155, now);
    sub.frequency.exponentialRampToValueAtTime(42, now + 0.19);
    subGain.gain.setValueAtTime(0.55, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.36);

    // 2. Woody gavel crack (filtered noise burst)
    const bufferSize = Math.floor(ctx.sampleRate * 0.08);
    const noiseBuf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const out = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) out[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.22));
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuf;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1150, now);
    filter.Q.setValueAtTime(1.6, now);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.45, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);

    // 3. Second quick gavel tap + celebratory fanfare chord (C5-E5-G5-C6)
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      const t = now + 0.14 + idx * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(2400, t);
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(0.11, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.85);
      osc.connect(lp);
      lp.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.88);
    });
  }

  /** Low descending buzz for UNSOLD */
  playUnsold() {
    if (!this.prefs.enabled || !this.prefs.gavel) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.linearRampToValueAtTime(135, now + 0.38);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(700, now);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
    osc.connect(lp);
    lp.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.46);
  }

  /** Timer tick (higher sharp tone when <= 5s) */
  playTick(urgent = false) {
    if (!this.prefs.enabled || !this.prefs.tick) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = urgent ? "square" : "sine";
    osc.frequency.setValueAtTime(urgent ? 1020 : 660, now);
    gain.gain.setValueAtTime(urgent ? 0.09 : 0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (urgent ? 0.09 : 0.045));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  /** Countdown expired buzzer */
  playBuzzer() {
    if (!this.prefs.enabled || !this.prefs.tick) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [0, 0.18].forEach((offset) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(440, now + offset);
      gain.gain.setValueAtTime(0.09, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.15);
    });
  }
}

export const audio = new AuctionAudio();
