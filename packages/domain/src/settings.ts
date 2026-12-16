import { z } from 'zod';
import type { StackFilterSettings } from './stacks';
import { httpUrlSchema } from './validation';

/** OpenAI-совместимый провайдер: беседа с любым вендором через base URL + ключ + модель. */
export const DEFAULT_AI_BASE_URL = 'https://api.deepseek.com/v1';
export const DEFAULT_AI_MODEL = 'Flash';

export const aiSettingsSchema = z.object({
  baseUrl: httpUrlSchema,
  model: z.string().trim().min(1).max(120),
});

export type AiSettings = z.infer<typeof aiSettingsSchema>;

export function defaultAiSettings(): AiSettings {
  return { baseUrl: DEFAULT_AI_BASE_URL, model: DEFAULT_AI_MODEL };
}

export const MANAGED_BROWSER_ENGINES = ['camoufox', 'chromium', 'firefox'] as const;

export const SYSTEM_CHROMIUM_ENGINES = [
  'chrome',
  'brave',
  'edge',
  'vivaldi',
  'opera',
  'system-chromium',
  'thorium',
] as const;

export const BROWSER_ENGINES = [...MANAGED_BROWSER_ENGINES, ...SYSTEM_CHROMIUM_ENGINES] as const;

export type ManagedBrowserEngine = (typeof MANAGED_BROWSER_ENGINES)[number];
export type SystemChromiumEngine = (typeof SYSTEM_CHROMIUM_ENGINES)[number];
export type BrowserEngine = (typeof BROWSER_ENGINES)[number];

export function isSystemChromiumEngine(engine: BrowserEngine): engine is SystemChromiumEngine {
  return (SYSTEM_CHROMIUM_ENGINES as readonly string[]).includes(engine);
}

export const browserSettingsSchema = z.object({
  engine: z.enum(BROWSER_ENGINES).default('camoufox'),
  headless: z.boolean().default(false),
  /** Только для отладки: показывать окно при фоновых проверках. */
  showBackgroundWindow: z.boolean().default(false),
});

export type BrowserSettings = z.infer<typeof browserSettingsSchema>;

export function defaultBrowserSettings(): BrowserSettings {
  return { engine: 'camoufox', headless: false, showBackgroundWindow: false };
}

/** Настройки сканирования: общие для обеих редакций. */
export const scanLimitSettingsSchema = z.object({
  sourceCooldownMinutes: z.number().int().min(1).max(1440).default(30),
  maxPagesPerSource: z.number().int().min(1).max(100).default(20),
});

export type ScanLimitSettings = z.infer<typeof scanLimitSettingsSchema>;

/** Настройки откликов: только Personal Edition. */
export const applicationLimitSettingsSchema = z.object({
  maxApplicationsPerRun: z.number().int().min(0).max(50).default(1),
  maxApplicationsPerDay: z.number().int().min(0).max(200).default(5),
  /** Явное разрешение реальной отправки. По умолчанию выключено. */
  allowRealSubmission: z.boolean().default(false),
  minActionDelayMs: z.number().int().min(500).max(600_000).default(3000),
  maxActionDelayMs: z.number().int().min(500).max(600_000).default(3000),
});

export type ApplicationLimitSettings = z.infer<typeof applicationLimitSettingsSchema>;

/** Полная схема хранилища: общая + personal, для совместимости БД. */
export const limitSettingsSchema = scanLimitSettingsSchema.extend(
  applicationLimitSettingsSchema.shape,
);

export type LimitSettings = z.infer<typeof limitSettingsSchema>;

export function defaultLimitSettings(): LimitSettings {
  return limitSettingsSchema.parse({});
}

/** По умолчанию фильтр стека пуст: значения задаёт пользователь в профиле/настройках. */
export function defaultStackFilterSettings(): StackFilterSettings {
  return {
    enabled: false,
    skills: [],
    requiredTechnologies: [],
    undesirableTechnologies: [],
  };
}

const technologyNameSchema = z.string().trim().min(1).max(60);

export const stackFilterSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  skills: z.array(technologyNameSchema).default([]),
  requiredTechnologies: z.array(technologyNameSchema).default([]),
  undesirableTechnologies: z.array(technologyNameSchema).default([]),
});

export type StackFilterSettingsInput = z.infer<typeof stackFilterSettingsSchema>;

export const evaluationSettingsSchema = z.object({
  minMatchScore: z.number().int().min(0).max(100).default(70),
  minConfidence: z.number().min(0).max(1).default(0.75),
  stackFilter: stackFilterSettingsSchema.default(defaultStackFilterSettings()),
  /** Opt-in: передавать очищенный текст резюме в AI при оценке (по умолчанию выключено). */
  useResumeInEvaluation: z.boolean().default(false),
});

export type EvaluationSettings = z.infer<typeof evaluationSettingsSchema>;

export function defaultEvaluationSettings(): EvaluationSettings {
  return evaluationSettingsSchema.parse({});
}

export const COVER_LETTER_LANGUAGES = ['auto', 'uk', 'en', 'ru'] as const;

export type CoverLetterDefaultLanguage = (typeof COVER_LETTER_LANGUAGES)[number];

export const COVER_LETTER_CHARACTERS_MIN = 400;
export const COVER_LETTER_CHARACTERS_MAX = 2000;
export const COVER_LETTER_CHARACTERS_DEFAULT = 1000;

export const coverLetterSettingsSchema = z.object({
  defaultLanguage: z.enum(COVER_LETTER_LANGUAGES).default('auto'),
  maxCharacters: z
    .number()
    .int()
    .min(COVER_LETTER_CHARACTERS_MIN)
    .max(COVER_LETTER_CHARACTERS_MAX)
    .default(COVER_LETTER_CHARACTERS_DEFAULT),
});

export type CoverLetterSettings = z.infer<typeof coverLetterSettingsSchema>;

export function defaultCoverLetterSettings(): CoverLetterSettings {
  return coverLetterSettingsSchema.parse({});
}
