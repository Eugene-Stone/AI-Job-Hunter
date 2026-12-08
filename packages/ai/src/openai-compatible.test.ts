import { describe, expect, it, vi } from 'vitest';
import { testOpenAICompatibleConnection } from './openai-compatible';

const config = {
  baseUrl: 'https://api.example.com/v1',
  apiKey: 'secret-key',
  model: 'Flash',
  timeoutMs: 1000,
};

describe('testOpenAICompatibleConnection', () => {
  it('reports success on 200', async () => {
    const fetchImpl = vi.fn(
      async () => new Response('{}', { status: 200 }),
    ) as unknown as typeof fetch;
    const result = await testOpenAICompatibleConnection({ ...config, fetchImpl });

    expect(result.ok).toBe(true);
    expect(result.statusCode).toBe(200);
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://api.example.com/v1/models',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('reports an invalid key on 401', async () => {
    const fetchImpl = vi.fn(
      async () => new Response('', { status: 401 }),
    ) as unknown as typeof fetch;
    const result = await testOpenAICompatibleConnection({ ...config, fetchImpl });

    expect(result.ok).toBe(false);
    expect(result.message).toContain('Ключ');
  });

  it('handles a missing endpoint', async () => {
    const fetchImpl = vi.fn(
      async () => new Response('', { status: 404 }),
    ) as unknown as typeof fetch;
    const result = await testOpenAICompatibleConnection({ ...config, fetchImpl });

    expect(result.ok).toBe(false);
    expect(result.message).toContain('/models');
  });

  it('reports a timeout', async () => {
    const fetchImpl = vi.fn(async () => {
      const error = new Error('aborted');
      error.name = 'AbortError';
      throw error;
    }) as unknown as typeof fetch;

    const result = await testOpenAICompatibleConnection({ ...config, fetchImpl });
    expect(result.ok).toBe(false);
    expect(result.message).toContain('время');
  });

  it('never leaks the API key in messages', async () => {
    const fetchImpl = vi.fn(
      async () => new Response('', { status: 500 }),
    ) as unknown as typeof fetch;
    const result = await testOpenAICompatibleConnection({ ...config, fetchImpl });

    expect(result.message).not.toContain(config.apiKey);
  });

  it('rejects empty configuration without a request', async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    const result = await testOpenAICompatibleConnection({ ...config, apiKey: '  ', fetchImpl });

    expect(result.ok).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
