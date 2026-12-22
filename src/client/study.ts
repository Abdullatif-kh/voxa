import { loadAtlas, loadPacked, loadPicture, parseNifti, reorient, type Axes, type Volume } from './volume';
import type { Task } from '~/lib/tasks';

export interface Series {
  role: string;
  load: (progress?: (part: number) => void) => Promise<Volume>;
}
export type Study =
  | { kind: 'volume'; series: Series[]; axes: () => Axes }
  | { kind: 'pictures'; series: Series[]; outlines?: Record<string, [number, number][]> };

const once = <T>(work: (progress?: (part: number) => void) => Promise<T>) => {
  let result: Promise<T> | undefined;
  return (progress?: (part: number) => void) => (result ??= work(progress));
};

const atlas = (folder: string, role: string, dims: Volume['dims'], spacing: Volume['spacing'], columns: number, axes: Axes): Series => ({
  role,
  load: once(async () => reorient(await loadAtlas(`/samples/${folder}/${role}.webp`, dims, spacing, columns), axes)),
});
const picture = (role: string, url: string): Series => ({ role, load: once(() => loadPicture(url)) });

const SAMPLES: Partial<Record<Task, () => Promise<Study>>> = {
  brain_mri: async () => ({
    kind: 'volume',
    axes: () => 'RAS',
    series: ['t1c', 'flair', 't2', 't1'].map((role) => atlas('brain', role, [144, 192, 144], [1, 1, 1], 12, 'RAS')),
  }),
  lumbar_mri: async () => ({
    kind: 'volume',
    axes: () => 'PSL',
    series: [atlas('spine', 't2', [340, 438, 24], [0.625, 0.64, 3.297], 6, 'PSL')],
  }),
  ct: async () => ({
    kind: 'volume',
    axes: () => 'LPS',
    series: [{ role: 's1', load: once(async (progress) => reorient(await loadPacked('/samples/chest/ct.bin', [0.65, 0.65, 3], progress), 'LPS')) }],
  }),
  mammogram: async () => ({
    kind: 'pictures',
    series: ['cc', 'mlo'].map((role) => picture(role, `/samples/breast/${role}.webp`)),
    outlines: await (await fetch('/samples/breast/outline.json')).json(),
  }),
};

export const sampleStudy = (task: Task): Promise<Study> => SAMPLES[task]!();

export function uploadedStudy(files: { id: string; role: string; name: string }[]): Study {
  if (files.every((f) => f.name.endsWith('.nii.gz'))) {
    let axes: Axes = 'RAS';
    const series = files.map(({ id, role }, i) => ({
      role,
      load: once(async () => {
        const response = await fetch(`/api/files/${id}`);
        if (!response.ok) throw new Error('missing file');
        const scan = await parseNifti(await response.arrayBuffer());
        if (!i) axes = scan.axes; // a model's marks follow the first image
        return reorient(scan, scan.axes);
      }),
    }));
    return { kind: 'volume', axes: () => axes, series };
  }
  return { kind: 'pictures', series: files.map(({ id, role }) => picture(role, `/api/files/${id}`)) };
}
