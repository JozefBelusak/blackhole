import { CRITICAL_IMPACT, DISK_EDGE, INCLINATION, ROLL, traceRays } from './optics';
import { LOOP, TAU, clamp, dither, fract, grain, layer, lerp, noise, ramp, smooth, type RGB } from './pixel';
import { makeStarfield } from './space';

const INNER = 5.6;
const ANGULAR = 512;
const RADIAL = 164;
const ADVECTION_PERIOD = LOOP / 2;
const PALETTE: RGB[] = [
  [11, 6, 14], [41, 12, 27], [83, 21, 36], [148, 36, 44],
  [211, 63, 48], [247, 110, 56], [255, 164, 79], [255, 211, 127], [255, 242, 188]
];
const spectrum = new Uint8Array(256 * 3);
for (let i = 0; i < 256; i++) spectrum.set(ramp(PALETTE, i / 255), i * 3);

const currents = [
  { radius: 8.1, span: 2, turns: 16, offset: 0.21, arc: 0.095, strength: 0.24 },
  { radius: 11.7, span: 2.7, turns: 12, offset: 0.55, arc: 0.16, strength: 0.19 },
  { radius: 16.7, span: 3.2, turns: 8, offset: 0.02, arc: 0.16, strength: 0.23 },
  { radius: 23, span: 3.9, turns: 5, offset: 0.82, arc: 0.15, strength: 0.2 }
];

function diskTexture() {
  const texture = new Float32Array(RADIAL * ANGULAR);
  const speed = new Float32Array(RADIAL);
  for (let r = 0; r < RADIAL; r++) {
    const distance = lerp(INNER, DISK_EDGE, r / (RADIAL - 1));
    speed[r] = ANGULAR * 0.125 * (7.5 / distance) ** 1.33;
    for (let a = 0; a < ANGULAR; a++) {
      const angle = a / ANGULAR + Math.log(distance / INNER) * 0.24;
      const curls = noise(angle * 10, distance * 0.43, 107, 10);
      const waves = noise((angle + curls * 0.037) * 19, distance * 3.18, 86, 19);
      const jets = noise((angle + curls * 0.044) * 42, distance * 6.7, 51, 42);
      const knots = noise(angle * 9, distance * 0.87, 190, 9);
      const textureValue = 0.24 + curls * 0.24 + waves * 0.27 + jets * 0.12 + knots * 0.11 +
        smooth(0.45, 0.88, knots) * smooth(0.48, 0.87, waves) * 0.32;
      texture[a + r * ANGULAR] = textureValue;
    }
  }
  return { texture, speed };
}

const plasma = diskTexture();

interface DiskImage {
  row: Uint8Array;
  longitude: Float32Array;
  emission: Float32Array;
  opacity: Float32Array;
}

function diskImage(size: number): DiskImage {
  return {
    row: new Uint8Array(size), longitude: new Float32Array(size),
    emission: new Float32Array(size), opacity: new Float32Array(size)
  };
}

function writeIntersection(disk: DiskImage, index: number, radius: number, angle: number, x: number,
  y: number, order: number) {
  if (radius < INNER || radius >= DISK_EDGE) return;
  const s = Math.sin(angle), c = Math.cos(angle);
  const planeX = x * s, planeY = c * Math.cos(INCLINATION) - y * s * Math.sin(INCLINATION);
  const longitude = Math.atan2(planeY, planeX);
  const row = clamp(Math.round((radius - INNER) * (RADIAL - 1) / (DISK_EDGE - INNER)), 0, RADIAL - 1);
  const edges = smooth(INNER, 6.35, radius) * smooth(DISK_EDGE, 19, radius);
  const beaming = 0.94 - Math.cos(longitude) * 0.31 * (7.5 / radius) ** 0.28;
  const bands = (0.89 + 0.11 * noise(radius * 1.7, 3, 389)) * (0.965 + 0.035 * Math.sin(radius * 7.7));
  const heat = 1.42 * (8 / (radius + 1.6)) ** 0.79 * beaming * bands;
  disk.row[index] = row;
  disk.longitude[index] = fract(longitude / TAU) * ANGULAR;
  disk.emission[index] = heat * (order ? 0.92 : 1);
  disk.opacity[index] = edges * smooth(0, 0.34, heat) * (order ? 0.9 : 1);
}

function blur(input: Float32Array, width: number, height: number, radius: number) {
  const across = new Float32Array(input.length);
  const result = new Float32Array(input.length);
  const size = radius * 2 + 1;
  for (let y = 0; y < height; y++) {
    const offset = y * width;
    let sum = 0;
    for (let x = -radius; x <= radius; x++) sum += input[offset + clamp(x, 0, width - 1)];
    for (let x = 0; x < width; x++) {
      across[offset + x] = sum / size;
      sum += input[offset + Math.min(width - 1, x + radius + 1)] - input[offset + Math.max(0, x - radius)];
    }
  }
  for (let x = 0; x < width; x++) {
    let sum = 0;
    for (let y = -radius; y <= radius; y++) sum += across[x + clamp(y, 0, height - 1) * width];
    for (let y = 0; y < height; y++) {
      result[x + y * width] = sum / size;
      sum += across[x + Math.min(height - 1, y + radius + 1) * width] - across[x + Math.max(0, y - radius) * width];
    }
  }
  return result;
}

function samplePlasma(row: number, angle: number) {
  const a = Math.floor(angle);
  const offset = row * ANGULAR;
  const start = offset + (a & (ANGULAR - 1));
  const end = offset + ((a + 1) & (ANGULAR - 1));
  return lerp(plasma.texture[start], plasma.texture[end], angle - a);
}

export function makeAccretionScene(width: number, height: number, pixelsPerMass: number) {
  const { canvas, context } = layer(width, height);
  const image = context.createImageData(width, height);
  const size = width * height;
  const front = diskImage(size), back = diskImage(size);
  const background = new Uint8ClampedArray(size * 3);
  const highlight = new Float32Array(size);
  const glowMask = new Float32Array(size);
  const diskPixels: number[] = [];
  const twinkles: { pixel: number; phase: number; rate: number }[] = [];
  const stars = makeStarfield(width, height);
  const cx = width * 0.503, cy = height * 0.486;
  const cosRoll = Math.cos(ROLL), sinRoll = Math.sin(ROLL);
  const axis = Math.sin(INCLINATION), plane = Math.cos(INCLINATION);
  const rays = traceRays(Math.hypot(width, height) * 0.55 / pixelsPerMass + 1);
  const canvasScale = pixelsPerMass / 9;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = x + y * width, base = i * 3;
      const sx = x - cx, sy = cy - y;
      const impact = Math.hypot(sx, sy) / pixelsPerMass;
      const q = impact > 0 ? 1 / (impact * pixelsPerMass) : 0;
      const u = (sx * cosRoll + sy * sinRoll) * q;
      const v = (sy * cosRoll - sx * sinRoll) * q;
      const first = Math.atan2(axis, -v * plane);
      writeIntersection(front, i, rays.diskRadius(impact, first), first, u, v, 0);
      const second = first + Math.PI;
      writeIntersection(back, i, rays.diskRadius(impact, second), second, u, v, 1);
      if (back.opacity[i] === 0) {
        const third = second + Math.PI;
        writeIntersection(back, i, rays.diskRadius(impact, third), third, u, v, 1);
      }

      const rim = impact - CRITICAL_IMPACT;
      const shadow = smooth(-0.02, 0.13, rim);
      const bend = rays.bend(impact);
      const deflection = 20 * (1 - Math.exp(-0.6 * bend));
      const magnification = 1 - deflection / Math.max(0.1, impact);
      const raw = stars.index(cx + sx * magnification, cy - sy * magnification);
      const dark = 1 - shadow;
      const vignette = 1 - smooth(0.28, 0.76, Math.hypot(sx / width, sy / height)) * 0.38;
      background[base] = stars.pixels[raw] * shadow * vignette + dark * 2.4;
      background[base + 1] = stars.pixels[raw + 1] * shadow * vignette + dark * 1.5;
      background[base + 2] = stars.pixels[raw + 2] * shadow * vignette + dark * 6.6;
      const fringe = smooth(-0.035, 0.055, rim) * smooth(0.29, 0.067, rim);
      highlight[i] = fringe * (0.51 - u * 0.14 + v * 0.13) * (0.74 + grain(u * 4, v * 4, 57) * 0.41);
      glowMask[i] = Math.max(front.opacity[i] * front.emission[i], back.opacity[i] * back.emission[i]) * 0.68 + highlight[i];
      if (front.opacity[i] || back.opacity[i]) diskPixels.push(i);
      if (impact > 16 && glowMask[i] < 0.025 && background[base + 2] > 137 && (x + 3 * y) % 4 === 0) {
        twinkles.push({ pixel: i * 4, phase: (x * 0.053 + y * 0.031) * TAU, rate: 9 + (x + y) % 18 });
      }
    }
  }

  const narrow = blur(glowMask, width, height, Math.max(1, Math.round(3 * canvasScale)));
  const wide = blur(glowMask, width, height, Math.round(12 * canvasScale));
  const mist = blur(wide, width, height, Math.round(19 * canvasScale));
  const baseImage = new Uint8ClampedArray(image.data.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = x + y * width, base = i * 3, dest = i * 4;
      const depth = Math.hypot(x - cx, y - cy) / pixelsPerMass;
      const dark = smooth(CRITICAL_IMPACT - 0.18, CRITICAL_IMPACT + 0.7, depth);
      const bloom = (narrow[i] * 0.36 + wide[i] * 0.37) * lerp(0.22, 1, dark);
      const nebula = mist[i] * lerp(0.13, 1, dark);
      const ring = highlight[i] * 0.41;
      const texture = dither(x, y) * 2.1;
      baseImage[dest] = background[base] + bloom * 119 + nebula * 36 + ring * 231 + texture;
      baseImage[dest + 1] = background[base + 1] + bloom * 41 + nebula * 19 + ring * 91 + texture;
      baseImage[dest + 2] = background[base + 2] + bloom * 31 + nebula * 69 + ring * 40 + texture;
      baseImage[dest + 3] = 255;
    }
  }

  const forward = new Float32Array(RADIAL);
  const trailing = new Float32Array(RADIAL);
  const flareHeat = new Float32Array(RADIAL);
  const flareCenter = new Float32Array(RADIAL);
  const flareWidth = new Float32Array(RADIAL);
  function paint(time: number) {
    const age = time % ADVECTION_PERIOD;
    const fade = smooth(43, ADVECTION_PERIOD, age);
    const cycle = time / LOOP;
    const pulse = 1 + Math.sin(cycle * TAU * 7) * 0.039 + Math.sin(cycle * TAU * 13 + 0.5) * 0.025;
    flareHeat.fill(0);
    for (let row = 0; row < RADIAL; row++) {
      forward[row] = age * plasma.speed[row];
      trailing[row] = (age - ADVECTION_PERIOD) * plasma.speed[row];
      const radius = lerp(INNER, DISK_EDGE, row / (RADIAL - 1));
      for (const [j, current] of currents.entries()) {
        const drift = Math.sin(TAU * (cycle * (7 + j * 2) + current.offset)) * 0.31;
        const offset = radius - current.radius - drift;
        const density = Math.max(0, 1 - Math.abs(offset) / current.span);
        const heat = current.strength * density * density;
        if (heat <= flareHeat[row]) continue;
        const flicker = 0.66 + Math.cos(TAU * (cycle * (current.turns + 1) + current.offset)) * 0.34;
        flareHeat[row] = heat * flicker;
        flareCenter[row] = fract(current.offset + cycle * current.turns - offset * 0.05) * ANGULAR;
        flareWidth[row] = current.arc * ANGULAR;
      }
    }
    const frame = image.data;
    frame.set(baseImage);

    function illuminate(disk: DiskImage, i: number) {
      const opacity = disk.opacity[i];
      if (!opacity) return;
      const row = disk.row[i], angle = disk.longitude[i];
      let light = samplePlasma(row, angle - forward[row]);
      if (fade > 0) light = lerp(light, samplePlasma(row, angle - trailing[row]), fade);
      if (flareHeat[row] > 0) {
        const distance = Math.abs(angle - flareCenter[row]);
        const arc = Math.max(0, 1 - Math.min(distance, ANGULAR - distance) / flareWidth[row]);
        light += flareHeat[row] * arc * (0.47 + arc * 0.53);
      }
      const dest = i * 4;
      const pattern = (dither(i % width, Math.floor(i / width))) * 0.021;
      const value = clamp(light * disk.emission[i] * pulse + pattern);
      const index = Math.floor(value * 255) * 3;
      const coverage = opacity * (0.62 + light * 0.32);
      frame[dest] = lerp(frame[dest], spectrum[index], coverage);
      frame[dest + 1] = lerp(frame[dest + 1], spectrum[index + 1], coverage);
      frame[dest + 2] = lerp(frame[dest + 2], spectrum[index + 2], coverage);
    }
    for (const i of diskPixels) {
      illuminate(back, i);
      illuminate(front, i);
    }
    for (const { pixel, phase, rate } of twinkles) {
      const glint = (Math.sin(cycle * TAU * rate + phase) + 1) * 7;
      frame[pixel] += glint;
      frame[pixel + 1] += glint;
      frame[pixel + 2] += glint;
    }
    context.putImageData(image, 0, 0);
  }

  return { canvas, paint };
}
