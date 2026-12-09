import { z } from 'zod';
import { REVIEW_STATUSES } from '@ai-job-hunter/domain';

export const reviewStatusSchema = z.enum(REVIEW_STATUSES);

export const detectedFieldSchema = z.object({
  name: z.string(),
  type: z.string(),
  label: z.string(),
  required: z.boolean(),
});

export const detectedAnalysisSchema = z.object({
  analysisVersion: z.number().int().positive().optional(),
  classification: z.enum(['SIMPLE', 'COMPLEX', 'UNSUPPORTED']),
  fields: z.array(detectedFieldSchema),
  questions: z.array(z.string()),
  supportsCvUpload: z.boolean(),
  applicationState: z
    .enum(['NOT_APPLIED', 'ALREADY_APPLIED', 'NOT_ELIGIBLE', 'EXTERNAL_REDIRECT', 'UNKNOWN'])
    .default('UNKNOWN'),
  eligibilityIssues: z.array(z.string()).default([]),
  resumeOptions: z.array(z.string()).default([]),
  resumeMatch: z.boolean().nullable().default(null),
  ourCvName: z.string().nullable().default(null),
  salaryHint: z.string().nullable().default(null),
});

export type DetectedAnalysis = z.infer<typeof detectedAnalysisSchema>;

export const reviewJobSchema = z.object({
  id: z.string(),
  title: z.string(),
  company: z.string().nullable(),
  canonicalUrl: z.string(),
  status: z.string(),
  sourceName: z.string().nullable(),
});

export const reviewItemSchema = z.object({
  id: z.string(),
  jobId: z.string(),
  reasonCode: z.string(),
  reasonText: z.string(),
  status: reviewStatusSchema,
  detectedAnalysis: detectedAnalysisSchema.nullable(),
  screenshotPath: z.string().nullable(),
  userNotes: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  job: reviewJobSchema,
});

export type ReviewItemDto = z.infer<typeof reviewItemSchema>;

export const reviewListSchema = z.array(reviewItemSchema);

export const reviewAnalyzeInputSchema = z.object({ jobId: z.string().min(1) });

export const reviewUpdateInputSchema = z.object({
  id: z.string().min(1),
  action: z.enum(['ready', 'applied_manually', 'rejected', 'return_pending', 'note']),
  note: z.string().max(5000).optional(),
});

export type ReviewUpdateInput = z.infer<typeof reviewUpdateInputSchema>;
