/** Starts a model that runs in this browser, and tells how far it is. */
import type { ModelResult } from '~/lib/contract';
import { OPEN_MODELS, type Reader } from '~/lib/open-models';
import type { Choice } from '~/lib/recommend';
import type { Job, News } from './reader.worker';
import type { Study } from './study';

export type Progress = (step: 'load' | 'read', part: number) => void;

/** The brain network needs about 2 GB of memory, which a phone does not give to a page. */
export const canRead = (reader: Reader) => reader !== 'brain' || !(/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) < 4 || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)));

/** The models this device can use. A phone cannot run the brain model, and the doctor should know that before asking. */
export const onThisDevice = (choices: Choice[]): Choice[] =>
  choices.map((c) => (c.reader && !canRead(c.reader) && c.state !== 'no' ? { ...c, state: 'no', why: ['Needs a computer. This device has too little memory.', 'يحتاج إلى كمبيوتر، ذاكرة هذا الجهاز لا تكفيه.'] } : c));

export async function readHere(reader: Reader, variant: string, study: Study, progress: Progress): Promise<ModelResult> {
  const series = OPEN_MODELS[reader].required.map((role) => study.series.find((s) => s.role === role));
  if (series.some((s) => !s)) throw new Error('missing_files');
  const volumes = await Promise.all(series.map((s) => s!.load()));
  const worker = new Worker(new URL('./reader.worker.ts', import.meta.url), { type: 'module' });
  try {
    return await new Promise<ModelResult>((done, fail) => {
      worker.onmessage = ({ data }: MessageEvent<News>) => {
        if (data.step === 'done') done(data.result);
        else if (data.step === 'failed') fail(new Error(data.reason));
        else progress(data.step, data.part);
      };
      worker.onerror = (e) => fail(new Error(e.message || 'worker'));
      worker.postMessage({ reader, variant, volumes, axes: study.kind === 'volume' ? study.axes() : 'LPI' } satisfies Job);
    });
  } finally {
    worker.terminate();
  }
}
