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

export const BROWSER_ENGINES = ['camoufox', 'chromium'] as const;

export type BrowserEngine = (typeof BROWSER_ENGINES)[number];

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

export const DEFAULT_STACK_SKILLS = [
  'React',
  'Next.js',
  'TypeScript',
  'JavaScript',
  'HTML',
  'CSS',
  'Redux',
  'Tailwind CSS',
  'Node.js',
];

export const DEFAULT_REQUIRED_TECHNOLOGIES = ['React', 'Next.js'];

/** Повторяет прежний захардкоженный список нежелательных стеков. */
export const DEFAULT_UNDESIRABLE_TECHNOLOGIES = [
  'Angular',
  'Vue.js',
  'Svelte',
  'iOS',
  'Laravel',
  'Shopify',
  'Java',
  'Go',
  'Python',
  '.NET',
  'PHP',
];

export function defaultStackFilterSettings(): StackFilterSettings {
  return {
    enabled: true,
    skills: [...DEFAULT_STACK_SKILLS],
    requiredTechnologies: [...DEFAULT_REQUIRED_TECHNOLOGIES],
    undesirableTechnologies: [...DEFAULT_UNDESIRABLE_TECHNOLOGIES],
  };
}

const technologyNameSchema = z.string().trim().min(1).max(60);

export const stackFilterSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  skills: z.array(technologyNameSchema).default(DEFAULT_STACK_SKILLS),
  requiredTechnologies: z.array(technologyNameSchema).default(DEFAULT_REQUIRED_TECHNOLOGIES),
  undesirableTechnologies: z.array(technologyNameSchema).default(DEFAULT_UNDESIRABLE_TECHNOLOGIES),
});

export type StackFilterSettingsInput = z.infer<typeof stackFilterSettingsSchema>;

export const evaluationSettingsSchema = z.object({
  minMatchScore: z.number().int().min(0).max(100).default(65),
  minConfidence: z.number().min(0).max(1).default(0.7),
  stackFilter: stackFilterSettingsSchema.default(defaultStackFilterSettings()),
});

export type EvaluationSettings = z.infer<typeof evaluationSettingsSchema>;

export function defaultEvaluationSettings(): EvaluationSettings {
  return evaluationSettingsSchema.parse({});
}
