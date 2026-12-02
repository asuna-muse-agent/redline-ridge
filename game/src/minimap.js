// The minimap for REDLINE RIDGE: the track's centre line drawn small, with
// a dot for every car — the player bright, the rivals dimmer — so the shape
// of the circuit and the shape of the race are visible at a glance.
export function createMinimap(canvas, track) {
  const ctx = canvas.getContext('2d');
  const samples = [];
  for (let i = 0; i < 160; i += 1) {
    const p = track.pointAt(i / 160);
    samples.push([p.x, p.z]);
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of samples) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  const pad = 14;
  const w = canvas.width;
  const h = canvas.height;
  const scale = Math.min((w - pad * 2) / (maxX - minX), (h - pad * 2) / (maxZ - minZ));
  const ox = (w - (maxX - minX) * scale) / 2 - minX * scale;
  const oz = (h - (maxZ - minZ) * scale) / 2 - minZ * scale;
  const toXY = (x, z) => [ox + x * scale, oz + z * scale];

  return {
    draw(cars) {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(8, 12, 24, 0.72)';
      ctx.beginPath();
      ctx.roundRect(0, 0, w, h, 10);
      ctx.fill();
      // Track outline.
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 5;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      samples.forEach(([x, z], i) => {
        const [px, py] = toXY(x, z);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.stroke();
      ctx.strokeStyle = '#2b3a55';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      // Start line.
      const [sx, sy] = toXY(samples[0][0], samples[0][1]);
      ctx.fillStyle = '#ffe14d';
      ctx.fillRect(sx - 4, sy - 4, 8, 8);
      // Car dots, rivals first so the player sits on top.
      for (const car of cars) {
        if (car.isPlayer) continue;
        const [px, py] = toXY(car.x, car.z);
        ctx.fillStyle = '#ff5a5a';
        ctx.beginPath();
        ctx.arc(px, py, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      const player = cars.find((c) => c.isPlayer);
      if (player) {
        const [px, py] = toXY(player.x, player.z);
        ctx.fillStyle = '#ffe14d';
        ctx.beginPath();
        ctx.arc(px, py, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#111111';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    },
  };
}
