import './style.css';
import { makeAccretionScene } from './accretion';
import { LOOP } from './pixel';

const display = document.querySelector<HTMLCanvasElement>('#painting')!;
const screen = display.getContext('2d', { alpha: false })!;
const layouts = {
  landscape: { width: 480, height: 270, scale: 8.65 },
  panorama: { width: 540, height: 235, scale: 7.65 },
  portrait: { width: 198, height: 390, scale: 6.05 }
};
const cache: Partial<Record<keyof typeof layouts, ReturnType<typeof makeAccretionScene>>> = {};
const crop = { x: 0, y: 0, width: 0, height: 0 };
let scene: ReturnType<typeof makeAccretionScene>;
let elapsed = 0;
let previous: number | undefined;

function resize() {
  const aspect = Math.max(1, display.clientWidth) / Math.max(1, display.clientHeight);
  const layout = aspect < 0.79 ? 'portrait' : aspect > 2.03 ? 'panorama' : 'landscape';
  const { width, height, scale } = layouts[layout];
  scene = cache[layout] ??= makeAccretionScene(width, height, scale);
  crop.width = Math.min(width, Math.max(1, Math.round(height * aspect)));
  crop.height = Math.min(height, Math.max(1, Math.round(width / aspect)));
  crop.x = Math.round((width - crop.width) / 2);
  crop.y = Math.round((height - crop.height) * 0.49);
  display.width = crop.width;
  display.height = crop.height;
  screen.imageSmoothingEnabled = false;
  paint(elapsed);
}

export function paint(time: number) {
  const clock = (time % LOOP + LOOP) % LOOP;
  scene.paint(clock);
  screen.drawImage(scene.canvas, crop.x, crop.y, crop.width, crop.height, 0, 0, crop.width, crop.height);
}

function frame(now: number) {
  if (previous !== undefined) elapsed = (elapsed + (now - previous) / 1000) % LOOP;
  previous = now;
  paint(elapsed);
  requestAnimationFrame(frame);
}

resize();
window.addEventListener('resize', resize);
document.addEventListener('visibilitychange', () => { previous = undefined; });
requestAnimationFrame(frame);
