import { app, safeStorage, shell } from 'electron';
import {
  deleteSecret,
  getSecret,
  getSetting,
  setSecret,
  setSetting,
} from '@ai-vacancy-hunter/database';
import { isPersonalEdition } from '@shared/edition';
import {
  aiSettingsSchema,
  browserSettingsSchema,
  coverLetterSettingsSchema,
  defaultAiSettings,
  defaultBrowserSettings,
  defaultCoverLetterSettings,
  defaultEvaluationSettings,
  defaultLimitSettings,
  evaluationSettingsSchema,
  limitSettingsSchema,
  type AiSettings,
  type BrowserSettings,
  type CoverLetterSettings,
  type EvaluationSettings,
  type LimitSettings,
} from '@ai-vacancy-hunter/domain';
import { listOpenAICompatibleModels, testOpenAICompatibleConnection } from '@ai-vacancy-hunter/ai';
import type {
  AiConnectionResult,
  AiListModelsInput,
  AiSettingsSaveInput,
  AiSettingsView,
} from '@shared/contracts';
import { HandlerError } from '../errors';
import { logger } from '../logger';
import { getDatabase } from './database';

const AI_KEY = 'settings.ai';
const BROWSER_KEY = 'settings.browser';
const LIMITS_KEY = 'settings.limits';
const EVALUATION_KEY = 'settings.evaluation';
const COVER_LETTER_KEY = 'settings.coverLetters';
const AI_SECRET_KEY = 'ai.apiKey';

function encryptionAvailable(): boolean {
  try {
    return safeStorage.isEncryptionAvailable();
  } catch {
    return false;
  }
}

function encryptSecret(value: string): string {
  if (!encryptionAvailable()) {
    throw new Error('Системное хранилище секретов недоступно');
  }
  return safeStorage.encryptString(value).toString('base64');
}

function decryptSecret(ciphertext: string): string | undefined {
  try {
    return safeStorage.decryptString(Buffer.from(ciphertext, 'base64'));
  } catch {
    logger.warn('failed to decrypt stored secret');
    return undefined;
  }
}

async function readApiKey(): Promise<string | undefined> {
  const ciphertext = await getSecret(getDatabase().db, AI_SECRET_KEY);
  if (!ciphertext) return undefined;
  return decryptSecret(ciphertext);
}

export async function getAiSettings(): Promise<AiSettingsView> {
  const settings = await getSetting(
    getDatabase().db,
    AI_KEY,
    aiSettingsSchema,
    defaultAiSettings(),
  );
  const apiKey = await readApiKey();

  return {
    baseUrl: settings.baseUrl,
    model: settings.model,
    hasApiKey: Boolean(apiKey && apiKey.length > 0),
  };
}

export async function saveAiSettings(input: AiSettingsSaveInput): Promise<AiSettingsView> {
  let model = input.model?.trim() ?? '';
  if (!model) {
    const stored = await getSetting(
      getDatabase().db,
      AI_KEY,
      aiSettingsSchema,
      defaultAiSettings(),
    );
    const apiKey = input.clearApiKey ? undefined : input.apiKey?.trim() || (await readApiKey());
    if (apiKey) {
      const models = await listOpenAICompatibleModels({
        baseUrl: input.baseUrl,
        apiKey,
        model: stored.model,
      });
      if (!models.ok || models.models.length === 0) {
        throw new HandlerError(
          'UNAVAILABLE',
          models.message || 'Не удалось определить модель провайдера. Укажите модель вручную.',
        );
      }
      model = models.models[0] ?? '';
    } else if (input.clearApiKey) {
      model = stored.model;
    } else {
      throw new HandlerError(
        'UNAVAILABLE',
        'Укажите API-ключ, чтобы автоматически определить модель.',
      );
    }
  }

  const settings: AiSettings = aiSettingsSchema.parse({
    baseUrl: input.baseUrl,
    model,
  });

  await setSetting(getDatabase().db, AI_KEY, aiSettingsSchema, settings);

  if (input.clearApiKey) {
    await deleteSecret(getDatabase().db, AI_SECRET_KEY);
    logger.info('ai api key cleared');
  } else if (input.apiKey && input.apiKey.trim().length > 0) {
    const ciphertext = encryptSecret(input.apiKey.trim());
    await setSecret(getDatabase().db, AI_SECRET_KEY, ciphertext);
    logger.info('ai api key updated');
  }

  return getAiSettings();
}

export async function listAiModels(input?: AiListModelsInput): Promise<{
  ok: boolean;
  models: string[];
  message: string;
}> {
  const settings = await getSetting(
    getDatabase().db,
    AI_KEY,
    aiSettingsSchema,
    defaultAiSettings(),
  );
  const baseUrl = input?.baseUrl?.trim() || settings.baseUrl;
  const apiKey = input?.apiKey?.trim() || (await readApiKey());
  if (!apiKey) {
    return { ok: false, models: [], message: 'Задайте Base URL и API-ключ' };
  }

  // Несохранённые Base URL и ключ позволяют загрузить модели сразу,
  // без промежуточного «Сохранить».
  return listOpenAICompatibleModels({ baseUrl, apiKey, model: settings.model });
}

export async function testAiConnection(input?: {
  baseUrl?: string | undefined;
  apiKey?: string | undefined;
}): Promise<AiConnectionResult> {
  const apiKey = input?.apiKey?.trim() || (await readApiKey());
  if (!apiKey) {
    return {
      ok: false,
      message: 'API-ключ не задан',
      latencyMs: 0,
      statusCode: null,
    };
  }

  const settings = await getSetting(
    getDatabase().db,
    AI_KEY,
    aiSettingsSchema,
    defaultAiSettings(),
  );
  const baseUrl = input?.baseUrl?.trim() || settings.baseUrl;

  const result = await testOpenAICompatibleConnection({
    baseUrl,
    apiKey,
    model: settings.model,
  });

  logger.info('ai connection test', {
    ok: result.ok,
    statusCode: result.statusCode,
    latencyMs: result.latencyMs,
  });

  return result;
}

export async function getBrowserSettings(): Promise<BrowserSettings> {
  const settings = await getSetting(
    getDatabase().db,
    BROWSER_KEY,
    browserSettingsSchema,
    defaultBrowserSettings(),
  );
  if (isPersonalEdition) return settings;
  // Production: отладочные режимы браузера всегда выключены (фоновые проверки
  // без окна, ручной вход — с видимым окном) и не зависят от старых данных.
  return { ...settings, headless: false, showBackgroundWindow: false };
}

export async function saveBrowserSettings(input: BrowserSettings): Promise<BrowserSettings> {
  const parsed = browserSettingsSchema.parse(input);
  if (!isPersonalEdition) {
    parsed.headless = false;
    parsed.showBackgroundWindow = false;
  }
  return setSetting(getDatabase().db, BROWSER_KEY, browserSettingsSchema, parsed);
}

export async function getLimitSettings(): Promise<LimitSettings> {
  return getSetting(getDatabase().db, LIMITS_KEY, limitSettingsSchema, defaultLimitSettings());
}

export async function saveLimitSettings(input: LimitSettings): Promise<LimitSettings> {
  const parsed = limitSettingsSchema.parse(input);

  // В Production personal-поля нельзя изменить даже прямым вызовом IPC:
  // сохраняем только общие настройки сканирования, остальные оставляем как были.
  if (!isPersonalEdition) {
    const current = await getLimitSettings();
    parsed.maxApplicationsPerRun = current.maxApplicationsPerRun;
    parsed.maxApplicationsPerDay = current.maxApplicationsPerDay;
    parsed.allowRealSubmission = current.allowRealSubmission;
    parsed.minActionDelayMs = current.minActionDelayMs;
    parsed.maxActionDelayMs = current.maxActionDelayMs;
  }

  return setSetting(getDatabase().db, LIMITS_KEY, limitSettingsSchema, parsed);
}

export async function getEvaluationSettings(): Promise<EvaluationSettings> {
  return getSetting(
    getDatabase().db,
    EVALUATION_KEY,
    evaluationSettingsSchema,
    defaultEvaluationSettings(),
  );
}

export async function saveEvaluationSettings(
  input: EvaluationSettings,
): Promise<EvaluationSettings> {
  const parsed = evaluationSettingsSchema.parse(input);
  // Обязательные технологии выбираются только из навыков кандидата.
  const skills = new Set(parsed.stackFilter.skills.map((item) => item.toLowerCase()));
  const stackFilter = {
    ...parsed.stackFilter,
    requiredTechnologies: parsed.stackFilter.requiredTechnologies.filter((item) =>
      skills.has(item.toLowerCase()),
    ),
  };

  return setSetting(getDatabase().db, EVALUATION_KEY, evaluationSettingsSchema, {
    ...parsed,
    stackFilter,
  });
}

export async function getCoverLetterSettings(): Promise<CoverLetterSettings> {
  return getSetting(
    getDatabase().db,
    COVER_LETTER_KEY,
    coverLetterSettingsSchema,
    defaultCoverLetterSettings(),
  );
}

export async function saveCoverLetterSettings(
  input: CoverLetterSettings,
): Promise<CoverLetterSettings> {
  const parsed = coverLetterSettingsSchema.parse(input);
  return setSetting(getDatabase().db, COVER_LETTER_KEY, coverLetterSettingsSchema, parsed);
}

export interface AiRuntimeConfig {
  baseUrl: string;
  model: string;
  apiKey: string;
}

/** Конфигурация AI для запросов. Бросает HandlerError, если ключ не задан. */
export async function getAiRuntimeConfig(): Promise<AiRuntimeConfig> {
  const apiKey = await readApiKey();
  if (!apiKey) {
    throw new HandlerError('UNAVAILABLE', 'AI-ключ не задан. Укажите его в Настройках.');
  }

  const settings = await getSetting(
    getDatabase().db,
    AI_KEY,
    aiSettingsSchema,
    defaultAiSettings(),
  );

  return { baseUrl: settings.baseUrl, model: settings.model, apiKey };
}

export async function openDataDirectory(): Promise<{ opened: boolean; message?: string }> {
  const error = await shell.openPath(app.getPath('userData'));
  return error ? { opened: false, message: error } : { opened: true };
}

export async function openExternalUrl(url: string): Promise<{ opened: boolean; message?: string }> {
  try {
    await shell.openExternal(url);
    return { opened: true };
  } catch (error) {
    return {
      opened: false,
      message: error instanceof Error ? error.message : 'Не удалось открыть ссылку',
    };
  }
}
