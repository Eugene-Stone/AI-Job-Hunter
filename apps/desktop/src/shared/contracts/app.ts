import { z } from 'zod';
import { EDITIONS } from '../edition';

export const appInfoSchema = z.object({
  name: z.string(),
  edition: z.enum(EDITIONS),
  version: z.string(),
  electronVersion: z.string(),
  chromeVersion: z.string(),
  nodeVersion: z.string(),
  platform: z.string(),
  arch: z.string(),
  isPackaged: z.boolean(),
  userDataPath: z.string(),
});

export type AppInfo = z.infer<typeof appInfoSchema>;

export const dbHealthSchema = z.object({
  status: z.enum(['ok', 'error']),
  file: z.string(),
  schemaVersion: z.number().int().nonnegative(),
  appliedMigrations: z.array(z.string()),
  message: z.string().optional(),
});

export type DbHealth = z.infer<typeof dbHealthSchema>;

export const dashboardSummarySchema = z.object({
  jobsTotal: z.number().int().nonnegative(),
  jobsReviewed: z.number().int().nonnegative(),
  jobsAvailable: z.number().int().nonnegative(),
  reviewPending: z.number().int().nonnegative(),
  applicationsSent: z.number().int().nonnegative(),
  sourcesTotal: z.number().int().nonnegative(),
  sourcesEnabled: z.number().int().nonnegative(),
  jobsByAdapter: z.array(
    z.object({
      adapterKey: z.string(),
      count: z.number().int().nonnegative(),
    }),
  ),
});

export type DashboardSummary = z.infer<typeof dashboardSummarySchema>;

export const openDataDirResultSchema = z.object({
  opened: z.boolean(),
  message: z.string().optional(),
});

export type OpenDataDirResult = z.infer<typeof openDataDirResultSchema>;

export const openExternalInputSchema = z.object({
  url: z
    .string()
    .url()
    .refine((value) => /^https?:\/\//i.test(value), 'Разрешены только http(s)-ссылки'),
});

export type OpenExternalInput = z.infer<typeof openExternalInputSchema>;

export const copyTextInputSchema = z.object({
  text: z.string().min(1).max(20_000),
});

export type CopyTextInput = z.infer<typeof copyTextInputSchema>;

export const copyTextResultSchema = z.object({
  copied: z.boolean(),
});

export type CopyTextResult = z.infer<typeof copyTextResultSchema>;

export const dataExportResultSchema = z.object({
  exported: z.boolean(),
  path: z.string().nullable(),
  message: z.string(),
});

export type DataExportResult = z.infer<typeof dataExportResultSchema>;

export const dataRestoreResultSchema = z.object({
  prepared: z.boolean(),
  message: z.string(),
});

export type DataRestoreResult = z.infer<typeof dataRestoreResultSchema>;
