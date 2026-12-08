export interface OpenAICompatibleConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export interface ProviderConnectionResult {
  ok: boolean;
  message: string;
  latencyMs: number;
  statusCode: number | null;
}

/**
 * Проверка соединения с OpenAI-совместимым провайдером.
 *
 * Используется только эндпоинт GET /models: он не расходует токены и не отправляет
 * данные кандидата. Ключ никогда не попадает в сообщение об ошибке.
 */
export async function testOpenAICompatibleConnection(
  config: OpenAICompatibleConfig,
): Promise<ProviderConnectionResult> {
  const fetchImpl = config.fetchImpl ?? fetch;
  const timeoutMs = config.timeoutMs ?? 10_000;
  const baseUrl = config.baseUrl.trim().replace(/\/+$/, '');
  const startedAt = Date.now();

  if (!baseUrl || !config.apiKey.trim()) {
    return {
      ok: false,
      message: baseUrl ? 'API-ключ не задан' : 'Base URL не задан',
      latencyMs: 0,
      statusCode: null,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(`${baseUrl}/models`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${config.apiKey.trim()}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });

    const latencyMs = Date.now() - startedAt;

    if (response.ok) {
      return {
        ok: true,
        message: 'Соединение установлено',
        latencyMs,
        statusCode: response.status,
      };
    }
    if (response.status === 401 || response.status === 403) {
      return {
        ok: false,
        message: 'Ключ отклонён провайдером',
        latencyMs,
        statusCode: response.status,
      };
    }
    if (response.status === 404) {
      return {
        ok: false,
        message: 'Эндпоинт /models не найден — проверьте base URL',
        latencyMs,
        statusCode: response.status,
      };
    }

    return {
      ok: false,
      message: `Провайдер ответил HTTP ${response.status}`,
      latencyMs,
      statusCode: response.status,
    };
  } catch (error) {
    const latencyMs = Date.now() - startedAt;
    const aborted = error instanceof Error && error.name === 'AbortError';

    return {
      ok: false,
      message: aborted ? 'Превышено время ожидания ответа' : 'Не удалось подключиться к провайдеру',
      latencyMs,
      statusCode: null,
    };
  } finally {
    clearTimeout(timer);
  }
}

export interface ProviderModelsResult {
  ok: boolean;
  models: string[];
  message: string;
}

/** Список моделей провайдера через GET /models (без расхода токенов на генерацию). */
export async function listOpenAICompatibleModels(
  config: OpenAICompatibleConfig,
): Promise<ProviderModelsResult> {
  const fetchImpl = config.fetchImpl ?? fetch;
  const timeoutMs = config.timeoutMs ?? 10_000;
  const baseUrl = config.baseUrl.trim().replace(/\/+$/, '');

  if (!baseUrl || !config.apiKey.trim()) {
    return { ok: false, models: [], message: 'Задайте base URL и API-ключ' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(`${baseUrl}/models`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${config.apiKey.trim()}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        ok: false,
        models: [],
        message: `Провайдер ответил HTTP ${response.status}`,
      };
    }

    const payload: unknown = await response.json();
    const data = (payload as { data?: unknown }).data;
    if (!Array.isArray(data)) {
      return {
        ok: false,
        models: [],
        message: 'Провайдер вернул неожиданный формат списка моделей',
      };
    }

    const models = data
      .map((item) => (item && typeof item === 'object' ? (item as { id?: unknown }).id : undefined))
      .filter((id): id is string => typeof id === 'string' && id.length > 0)
      .sort((a, b) => a.localeCompare(b));

    return {
      ok: models.length > 0,
      models,
      message: models.length > 0 ? '' : 'Провайдер не вернул моделей',
    };
  } catch (error) {
    const aborted = error instanceof Error && error.name === 'AbortError';
    return {
      ok: false,
      models: [],
      message: aborted ? 'Превышено время ожидания' : 'Не удалось получить список моделей',
    };
  } finally {
    clearTimeout(timer);
  }
}
