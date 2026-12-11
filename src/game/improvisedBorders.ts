// Ownership-only texture for invented partitions; real borders and coasts stay fixed.
const hash = (x: number, y: number, seed: number) => {
  let v = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ seed;
  v = Math.imul(v ^ (v >>> 13), 1274126177);
  return ((v ^ (v >>> 16)) >>> 0) / 4294967295 * 2 - 1;
};

// Piecewise-linear noise gives pointed ridges, rather than smooth sinusoidal waves.
function ridge(x: number, y: number, seed: number) {
  const ix = Math.floor(x), iy = Math.floor(y), u = x - ix, v = y - iy;
  const a = hash(ix, iy, seed), d = hash(ix + 1, iy + 1, seed);
  return u > v
    ? a * (1 - u) + hash(ix + 1, iy, seed) * (u - v) + d * v
    : a * (1 - v) + hash(ix, iy + 1, seed) * (v - u) + d * u;
}

export function textureImprovisedBorders(
  owner: Int16Array, land: Uint8Array, w: number, h: number,
  names: readonly string[], seed: number, protectedOwners: readonly number[] = [],
  enclave?: readonly number[],
) {
  const protectedSet = new Set(protectedOwners);
  const tribes = new Set(names.flatMap((name, id) => /\bTribes\b/.test(name) && !protectedSet.has(id) ? [id] : []));
  const original = owner.slice();
  const reach = Math.max(4, Math.min(w, h) * 0.018);
  const field = (x: number, y: number, salt: number) =>
    ridge(x / (reach * 3), y / (reach * 3), seed ^ salt) * 0.7 +
    ridge(x / reach, y / reach, seed ^ (salt + 7919)) * 0.22 +
    ridge(x / (reach * 0.3), y / (reach * 0.3), seed ^ (salt + 104729)) * 0.08;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, current = original[i];
    if (!land[i] || current < 0 || !(tribes.has(current) || enclave?.includes(current))) continue;
    const nx = Math.round(x + field(x, y, 53) * reach * 2);
    const ny = Math.round(y + field(x, y, 179) * reach * 2);
    if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
    const j = ny * w + nx, candidate = original[j];
    if (!land[j] || candidate === current || candidate < 0) continue;
    if (!(tribes.has(current) && tribes.has(candidate)) &&
        !(enclave?.includes(current) && enclave.includes(candidate))) continue;
    // Do not jump across a third country's border or across water.
    const steps = Math.max(Math.abs(nx - x), Math.abs(ny - y));
    let clear = true;
    for (let s = 1; s <= steps; s++) {
      const k = Math.round(y + (ny - y) * s / steps) * w + Math.round(x + (nx - x) * s / steps);
      if (!land[k] || (original[k] !== current && original[k] !== candidate)) { clear = false; break; }
    }
    if (clear) owner[i] = candidate;
  }
}