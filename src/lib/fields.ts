/** Rules for the fields people fill in, shared by every form. */
import { z } from 'zod';

export const name = z.string().trim().min(2).max(80);
export const email = z.string().trim().toLowerCase().max(200).pipe(z.email());
export const phone = z.string().trim().regex(/^\+?[\d\s()-]{8,20}$/);
export const password = z.string().min(10).max(200);
export const code = z.string().trim().regex(/^\d{6}$/);
export const id = z.string().max(60);
export const note = z.string().trim().max(4000);
export const title = z.string().trim().min(1).max(120);
export const patientCode = z.string().trim().regex(/^[\p{L}\p{N}._\/-]{1,40}$/u);
/** A new health file: its number, its name, or both. */
export const patient = z.object({ code: patientCode.or(z.literal('')).optional(), name: name.or(z.literal('')).optional() }).refine((p) => p.code || p.name, { path: ['name'] });
