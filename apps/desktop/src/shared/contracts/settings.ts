import { z } from 'zod';
import {
  aiSettingsSchema,
  browserSettingsSchema,
  coverLetterSettingsSchema,
  evaluationSettingsSchema,
  limitSettingsSchema,
} from '@ai-vacancy-hunter/domain';

export const aiSettingsViewSchema = aiSettingsSchema.extend({
  hasApiKey: z.boolean(),
});

export type AiSettingsView = z.infer<typeof aiSettingsViewSchema>;

export const aiSettingsSaveSchema = aiSettingsSchema.extend({
  model: z.string().trim().max(120).optional(),
  apiKey: z.string().max(500).optional(),
  clearApiKey: z.boolean().default(false),
});

export type AiSettingsSaveInput = z.infer<typeof aiSettingsSaveSchema>;

export const aiListModelsInputSchema = z.object({
  baseUrl: z.string().trim().url(),
  apiKey: z.string().trim().max(500).optional(),
});

export type AiListModelsInput = z.infer<typeof aiListModelsInputSchema>;

export const aiTestConnectionInputSchema = z.object({
  baseUrl: z.string().trim().url().optional(),
  apiKey: z.string().trim().max(500).optional(),
});

export type AiTestConnectionInput = z.infer<typeof aiTestConnectionInputSchema>;

export const aiConnectionResultSchema = z.object({
  ok: z.boolean(),
  message: z.string(),
  latencyMs: z.number().int().nonnegative(),
  statusCode: z.number().int().nullable(),
});

export type AiConnectionResult = z.infer<typeof aiConnectionResultSchema>;

export const browserSettingsViewSchema = browserSettingsSchema;
export type BrowserSettingsView = z.infer<typeof browserSettingsViewSchema>;

export const limitSettingsViewSchema = limitSettingsSchema;
export type LimitSettingsView = z.infer<typeof limitSettingsViewSchema>;

export const evaluationSettingsViewSchema = evaluationSettingsSchema;
export type EvaluationSettingsView = z.infer<typeof evaluationSettingsViewSchema>;

export const coverLetterSettingsViewSchema = coverLetterSettingsSchema;
export type CoverLetterSettingsView = z.infer<typeof coverLetterSettingsViewSchema>;

export const aiModelsResultSchema = z.object({
  ok: z.boolean(),
  models: z.array(z.string()),
  message: z.string(),
});

export type AiModelsResult = z.infer<typeof aiModelsResultSchema>;
