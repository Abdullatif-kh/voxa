/** A real picture of a scan that was just chosen, before it is sent. Moving across it goes through its slices. */
import { el, t } from './dom';
import { PLANES, Slice, type Plane } from './slice';
import { autoWindow, parseNifti, reorient } from './volume';

const seen = new Map<Blob, HTMLElement>();
const LOOK = 'series-picture';

export function preview(blob: Blob, volume: boolean): HTMLElement {
  const old = seen.get(blob);
  if (old) return old;
  const node = volume ? el('canvas', { class: LOOK, role: 'img', 'aria-label': t('A slice of the scan you chose', 'مقطع من الأشعة التي اخترتها') }) : el('img', { class: LOOK, src: URL.createObjectURL(blob), alt: t('The picture you chose', 'الصورة التي اخترتها') });
  if (node instanceof HTMLCanvasElement) void draw(node, blob).catch((error: unknown) => console.error(error));
  seen.set(blob, node);
  return node;
}

async function draw(canvas: HTMLCanvasElement, blob: Blob): Promise<void> {
  const stored = await parseNifti(await blob.arrayBuffer());
  const scan = reorient(stored, stored.axes);
  // The slices that were taken are the ones with the largest step between them.
  const thick = scan.spacing.indexOf(Math.max(...scan.spacing));
  const plane = (Object.keys(PLANES) as Plane[]).find((p) => PLANES[p].through === (Math.max(...scan.spacing) > 1.3 * Math.min(...scan.spacing) ? thick : 2))!;
  const count = scan.dims[PLANES[plane].through]!;
  const window = scan.window ?? autoWindow(scan);
  let now = -1;
  const show = (part: number) => {
    const index = Math.min(count - 1, Math.max(0, Math.floor(part * count)));
    if (index === now) return;
    now = index;
    const slice = new Slice(scan, plane, index);
    slice.paint(canvas, window, false);
    // Pixels are not always square, so the picture is stretched to its real shape.
    canvas.style.setProperty('--shape', String((slice.w * slice.stepX) / (slice.h * slice.stepY)));
    canvas.dataset.slice = `${index + 1} / ${count}`;
  };
  show(0.55);
  canvas.addEventListener('pointermove', (e) => {
    const { left, width } = canvas.getBoundingClientRect();
    show((e.clientX - left) / width);
  });
  canvas.addEventListener('pointerleave', () => show(0.55));
}
