import { z } from 'zod';
import { JOB_STATUSES, httpUrlSchema } from '@ai-job-hunter/domain';

export const jobListItemSchema = z.object({
  id: z.string(),
  sourceId: z.string(),
  sourceName: z.string().nullable(),
  title: z.string(),
  company: z.string().nullable(),
  location: z.string().nullable(),
  workFormat: z.string().nullable(),
  employmentType: z.string().nullable(),
  salaryMin: z.number().nullable(),
  salaryMax: z.number().nullable(),
  salaryCurrency: z.string().nullable(),
  salaryPeriod: z.string().nullable(),
  status: z.string(),
  canonicalUrl: z.string(),
  externalId: z.string().nullable(),
  discoveredAt: z.string(),
});

export type JobListItem = z.infer<typeof jobListItemSchema>;

export const jobDetailSchema = jobListItemSchema.extend({
  description: z.string(),
  publishedAt: z.string().nullable(),
  requirements: z.array(z.string()),
  duplicateOfId: z.string().nullable(),
});

export type JobDetail = z.infer<typeof jobDetailSchema>;

export const vacancyListInputSchema = z.object({
  search: z.string().trim().max(200).optional(),
  status: z.enum(JOB_STATUSES).optional(),
  sourceId: z.string().min(1).optional(),
  limit: z.number().int().min(1).max(100).default(50),
  offset: z.number().int().min(0).default(0),
});

export type VacancyListInput = z.infer<typeof vacancyListInputSchema>;

export const vacancyListResultSchema = z.object({
  items: z.array(jobListItemSchema),
  total: z.number().int().nonnegative(),
});

export type VacancyListResult = z.infer<typeof vacancyListResultSchema>;

export const vacancyIdSchema = z.object({ id: z.string().min(1) });

export const vacancyOpenResultSchema = z.object({
  opened: z.boolean(),
  message: z.string().optional(),
});

export const scanStatusSchema = z.object({
  running: z.boolean(),
  totalSources: z.number().int().nonnegative(),
  processedSources: z.number().int().nonnegative(),
  skippedSources: z.number().int().nonnegative(),
  currentSourceId: z.string().nullable(),
  currentSourceName: z.string().nullable(),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  pagesScanned: z.number().int().nonnegative(),
  jobsFound: z.number().int().nonnegative(),
  jobsCreated: z.number().int().nonnegative(),
  jobsUpdated: z.number().int().nonnegative(),
  lastError: z.string().nullable(),
});

export type ScanStatus = z.infer<typeof scanStatusSchema>;

export const scanStartSourceInputSchema = z.object({ sourceId: z.string().min(1) });

export { httpUrlSchema };
