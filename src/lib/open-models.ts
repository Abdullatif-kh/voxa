/** Open models that run inside the browser, on the doctor's own computer. They need no server, so they are free to host.
 *  models/export_browser.py makes their files. */
import type { HealthInfo } from './contract';

export type Reader = 'brain' | 'chest';
export const ORT_VERSION = '1.31.1'; // the same as onnxruntime-web in package.json

export const OPEN_MODELS: Record<Reader, HealthInfo & { file: string; megabytes: number }> = {
  brain: {
    name: 'BraTS SegResNet', version: '0.5.4', task: 'brain_mri', body: ['head'],
    roles: ['t1c', 't1', 't2', 'flair'], required: ['t1c', 't1', 't2', 'flair'],
    variants: [
      { id: 'fast', name: 'Read once', description: 'Reads the scan once. The fastest.' },
      { id: 'careful', name: 'Read 8 times', description: 'Reads the scan 8 times, mirrored, and takes the average. Slower.' },
    ],
    file: '/models/brats-segresnet-0.5.4.onnx', megabytes: 9,
  },
  chest: {
    name: 'TorchXRayVision', version: 'densenet121-all', task: 'xray', body: ['chest'],
    roles: ['i1', 'i2', 'i3', 'i4'], required: ['i1'],
    variants: [{ id: 'standard', name: 'Standard', description: 'Looks for 18 findings on a chest X-ray taken from the front.' }],
    file: '/models/torchxrayvision-densenet121.onnx', megabytes: 14,
  },
};
export const READERS = Object.keys(OPEN_MODELS) as [Reader, ...Reader[]];

/** A model that runs in the browser is stored with the address "browser:brain". */
export const addressOf = (reader: Reader) => `browser:${reader}`;
export function readerOf(address: string | null | undefined): Reader | undefined {
  const name = address?.startsWith('browser:') ? address.slice(8) : '';
  return READERS.find((r) => r === name);
}
