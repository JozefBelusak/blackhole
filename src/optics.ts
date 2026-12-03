import { lerp } from './pixel';

export const CRITICAL_IMPACT = Math.sqrt(27);
export const DISK_EDGE = 29;
export const INCLINATION = 0.241;
export const ROLL = 0.21;
const STEP = 0.022;
const ANGLES = 432;
const IMPACT_SAMPLES = 38;
const INFALL = 0.499;

export function traceRays(maxImpact: number) {
  const rows = Math.ceil(maxImpact * IMPACT_SAMPLES) + 2;
  const inverseRadius = new Float32Array(rows * ANGLES);
  const escapeAngle = new Float32Array(rows);
  const endAngle = new Float32Array(rows);

  // Schwarzschild null geodesics in the ray's orbital plane, with mass set to one.
  // Integrate u = 1/r and u'' = 3u² − u from the observer at infinity.
  for (let row = 1; row < rows; row++) {
    endAngle[row] = (ANGLES - 1) * STEP;
    let u = 0;
    let velocity = IMPACT_SAMPLES / row;
    const offset = row * ANGLES;
    for (let j = 1; j < ANGLES; j++) {
      const midpoint = u + velocity * STEP * 0.5;
      const next = u + (velocity + (3 * u * u - u) * STEP * 0.5) * STEP;
      velocity += (3 * midpoint * midpoint - midpoint) * STEP;
      inverseRadius[offset + j] = next;
      if (next < 0) {
        endAngle[row] = escapeAngle[row] = (j - 1 + u / (u - next)) * STEP;
        break;
      }
      if (next > INFALL) {
        endAngle[row] = (j - 1 + (INFALL - u) / (next - u)) * STEP;
        break;
      }
      u = next;
    }
  }

  function diskRadius(impact: number, angle: number) {
    const bin = impact * IMPACT_SAMPLES;
    const a = Math.floor(bin);
    const m = bin - a;
    const slot = angle / STEP;
    const s = Math.floor(slot);
    const f = slot - s;
    if (a < 1 || s >= ANGLES - 1) return Infinity;
    const start = a * ANGLES + s;
    const near = angle < endAngle[a] ? lerp(inverseRadius[start], inverseRadius[start + 1], f) : 0;
    const far = angle < endAngle[a + 1] ? lerp(inverseRadius[start + ANGLES], inverseRadius[start + ANGLES + 1], f) : 0;
    // Sample one side of the critical curve when adjacent rays have different fates.
    const u = (near && far) ? lerp(near, far, m) : (m < 0.5 ? near : far);
    return u > 0 ? 1 / u : Infinity;
  }

  function bend(impact: number) {
    const bin = impact * IMPACT_SAMPLES;
    const a = Math.floor(bin);
    const from = escapeAngle[a], to = escapeAngle[a + 1];
    return from && to ? lerp(from, to, bin - a) - Math.PI : 0;
  }

  return { diskRadius, bend };
}
