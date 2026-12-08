import { z } from 'zod';

export const MAX_CV_BYTES = 10 * 1024 * 1024;
export const PDF_SIGNATURE = '%PDF-';

export const cvMetadataSchema = z.object({
  originalName: z.string().min(1).max(300),
  storedName: z.string().min(1).max(300),
  size: z.number().int().nonnegative().max(MAX_CV_BYTES),
  sha256: z.string().length(64),
  modifiedAt: z.string(),
  updatedAt: z.string(),
});

export type CvMetadata = z.infer<typeof cvMetadataSchema>;

export const coverLetterSchema = z.object({
  text: z.string().max(20_000).default(''),
  hash: z.string().max(64).default(''),
  updatedAt: z.string().nullable().default(null),
});

export type CoverLetter = z.infer<typeof coverLetterSchema>;
