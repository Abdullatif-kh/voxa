/** The Voxa Model API, version 1. The Python side of it is models/voxa_models/contract.py. */
import { z } from 'zod';
import { BODY_IDS } from './recommend';
import { PLACE_IDS, TASK_IDS } from './tasks';

const task = z.enum(TASK_IDS);
const short = z.string().min(1).max(80);

export const Health = z.object({
  name: short,
  version: z.string().max(40),
  task,
  roles: z.array(short).min(1).max(8),
  required: z.array(short).max(8),
  variants: z.array(z.object({ id: short, name: short, description: z.string().max(200) })).min(1).max(8),
  device: z.string().max(40).optional(),
  // What the model was made for. Voxa uses it to recommend the right model.
  body: z.array(z.enum(BODY_IDS)).max(8).nullish(),
  max_slice_mm: z.number().positive().max(50).nullish(),
});

const Mask = z.object({
  shape: z.tuple([z.int().positive().max(1024), z.int().positive().max(1024), z.int().positive().max(1024)]),
  labels: z.array(z.object({ value: z.int().min(1).max(255), key: short, label: short })).max(64),
  encoding: z.literal('gzip+base64'),
  data: z.string().max(24_000_000),
});

export const Result = z.object({
  model: z.object({ name: short, version: z.string().max(40), variant: short }),
  scores: z.array(z.object({ key: short, label: short, value: z.number().min(0).max(1) })).max(40).default([]),
  measurements: z.array(z.object({ key: short, label: short, value: z.number(), unit: z.string().max(12) })).max(60).default([]),
  grades: z
    .array(z.object({ level: short, key: short, label: short, value: z.string().max(80), abnormal: z.boolean().default(false) }))
    .max(200)
    .default([]),
  mask: Mask.nullish(),
  place: z.enum(PLACE_IDS).nullish(), // where in the brain the marked area is
});

export const Callback = z.discriminatedUnion('status', [
  z.object({ status: z.literal('done'), result: Result }),
  z.object({ status: z.literal('failed'), error: z.string().max(400) }),
]);

export type HealthInfo = z.infer<typeof Health>;
export type ModelResult = z.infer<typeof Result>;
