/**
 * Схема БД v1.
 *
 * Время хранится как integer (миллисекунды Unix epoch) в режиме timestamp_ms.
 * Статусы — текст с валидацией в домене (SQLite CHECK не даёт миграционной гибкости).
 */
import { sql } from 'drizzle-orm';
import { index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

const nowMs = sql`(unixepoch() * 1000)`;

export const sources = sqliteTable(
  'sources',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    domain: text('domain').notNull(),
    searchUrl: text('search_url').notNull(),
    adapterKey: text('adapter_key').notNull(),
    enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
    scanIntervalMinutes: integer('scan_interval_minutes').notNull().default(120),
    lastScanAt: integer('last_scan_at', { mode: 'timestamp_ms' }),
    lastSuccessAt: integer('last_success_at', { mode: 'timestamp_ms' }),
    lastError: text('last_error'),
    notes: text('notes'),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull().default(nowMs),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .notNull()
      .default(nowMs)
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex('sources_domain_url_unique').on(table.domain, table.searchUrl),
    index('sources_adapter_idx').on(table.adapterKey),
  ],
);

export const jobs = sqliteTable(
  'jobs',
  {
    id: text('id').primaryKey(),
    sourceId: text('source_id')
      .notNull()
      .references(() => sources.id, { onDelete: 'cascade' }),
    externalId: text('external_id'),
    canonicalUrl: text('canonical_url').notNull(),
    title: text('title').notNull(),
    company: text('company'),
    location: text('location'),
    workFormat: text('work_format'),
    employmentType: text('employment_type'),
    salaryMin: real('salary_min'),
    salaryMax: real('salary_max'),
    salaryCurrency: text('salary_currency'),
    salaryPeriod: text('salary_period'),
    description: text('description'),
    requirementsJson: text('requirements_json'),
    publishedAt: integer('published_at', { mode: 'timestamp_ms' }),
    discoveredAt: integer('discovered_at', { mode: 'timestamp_ms' }).notNull().default(nowMs),
    contentHash: text('content_hash'),
    status: text('status').notNull().default('DISCOVERED'),
    applicationAvailable: integer('application_available', { mode: 'boolean' }),
    rejectionReason: text('rejection_reason'),
    rejectionKind: text('rejection_kind'),
    appliedAt: integer('applied_at', { mode: 'timestamp_ms' }),
    formAnalysisJson: text('form_analysis_json'),
    formAnalysisVersion: integer('form_analysis_version'),
    duplicateOfId: text('duplicate_of_id'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull().default(nowMs),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .notNull()
      .default(nowMs)
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex('jobs_canonical_url_unique').on(table.canonicalUrl),
    uniqueIndex('jobs_source_external_unique').on(table.sourceId, table.externalId),
    index('jobs_source_idx').on(table.sourceId),
    index('jobs_status_idx').on(table.status),
    index('jobs_discovered_idx').on(table.discoveredAt),
    index('jobs_duplicate_idx').on(table.duplicateOfId),
  ],
);

export const jobEvaluations = sqliteTable(
  'job_evaluations',
  {
    id: text('id').primaryKey(),
    jobId: text('job_id')
      .notNull()
      .references(() => jobs.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    model: text('model').notNull(),
    promptVersion: text('prompt_version').notNull(),
    category: text('category').notNull(),
    score: real('score').notNull(),
    confidence: real('confidence').notNull(),
    reasonsJson: text('reasons_json').notNull().default('[]'),
    matchedRequirementsJson: text('matched_requirements_json').notNull().default('[]'),
    missingRequirementsJson: text('missing_requirements_json').notNull().default('[]'),
    concernsJson: text('concerns_json').notNull().default('[]'),
    hardExclusionsJson: text('hard_exclusions_json').notNull().default('[]'),
    rawResponseRedacted: text('raw_response_redacted'),
    durationMs: integer('duration_ms'),
    evaluatedAt: integer('evaluated_at', { mode: 'timestamp_ms' }).notNull().default(nowMs),
  },
  (table) => [index('job_evaluations_job_idx').on(table.jobId)],
);

export const applications = sqliteTable(
  'applications',
  {
    id: text('id').primaryKey(),
    jobId: text('job_id')
      .notNull()
      .references(() => jobs.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('NOT_STARTED'),
    coverLetterHash: text('cover_letter_hash'),
    cvFileReference: text('cv_file_reference'),
    profileVersion: text('profile_version'),
    submittedAt: integer('submitted_at', { mode: 'timestamp_ms' }),
    confirmationText: text('confirmation_text'),
    confirmationScreenshotPath: text('confirmation_screenshot_path'),
    browserEngine: text('browser_engine'),
    errorCode: text('error_code'),
    errorMessage: text('error_message'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull().default(nowMs),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .notNull()
      .default(nowMs)
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index('applications_job_idx').on(table.jobId),
    index('applications_status_idx').on(table.status),
  ],
);

export const reviewItems = sqliteTable(
  'review_items',
  {
    id: text('id').primaryKey(),
    jobId: text('job_id')
      .notNull()
      .references(() => jobs.id, { onDelete: 'cascade' }),
    reasonCode: text('reason_code').notNull(),
    reasonText: text('reason_text').notNull(),
    detectedQuestionsJson: text('detected_questions_json').notNull().default('[]'),
    screenshotPath: text('screenshot_path'),
    userNotes: text('user_notes'),
    status: text('status').notNull().default('NEEDS_REVIEW'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull().default(nowMs),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .notNull()
      .default(nowMs)
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index('review_items_job_idx').on(table.jobId),
    index('review_items_status_idx').on(table.status),
  ],
);

export const candidateProfile = sqliteTable('candidate_profile', {
  id: text('id').primaryKey().default('default'),
  profileJson: text('profile_json').notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
    .notNull()
    .default(nowMs)
    .$onUpdate(() => new Date()),
});

export const appSettings = sqliteTable('app_settings', {
  key: text('key').primaryKey(),
  valueJson: text('value_json').notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
    .notNull()
    .default(nowMs)
    .$onUpdate(() => new Date()),
});

export const secrets = sqliteTable('secrets', {
  key: text('key').primaryKey(),
  ciphertext: text('ciphertext').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull().default(nowMs),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
    .notNull()
    .default(nowMs)
    .$onUpdate(() => new Date()),
});

export const scanRuns = sqliteTable(
  'scan_runs',
  {
    id: text('id').primaryKey(),
    sourceId: text('source_id')
      .notNull()
      .references(() => sources.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('PENDING'),
    startedAt: integer('started_at', { mode: 'timestamp_ms' }),
    finishedAt: integer('finished_at', { mode: 'timestamp_ms' }),
    discoveredCount: integer('discovered_count').notNull().default(0),
    processedCount: integer('processed_count').notNull().default(0),
    appliedCount: integer('applied_count').notNull().default(0),
    reviewCount: integer('review_count').notNull().default(0),
    errorCount: integer('error_count').notNull().default(0),
    errorSummary: text('error_summary'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull().default(nowMs),
  },
  (table) => [index('scan_runs_source_idx').on(table.sourceId)],
);

/**
 * Персистентная очередь задач. Используется с Phase 4, но схема создаётся с v1,
 * чтобы не делать миграцию ради инфраструктуры, которая точно понадобится.
 */
export const tasks = sqliteTable(
  'tasks',
  {
    id: text('id').primaryKey(),
    type: text('type').notNull(),
    payloadJson: text('payload_json').notNull().default('{}'),
    status: text('status').notNull().default('PENDING'),
    priority: integer('priority').notNull().default(0),
    runAfter: integer('run_after', { mode: 'timestamp_ms' }).notNull().default(nowMs),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(3),
    leaseUntil: integer('lease_until', { mode: 'timestamp_ms' }),
    workerId: text('worker_id'),
    lastError: text('last_error'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull().default(nowMs),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .notNull()
      .default(nowMs)
      .$onUpdate(() => new Date()),
  },
  (table) => [index('tasks_status_run_after_idx').on(table.status, table.runAfter)],
);

export const schema = {
  sources,
  jobs,
  jobEvaluations,
  applications,
  reviewItems,
  candidateProfile,
  appSettings,
  secrets,
  scanRuns,
  tasks,
};
