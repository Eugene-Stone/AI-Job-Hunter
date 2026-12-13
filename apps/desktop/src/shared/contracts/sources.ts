import { z } from 'zod';
import {
  ADAPTER_KEYS,
  sourceCreateSchema,
  sourceIdSchema,
  sourceReorderSchema,
  sourceUpdateSchema,
} from '@ai-vacancy-hunter/domain';

export const sourceDtoSchema = z.object({
  id: z.string(),
  name: z.string(),
  domain: z.string(),
  searchUrl: z.string(),
  adapterKey: z.enum(ADAPTER_KEYS),
  enabled: z.boolean(),
  scanIntervalMinutes: z.number().int(),
  lastScanAt: z.string().nullable(),
  lastSuccessAt: z.string().nullable(),
  lastError: z.string().nullable(),
  notes: z.string().nullable(),
  sortOrder: z.number().int(),
});

export type SourceDto = z.infer<typeof sourceDtoSchema>;

export const sourceListSchema = z.array(sourceDtoSchema);

export const sourceTestResultSchema = z.object({
  reachable: z.boolean(),
  statusCode: z.number().int().nullable(),
  message: z.string(),
});

export type SourceTestResult = z.infer<typeof sourceTestResultSchema>;

export const sourceTestInputSchema = z.object({
  url: z.string().min(1).max(2000),
});

export const sourceDeleteResultSchema = z.object({
  deleted: z.boolean(),
});

export { sourceCreateSchema, sourceIdSchema, sourceReorderSchema, sourceUpdateSchema };
