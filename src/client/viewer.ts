import type { ModelResult } from '~/lib/contract';
import { TASKS, type Task } from '~/lib/tasks';
import { hexOf, rgbOf } from './colors';
import { byId, clamp, el, t } from './dom';
import { describe, type Mark, type MarkKind, type Point } from './marks';
import { PLANES, size, Slice, type Plane } from './slice';
import type { Study } from './study';
import { autoWindow, decodeMask, reorient, type Volume, type Window } from './volume';

export interface Region {
  value: number;
  key: string;
  color: string;
}

type Tool = 'window' | 'scroll' | 'pan' | 'zoom' | MarkKind;
type Layout = Plane | 'planes' | 'compare' | '3d';
interface Box { x: number; y: number; w: number; h: number }
interface View { zoom: number; x: number; y: number; turn: number; flipX: boolean; flipY: boolean }
interface Pane {
  series: number;
  plane: Plane;
  box: Box;
  slice: Slice;
  picture: HTMLCanvasElement;
  painted: string;
  overlay: HTMLCanvasElement;
  overlaid: string;
}

/** The usual CT windows. The numbers are the defaults of the open OHIF viewer. */
export const PRESETS: [name: readonly [string, string], width: number, center: number][] = [
  [['Soft tissue', 'الأنسجة الرخوة'], 400, 40],
  [['Lung', 'الرئة'], 1500, -600],
  [['Liver', 'الكبد'], 150, 90],
  [['Bone', 'العظم'], 2500, 480],
  [['Brain', 'الدماغ'], 80, 40],
];
const PLANE_NAMES: Record<Plane, readonly [string, string]> = { axial: ['Axial', 'محوري'], coronal: ['Coronal', 'إكليلي'], sagittal: ['Sagittal', 'سهمي'] };
const PLANE_COLORS: Record<Plane, string> = { axial: '#6FB1FF', coronal: '#7ED9A6', sagittal: '#F2CB61' };
const DRAWING: Tool[] = ['length', 'angle', 'area', 'point'];
const HANDLE = 14;

/** A scan viewer that follows the habits of hospital viewers: drag to change the window, scroll through slices,
 *  right button to zoom, middle button to move. The markup is in components/Viewer.astro. */
export class Viewer {
  private canvas: HTMLCanvasElement;
  private context: CanvasRenderingContext2D;
  private slider: HTMLInputElement;
  private study?: Study;
  private volumes: Volume[] = [];
  private windows: Window[] = [];
  private mask?: { series: number; data: Uint8Array; labels: Region[] };
  private found: Uint8Array[] = []; // for each axis, which slices hold a finding
  private marksOn = true;
  private only: number | null = null;
  private layout: Layout = 'axial';
  private before: Layout | null = null;
  private position: [number, number, number] = [0, 0, 0]; // the point all panes share, in mm
  private series = 0;
  private active = 0;
  private panes: Pane[] = [];
  private views = new Map<string, View>();
  private invert = false;
  private thick = 0;
  private tool: Tool;
  private marks: Mark[] = [];
  private chosen: Mark | null = null;
  private saved = '[]'; // the measurements as they are now, and before that
  private earlier: string[] = [];
  private drawing: Mark | null = null;
  private pointer: { pane: Pane; at: Point } | null = null;
  private frame = 0;
  private film = 0;
  private scene?: { dispose: () => void };
  private ticket = 0;
  private readonly unit: string;

  constructor(private root: HTMLElement, private task: Task, private options: { wheel?: boolean; keys?: boolean; onMarks?: (marks: Mark[]) => void } = {}) {
    this.canvas = byId(root, 'canvas') as HTMLCanvasElement;
    this.context = this.canvas.getContext('2d')!;
    this.slider = byId(root, 'slider') as HTMLInputElement;
    this.unit = task === 'ct' ? 'HU' : '';
    this.tool = matchMedia('(pointer: coarse)').matches ? 'scroll' : 'window';
    new ResizeObserver(() => this.arrange()).observe(this.canvas);
    this.listen();
    this.setTool(this.tool);
  }

  // ---------------------------------------------------------------- opening

  async open(study: Study, marks: Mark[] = []): Promise<void> {
    this.study = study;
    this.marks = marks;
    this.saved = JSON.stringify(marks);
    this.earlier = [];
    this.say(t('Opening the scan…', 'يفتح الأشعة…'));
    const tabs = byId(this.root, 'series');
    tabs.replaceChildren(
      ...(study.series.length > 1 ? study.series : []).map((s, i) => {
        const button = el('button', { type: 'button', class: 'viewer-tab', dir: document.documentElement.dir, 'aria-pressed': String(i === 0) }, t(TASKS[this.task].roles[s.role] ?? [s.role, s.role]));
        button.addEventListener('click', () => void this.setSeries(i));
        return button;
      }),
    );
    // Pictures sit side by side on a wide screen, so their tabs only matter on a phone.
    tabs.classList.toggle('only-narrow', study.kind === 'pictures' && study.series.length === 2);
    try {
      if (study.kind === 'pictures') {
        await Promise.all(study.series.map((_, i) => this.load(i)));
        this.layout = 'axial';
      } else {
        const volume = await this.load(0);
        this.position = volume.dims.map((d, i) => volume.origin[i]! + Math.floor(d / 2) * volume.spacing[i]!) as [number, number, number];
        const [low, high] = [Math.min(...volume.spacing), Math.max(...volume.spacing)];
        this.layout = high / low < 1.5 ? 'axial' : (['sagittal', 'coronal', 'axial'] as const)[volume.spacing.indexOf(high)]!;
      }
      const only = study.kind === 'volume' && (this.volumes[0]!.skew || Math.min(...this.volumes[0]!.dims) < 8);
      this.show('layouts', study.kind === 'volume' && !only);
      this.show('slices', study.kind === 'volume' && this.volumes[0]!.dims[PLANES[this.layout as Plane].through] > 1);
      this.root.querySelectorAll<HTMLElement>('[data-layout="compare"]').forEach((b) => (b.hidden = study.series.length < 2));
      this.root.querySelectorAll<HTMLElement>('[data-only="volume"]').forEach((b) => (b.hidden = study.kind !== 'volume'));
      this.show('caption', study.kind === 'pictures' && Boolean(study.outlines));
      this.show('presets', this.task === 'ct');
      this.show('regions', study.kind === 'pictures' && Boolean(study.outlines));
      this.say('');
      this.setLayout(this.layout);
    } catch (error) {
      console.error(error);
      this.say(t('This scan could not be opened.', 'ما فتحت هذه الأشعة.'));
    }
  }

  private async load(index: number): Promise<Volume> {
    this.volumes[index] ??= await this.study!.series[index]!.load((part) => this.say(t(`Opening the scan… ${Math.round(part * 100)}%`, `يفتح الأشعة… ${Math.round(part * 100)}%`)));
    const volume = this.volumes[index]!;
    this.windows[index] ??= volume.window ? { ...volume.window } : autoWindow(volume);
    return volume;
  }

  private say(text: string): void {
    const note = byId(this.root, 'note');
    note.hidden = !text;
    note.textContent = text;
  }

  private show(id: string, on: boolean): void {
    byId(this.root, id).hidden = !on;
  }

  private async setSeries(index: number): Promise<void> {
    const ticket = ++this.ticket;
    byId(this.root, 'series').querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)));
    try {
      await this.load(index);
    } catch {
      return this.say(t('This image could not be opened.', 'ما فتحت هذه الصورة.'));
    }
    if (ticket !== this.ticket) return;
    this.say('');
    this.series = index;
    if (this.layout === '3d') this.setLayout('axial');
    else this.arrange();
  }

  /** Puts a model's regions on the scan. Pass null to clear them. */
  async setResult(result: ModelResult | null): Promise<void> {
    this.mask = undefined;
    this.found = [];
    this.only = null;
    const mask = result?.mask;
    if (this.study?.kind !== 'volume') return;
    if (mask && this.volumes[0]) {
      const first = this.volumes[0];
      const turned = reorient({ dims: mask.shape, spacing: [1, 1, 1], origin: [0, 0, 0], data: await decodeMask(mask) }, this.study.axes());
      if (turned.dims.join() === first.dims.join()) {
        const abnormal = new Set(result.grades.filter((g) => g.abnormal).map((g) => `Disc ${g.level}`));
        this.mask = { series: 0, data: turned.data as Uint8Array, labels: mask.labels.map((l) => ({ value: l.value, key: l.key, color: abnormal.has(l.label) ? '#FF4F1F' : hexOf(l.key) })) };
        this.found = this.findSlices();
      }
    }
    this.show('regions', Boolean(this.mask));
    this.root.querySelectorAll<HTMLElement>('[data-layout="3d"]').forEach((b) => (b.hidden = !this.mask));
    if (this.layout === '3d') this.setLayout('axial');
    if (this.mask) this.focus(null);
    else this.refresh();
  }

  /** The slices to colour under the slider. Healthy bones and discs are not findings. */
  private findSlices(): Uint8Array[] {
    const { data, labels } = this.mask!;
    const { dims } = this.volumes[0]!;
    const wanted = new Set(labels.filter((l) => !/^(v\d+|canal)$/.test(l.key) && (!/^d\d+$/.test(l.key) || l.color === '#FF4F1F')).map((l) => l.value));
    const found = dims.map((d) => new Uint8Array(d));
    for (let z = 0, i = 0; z < dims[2]; z++)
      for (let y = 0; y < dims[1]; y++)
        for (let x = 0; x < dims[0]; x++, i++) if (data[i] && wanted.has(data[i]!)) found[0]![x] = found[1]![y] = found[2]![z] = 1;
    return found;
  }

  /** Goes to the slice where a region is largest. Without a key, it goes to the main finding. */
  focus(key: string | null): void {
    const { mask } = this;
    const volume = this.volumes[0];
    if (!mask || !volume) return;
    const plain = mask.labels.filter((l) => !/^(v\d+|canal|d\d+)$/.test(l.key));
    const numbered = plain.find((l) => /^n\d+$/.test(l.key));
    const wanted = new Set((key ? mask.labels.filter((l) => l.key === key) : numbered ? [numbered] : plain).map((l) => l.value));
    if (key && !wanted.size) return;
    if (wanted.size) {
      const { dims } = volume;
      const counts = dims.map((d) => new Uint32Array(d));
      for (let z = 0, i = 0; z < dims[2]; z++)
        for (let y = 0; y < dims[1]; y++)
          for (let x = 0; x < dims[0]; x++, i++)
            if (mask.data[i] && wanted.has(mask.data[i]!)) {
              counts[0]![x]!++;
              counts[1]![y]!++;
              counts[2]![z]!++;
            }
      this.position = counts.map((c, i) => volume.origin[i]! + c.indexOf(Math.max(...c)) * volume.spacing[i]!) as [number, number, number];
    }
    this.only = key ? [...wanted][0]! : null;
    this.setMarks(true);
    if (this.layout === '3d' && key) this.setLayout('axial');
    else this.refresh();
  }

  // ---------------------------------------------------------------- layout

  private setLayout(layout: Layout): void {
    this.layout = layout;
    this.root.querySelectorAll<HTMLElement>('[data-layout]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.layout === layout)));
    byId(this.root, 'layout-name').textContent = this.root.querySelector(`[data-layout="${layout}"] [data-name]`)!.textContent;
    const solid = byId(this.root, 'solid');
    solid.hidden = layout !== '3d';
    this.canvas.hidden = layout === '3d';
    byId(this.root, 'slices').classList.toggle('is-off', layout === '3d');
    this.root.classList.toggle('is-solid', layout === '3d');
    this.scene?.dispose();
    this.scene = undefined;
    this.drawing = null;
    this.active = 0;
    this.stopFilm();
    if (layout === '3d') {
      const { mask } = this;
      const volume = this.volumes[0];
      this.panes = [];
      if (!volume || !mask) return;
      const w = this.windows[0]!;
      const body = this.task === 'ct' ? -300 : w.center - w.width * 0.43;
      void import('./solid').then(({ showSolid }) => { if (this.layout === '3d') this.scene = showSolid(solid, volume, mask, (body - volume.base) / volume.slope); });
      return;
    }
    if (layout === 'compare' && this.study) {
      void Promise.all(this.study.series.slice(0, 4).map((_, i) => this.load(i))).then(() => { this.say(''); this.arrange(); });
      return;
    }
    this.arrange();
  }

  /** Decides which images are on the screen, and where. */
  private arrange(): void {
    const [w, h] = [this.canvas.clientWidth, this.canvas.clientHeight];
    if (!w || !h || !this.study || !this.volumes[this.series]) return;
    const wide = w > h * 1.05;
    let plan: { series: number; plane: Plane; box: Box }[];
    if (this.study.kind === 'pictures') {
      const pair = this.volumes.length === 2 && w >= 640;
      plan = pair ? [0, 1].map((i) => ({ series: i, plane: 'axial', box: { x: (i * w) / 2, y: 0, w: w / 2, h } })) : [{ series: this.series, plane: 'axial', box: { x: 0, y: 0, w, h } }];
    } else if (this.layout === 'planes') {
      const main = wide ? { x: 0, y: 0, w: Math.round(w * 0.6), h } : { x: 0, y: 0, w, h: Math.round(h * 0.56) };
      const rest = wide ? { x: main.w, y: 0, w: w - main.w, h: h / 2 } : { x: 0, y: main.h, w: w / 2, h: h - main.h };
      plan = [
        { series: this.series, plane: 'axial', box: main },
        { series: this.series, plane: 'coronal', box: rest },
        { series: this.series, plane: 'sagittal', box: wide ? { ...rest, y: h / 2 } : { ...rest, x: w / 2 } },
      ];
    } else if (this.layout === 'compare') {
      const n = Math.min(4, this.volumes.length);
      const columns = n === 2 && !wide ? 1 : 2;
      const rows = Math.ceil(n / columns);
      const plane = this.mainPlane();
      plan = Array.from({ length: n }, (_, i) => ({ series: i, plane, box: { x: ((i % columns) * w) / columns, y: (Math.floor(i / columns) * h) / rows, w: w / columns, h: h / rows } }));
    } else plan = [{ series: this.series, plane: this.layout as Plane, box: { x: 0, y: 0, w, h } }];

    const old = this.panes;
    this.panes = plan.map((p, i) => ({ ...p, slice: this.cut(p.series, p.plane), picture: old[i]?.picture ?? document.createElement('canvas'), overlay: old[i]?.overlay ?? document.createElement('canvas'), painted: '', overlaid: '' }));
    this.active = Math.min(this.active, this.panes.length - 1);
    this.refresh();
  }

  private mainPlane(): Plane {
    const { spacing } = this.volumes[0]!;
    const [low, high] = [Math.min(...spacing), Math.max(...spacing)];
    return high / low < 1.5 ? 'axial' : (['sagittal', 'coronal', 'axial'] as const)[spacing.indexOf(high)]!;
  }

  private indexOf(volume: Volume, plane: Plane): number {
    const { through } = PLANES[plane];
    return clamp(Math.round((this.position[through] - volume.origin[through]) / volume.spacing[through]), 0, volume.dims[through] - 1);
  }

  private cut(series: number, plane: Plane): Slice {
    const volume = this.volumes[series]!;
    return new Slice(volume, plane, volume.flat ? 0 : this.indexOf(volume, plane), this.thick);
  }

  /** Works out every slice again after something moved. */
  private refresh(): void {
    for (const pane of this.panes) pane.slice = this.cut(pane.series, pane.plane);
    const pane = this.panes[this.active];
    if (pane) {
      const n = this.volumes[pane.series]!.dims[PLANES[pane.plane].through];
      const { index } = pane.slice;
      this.slider.max = String(n - 1);
      this.slider.value = String(index);
      this.slider.style.setProperty('--fill', `${n > 1 ? (index / (n - 1)) * 100 : 0}%`);
      byId(this.root, 'counter').textContent = `${index + 1} / ${n}`;
      const found = this.marksOn && pane.series === 0 ? this.found[PLANES[pane.plane].through] : undefined;
      const stops: string[] = [];
      for (let i = 0, from = -1; found && i <= n; i++) {
        if (found[i] && from < 0) from = i;
        else if (!found[i] && from >= 0) {
          const [a, b] = [(from / n) * 100, (i / n) * 100];
          stops.push(`transparent ${a}%`, `var(--color-signal) ${a}%`, `var(--color-signal) ${b}%`, `transparent ${b}%`);
          from = -1;
        }
      }
      byId(this.root, 'found').style.background = stops.length ? `linear-gradient(to right, ${stops.join()})` : 'none';
    }
    this.draw();
  }

  private view(pane: Pane): View {
    const key = this.study?.kind === 'pictures' ? `picture ${pane.series}` : pane.plane;
    let view = this.views.get(key);
    if (!view) this.views.set(key, (view = { zoom: 1, x: 0, y: 0, turn: 0, flipX: false, flipY: false }));
    return view;
  }

  // ---------------------------------------------------------------- drawing

  private draw(): void {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.paint());
  }

  /** From millimetres on the slice to points on the screen. */
  private matrix(pane: Pane): DOMMatrix {
    const { box, slice } = pane;
    const view = this.view(pane);
    const [w, h] = [slice.w * slice.stepX, slice.h * slice.stepY];
    const side = view.turn % 180 !== 0;
    const fit = Math.min(box.w / (side ? h : w), box.h / (side ? w : h)) * 0.98;
    return new DOMMatrix()
      .translate(box.x + box.w / 2 + view.x, box.y + box.h / 2 + view.y)
      .rotate(view.turn)
      .scale(fit * view.zoom * (view.flipX ? -1 : 1), fit * view.zoom * (view.flipY ? -1 : 1))
      .translate(-w / 2, -h / 2);
  }

  private paint(): void {
    const { canvas, context } = this;
    const ratio = Math.min(2, devicePixelRatio || 1);
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    if (!w || !h) return;
    size(canvas, Math.round(w * ratio), Math.round(h * ratio));
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, w, h);
    context.imageSmoothingQuality = 'high';
    for (const pane of this.panes) this.paintPane(pane, ratio);
    if (this.panes.length > 1) {
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.strokeStyle = '#22304A';
      context.lineWidth = 2;
      for (const { box } of this.panes.slice(1)) {
        context.beginPath();
        if (box.x) { context.moveTo(box.x, box.y); context.lineTo(box.x, box.y + box.h); }
        if (box.y) { context.moveTo(box.x, box.y); context.lineTo(box.x + box.w, box.y); }
        context.stroke();
      }
    }
  }

  private paintPane(pane: Pane, ratio: number): void {
    const { context } = this;
    const { box, slice } = pane;
    const window = this.windows[pane.series]!;
    const look = [pane.series, pane.plane, slice.index, window.center, window.width, this.invert, this.thick].join();
    if (pane.painted !== look) {
      slice.paint(pane.picture, window, this.invert);
      pane.painted = look;
    }
    const matrix = this.matrix(pane);
    const [w, h] = [slice.w * slice.stepX, slice.h * slice.stepY];
    context.save();
    context.beginPath();
    context.rect(box.x, box.y, box.w, box.h);
    context.clip();
    context.transform(matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f);
    context.drawImage(pane.picture, 0, 0, w, h);
    if (this.marksOn && this.mask && this.mask.series === pane.series && this.paintMask(pane)) context.drawImage(pane.overlay, 0, 0, w, h);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);

    const to = ([x, y]: Point): Point => {
      const p = matrix.transformPoint({ x, y });
      return [p.x, p.y];
    };
    const outline = this.study?.kind === 'pictures' ? this.study.outlines?.[this.study.series[pane.series]!.role] : undefined;
    if (outline && this.marksOn) {
      context.beginPath();
      outline.forEach(([x, y], i) => context[i ? 'lineTo' : 'moveTo'](...to([x * w, y * h])));
      context.closePath();
      context.lineWidth = 2;
      context.lineJoin = 'round';
      context.strokeStyle = '#FF4F1F';
      context.stroke();
    }
    if (this.layout === 'planes') this.paintGuides(pane, to);
    this.paintText(pane, matrix);
    for (const mark of [...this.marks, ...(this.drawing ? [this.drawing] : [])]) if (this.onPane(mark, pane)) this.paintMark(mark, pane, to);
    context.restore();
  }

  /** Lines that show where the other two planes cut this one. */
  private paintGuides(pane: Pane, to: (p: Point) => Point): void {
    const { context } = this;
    const { across, down } = PLANES[pane.plane];
    const volume = this.volumes[pane.series]!;
    const [w, h] = [pane.slice.w * pane.slice.stepX, pane.slice.h * pane.slice.stepY];
    const x = this.position[across] - volume.origin[across] + volume.spacing[across] / 2;
    const y = this.position[down] - volume.origin[down] + volume.spacing[down] / 2;
    const gap = Math.min(w, h) * 0.05;
    const plane = (axis: number) => (Object.keys(PLANES) as Plane[]).find((p) => PLANES[p].through === axis)!;
    const line = (a: Point, b: Point, color: string) => {
      context.beginPath();
      context.moveTo(...to(a));
      context.lineTo(...to(b));
      context.strokeStyle = color;
      context.lineWidth = 1.25;
      context.stroke();
    };
    context.globalAlpha = 0.75;
    line([x, 0], [x, y - gap], PLANE_COLORS[plane(across)]);
    line([x, y + gap], [x, h], PLANE_COLORS[plane(across)]);
    line([0, y], [x - gap, y], PLANE_COLORS[plane(down)]);
    line([x + gap, y], [w, y], PLANE_COLORS[plane(down)]);
    context.globalAlpha = 1;
  }

  private paintText(pane: Pane, matrix: DOMMatrix): void {
    const { context } = this;
    const { box, slice } = pane;
    const volume = this.volumes[pane.series]!;
    const window = this.windows[pane.series]!;
    const small = box.w < 300;
    const write = (text: string, x: number, y: number, align: CanvasTextAlign, color = '#D9E6F7') => {
      context.textAlign = align;
      context.lineWidth = 3;
      context.strokeStyle = 'rgba(0,0,0,0.75)';
      context.strokeText(text, x, y);
      context.fillStyle = color;
      context.fillText(text, x, y);
    };
    context.font = '500 14px Geologica, "Plex Arabic", sans-serif';
    context.lineJoin = 'round';
    context.textBaseline = 'middle';
    const [left, right, top, bottom] = [box.x + 12, box.x + box.w - 12, box.y + 17, box.y + box.h - 16];

    if (volume.flat) {
      const role = this.study!.series[pane.series]!.role;
      if (this.study!.series.length > 1) write(this.task === 'mammogram' ? role.toUpperCase() : t(TASKS[this.task].roles[role] ?? [role, role]), left, top, 'left');
    } else {
      const name = this.layout === 'compare' ? t(TASKS[this.task].roles[this.study!.series[pane.series]!.role] ?? ['', '']) : t(PLANE_NAMES[pane.plane]);
      const title = name + (this.thick ? ` · MIP ${this.thick} mm` : '');
      write(title, left, top, 'left', this.layout === 'planes' ? PLANE_COLORS[pane.plane] : undefined);
      // The letter on each edge says which side of the patient it is, also after a turn or a flip.
      const { sides } = PLANES[pane.plane];
      const zero = matrix.transformPoint({ x: 0, y: 0 });
      const go = (x: number, y: number) => {
        const p = matrix.transformPoint({ x, y });
        return [Math.round(Math.sign(Math.round((p.x - zero.x) * 100))), Math.round(Math.sign(Math.round((p.y - zero.y) * 100)))];
      };
      const [ax, ay] = go(1, 0) as Point;
      const [dx, dy] = go(0, 1) as Point;
      const pick = (x: number, y: number) => (ax === x && ay === y ? sides[1] : ax === -x && ay === -y ? sides[0] : dx === x && dy === y ? sides[3] : dx === -x && dy === -y ? sides[2] : '');
      const [cx, cy] = [box.x + box.w / 2, box.y + box.h / 2];
      write(pick(-1, 0), left, cy, 'left', '#BBD6F8');
      write(pick(1, 0), right, cy, 'right', '#BBD6F8');
      write(pick(0, -1), Math.max(cx, left + context.measureText(title).width + 16), top, 'center', '#BBD6F8'); // beside a long title, not under it
      write(pick(0, 1), cx, bottom, 'center', '#BBD6F8');
      if (!small) write(`${this.panes.length > 1 ? `${slice.index + 1}/${volume.dims[PLANES[pane.plane].through]} · ` : ''}${volume.spacing[PLANES[pane.plane].through].toFixed(1)} mm`, right, bottom, 'right');
    }
    if (!small) {
      write(`W ${Math.round(window.width)}  L ${Math.round(window.center)}`, left, bottom, 'left');
      if (this.pointer?.pane === pane) {
        const [x, y] = this.pointer.at;
        const value = slice.value(Math.floor(x / slice.stepX), Math.floor(y / slice.stepY));
        if (!Number.isNaN(value)) write(`${Number.isInteger(value) ? value : value.toFixed(1)}${this.unit ? ` ${this.unit}` : ''}`, right, top, 'right');
      }
    }
  }

  private paintMask(pane: Pane): boolean {
    const { mask } = this;
    if (!mask) return false;
    const { slice, overlay } = pane;
    const look = [pane.plane, slice.index, this.only].join();
    if (pane.overlaid === look && pane.overlay.width > 1) return true;
    pane.overlaid = look;
    const k = Math.max(slice.w, slice.h) > 300 ? 2 : 4;
    size(overlay, slice.w * k, slice.h * k);
    const context = overlay.getContext('2d')!;
    const image = context.createImageData(overlay.width, overlay.height);
    for (const label of mask.labels) {
      const focused = this.only === null || this.only === label.value;
      const quiet = /^v\d+$|^canal$/.test(label.key);
      const nodule = /^n\d+$/.test(label.key);
      slice.paintRegion(image, k, mask.data, label.value, rgbOf(label.color), nodule ? 16 : !focused ? 20 : quiet ? 34 : 80, nodule ? 255 : !focused ? 70 : quiet ? 120 : 255);
    }
    context.putImageData(image, 0, 0);
    return true;
  }

  // ---------------------------------------------------------------- measurements

  private onPane(mark: Mark, pane: Pane): boolean {
    return mark.series === this.study!.series[pane.series]!.role && mark.plane === pane.plane && mark.slice === pane.slice.index;
  }

  private paintMark(mark: Mark, pane: Pane, to: (p: Point) => Point): void {
    const { context } = this;
    const chosen = mark === this.chosen || mark === this.drawing;
    const points = mark.points.map(to);
    const [a, b, c] = points as [Point, Point | undefined, Point | undefined];
    const stroke = () => {
      context.lineWidth = 4;
      context.strokeStyle = 'rgba(0,0,0,0.6)';
      context.stroke();
      context.lineWidth = 1.75;
      context.strokeStyle = chosen ? '#FFE27A' : '#FFFFFF';
      context.stroke();
    };
    context.beginPath();
    if (mark.kind === 'point') {
      context.moveTo(a[0] - 7, a[1]); context.lineTo(a[0] + 7, a[1]);
      context.moveTo(a[0], a[1] - 7); context.lineTo(a[0], a[1] + 7);
    } else if (mark.kind === 'area' && b) {
      const [p, q] = mark.points as [Point, Point];
      for (let i = 0; i <= 64; i++) {
        const angle = (i / 64) * Math.PI * 2;
        const at = to([(p[0] + q[0]) / 2 + (Math.cos(angle) * (q[0] - p[0])) / 2, (p[1] + q[1]) / 2 + (Math.sin(angle) * (q[1] - p[1])) / 2]);
        context[i ? 'lineTo' : 'moveTo'](...at);
      }
    } else if (b) {
      context.moveTo(...a);
      context.lineTo(...b);
      if (c) context.lineTo(...c);
    }
    stroke();
    if (mark.kind !== 'point') {
      context.beginPath();
      for (const p of points) context.rect(p[0] - 3, p[1] - 3, 6, 6);
      context.fillStyle = chosen ? '#FFE27A' : '#FFFFFF';
      context.fill();
    }
    if (!mark.text) return;
    const lines = mark.text.split('\n');
    context.font = '500 15px Geologica, "Plex Arabic", sans-serif';
    const width = Math.max(...lines.map((l) => context.measureText(l).width)) + 16;
    const height = lines.length * 20 + 8;
    const end = points.reduce((best, p) => (p[0] > best[0] ? p : best));
    // Beside the measurement when there is room on either side, and under it when there is none.
    const [left, right] = [pane.box.x + 6, pane.box.x + pane.box.w - width - 6];
    const before = Math.min(...points.map((p) => p[0])) - width - 12;
    const beside = end[0] + 12 <= right || before >= left;
    const x = end[0] + 12 <= right ? end[0] + 12 : beside ? before : clamp((points[0]![0] + end[0] - width) / 2, left, right);
    const y = clamp(beside ? end[1] - height / 2 : Math.max(...points.map((p) => p[1])) + 14, pane.box.y + 30, pane.box.y + pane.box.h - height - 30);
    context.fillStyle = 'rgba(11,18,32,0.88)';
    context.fillRect(x, y, width, height);
    context.fillStyle = '#FFFFFF';
    context.textAlign = 'left';
    context.textBaseline = 'middle';
    lines.forEach((line, i) => context.fillText(line, x + 8, y + 15 + i * 20));
  }

  /** Finds the measurement, and the end of it, under the pointer. */
  private markAt(pane: Pane, at: Point): { mark: Mark; handle: number } | null {
    const matrix = this.matrix(pane);
    const to = ([x, y]: Point): Point => { const p = matrix.transformPoint({ x, y }); return [p.x, p.y]; };
    for (const mark of [...this.marks].reverse()) {
      if (!this.onPane(mark, pane)) continue;
      const points = mark.points.map(to);
      const handle = points.findIndex((p) => Math.hypot(p[0] - at[0], p[1] - at[1]) < HANDLE);
      if (handle >= 0) return { mark, handle };
      const near = points.some((p, i) => i > 0 && mark.kind !== 'area' && distanceToLine(at, points[i - 1]!, p) < 8);
      const [a, b] = points as [Point, Point];
      const inside = mark.kind === 'area' && at[0] > Math.min(a[0], b[0]) && at[0] < Math.max(a[0], b[0]) && at[1] > Math.min(a[1], b[1]) && at[1] < Math.max(a[1], b[1]);
      if (near || inside) return { mark, handle: -1 };
    }
    return null;
  }

  private changed(): void {
    const now = JSON.stringify(this.marks);
    if (now !== this.saved) this.earlier.push(this.saved);
    this.saved = now;
    this.keep();
  }

  private undo(): void {
    const last = this.earlier.pop();
    if (!last) return;
    this.saved = last;
    this.marks = JSON.parse(last) as Mark[];
    this.chosen = this.drawing = null;
    this.keep();
  }

  private keep(): void {
    this.show('erase', this.marks.length > 0);
    this.show('undo', this.earlier.length > 0);
    this.options.onMarks?.(this.marks);
    this.draw();
  }

  private erase(): void {
    this.marks = this.chosen ? this.marks.filter((m) => m !== this.chosen) : [];
    this.chosen = null;
    this.changed();
  }

  // ---------------------------------------------------------------- controls

  private setTool(tool: Tool): void {
    this.tool = tool;
    this.drawing = null;
    this.root.querySelectorAll<HTMLElement>('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === tool)));
    this.root.querySelectorAll<HTMLElement>('[data-now]').forEach((s) => (s.hidden = s.dataset.now !== tool));
    byId(this.root, 'tool').setAttribute('aria-pressed', String(DRAWING.includes(tool)));
    this.canvas.style.cursor = DRAWING.includes(tool) ? 'crosshair' : tool === 'pan' ? 'grab' : tool === 'zoom' ? 'zoom-in' : 'default';
    this.touch();
  }

  /** A finger may scroll the page past the viewer, unless it is busy with the scan. */
  private touch(): void {
    const busy = this.root.classList.contains('viewer-full') || this.tool !== 'scroll' || [...this.views.values()].some((v) => v.zoom > 1);
    this.canvas.style.touchAction = busy ? 'none' : 'pan-y';
  }

  private setMarks(on: boolean): void {
    this.marksOn = on;
    byId(this.root, 'regions').setAttribute('aria-pressed', String(on));
    this.refresh();
  }

  private move(by: number, pane = this.panes[this.active]): void {
    if (!pane) return;
    const volume = this.volumes[pane.series]!;
    if (volume.flat) return;
    const { through } = PLANES[pane.plane];
    const next = clamp(pane.slice.index + by, 0, volume.dims[through] - 1);
    if (next === pane.slice.index) return;
    this.position[through] = volume.origin[through] + next * volume.spacing[through];
    this.refresh();
  }

  private setWindow(pane: Pane | undefined, window: Window): void {
    if (!pane) return;
    this.windows[pane.series] = window;
    this.draw();
  }

  private preset(i: number): void {
    const [, width, center] = PRESETS[i]!;
    this.windows = this.windows.map(() => ({ width, center }));
    this.draw();
  }

  private zoomAt(pane: Pane, factor: number, [x, y]: Point): void {
    const view = this.view(pane);
    const zoom = clamp(view.zoom * factor, 1, 16);
    const real = zoom / view.zoom;
    const [cx, cy] = [pane.box.x + pane.box.w / 2, pane.box.y + pane.box.h / 2];
    view.x = (x - cx) * (1 - real) + view.x * real;
    view.y = (y - cy) * (1 - real) + view.y * real;
    view.zoom = zoom;
    this.keepInside(pane);
  }

  private keepInside(pane: Pane): void {
    const view = this.view(pane);
    view.x = view.zoom === 1 ? 0 : clamp(view.x, (-pane.box.w * view.zoom) / 2, (pane.box.w * view.zoom) / 2);
    view.y = view.zoom === 1 ? 0 : clamp(view.y, (-pane.box.h * view.zoom) / 2, (pane.box.h * view.zoom) / 2);
    this.touch();
    this.draw();
  }

  private reset(): void {
    this.views.clear();
    this.windows = this.volumes.map((v) => (v.window ? { ...v.window } : autoWindow(v)));
    this.invert = false;
    this.setThick(0);
    this.touch();
  }

  private setThick(mm: number): void {
    this.thick = mm;
    this.root.querySelectorAll<HTMLElement>('[data-thick]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.thick) === mm)));
    this.refresh();
  }

  private change(edit: (view: View) => void): void {
    new Set(this.panes.map((p) => this.view(p))).forEach(edit);
    this.draw();
  }

  private stopFilm(): void {
    clearInterval(this.film);
    this.film = 0;
    byId(this.root, 'film').setAttribute('aria-pressed', 'false');
  }

  private playFilm(): void {
    if (this.film) return this.stopFilm();
    byId(this.root, 'film').setAttribute('aria-pressed', 'true');
    this.film = window.setInterval(() => {
      if (!this.root.isConnected) return this.stopFilm();
      const pane = this.panes[this.active];
      if (!pane) return;
      const n = this.volumes[pane.series]!.dims[PLANES[pane.plane].through];
      this.move(pane.slice.index === n - 1 ? -n : 1);
    }, 90);
  }

  /** Saves what is on the screen as a picture, with its measurements. */
  private picture(): void {
    this.canvas.toBlob((blob) => {
      if (!blob) return;
      const link = el('a', { href: URL.createObjectURL(blob), download: `voxa-${this.task}.png` });
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    });
  }

  private act(name: string): void {
    if (name === 'invert') { this.invert = !this.invert; this.draw(); }
    else if (name === 'flip-x') this.change((v) => { if (v.turn % 180) v.flipY = !v.flipY; else v.flipX = !v.flipX; });
    else if (name === 'flip-y') this.change((v) => { if (v.turn % 180) v.flipX = !v.flipX; else v.flipY = !v.flipY; });
    else if (name === 'turn') this.change((v) => { v.turn = (v.turn + 90) % 360; });
    else if (name === 'film') this.playFilm();
    else if (name === 'reset') this.reset();
    else if (name === 'erase') this.erase();
    else if (name === 'undo') this.undo();
    else if (name === 'picture') this.picture();
  }

  private paneAt([x, y]: Point): Pane | undefined {
    return this.panes.find(({ box }) => x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h);
  }

  private listen(): void {
    const { canvas, root } = this;
    const point = (e: { clientX: number; clientY: number }): Point => {
      const r = canvas.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    const toSlice = (pane: Pane, [x, y]: Point): Point => {
      const p = this.matrix(pane).inverse().transformPoint({ x, y });
      return [p.x, p.y];
    };

    // Small menus: only one is open at a time.
    const menus = [...root.querySelectorAll<HTMLElement>('[data-menu]')];
    const panel = (b: HTMLElement) => byId(root, b.dataset.menu!);
    const closeMenus = (but?: HTMLElement) => menus.forEach((b) => { if (b !== but) { panel(b).hidden = true; b.setAttribute('aria-expanded', 'false'); } });
    for (const button of menus)
      button.addEventListener('click', () => {
        closeMenus(button);
        panel(button).hidden = !panel(button).hidden;
        button.setAttribute('aria-expanded', String(!panel(button).hidden));
      });
    root.addEventListener('click', (e) => { if (!(e.target as Element).closest('[data-menu], [data-id$="-menu"]')) closeMenus(); });

    this.slider.addEventListener('input', () => { const pane = this.panes[this.active]; if (pane) this.move(Number(this.slider.value) - pane.slice.index); });
    root.querySelectorAll<HTMLElement>('[data-layout]').forEach((b) => b.addEventListener('click', () => { this.before = null; this.setLayout(b.dataset.layout as Layout); closeMenus(); }));
    root.querySelectorAll<HTMLElement>('[data-tool]').forEach((b) => b.addEventListener('click', () => { this.setTool(this.tool === b.dataset.tool && DRAWING.includes(this.tool) ? 'window' : (b.dataset.tool as Tool)); closeMenus(); }));
    root.querySelectorAll<HTMLElement>('[data-preset]').forEach((b) => b.addEventListener('click', () => { this.preset(Number(b.dataset.preset)); closeMenus(); }));
    root.querySelectorAll<HTMLElement>('[data-thick]').forEach((b) => b.addEventListener('click', () => this.setThick(Number(b.dataset.thick))));
    root.querySelectorAll<HTMLElement>('[data-act]').forEach((b) => b.addEventListener('click', () => this.act(b.dataset.act!)));
    byId(root, 'regions').addEventListener('click', () => this.setMarks(!this.marksOn));
    const full = byId(root, 'full');
    full.addEventListener('click', () => {
      // iPhones cannot make a page element full screen, so the viewer covers the page itself.
      const on = root.classList.toggle('viewer-full');
      document.documentElement.classList.toggle('no-scroll', on);
      full.setAttribute('aria-pressed', String(on));
      this.touch();
    });

    let awake = this.options.wheel !== false; // on the home page the wheel belongs to the page until the scan is pressed
    let wheel = 0;
    canvas.addEventListener('wheel', (e) => {
      if (!awake && !root.classList.contains('viewer-full') && !e.ctrlKey) return;
      const at = point(e);
      const pane = this.paneAt(at);
      if (!pane) return;
      e.preventDefault();
      if (e.ctrlKey || this.study?.kind === 'pictures') return this.zoomAt(pane, Math.exp(-e.deltaY * 0.0022), at);
      wheel += e.deltaY;
      const steps = Math.trunc(wheel / 40);
      if (!steps) return;
      wheel -= steps * 40;
      this.active = this.panes.indexOf(pane);
      this.move(Math.sign(steps), pane);
    }, { passive: false });

    const fingers = new Map<number, Point>();
    let held: { pane: Pane; tool: Tool; from: Point; moved: boolean; mark?: Mark; handle: number } | null = null;
    let carry = 0;
    let pinch: { distance: number; at: Point } | null = null;
    const middle = () => {
      const [a, b] = [...fingers.values()] as [Point, Point];
      return { distance: Math.hypot(a[0] - b[0], a[1] - b[1]), at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as Point };
    };

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => {
      const at = point(e);
      const pane = this.paneAt(at);
      if (!pane) return;
      awake = true;
      if (e.button === 1) e.preventDefault();
      closeMenus();
      canvas.focus({ preventScroll: true });
      canvas.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId, at);
      if (fingers.size === 2) {
        pinch = middle();
        held = null;
        if (this.drawing && this.drawing.points.length < 3) this.drawing = null;
        return;
      }
      this.active = this.panes.indexOf(pane);
      this.refresh();
      carry = 0;
      const tool: Tool = e.button === 1 ? 'pan' : e.button === 2 ? 'zoom' : this.tool;
      held = { pane, tool, from: at, moved: false, handle: -1 };
      if (e.button !== 0) return;
      const drawing = this.drawing; // an angle that still waits for its second side
      if (drawing) {
        drawing.points[2] = toSlice(pane, at);
        held.mark = drawing;
        held.handle = 2;
        return;
      }
      const hit = this.markAt(pane, at);
      if (hit) {
        this.chosen = hit.mark;
        held.mark = hit.mark;
        held.handle = hit.handle;
        this.draw();
      } else {
        this.chosen = null;
        if (DRAWING.includes(tool)) {
          const start = toSlice(pane, at);
          this.drawing = { kind: tool as MarkKind, series: this.study!.series[pane.series]!.role, plane: pane.plane, slice: pane.slice.index, points: tool === 'point' ? [start] : [start, start], text: '' };
          held.mark = this.drawing;
          held.handle = tool === 'point' ? 0 : 1;
          this.measure(this.drawing, pane);
        }
        this.draw();
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      const at = point(e);
      const last = fingers.get(e.pointerId);
      if (!last) {
        const pane = this.paneAt(at);
        this.pointer = pane && e.pointerType === 'mouse' ? { pane, at: toSlice(pane, at) } : null;
        if (this.drawing?.kind === 'angle' && pane && this.onPane(this.drawing, pane)) {
          this.drawing.points[2] = toSlice(pane, at);
          this.measure(this.drawing, pane);
        }
        return this.draw();
      }
      fingers.set(e.pointerId, at);
      if (fingers.size === 2 && pinch) {
        const now = middle();
        const pane = this.paneAt(pinch.at) ?? this.panes[0]!;
        const view = this.view(pane);
        view.x += now.at[0] - pinch.at[0];
        view.y += now.at[1] - pinch.at[1];
        this.zoomAt(pane, now.distance / (pinch.distance || 1), now.at);
        pinch = now;
        return;
      }
      if (!held) return;
      const { pane } = held;
      const [dx, dy] = [at[0] - last[0], at[1] - last[1]];
      if (!held.moved && Math.hypot(at[0] - held.from[0], at[1] - held.from[1]) < 3) return void fingers.set(e.pointerId, last);
      held.moved = true;
      if (held.mark) {
        const now = toSlice(pane, at);
        const { mark, handle } = held;
        if (handle >= 0) mark.points[handle] = now;
        else {
          const old = toSlice(pane, last);
          mark.points = mark.points.map(([x, y]) => [x + now[0] - old[0], y + now[1] - old[1]]);
        }
        this.measure(mark, pane);
        return this.draw();
      }
      if (held.tool === 'window') {
        const window = this.windows[pane.series]!;
        const speed = Math.max(window.width, this.unit ? 40 : 1) / 350;
        this.setWindow(pane, { width: Math.max(this.unit ? 1 : window.width / 50, window.width + dx * speed), center: window.center + dy * speed });
      } else if (held.tool === 'pan') {
        const view = this.view(pane);
        if (view.zoom === 1) view.zoom = 1.0001; // lets a scan move without zooming first
        view.x += dx;
        view.y += dy;
        this.keepInside(pane);
      } else if (held.tool === 'zoom') this.zoomAt(pane, Math.exp(-dy * 0.008), held.from);
      else if (held.tool === 'scroll') {
        if (this.view(pane).zoom > 1) {
          this.view(pane).x += dx;
          this.view(pane).y += dy;
          return this.keepInside(pane);
        }
        carry += root.classList.contains('viewer-full') && Math.abs(dy) > Math.abs(dx) ? dy : dx;
        const steps = Math.trunc(carry / 7);
        if (steps) {
          carry -= steps * 7;
          this.move(steps, pane);
        }
      }
    });

    const end = (e: PointerEvent) => {
      if (!fingers.delete(e.pointerId)) return;
      pinch = null;
      const was = held;
      held = null;
      if (!was || e.type === 'pointercancel') { this.drawing = null; return this.draw(); }
      const { drawing } = this;
      if (drawing && was.mark === drawing) {
        const long = drawing.kind === 'point' || was.moved || drawing.points.length === 3;
        if (!long) this.drawing = null;
        else if (drawing.kind !== 'angle' || drawing.points.length === 3) {
          this.measure(drawing, was.pane);
          this.marks.push(drawing);
          this.chosen = drawing;
          this.drawing = null;
          this.changed();
        }
        return this.draw();
      }
      if (was.mark && was.moved) return this.changed();
      // A press without a drag moves the shared point, so the other planes follow it.
      if (!was.moved && !was.mark && e.button === 0 && this.layout === 'planes') {
        const [x, y] = toSlice(was.pane, was.from);
        const { across, down } = PLANES[was.pane.plane];
        const volume = this.volumes[was.pane.series]!;
        this.position[across] = volume.origin[across] + clamp(Math.floor(x / volume.spacing[across]), 0, volume.dims[across] - 1) * volume.spacing[across];
        this.position[down] = volume.origin[down] + clamp(Math.floor(y / volume.spacing[down]), 0, volume.dims[down] - 1) * volume.spacing[down];
        this.refresh();
      }
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('pointerleave', () => {
      this.pointer = null;
      if (!fingers.size) awake = this.options.wheel !== false;
      this.draw();
    });

    canvas.addEventListener('dblclick', (e) => {
      const at = point(e);
      const pane = this.paneAt(at);
      if (!pane || DRAWING.includes(this.tool)) return;
      // Doctors double-click one plane to make it large, and again to go back.
      if (this.layout === 'planes' || this.layout === 'compare') {
        const from = this.layout;
        if (from === 'compare') this.series = pane.series;
        this.setLayout(pane.plane);
        this.before = from;
      } else if (this.before) {
        const back = this.before;
        this.before = null;
        this.setLayout(back);
      } else {
        const view = this.view(pane);
        this.zoomAt(pane, view.zoom > 1.01 ? 1 / view.zoom : 2.5, at);
      }
    });

    let over = false;
    root.addEventListener('pointerenter', () => (over = true));
    root.addEventListener('pointerleave', () => (over = false));
    const keys: Record<string, () => void> = {
      ArrowUp: () => this.move(-1), ArrowDown: () => this.move(1), ArrowLeft: () => this.move(-1), ArrowRight: () => this.move(1),
      PageUp: () => this.move(-5), PageDown: () => this.move(5), Home: () => this.move(-9999), End: () => this.move(9999),
      '+': () => this.panes.forEach((p) => this.zoomAt(p, 1.25, [p.box.x + p.box.w / 2, p.box.y + p.box.h / 2])),
      '-': () => this.panes.forEach((p) => this.zoomAt(p, 0.8, [p.box.x + p.box.w / 2, p.box.y + p.box.h / 2])),
      '=': () => { this.views.clear(); this.touch(); this.draw(); }, ' ': () => this.reset(),
      KeyW: () => this.setTool('window'), KeyP: () => this.setTool('pan'), KeyZ: () => this.setTool('zoom'),
      KeyL: () => this.setTool('length'), KeyA: () => this.setTool('angle'), KeyE: () => this.setTool('area'), KeyU: () => this.setTool('point'),
      KeyM: () => { if (!byId(root, 'regions').hidden) this.setMarks(!this.marksOn); },
      KeyI: () => this.act('invert'), KeyH: () => this.act('flip-x'), KeyV: () => this.act('flip-y'), KeyR: () => this.act('turn'), KeyC: () => this.act('film'),
      KeyF: () => full.click(), KeyS: () => { if (this.layout !== '3d') this.picture(); },
      Delete: () => { if (this.chosen) this.erase(); }, Backspace: () => { if (this.chosen) this.erase(); },
    };
    const onKey = (e: KeyboardEvent) => {
      if (!root.isConnected) return document.removeEventListener('keydown', onKey);
      const target = e.target as HTMLElement;
      if (e.altKey || document.querySelector('dialog[open]') || target.closest('input:not([type="range"]), textarea, select, [contenteditable]')) return;
      const isFull = root.classList.contains('viewer-full');
      if (e.ctrlKey || e.metaKey) {
        if (e.code !== 'KeyZ' || e.shiftKey || !this.earlier.length || !(over || isFull || this.options.keys)) return;
        e.preventDefault();
        return this.undo();
      }
      if (e.key === 'Escape') {
        closeMenus();
        if (this.drawing) { this.drawing = null; this.draw(); }
        else if (isFull) full.click();
        return;
      }
      if (!this.options.keys && !isFull && target !== canvas && !over) return;
      if (target !== canvas && target !== document.body && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'Home', 'End'].includes(e.key)) return;
      if (this.task === 'ct' && /^Digit[1-5]$/.test(e.code)) this.preset(Number(e.code.slice(5)) - 1);
      else {
        // Letters go by their place on the keyboard, so they also work with an Arabic layout.
        const run = keys[e.key] ?? keys[e.code];
        if (!run) return;
        run();
      }
      e.preventDefault();
    };
    document.addEventListener('keydown', onKey);
  }

  private measure(mark: Mark, pane: Pane): void {
    mark.text = describe(mark.kind, mark.points, pane.slice, this.unit);
  }
}

function distanceToLine([x, y]: Point, [ax, ay]: Point, [bx, by]: Point): number {
  const [dx, dy] = [bx - ax, by - ay];
  const k = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(x - ax - k * dx, y - ay - k * dy);
}
