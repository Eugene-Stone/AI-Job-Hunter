import { z } from 'zod';
import { coverLetterSchema, cvMetadataSchema } from '@ai-vacancy-hunter/domain';

export const cvStatusSchema = z.object({
  metadata: cvMetadataSchema.nullable(),
  available: z.boolean(),
});

export type CvStatus = z.infer<typeof cvStatusSchema>;

export const cvActionSchema = z.object({
  changed: z.boolean(),
  status: cvStatusSchema,
  message: z.string().optional(),
  importedFields: z.array(z.string()).default([]),
});

export type CvActionResult = z.infer<typeof cvActionSchema>;

export const coverLetterSaveInputSchema = z.object({
  text: z.string().max(20_000),
});

export { coverLetterSchema };
