/** Measurements a doctor draws on a scan. All sizes are in millimetres on the slice they were drawn on. */
import { t } from './dom';
import type { Slice } from './slice';

export type Point = [number, number];
export type MarkKind = 'length' | 'angle' | 'area' | 'point';
export interface Mark {
  kind: MarkKind;
  series: string;
  plane: string;
  slice: number;
  points: Point[];
  text: string; // the result in words, also used by the report
}

const round = (v: number) => (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1));

/** The numbers under an oval, from the real values of the scan. */
export function ovalStats(slice: Slice, a: Point, b: Point): { mean: number; deviation: number; min: number; max: number; area: number } {
  const [cx, cy] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const [rx, ry] = [Math.abs(a[0] - b[0]) / 2 || 1e-6, Math.abs(a[1] - b[1]) / 2 || 1e-6];
  let [n, sum, squares, min, max] = [0, 0, 0, Infinity, -Infinity];
  for (let y = Math.max(0, Math.floor((cy - ry) / slice.stepY)); y < Math.min(slice.h, (cy + ry) / slice.stepY); y++)
    for (let x = Math.max(0, Math.floor((cx - rx) / slice.stepX)); x < Math.min(slice.w, (cx + rx) / slice.stepX); x++) {
      const [dx, dy] = [((x + 0.5) * slice.stepX - cx) / rx, ((y + 0.5) * slice.stepY - cy) / ry];
      if (dx * dx + dy * dy > 1) continue;
      const v = slice.value(x, y);
      n++;
      sum += v;
      squares += v * v;
      if (v < min) min = v;
      if (v > max) max = v;
    }
  const mean = n ? sum / n : 0;
  return { mean, deviation: n ? Math.sqrt(Math.max(0, squares / n - mean * mean)) : 0, min: n ? min : 0, max: n ? max : 0, area: Math.PI * rx * ry };
}

export function describe(kind: MarkKind, points: Point[], slice: Slice, unit: string): string {
  const mm = slice.sized ? 'mm' : 'px';
  const [a, b, c] = points as [Point, Point | undefined, Point | undefined];
  if (kind === 'point') {
    const v = slice.value(Math.floor(a[0] / slice.stepX), Math.floor(a[1] / slice.stepY));
    return `${round(v)}${unit ? ` ${unit}` : ''}`;
  }
  if (!b) return '';
  if (kind === 'length') return `${round(Math.hypot(b[0] - a[0], b[1] - a[1]))} ${mm}`;
  if (kind === 'angle') {
    if (!c) return '';
    const turn = Math.atan2(a[1] - b[1], a[0] - b[0]) - Math.atan2(c[1] - b[1], c[0] - b[0]);
    const angle = Math.abs((turn * 180) / Math.PI) % 360;
    return `${(angle > 180 ? 360 - angle : angle).toFixed(1)}°`;
  }
  const s = ovalStats(slice, a, b);
  const area = slice.sized && s.area >= 100 ? `${(s.area / 100).toFixed(2)} cm²` : `${round(s.area)} ${mm}²`;
  return `${area}\n${t('Mean', 'المتوسط')} ${round(s.mean)} ± ${round(s.deviation)}${unit ? ` ${unit}` : ''}\n${t('Range', 'المدى')} ${round(s.min)} – ${round(s.max)}`;
}
