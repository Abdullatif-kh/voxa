/** Cuts one flat image out of a volume, and turns it into greys or colours. */
import type { Volume, Window } from './volume';

export type Plane = 'axial' | 'coronal' | 'sagittal';
export type Side = 'R' | 'L' | 'A' | 'P' | 'S' | 'I';

export const PLANES: Record<Plane, { across: 0 | 1 | 2; down: 0 | 1 | 2; through: 0 | 1 | 2; sides: [left: Side, right: Side, top: Side, bottom: Side] }> = {
  axial: { across: 0, down: 1, through: 2, sides: ['R', 'L', 'A', 'P'] },
  coronal: { across: 0, down: 2, through: 1, sides: ['R', 'L', 'S', 'I'] },
  sagittal: { across: 1, down: 2, through: 0, sides: ['A', 'P', 'S', 'I'] },
};

export class Slice {
  readonly w: number;
  readonly h: number;
  readonly stepX: number;
  readonly stepY: number;
  readonly sized: boolean;
  private readonly start: number;
  private readonly dx: number;
  private readonly dy: number;
  private readonly through: number;
  private readonly from: number;
  private readonly to: number;

  /** `thick` joins neighbouring slices by keeping the brightest value, which makes vessels and small nodules easy to follow. */
  constructor(private volume: Volume, plane: Plane, readonly index: number, thick = 0) {
    const { across, down, through } = PLANES[plane];
    const { dims, spacing } = volume;
    const strides = [1, dims[0], dims[0] * dims[1]] as const;
    this.w = dims[across];
    this.h = dims[down];
    this.stepX = spacing[across];
    this.stepY = spacing[down];
    this.sized = volume.sized;
    this.dx = strides[across];
    this.dy = strides[down];
    this.through = strides[through];
    this.start = index * this.through;
    const reach = Math.floor(thick / spacing[through] / 2);
    this.from = Math.max(-index, -reach);
    this.to = Math.min(dims[through] - 1 - index, reach);
  }

  private stored(at: number): number {
    let v = this.volume.data[at]!;
    for (let k = this.from; k <= this.to; k++) {
      const other = this.volume.data[at + k * this.through]!;
      if (other > v) v = other;
    }
    return v;
  }

  /** The real value of one pixel, such as its HU number. */
  value(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return NaN;
    return this.stored(this.start + y * this.dy + x * this.dx) * this.volume.slope + this.volume.base;
  }

  paint(canvas: HTMLCanvasElement, window: Window, invert: boolean): void {
    const { w, h, dx, dy, start } = this;
    size(canvas, w, h);
    const context = canvas.getContext('2d')!;
    const image = context.createImageData(w, h);
    const pixels = new Uint32Array(image.data.buffer);
    const { data, slope, base } = this.volume;
    const scale = (255 / window.width) * slope;
    const shift = ((base - window.center + window.width / 2) * 255) / window.width;
    const thick = this.to > this.from;
    for (let y = 0, i = 0; y < h; y++) {
      let at = start + y * dy;
      for (let x = 0; x < w; x++, at += dx) {
        let v = (thick ? this.stored(at) : data[at]!) * scale + shift;
        v = v <= 0 ? 0 : v >= 255 ? 255 : v | 0;
        if (invert) v = 255 - v;
        pixels[i++] = 0xff000000 | (v << 16) | (v << 8) | v;
      }
    }
    context.putImageData(image, 0, 0);
  }

  /** Paints one region at a higher resolution than the scan, so its edge is smooth. */
  paintRegion(out: ImageData, k: number, mask: Uint8Array, value: number, [r, g, b]: [number, number, number], fill: number, line: number): void {
    const { w, h, dx, dy, start } = this;
    const [W, H] = [w * k, h * k];
    const on = new Uint8Array(w * h);
    let [x0, x1, y0, y1] = [w, -1, h, -1];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        if (mask[start + y * dy + x * dx] === value) {
          on[y * w + x] = 1;
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          y1 = y;
        }
    if (x1 < 0) return;
    const edge = k > 2 ? 0.8 : 0.99;
    const pick = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : on[y * w + x]!);
    for (let Y = Math.max(0, (y0 - 1) * k); Y < Math.min(H, (y1 + 2) * k); Y++) {
      const fy = (Y + 0.5) / k - 0.5;
      const yi = Math.floor(fy);
      const ty = fy - yi;
      for (let X = Math.max(0, (x0 - 1) * k); X < Math.min(W, (x1 + 2) * k); X++) {
        const fx = (X + 0.5) / k - 0.5;
        const xi = Math.floor(fx);
        const tx = fx - xi;
        const v = (pick(xi, yi) * (1 - tx) + pick(xi + 1, yi) * tx) * (1 - ty) + (pick(xi, yi + 1) * (1 - tx) + pick(xi + 1, yi + 1) * tx) * ty;
        if (v < 0.5) continue;
        const i = (Y * W + X) * 4;
        out.data[i] = r;
        out.data[i + 1] = g;
        out.data[i + 2] = b;
        out.data[i + 3] = v < edge ? line : fill;
      }
    }
  }
}

export function size(canvas: HTMLCanvasElement, w: number, h: number): void {
  if (canvas.width === w && canvas.height === h) return;
  canvas.width = w;
  canvas.height = h;
}
