export const LOOP = 120;
export const TAU = Math.PI * 2;
export type RGB = [number, number, number];

export const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const fract = (x: number) => x - Math.floor(x);

export function smooth(lo: number, hi: number, x: number) {
  const t = clamp((x - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
}

export function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t ^= t + Math.imul(t ^ t >>> 7, 61 | t);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function hash(x: number, y: number, seed: number) {
  let n = Math.imul(x | 0, 1597334677) ^ Math.imul(y | 0, 3812015801) ^ Math.imul(seed, 747796405);
  n = Math.imul(n ^ n >>> 16, 0x7feb352d);
  n = Math.imul(n ^ n >>> 15, 0x846ca68b);
  return ((n ^ n >>> 16) >>> 0) / 4294967295;
}

export function noise(x: number, y: number, seed: number, repeat = 0) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const left = repeat ? ((ix % repeat) + repeat) % repeat : ix;
  const right = repeat ? (left + 1) % repeat : ix + 1;
  return lerp(lerp(hash(left, iy, seed), hash(right, iy, seed), u),
    lerp(hash(left, iy + 1, seed), hash(right, iy + 1, seed), u), v);
}

export function grain(x: number, y: number, seed: number) {
  return noise(x, y, seed) * 0.6 + noise(x * 2.05, y * 2.05, seed + 13) * 0.27 +
    noise(x * 4.12, y * 4.12, seed + 31) * 0.13;
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const dither = (x: number, y: number) => (BAYER[(x & 3) + ((y & 3) << 2)] + 0.5) / 16 - 0.5;

export function layer(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { alpha: false })!;
  context.imageSmoothingEnabled = false;
  return { canvas, context };
}

export function ramp(stops: RGB[], t: number): RGB {
  const index = clamp(t) * (stops.length - 1);
  const a = Math.min(Math.floor(index), stops.length - 2), v = index - a;
  return [
    lerp(stops[a][0], stops[a + 1][0], v),
    lerp(stops[a][1], stops[a + 1][1], v),
    lerp(stops[a][2], stops[a + 1][2], v)
  ];
}
