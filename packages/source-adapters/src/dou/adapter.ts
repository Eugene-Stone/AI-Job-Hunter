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
    const maxBatches = Math.max(1, options.maxPages);
    const page = await this.fetchPage(
      sourceUrl,
      options.signal ? { signal: options.signal } : undefined,
    );
    assertPageOk(page);

    const firstPage = parseDouListingPage(page.body, page.url);
    const items = [...firstPage.jobs];
    let pagesScanned = 1;

    options.onPage?.({
      pageNumber: firstPage.pageNumber,
      url: page.url,
      jobsOnPage: firstPage.jobs.length,
    });

    // DOU не использует ?page=. Кнопка «Більше вакансій» делает POST на
    // XHR_VS_URL с CSRF-токеном и текущим количеством вакансий.
    const xhrUrl = /XHR_VS_URL = "([^"]+)"/.exec(page.body)?.[1];
    const csrf = /CSRF_TOKEN = "([^"]+)"/.exec(page.body)?.[1];
    let last = !xhrUrl || !csrf;
    let count = items.length;

    while (!last && pagesScanned < maxBatches) {
      if (options.signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      try {
        const body = new URLSearchParams({
          csrfmiddlewaretoken: csrf ?? '',
          count: String(count),
        }).toString();
        const response = await this.fetchPage(xhrUrl!, {
          method: 'POST',
          body,
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'X-Requested-With': 'XMLHttpRequest',
          },
          ...(options.signal ? { signal: options.signal } : {}),
        });
        assertPageOk(response);
        const payload = JSON.parse(response.body) as {
          html?: string;
          num?: number;
          last?: boolean;
          error?: boolean;
        };
        if (payload.error || !payload.html) break;

        const batch = parseDouListingPage(payload.html, sourceUrl);
        for (const item of batch.jobs) {
          if (!items.some((existing) => existing.externalId === item.externalId)) {
            items.push(item);
          }
        }
        count += payload.num ?? batch.jobs.length;
        pagesScanned += 1;
        last = payload.last === true;
        options.onPage?.({
          pageNumber: pagesScanned,
          url: xhrUrl!,
          jobsOnPage: batch.jobs.length,
        });
        await sleep(400, options.signal);
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') throw error;
        break;
      }
    }

    const jobs: JobDetails[] = [];
    const seen = new Set<string>();
    const delay = options.requestDelayMs ?? DETAIL_DELAY_MS;

    for (const item of items) {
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

    return { jobs, pagesScanned, reachedEnd: last };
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
