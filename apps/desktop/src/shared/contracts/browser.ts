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
