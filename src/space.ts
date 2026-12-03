import { clamp, dither, grain, noise, random, smooth, type RGB } from './pixel';

const MARGIN = 49;
const starColors: RGB[] = [[151, 174, 231], [237, 191, 176], [150, 214, 219], [212, 199, 234], [246, 228, 198]];

export function makeStarfield(width: number, height: number) {
  const w = width + MARGIN * 2, h = height + MARGIN * 2;
  const pixels = new Uint8ClampedArray(w * h * 3);
  const rand = random(702114);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = (x - MARGIN) / width, v = (y - MARGIN) / height;
      const a = u * 6.7, b = v * 5.2;
      const domain = grain(a * 0.81 + 3, b * 0.7, 40);
      const folds = grain(a + domain * 2.4, b * 1.77 + domain * 2.2, 45);
      const fibers = grain(a * 1.1 + b * 0.41, b * 2.45 + folds, 57);
      const brow = Math.exp(-(((v - 0.19 - u * 0.52 - Math.sin(u * 7) * 0.1) / 0.17) ** 2));
      const lower = Math.exp(-(((v - 0.93 + (u - 0.83) * 0.47) / 0.25) ** 2) - (((u - 0.88) / 0.42) ** 2));
      const upper = Math.exp(-(((u - 0.75) / 0.37) ** 2) - (((v - 0.03) / 0.32) ** 2));
      const dust = brow * smooth(0.27, 0.77, folds) * (0.53 + fibers * 0.55);
      const cold = lower * smooth(0.22, 0.76, fibers) + upper * folds * 0.27;
      const veil = Math.exp(-(((u - 0.49) / 0.52) ** 2) - (((v - 0.49) / 0.66) ** 2));
      const lane = 1 - smooth(0.18, 0.65, grain(a * 2.3 + b * 0.7, b * 1.8, 24)) * 0.39;
      const q = dither(x, y) * 1.7 + (noise(a * 24, b * 28, 12) - 0.5) * 1.4;
      const i = (x + y * w) * 3;
      pixels[i] = 5 + (dust * 56 + cold * 16 + veil * 5) * lane + q;
      pixels[i + 1] = 6 + (dust * 24 + cold * 42 + veil * 5) * lane + q;
      pixels[i + 2] = 15 + (dust * 69 + cold * 66 + veil * 8) * lane + q;
    }
  }

  function spark(x: number, y: number, tint: RGB, brightness: number) {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = (x + y * w) * 3;
    for (let channel = 0; channel < 3; channel++) {
      pixels[i + channel] = Math.min(248, pixels[i + channel] + tint[channel] * brightness);
    }
  }

  const count = Math.round(w * h / 234);
  for (let j = 0; j < count; j++) {
    const u = rand(), v = rand();
    const x = Math.floor(u * w), y = Math.floor(v * h);
    const draw = rand();
    const tint = starColors[Math.floor(rand() * starColors.length)];
    const brilliance = (0.13 + draw ** 3 * 0.8) * (0.71 + rand() * 0.29);
    spark(x, y, tint, brilliance);
    if (draw > 0.964) {
      spark(x - 1, y, tint, brilliance * 0.22);
      spark(x + 1, y, tint, brilliance * 0.22);
      spark(x, y - 1, tint, brilliance * 0.32);
      spark(x, y + 1, tint, brilliance * 0.25);
    } else if (draw > 0.91) {
      spark(x + 1, y, tint, brilliance * 0.29);
    }
  }

  for (const [u, v, hue, spread] of [[0.134, 0.257, 0, 3], [0.803, 0.142, 1, 3], [0.883, 0.749, 2, 3],
    [0.237, 0.807, 3, 2], [0.669, 0.872, 4, 2], [0.25, 0.095, 0, 2]]) {
    const x = Math.round(u * width + MARGIN), y = Math.round(v * height + MARGIN);
    const tint = starColors[hue];
    for (let dy = -spread - 2; dy <= spread + 2; dy++) {
      for (let dx = -spread - 2; dx <= spread + 2; dx++) {
        const radius = Math.hypot(dx, dy);
        const glow = Math.exp(-radius * 1.2) * 0.39;
        const flare = (dx === 0 || dy === 0) ? Math.max(0, 0.63 - radius / (spread + 2.1)) : 0;
        spark(x + dx, y + dy, tint, glow + flare);
      }
    }
  }

  return {
    pixels,
    index(x: number, y: number) {
      const sx = clamp(Math.round(x) + MARGIN, 0, w - 1);
      const sy = clamp(Math.round(y) + MARGIN, 0, h - 1);
      return (sx + sy * w) * 3;
    }
  };
}
