import { z } from 'zod';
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
