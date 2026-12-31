// Zero-dependency broadcast confetti cannons for SOLD celebrations

let animId = null;
let particles = [];

export function fireConfetti(accentColor = "#ff6b1a") {
  const canvas = document.getElementById("confetti-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const colors = [accentColor, "#f5b93b", "#ff6b1a", "#ffffff", "#22d3ee", "#10b981"];

  const burst = (ox, oy, count, dir) => {
    for (let i = 0; i < count; i++) {
      const angle = dir + (Math.random() - 0.5) * 1.15;
      const speed = 7 + Math.random() * 14;
      particles.push({
        x: ox,
        y: oy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - Math.random() * 4,
        w: 6 + Math.random() * 8,
        h: 4 + Math.random() * 6,
        color: colors[Math.floor(Math.random() * colors.length)],
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.28,
        gravity: 0.28 + Math.random() * 0.1,
        life: 1,
        decay: 0.0055 + Math.random() * 0.0045,
      });
    }
  };

  // Dual side cannons + top shower
  burst(20, h * 0.62, 75, -0.75);
  burst(w - 20, h * 0.62, 75, -Math.PI + 0.75);
  burst(w * 0.5, 40, 60, Math.PI * 0.5);

  if (animId) return;

  const step = () => {
    ctx.clearRect(0, 0, w, h);
    particles = particles.filter((p) => p.life > 0 && p.y < h + 40);
    for (const p of particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += p.gravity;
      p.vx *= 0.99;
      p.rot += p.vr;
      p.life -= p.decay;

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    if (particles.length > 0) {
      animId = requestAnimationFrame(step);
    } else {
      animId = null;
      ctx.clearRect(0, 0, w, h);
    }
  };
  animId = requestAnimationFrame(step);
}
