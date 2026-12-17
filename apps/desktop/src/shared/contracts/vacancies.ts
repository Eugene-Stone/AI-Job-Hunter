import { z } from 'zod';
import { ADAPTER_KEYS, JOB_STATUSES, httpUrlSchema } from '@ai-vacancy-hunter/domain';
import { detectedAnalysisSchema } from './analysis';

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
  applicationAvailable: z.boolean().nullable(),
  canonicalUrl: z.string(),
  externalId: z.string().nullable(),
  discoveredAt: z.string(),
  rejectionReason: z.string().nullable().default(null),
  rejectionKind: z.enum(['AI', 'HARD', 'STACK', 'UNAVAILABLE', 'USER']).nullable().default(null),
  evaluationCategory: z.enum(['MATCH', 'REVIEW', 'REJECT']).nullable().default(null),
  appliedAt: z.string().nullable().default(null),
  formClassification: z.enum(['SIMPLE', 'COMPLEX', 'UNSUPPORTED']).nullable().default(null),
});

export type JobListItem = z.infer<typeof jobListItemSchema>;

export const evaluationSchema = z.object({
  id: z.string(),
  jobId: z.string(),
  provider: z.string(),
  model: z.string(),
  promptVersion: z.string(),
  category: z.enum(['MATCH', 'REVIEW', 'REJECT']),
  score: z.number(),
  confidence: z.number(),
  reasons: z.array(z.string()),
  matchedRequirements: z.array(z.string()),
  missingRequirements: z.array(z.string()),
  concerns: z.array(z.string()),
  hardExclusions: z.array(z.string()),
  durationMs: z.number().int().nonnegative().nullable().default(null),
  evaluatedAt: z.string(),
});

export type Evaluation = z.infer<typeof evaluationSchema>;

export const coverLetterLanguageSchema = z.enum(['auto', 'uk', 'en', 'ru']);

export type CoverLetterLanguage = z.infer<typeof coverLetterLanguageSchema>;

export const generateCoverLetterInputSchema = z.object({
  jobId: z.string().min(1),
  language: coverLetterLanguageSchema.default('auto'),
});

export type GenerateCoverLetterInput = z.infer<typeof generateCoverLetterInputSchema>;

export const vacancyFormScopeSchema = z.enum(['all', 'simple', 'complex']);

export type VacancyFormScope = z.infer<typeof vacancyFormScopeSchema>;

export const coverLetterBatchScopeSchema = z.enum(['simple', 'complex', 'aiApproved', 'all']);

export type CoverLetterBatchScope = z.infer<typeof coverLetterBatchScopeSchema>;

export const coverLetterBatchStartInputSchema = z.object({
  language: coverLetterLanguageSchema.default('auto'),
  scope: coverLetterBatchScopeSchema.default('simple'),
});

export type CoverLetterBatchStartInput = z.infer<typeof coverLetterBatchStartInputSchema>;

export const saveCoverLetterInputSchema = z.object({
  jobId: z.string().min(1),
  text: z.string().min(1).max(1000),
});

export type SaveCoverLetterInput = z.infer<typeof saveCoverLetterInputSchema>;

export const generatedCoverLetterSchema = z.object({
  jobId: z.string(),
  text: z.string().max(1000),
  model: z.string(),
  generatedAt: z.string(),
  durationMs: z.number().int().nonnegative().nullable().default(null),
});

export type GeneratedCoverLetter = z.infer<typeof generatedCoverLetterSchema>;

export const jobDetailSchema = jobListItemSchema.extend({
  description: z.string(),
  publishedAt: z.string().nullable(),
  requirements: z.array(z.string()),
  duplicateOfId: z.string().nullable(),
  evaluation: evaluationSchema.nullable(),
  formAnalysis: detectedAnalysisSchema.nullable().default(null),
  generatedCoverLetter: generatedCoverLetterSchema.nullable().default(null),
});

export type JobDetail = z.infer<typeof jobDetailSchema>;

export const vacancyListInputSchema = z.object({
  search: z.string().trim().max(200).optional(),
  status: z.enum(JOB_STATUSES).optional(),
  hiddenGroup: z.enum(['rejected', 'unavailable', 'applied', 'complex']).optional(),
  sourceId: z.string().min(1).optional(),
  adapterKey: z.enum(ADAPTER_KEYS).optional(),
  limit: z.number().int().min(1).max(5000).default(50),
  offset: z.number().int().min(0).default(0),
});

export type VacancyListInput = z.infer<typeof vacancyListInputSchema>;

export const vacancyListResultSchema = z.object({
  items: z.array(jobListItemSchema),
  total: z.number().int().nonnegative(),
  totalAll: z.number().int().nonnegative(),
  available: z.number().int().nonnegative(),
  unchecked: z.number().int().nonnegative(),
});

export type VacancyListResult = z.infer<typeof vacancyListResultSchema>;

export const vacancyIdSchema = z.object({ id: z.string().min(1) });

export const vacancyMarkAppliedResultSchema = z.object({
  ok: z.boolean(),
  message: z.string(),
});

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

export const evaluationLocaleSchema = z.enum(['uk', 'ru', 'en']);

export type EvaluationLocale = z.infer<typeof evaluationLocaleSchema>;

export const evaluationRunInputSchema = z.object({
  id: z.string().min(1),
  locale: evaluationLocaleSchema.default('uk'),
});

export const evaluationRetryInputSchema = evaluationRunInputSchema;

export const evaluationStartInputSchema = z.object({
  limit: z.number().int().min(1).max(500).optional(),
  scope: vacancyFormScopeSchema.default('all'),
  /** Повторная пакетная оценка уже оценённых вакансий. */
  repeat: z.boolean().default(false),
  /** Язык интерфейса для пояснений AI. */
  locale: evaluationLocaleSchema.default('uk'),
});

export const evaluationRunStatusSchema = z.object({
  running: z.boolean(),
  total: z.number().int().nonnegative(),
  processed: z.number().int().nonnegative(),
  matched: z.number().int().nonnegative(),
  review: z.number().int().nonnegative(),
  rejected: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  promptTokens: z.number().int().nonnegative(),
  completionTokens: z.number().int().nonnegative(),
  totalTokens: z.number().int().nonnegative(),
  currentJobId: z.string().nullable(),
  currentJobTitle: z.string().nullable(),
  currentJobSourceName: z.string().nullable(),
  currentJobAdapterKey: z.string().nullable(),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  lastError: z.string().nullable(),
  pendingAll: z.number().int().nonnegative(),
  pendingSimple: z.number().int().nonnegative(),
  pendingComplex: z.number().int().nonnegative(),
  evaluatedAll: z.number().int().nonnegative(),
  evaluatedSimple: z.number().int().nonnegative(),
  evaluatedComplex: z.number().int().nonnegative(),
});

export type EvaluationRunStatus = z.infer<typeof evaluationRunStatusSchema>;

export { httpUrlSchema };

export const availabilityStartInputSchema = z.object({
  limit: z.number().int().min(1).max(500).optional(),
  onlyUnchecked: z.boolean().optional(),
});

export type AvailabilityStartInput = z.infer<typeof availabilityStartInputSchema>;

export const availabilityStatusSchema = z.object({
  running: z.boolean(),
  total: z.number().int().nonnegative(),
  processed: z.number().int().nonnegative(),
  available: z.number().int().nonnegative(),
  unavailable: z.number().int().nonnegative(),
  alreadyApplied: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  currentJobTitle: z.string().nullable(),
  currentJobSourceName: z.string().nullable(),
  currentJobAdapterKey: z.string().nullable(),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  lastError: z.string().nullable(),
});

export type AvailabilityStatus = z.infer<typeof availabilityStatusSchema>;

export const vacancyClearResultSchema = z.object({
  jobsDeleted: z.number().int().nonnegative(),
  scanRunsDeleted: z.number().int().nonnegative(),
});

export type VacancyClearResult = z.infer<typeof vacancyClearResultSchema>;

export const vacancyExcludeResultSchema = z.object({
  ok: z.boolean(),
  message: z.string(),
});

export const applicationReadinessSchema = z.object({
  ready: z.boolean(),
  checks: z.array(
    z.object({
      id: z.string(),
      ok: z.boolean(),
      pending: z.boolean().optional(),
    }),
  ),
});

export type ApplicationReadiness = z.infer<typeof applicationReadinessSchema>;

export const applicationDryRunResultSchema = z.object({
  ok: z.boolean(),
  message: z.string(),
  filled: z.array(z.string()),
  skipped: z.array(z.string()),
  screenshotPath: z.string().nullable(),
});

export type ApplicationDryRunResult = z.infer<typeof applicationDryRunResultSchema>;

export const applicationSubmitResultSchema = z.object({
  status: z.enum(['SUBMITTED', 'UNCONFIRMED', 'FAILED', 'BLOCKED']),
  message: z.string(),
  filled: z.array(z.string()),
  skipped: z.array(z.string()),
  screenshotPath: z.string().nullable(),
});

export type ApplicationSubmitResult = z.infer<typeof applicationSubmitResultSchema>;

export const applicationListItemSchema = z.object({
  id: z.string(),
  jobId: z.string(),
  jobTitle: z.string(),
  jobCompany: z.string().nullable(),
  jobSourceName: z.string().nullable(),
  jobUrl: z.string(),
  jobStatus: z.string(),
  status: z.string(),
  submittedAt: z.string().nullable(),
  updatedAt: z.string(),
  screenshotPath: z.string().nullable(),
  errorMessage: z.string().nullable(),
});

export type ApplicationListItem = z.infer<typeof applicationListItemSchema>;

export const applicationListSchema = z.array(applicationListItemSchema);

export const applicationBatchStartInputSchema = z.object({
  limit: z.number().int().positive().optional(),
  aiApprovedOnly: z.boolean().default(false),
});

export type ApplicationBatchStartInput = z.infer<typeof applicationBatchStartInputSchema>;

export const applicationBatchStatusSchema = z.object({
  running: z.boolean(),
  total: z.number().int().nonnegative(),
  available: z.number().int().nonnegative(),
  availableAiApproved: z.number().int().nonnegative(),
  processed: z.number().int().nonnegative(),
  submitted: z.number().int().nonnegative(),
  unconfirmed: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
  currentJobTitle: z.string().nullable(),
  currentJobSourceName: z.string().nullable(),
  currentJobAdapterKey: z.string().nullable(),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  lastError: z.string().nullable(),
});

export type ApplicationBatchStatus = z.infer<typeof applicationBatchStatusSchema>;

export const coverLetterBatchStatusSchema = z.object({
  running: z.boolean(),
  total: z.number().int().nonnegative(),
  processed: z.number().int().nonnegative(),
  generated: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  available: z.number().int().nonnegative(),
  availableSimple: z.number().int().nonnegative(),
  availableComplex: z.number().int().nonnegative(),
  availableAiApproved: z.number().int().nonnegative(),
  currentJobId: z.string().nullable(),
  currentJobTitle: z.string().nullable(),
  currentJobSourceName: z.string().nullable(),
  currentJobAdapterKey: z.string().nullable(),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  lastError: z.string().nullable(),
});

export type CoverLetterBatchStatus = z.infer<typeof coverLetterBatchStatusSchema>;

export const applicationScreenshotResultSchema = z.object({
  opened: z.boolean(),
  message: z.string().optional(),
});

export const applicationRetryResultSchema = z.object({
  ok: z.boolean(),
  message: z.string(),
});

export const applicationReconcileResultSchema = z.object({
  status: z.enum(['APPLIED', 'NOT_SENT']),
  message: z.string(),
});

export type ApplicationScreenshotResult = z.infer<typeof applicationScreenshotResultSchema>;
