import { AdapterError } from '../shared/errors';
import { sleep } from '../shared/html';
import type {
  ApplicationFormAnalysis,
  ApplicationResult,
  CollectOptions,
  CollectResult,
  FetchPage,
  JobDetails,
  JobSourceAdapter,
  SourceTestResult,
} from '../shared/types';
import { parseDouDetail, parseDouListingPage, toDouJobDetails } from './parse';

const DETAIL_DELAY_MS = 700;

function assertPageOk(page: { status: number; body: string }): void {
  if (page.status === 429) {
    throw new AdapterError('RATE_LIMITED', 'DOU ограничил частоту запросов');
  }
  if (page.status === 401) {
    throw new AdapterError('AUTH_REQUIRED', 'Требуется вход на DOU');
  }
  if (page.status === 403) {
    throw new AdapterError('SOURCE_BLOCKED', 'DOU запретил доступ (HTTP 403)');
  }
  if (page.status >= 400) {
    throw new AdapterError('NETWORK_ERROR', `DOU ответил HTTP ${page.status}`);
  }
  const lower = page.body.slice(0, 5000).toLowerCase();
  if (lower.includes('cf-challenge') || lower.includes('captcha')) {
    throw new AdapterError('CAPTCHA_DETECTED', 'DOU требует проверку CAPTCHA');
  }
}

export class DouAdapter implements JobSourceAdapter {
  readonly id = 'dou';
  readonly name = 'DOU';

  constructor(private readonly fetchPage: FetchPage) {}

  async testConnection(sourceUrl: string): Promise<SourceTestResult> {
    try {
      const page = await this.fetchPage(sourceUrl);
      assertPageOk(page);
      const parsed = parseDouListingPage(page.body, page.url);
      return {
        ok: parsed.jobs.length > 0,
        statusCode: page.status,
        listingsFound: parsed.jobs.length,
        message:
          parsed.jobs.length > 0
            ? `Найдено вакансий на странице: ${parsed.jobs.length}`
            : 'Страница загрузилась, но вакансии не найдены',
      };
    } catch (error) {
      return {
        ok: false,
        statusCode: null,
        listingsFound: 0,
        message: error instanceof Error ? error.message : 'Не удалось проверить DOU',
      };
    }
  }

  async collectListings(sourceUrl: string, options: CollectOptions): Promise<CollectResult> {
    const page = await this.fetchPage(
      sourceUrl,
      options.signal ? { signal: options.signal } : undefined,
    );
    assertPageOk(page);

    const parsed = parseDouListingPage(page.body, page.url);
    const jobs: JobDetails[] = [];
    const seen = new Set<string>();
    const delay = options.requestDelayMs ?? DETAIL_DELAY_MS;

    options.onPage?.({
      pageNumber: parsed.pageNumber,
      url: page.url,
      jobsOnPage: parsed.jobs.length,
    });

    for (const item of parsed.jobs) {
      if (options.signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      if (seen.has(item.externalId)) continue;
      seen.add(item.externalId);

      try {
        await sleep(delay, options.signal);
        const detailPage = await this.fetchPage(
          item.canonicalUrl,
          options.signal ? { signal: options.signal } : undefined,
        );
        assertPageOk(detailPage);
        jobs.push(toDouJobDetails(item, parseDouDetail(detailPage.body)));
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') throw error;
        // Если карточка не загрузилась, сохраняем хотя бы данные из списка.
        jobs.push(
          toDouJobDetails(item, {
            title: item.title,
            company: item.company,
            location: item.location,
            description: item.shortInfo,
            publishedAt: item.publishedAt,
          }),
        );
      }
    }

    return { jobs, pagesScanned: 1, reachedEnd: true };
  }

  async inspectApplication(_job: JobDetails): Promise<ApplicationFormAnalysis> {
    throw new AdapterError('NOT_SUPPORTED', 'Анализ формы выполняется через браузер');
  }

  async submitSimpleApplication(
    _job: JobDetails,
    _coverLetter: string,
  ): Promise<ApplicationResult> {
    throw new AdapterError('NOT_SUPPORTED', 'Отправка выполняется через браузер');
  }
}
