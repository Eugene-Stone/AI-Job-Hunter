import { z } from 'zod';
import { httpUrlSchema } from '@ai-vacancy-hunter/domain';

export const browserPhaseSchema = z.enum([
  'not-installed',
  'ready',
  'installing',
  'starting',
  'running',
  'error',
]);

export const browserStatusSchema = z.object({
  provider: z.string(),
  phase: browserPhaseSchema,
  installed: z.boolean(),
  version: z.string().nullable(),
  installDir: z.string(),
  profilePath: z.string(),
  running: z.boolean(),
  lastError: z.string().nullable(),
});

export type BrowserStatus = z.infer<typeof browserStatusSchema>;

export const browserOpenInputSchema = z.object({
  url: httpUrlSchema,
});

export const browserRemoveInputSchema = z.object({
  deleteProfile: z.boolean().default(false),
});

export type BrowserRemoveInput = z.infer<typeof browserRemoveInputSchema>;

export const browserStorageInfoSchema = z.object({
  installDir: z.string(),
  sizeBytes: z.number().int().nonnegative(),
});

export type BrowserStorageInfo = z.infer<typeof browserStorageInfoSchema>;
