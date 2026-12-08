import { z } from 'zod';

export const DECISION_CATEGORIES = ['MATCH', 'REVIEW', 'REJECT'] as const;

export const vacancyDecisionSchema = z.object({
  category: z.enum(DECISION_CATEGORIES),
  score: z.number().min(0).max(100),
  confidence: z.number().min(0).max(1),
  reasons: z.array(z.string()).default([]),
  matchedRequirements: z.array(z.string()).default([]),
  missingMandatoryRequirements: z.array(z.string()).default([]),
  concerns: z.array(z.string()).default([]),
  detectedWorkFormat: z.enum(['remote', 'hybrid', 'office', 'unknown']).default('unknown'),
  detectedEmploymentType: z.string().default('unknown'),
  salary: z
    .object({
      min: z.number().nullable().optional(),
      max: z.number().nullable().optional(),
      currency: z.string().nullable().optional(),
      period: z.string().nullable().optional(),
    })
    .nullable()
    .default(null),
  requiresHumanReview: z.boolean().default(false),
});

export type VacancyDecision = z.infer<typeof vacancyDecisionSchema>;
