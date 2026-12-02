// The heads-up display for REDLINE RIDGE: big lap, speed and position
// numbers that stay off the road, a live position tower, the nitro meter,
// drift popups and the win condition spelled out on the play screen.
export function formatTime(ms) {
  if (!Number.isFinite(ms)) return '--:--.-';
  const total = ms / 1000;
  const m = Math.floor(total / 60);
  const s = total - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

export function createHud(doc) {
  const el = (id) => doc.getElementById(id);
  const hud = el('hud');
  let towerSignature = '';
  let messageTimer = 0;

  function setText(id, text) {
    const node = el(id);
    if (node && node.textContent !== text) node.textContent = text;
  }

  return {
    show() {
      hud.classList.remove('hidden');
    },
    hide() {
      hud.classList.add('hidden');
    },
    /** One frame of race state: lap, speed, position, time, nitro, tower. */
    update(s) {
      setText('hud-lap', `${Math.min(s.lap + 1, s.laps)}/${s.laps}`);
      setText('hud-speed', String(Math.round(s.speedKmh)));
      setText('hud-pos', `${s.position}/${s.total}`);
      setText('hud-time', formatTime(s.timeMs));
      setText('hud-best', `BEST ${formatTime(s.bestMs)}`);
      setText('hud-score', `SCORE ${Math.round(s.score).toLocaleString('en-US')}`);
      const speedFill = el('hud-speedfill');
      if (speedFill) speedFill.style.width = `${Math.min(100, (s.speedKmh / 240) * 100)}%`;
      const nitroFill = el('hud-nitrofill');
      if (nitroFill) {
        nitroFill.style.width = `${Math.round(s.nitroFrac * 100)}%`;
        nitroFill.classList.toggle('ready', s.nitroFrac >= 0.98);
      }
      setText('hud-nitro-label', s.nitroActive ? 'NITRO!' : s.nitroFrac >= 0.98 ? 'NITRO READY — SHIFT!' : 'NITRO');
      const drift = el('hud-drift');
      if (drift) {
        if (s.pendingDrift >= 50) {
          drift.textContent = `DRIFT +${Math.round(s.pendingDrift)}`;
          drift.classList.add('live');
        } else {
          drift.textContent = '';
          drift.classList.remove('live');
        }
      }
      // Position tower, rebuilt only when the order changes.
      const signature = s.tower.map((t) => `${t.place}:${t.name}`).join('|');
      if (signature !== towerSignature) {
        towerSignature = signature;
        const tower = el('hud-tower');
        if (tower) {
          tower.innerHTML = s.tower
            .map(
              (t) => `<div class="tower-row${t.isPlayer ? ' you' : ''}"><span class="tower-place">${t.place}</span><span class="tower-swatch" style="background:${t.color}"></span><span class="tower-name">${t.name}</span><span class="tower-gap">${t.gap}</span></div>`,
            )
            .join('');
        }
      }
    },
    /** A centre-screen callout: FINAL LAP, PHOTO FINISH, drift grades. */
    message(text, sub) {
      const node = el('hud-msg');
      if (!node) return;
      node.innerHTML = sub ? `<div class="msg-big">${text}</div><div class="msg-sub">${sub}</div>` : `<div class="msg-big">${text}</div>`;
      node.classList.add('show');
      window.clearTimeout(messageTimer);
      messageTimer = window.setTimeout(() => node.classList.remove('show'), 2400);
    },
    /** Countdown lights: 3, 2, 1, then GO. */
    countdown(value) {
      const node = el('hud-countdown');
      if (!node) return;
      if (value === null) {
        node.classList.remove('show');
        node.textContent = '';
        return;
      }
      node.textContent = value;
      node.classList.add('show');
    },
    clearCountdown() {
      const node = el('hud-countdown');
      if (node) {
        node.classList.remove('show');
        node.textContent = '';
      }
    },
  };
}
