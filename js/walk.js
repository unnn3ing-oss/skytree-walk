// Pure walking rules on the two-layer grid. Positions are web coordinates (x east, y up, z south).
export const NO = -32768;
const MAX_STEP = 0.6, RADIUS = 0.3, SUB = 0.2;

// Height of the surface a walker whose feet are at `feet` would stand on, or null.
export function heightAt(g, x, z, feet) {
  const ix = Math.floor((x - g.x0) / g.cell), iy = Math.floor((-z - g.y0) / g.cell);
  if (ix < 0 || iy < 0 || ix >= g.nx || iy >= g.ny) return null;
  const i = iy * g.nx + ix;
  let best = null;
  for (const [layer, bit] of [[g.ground, 1], [g.deck, 2]]) {
    if (g.blocked[i] & bit) continue;
    const h = layer[i] / 100;
    if (Math.abs(h - feet) <= MAX_STEP + 1e-9 && (best === null || h > best)) best = h;   // prefer the upper one, or ramps can't be climbed
  }
  return best;
}

function standing(g, x, z, feet) {
  const y = heightAt(g, x, z, feet);
  if (y === null) return null;
  for (const [dx, dz] of [[RADIUS, 0], [-RADIUS, 0], [0, RADIUS], [0, -RADIUS]])
    if (heightAt(g, x + dx, z + dz, y) === null) return null;
  return y;
}

// Move by velocity (vx, vz) for dt seconds, in small pieces so nothing is jumped over; slides along walls.
export function step(g, player, vx, vz, dt) {
  const n = Math.max(1, Math.ceil(Math.hypot(vx, vz) * dt / SUB));
  const dx = vx * dt / n, dz = vz * dt / n;
  let { x, y, z } = player;
  for (let i = 0; i < n; i++) {
    for (const [mx, mz] of [[dx, dz], [dx, 0], [0, dz]]) {
      if (!mx && !mz) continue;
      const h = standing(g, x + mx, z + mz, y);
      if (h !== null) { x += mx; z += mz; y = h; break; }
    }
  }
  return { x, y, z };
}
