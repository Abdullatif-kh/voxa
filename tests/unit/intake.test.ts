import { describe, expect, test } from 'vitest';
import { cleanNifti, guessRole, guessTask, readFiles, sort, type Found } from '~/client/intake';
import { decodeRle } from '~/client/codecs';
import { gunzip, parseNifti, reorient } from '~/client/volume';
import { ctSlice } from './dicom';

const open = async (files: File[]) => {
  const intake = await readFiles(files);
  const bytes = await gunzip(new Uint8Array(await intake.items[0]!.blob.arrayBuffer()));
  return { intake, bytes: new Uint8Array(bytes), volume: await parseNifti(bytes) };
};

describe('a DICOM series', () => {
  test('is stacked by position, from head to feet, whatever order the files come in', async () => {
    const { intake, volume } = await open([10, 0, 20, 15, 5].map((z) => ctSlice(z)));
    expect(intake.task).toBe('ct');
    expect(volume.dims).toEqual([4, 3, 5]);
    expect([0, 1, 2, 3, 4].map((k) => volume.data[k * 12]! * volume.slope + volume.base)).toEqual([-4, -9, -14, -19, -24]);
  });
  test('keeps the real size of a pixel in both directions, the place and the window', async () => {
    const { volume } = await open([0, 5, 10].map((z) => ctSlice(z)));
    expect(volume.spacing.map((v) => +v.toFixed(3))).toEqual([0.8, 0.5, 5]);
    expect(volume.origin).toEqual([10, 20, -10]);
    expect(volume.window).toEqual({ center: 40, width: 400 });
  });
  test('keeps left on the left', async () => {
    const { volume } = await open([0, 5, 10].map((z) => ctSlice(z)));
    const view = reorient(volume, volume.axes);
    expect(view.data.indexOf(Math.max(...view.data))).toBe(2 * 4 + 1);
  });
  test('leaves every name and number of the patient behind', async () => {
    const { intake, bytes } = await open([0, 5, 10].map((z) => ctSlice(z)));
    const text = new TextDecoder('latin1').decode(bytes);
    for (const secret of ['SECRET', '1098442317', 'CHEST']) expect(text).not.toContain(secret);
    expect(JSON.stringify(intake.items.map((i) => i.label))).not.toContain('SECRET');
  });
  test('gives the name and number to the form only, and notices two people in one folder', async () => {
    const { intake } = await open([0, 5, 10].map((z) => ctSlice(z)));
    expect(intake).toMatchObject({ people: 1, person: { code: '1098442317' }, body: 'chest', slice: 5 });
    expect(intake.person!.name).toContain('SECRET');
    const mixed = await readFiles([ctSlice(0), ctSlice(5), ctSlice(10, { '00100020': ['LO', '2'], '00100010': ['PN', 'OTHER'] })]);
    expect(mixed.people).toBe(2);
  });
  test('says how many slices are missing', async () => {
    const { intake } = await open([0, 5, 10, 25, 30].map((z) => ctSlice(z)));
    expect(intake.items[0]!.gaps).toBe(2);
  });
  test('splits a series that was taken twice at the same place', async () => {
    const twice = [0, 5, 10].flatMap((z) => [ctSlice(z), ctSlice(z, { '00200013': ['IS', String(z + 100)], '00281052': ['DS', '-20'] })]);
    expect((await readFiles(twice)).items).toHaveLength(2);
  });
  test('counts the same images once when they are chosen twice', async () => {
    const slices = [0, 5, 10].map((z) => ctSlice(z));
    const read = await readFiles([...slices, ...slices]);
    expect(read.items).toHaveLength(1);
    expect(read.twice).toBe(1);
  });
  test('refuses colour pictures and unknown compression', async () => {
    await expect(readFiles([ctSlice(0, { '00280002': ['US', 3] })])).rejects.toMatchObject({ code: 'color' });
    await expect(readFiles([new File(['hello'], 'letter.docx')])).rejects.toMatchObject({ code: 'bad-type' });
  });
  test('stops at a file that was cut short', async () => {
    const whole = new Uint8Array(await ctSlice(0).arrayBuffer());
    await expect(readFiles([new File([whole.slice(0, -10)], 'a.dcm')])).rejects.toMatchObject({ code: 'broken' });
  });
});

test('a NIfTI file loses the free text in its header', async () => {
  const bytes = new Uint8Array(352 + 8);
  const view = new DataView(bytes.buffer);
  view.setInt32(0, 348, true);
  view.setFloat32(108, 352, true);
  bytes.set(new TextEncoder().encode('SECRET NAME'), 148);
  const clean = new Uint8Array(await gunzip(new Uint8Array(await (await cleanNifti(bytes)).arrayBuffer())));
  expect(new TextDecoder('latin1').decode(clean)).not.toContain('SECRET');
});

test('RLE opens to the same numbers', () => {
  const bytes = new Uint8Array(64 + 8);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 2, true);
  view.setUint32(4, 64, true);
  view.setUint32(8, 66, true);
  bytes.set([0xfd, 0xff, 3, 1, 2, 3], 64); // high bytes: four times 255. Low bytes: 1, 2, 3, 0
  expect([...decodeRle(bytes, 2, 2, true, true).values]).toEqual([-255, -254, -253, -256]);
});

describe('the kind of each image', () => {
  const image = (words: string): Found => ({ kind: 'volume', modality: '', words, blob: new Blob([words]), label: '', slices: 10 });
  test('comes from its own name, in any order, and the images keep their places', () => {
    const found = ['brain_t1.nii', 'brain_flair.nii', 'brain_t1ce.nii', 'brain_t2.nii'].map(image);
    expect(sort(found, 'brain_mri').items.map((i) => [i.role, i.sure])).toEqual([['t1', true], ['flair', true], ['t1c', true], ['t2', true]]);
  });
  test('is only a question when the name says nothing', () => {
    expect(sort([image('scan.nii')], 'brain_mri').items[0]!.sure).toBe(false);
  });
  test('can be changed by the doctor', () => {
    const [a, b] = ['brain_t1.nii', 'brain_t2.nii'].map(image) as [Found, Found];
    expect(sort([a, b], 'brain_mri', new Map([[a.blob, 't2'], [b.blob, 't1']])).items.map((i) => i.role)).toEqual(['t2', 't1']);
  });
});

describe('guessing the exam', () => {
  const found = (modality: string, words = '', kind: 'volume' | 'picture' = 'volume') => [{ modality, words, kind }];
  test.each([
    [found('CT'), 'ct'], [found('MG', '', 'picture'), 'mammogram'], [found('MR', 'BRAIN T1 GD'), 'brain_mri'], [found('MR', 'L-SPINE T2 SAG'), 'lumbar_mri'],
    [found('MR', 'KNEE PD'), 'mri'], [found('DX', '', 'picture'), 'xray'], [found('', 'left_mlo.png', 'picture'), 'mammogram'],
  ])('%j', (input, task) => expect(guessTask(input)).toBe(task));
  test('and the kind of brain scan', () => {
    expect(['AX T1 POST GAD', 'AX T2 FLAIR', 'AX T2', 'SAG T1'].map((w) => guessRole('brain_mri', w))).toEqual(['t1c', 'flair', 't2', 't1']);
  });
});
