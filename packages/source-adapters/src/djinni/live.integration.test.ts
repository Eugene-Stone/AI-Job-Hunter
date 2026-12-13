import { describe, expect, it } from 'vitest';
import { DjinniAdapter } from './adapter';
import type { FetchPage } from '../shared/types';

const enabled = process.env['DJINNI_E2E'] === '1';
const sourceUrl =
  'https://djinni.co/jobs/?search_type=basic-search&primary_keyword=Fullstack&page=1';
const userAgent = 'AI Vacancy Hunter/0.1 (local desktop app)';

const fetchPage: FetchPage = async (url) => {
  const response = await fetch(url, {
    headers: {
      Accept: 'text/html,application/xhtml+xml',
      'User-Agent': userAgent,
    },
    redirect: 'follow',
  });
  return { status: response.status, url: response.url || url, body: await response.text() };
};
/**
 * Проверка парсера на живом Djinni. В обычном прогоне пропускается, чтобы тесты
 * не зависели от сети и не создавали нагрузку. Запуск: DJINNI_E2E=1 pnpm
 * --filter @ai-vacancy-hunter/source-adapters test
 */
describe.skipIf(!enabled)('Djinni live integration', () => {
  it('collects the first listing page without dropping postings', async () => {
    let lastBody = '';
    const trackingFetch: FetchPage = async (url) => {
      const page = await fetchPage(url);
      lastBody = page.body;
      return page;
    };

    const adapter = new DjinniAdapter(trackingFetch);
    const result = await adapter.collectListings(sourceUrl, {
      maxPages: 1,
      requestDelayMs: 0,
    });

    const rawCount = (lastBody.match(/"@type"\s*:\s*"JobPosting"/g) ?? []).length;
    expect(result.jobs.length).toBeGreaterThan(0);
    expect(result.jobs.length).toBe(rawCount);
    expect(result.pagesScanned).toBe(1);

    const job = result.jobs[0]!;
    expect(job.title.length).toBeGreaterThan(0);
    expect(job.canonicalUrl).toMatch(/^https:\/\/djinni\.co\/jobs\//);
    expect(job.externalId.length).toBeGreaterThan(0);
    expect(job.description.length).toBeGreaterThan(0);
  }, 60_000);
});
