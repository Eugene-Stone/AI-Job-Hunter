import { buildCoverLetterMessages, type CoverLetterInput } from './cover-letter';
import { vacancyDecisionSchema, type VacancyDecision } from './decision';
import {
  buildEvaluationMessages,
  type EvaluationLanguage,
  type EvaluationProfile,
  type VacancyInput,
} from './prompt';
import {
  testOpenAICompatibleConnection,
  type OpenAICompatibleConfig,
  type ProviderConnectionResult,
} from './openai-compatible';

export type AIErrorCode =
  | 'AUTH'
  | 'BAD_REQUEST'
  | 'NOT_FOUND'
  | 'RATE_LIMIT'
  | 'TIMEOUT'
  | 'NETWORK'
  | 'INVALID_RESPONSE'
  | 'PROVIDER_ERROR'
  | 'DISABLED';

export class AIError extends Error {
  readonly code: AIErrorCode;

  constructor(code: AIErrorCode, message: string) {
    super(message);
    this.name = 'AIError';
    this.code = code;
  }
}

export interface AIConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs?: number;
}

export interface TokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface ClassificationResult {
  decision: VacancyDecision;
  rawResponse: string;
  model: string;
  latencyMs: number;
  usage: TokenUsage | null;
}

export interface ClassificationInput {
  vacancy: VacancyInput;
  profile: EvaluationProfile;
  /** Opt-in дополнительный контекст: очищенный текст резюме. */
  resumeText?: string;
  /** Язык интерфейса для пояснений AI. */
  language?: EvaluationLanguage;
  /** Повторный запрос после ответа не на том языке. */
  languageRetry?: boolean;
}

export interface CoverLetterResult {
  text: string;
  model: string;
  latencyMs: number;
  usage: TokenUsage | null;
}

export interface AIProvider {
  testConnection(config: AIConfig): Promise<ProviderConnectionResult>;
  classifyVacancy(input: ClassificationInput, config: AIConfig): Promise<ClassificationResult>;
  generateCoverLetter(input: CoverLetterInput, config: AIConfig): Promise<CoverLetterResult>;
}

const DEFAULT_TIMEOUT_MS = 45_000;
export const LOCAL_PROVIDER_TIMEOUT_MS = 300_000;
const MAX_RAW_RESPONSE = 6000;

/**
 * Локальные/домашние серверы (Ollama, LM Studio, vLLM и т.п.) на слабом
 * железе могут отвечать дольше облачных моделей, поэтому для них таймаут
 * генерации увеличен до 5 минут.
 */
export function isLocalProviderBaseUrl(baseUrl: string): boolean {
  try {
    const host = new URL(baseUrl.trim()).hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (!host) return false;
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '0.0.0.0') {
      return true;
    }
    if (host.endsWith('.local')) return true;
    const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
    if (ipv4) {
      const first = Number(ipv4[1]);
      const second = Number(ipv4[2]);
      return (
        first === 10 ||
        first === 127 ||
        (first === 192 && second === 168) ||
        (first === 172 && second >= 16 && second <= 31) ||
        (first === 169 && second === 254) ||
        (first === 100 && second >= 64 && second <= 127)
      );
    }
    // Имя сервиса без домена (например, ollama в Docker).
    return !host.includes('.');
  } catch {
    return false;
  }
}

function resolveTimeoutMs(baseUrl: string, explicitTimeoutMs?: number): number {
  if (explicitTimeoutMs !== undefined) return explicitTimeoutMs;
  return isLocalProviderBaseUrl(baseUrl) ? LOCAL_PROVIDER_TIMEOUT_MS : DEFAULT_TIMEOUT_MS;
}

/**
 * Бесплатные модели OpenRouter (`:free` и роутер `openrouter/free`) имеют
 * жёсткие лимиты: 20 запросов в минуту и 50/1000 в сутки. Для них нужен
 * более медленный темп и запас по таймауту.
 */
export function isOpenRouterFreeModel(baseUrl: string, model: string): boolean {
  try {
    const host = new URL(baseUrl.trim()).hostname.toLowerCase();
    if (!host.endsWith('openrouter.ai')) return false;
    const id = model.trim().toLowerCase();
    return id === 'openrouter/free' || id.endsWith(':free');
  } catch {
    return false;
  }
}

function extractJsonObject(text: string): string {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const candidate = fenced?.[1] ?? text;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start < 0 || end <= start) {
    throw new AIError('INVALID_RESPONSE', 'Ответ модели не содержит JSON-объект');
  }
  return candidate.slice(start, end + 1);
}

async function readErrorMessage(response: Response): Promise<string> {
  try {
    const payload: unknown = await response.json();
    if (payload && typeof payload === 'object') {
      const error = (payload as { error?: unknown }).error;
      if (error && typeof error === 'object') {
        const message = (error as { message?: unknown }).message;
        if (typeof message === 'string' && message.trim()) {
          return message.trim().slice(0, 300);
        }
      }
      const message = (payload as { message?: unknown }).message;
      if (typeof message === 'string' && message.trim()) {
        return message.trim().slice(0, 300);
      }
    }
  } catch {
    // Тело ошибки может быть не JSON — тогда остаётся только код.
  }
  return '';
}

function readUsage(payload: unknown): TokenUsage | null {
  if (!payload || typeof payload !== 'object') return null;
  const usage = (payload as { usage?: unknown }).usage;
  if (!usage || typeof usage !== 'object') return null;

  const record = usage as Record<string, unknown>;
  const prompt = record['prompt_tokens'] ?? record['input_tokens'];
  const completion = record['completion_tokens'] ?? record['output_tokens'];
  const total = record['total_tokens'];

  const promptTokens = typeof prompt === 'number' ? prompt : 0;
  const completionTokens = typeof completion === 'number' ? completion : 0;
  const totalTokens = typeof total === 'number' ? total : promptTokens + completionTokens;

  if (promptTokens === 0 && completionTokens === 0 && totalTokens === 0) return null;
  return { promptTokens, completionTokens, totalTokens };
}

function readContent(payload: unknown): string {
  if (!payload || typeof payload !== 'object') {
    throw new AIError('INVALID_RESPONSE', 'Пустой ответ провайдера');
  }

  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) {
    throw new AIError('INVALID_RESPONSE', 'Провайдер не вернул вариантов ответа');
  }

  const message = (choices[0] as { message?: unknown }).message;
  const record = message && typeof message === 'object' ? (message as Record<string, unknown>) : {};
  const content = typeof record['content'] === 'string' ? record['content'] : '';
  const reasoning =
    typeof record['reasoning_content'] === 'string'
      ? record['reasoning_content']
      : typeof record['reasoning'] === 'string'
        ? record['reasoning']
        : '';

  const text = content.trim().length > 0 ? content : reasoning;
  if (text.trim().length === 0) {
    throw new AIError('INVALID_RESPONSE', 'Провайдер вернул пустой текст');
  }

  return text;
}

/**
 * OpenAI-совместимый провайдер: DeepSeek, OpenRouter, локальные серверы и т.п.
 * Вендор не зашит — base URL, ключ и модель приходят из настроек.
 */
export class OpenAICompatibleProvider implements AIProvider {
  constructor(private readonly fetchImpl: typeof fetch = fetch) {}

  async testConnection(config: AIConfig): Promise<ProviderConnectionResult> {
    const options: OpenAICompatibleConfig = {
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      model: config.model,
      fetchImpl: this.fetchImpl,
    };
    return testOpenAICompatibleConnection(options);
  }

  async classifyVacancy(
    input: ClassificationInput,
    config: AIConfig,
  ): Promise<ClassificationResult> {
    const baseUrl = config.baseUrl.trim().replace(/\/+$/, '');
    if (!baseUrl || !config.apiKey.trim()) {
      throw new AIError('AUTH', 'AI-провайдер не настроен');
    }

    const messages = buildEvaluationMessages(input);
    const timeoutMs = resolveTimeoutMs(baseUrl, config.timeoutMs);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const startedAt = Date.now();

    try {
      const response = await this.fetchImpl(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.apiKey.trim()}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          model: config.model,
          messages: [
            { role: 'system', content: messages.system },
            { role: 'user', content: messages.user },
          ],
          temperature: 0.1,
          max_tokens: 4000,
          stream: false,
        }),
        signal: controller.signal,
      });

      if (response.status === 401 || response.status === 403) {
        throw new AIError('AUTH', 'Провайдер отклонил API-ключ');
      }
      if (response.status === 429) {
        throw new AIError('RATE_LIMIT', 'Провайдер ограничил частоту запросов');
      }
      if (!response.ok) {
        const detail = await readErrorMessage(response);
        const suffix = detail ? `: ${detail}` : '';
        if (response.status === 400) {
          throw new AIError(
            'BAD_REQUEST',
            `Провайдер отклонил запрос (HTTP 400)${suffix}. Проверьте имя модели и base URL.`,
          );
        }
        if (response.status === 404) {
          throw new AIError(
            'NOT_FOUND',
            `Эндпоинт провайдера не найден (HTTP 404)${suffix}. Проверьте base URL.`,
          );
        }
        throw new AIError('PROVIDER_ERROR', `Провайдер ответил HTTP ${response.status}${suffix}`);
      }

      const payload: unknown = await response.json();
      const content = readContent(payload);
      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(extractJsonObject(content));
      } catch (error) {
        if (error instanceof AIError) throw error;
        throw new AIError('INVALID_RESPONSE', 'Модель вернула невалидный JSON');
      }

      const parsed = vacancyDecisionSchema.safeParse(parsedJson);
      if (!parsed.success) {
        throw new AIError('INVALID_RESPONSE', 'JSON модели не соответствует схеме решения');
      }

      return {
        decision: parsed.data,
        rawResponse: content.slice(0, MAX_RAW_RESPONSE),
        model: config.model,
        latencyMs: Date.now() - startedAt,
        usage: readUsage(payload),
      };
    } catch (error) {
      if (error instanceof AIError) throw error;
      if (error instanceof Error && error.name === 'AbortError') {
        throw new AIError('TIMEOUT', 'Превышено время ожидания ответа модели');
      }
      throw new AIError(
        'NETWORK',
        `Не удалось связаться с провайдером: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async generateCoverLetter(input: CoverLetterInput, config: AIConfig): Promise<CoverLetterResult> {
    const baseUrl = config.baseUrl.trim().replace(/\/+$/, '');
    if (!baseUrl || !config.apiKey.trim()) {
      throw new AIError('AUTH', 'AI-провайдер не настроен');
    }

    const messages = buildCoverLetterMessages(input);
    const timeoutMs = resolveTimeoutMs(baseUrl, config.timeoutMs);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const startedAt = Date.now();

    try {
      const response = await this.fetchImpl(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.apiKey.trim()}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          model: config.model,
          messages: [
            { role: 'system', content: messages.system },
            { role: 'user', content: messages.user },
          ],
          temperature: 0.4,
          max_tokens: 1600,
          stream: false,
        }),
        signal: controller.signal,
      });

      if (response.status === 401 || response.status === 403) {
        throw new AIError('AUTH', 'Провайдер отклонил API-ключ');
      }
      if (response.status === 429) {
        throw new AIError('RATE_LIMIT', 'Провайдер ограничил частоту запросов');
      }
      if (!response.ok) {
        const detail = await readErrorMessage(response);
        const suffix = detail ? `: ${detail}` : '';
        if (response.status === 400) {
          throw new AIError(
            'BAD_REQUEST',
            `Провайдер отклонил запрос (HTTP 400)${suffix}. Проверьте имя модели и base URL.`,
          );
        }
        if (response.status === 404) {
          throw new AIError(
            'NOT_FOUND',
            `Эндпоинт провайдера не найден (HTTP 404)${suffix}. Проверьте base URL.`,
          );
        }
        throw new AIError('PROVIDER_ERROR', `Провайдер ответил HTTP ${response.status}${suffix}`);
      }

      const payload: unknown = await response.json();
      const text = readContent(payload).trim();
      if (!text) {
        throw new AIError('INVALID_RESPONSE', 'Провайдер вернул пустое письмо');
      }

      return {
        text: text.slice(0, MAX_RAW_RESPONSE),
        model: config.model,
        latencyMs: Date.now() - startedAt,
        usage: readUsage(payload),
      };
    } catch (error) {
      if (error instanceof AIError) throw error;
      if (error instanceof Error && error.name === 'AbortError') {
        throw new AIError('TIMEOUT', 'Превышено время ожидания ответа модели');
      }
      throw new AIError(
        'NETWORK',
        `Не удалось связаться с провайдером: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      clearTimeout(timer);
    }
  }
}

export type { ProviderConnectionResult };
