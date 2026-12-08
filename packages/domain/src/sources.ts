import { z } from 'zod';
import { baseDomainFromUrl, httpUrlSchema } from './validation';

export const ADAPTER_KEYS = [
  'djinni',
  'dou',
  'workua',
  'robota',
  'freelancehunt',
  'generic',
] as const;

export type AdapterKey = (typeof ADAPTER_KEYS)[number];

const sourceFields = z.object({
  name: z.string().trim().min(1).max(120),
  searchUrl: httpUrlSchema,
  adapterKey: z.enum(ADAPTER_KEYS),
  enabled: z.boolean(),
  scanIntervalMinutes: z.number().int().min(5).max(10_080),
  notes: z.string().trim().max(1000),
});

export const sourceCreateSchema = sourceFields.extend({
  enabled: z.boolean().default(true),
  scanIntervalMinutes: z.number().int().min(5).max(10_080).default(120),
  notes: z.string().trim().max(1000).default(''),
});

export type SourceCreateInput = z.infer<typeof sourceCreateSchema>;

export const sourceUpdateSchema = sourceFields.partial().extend({
  id: z.string().min(1),
});

export type SourceUpdateInput = z.infer<typeof sourceUpdateSchema>;

export const sourceReorderSchema = z.object({
  ids: z.array(z.string().min(1)).min(1),
});

export const sourceIdSchema = z.object({
  id: z.string().min(1),
});

export interface SourceSeed {
  name: string;
  searchUrl: string;
  adapterKey: AdapterKey;
  scanIntervalMinutes: number;
  notes: string;
}

export function domainForSource(seed: SourceSeed): string {
  return baseDomainFromUrl(seed.searchUrl);
}
