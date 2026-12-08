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
import { parseListingPage } from './parse';

const DEFAULT_REQUEST_DELAY_MS = 1500;

function assertPageOk(page: { status: number; body: string }): void {
  if (page.status === 429) {
    throw new AdapterError('RATE_LIMITED', 'Сайт ограничил частоту запросов');
  }
  if (page.status === 401) {
    throw new AdapterError('AUTH_REQUIRED', 'Требуется вход на сайт');
  }
  if (page.status === 403) {
    throw new AdapterError('SOURCE_BLOCKED', 'Сайт запретил доступ (HTTP 403)');
  }
  if (page.status >= 400) {
    throw new AdapterError('NETWORK_ERROR', `Сайт ответил HTTP ${page.status}`);
  }

  const lower = page.body.slice(0, 5000).toLowerCase();
  if (lower.includes('cf-challenge') || lower.includes('captcha')) {
    throw new AdapterError('CAPTCHA_DETECTED', 'Сайт требует проверку CAPTCHA');
  }
}

export class DjinniAdapter implements JobSourceAdapter {
  readonly id = 'djinni';
  readonly name = 'Djinni';

  constructor(private readonly fetchPage: FetchPage) {}

  async testConnection(sourceUrl: string): Promise<SourceTestResult> {
    try {
      const page = await this.fetchPage(sourceUrl);
      assertPageOk(page);

      const parsed = parseListingPage(page.body, page.url);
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
      if (error instanceof AdapterError) {
        return {
          ok: false,
          statusCode: null,
          listingsFound: 0,
          message: error.message,
        };
      }
      return {
        ok: false,
        statusCode: null,
        listingsFound: 0,
        message: 'Не удалось проверить источник',
      };
    }
  }

  async collectListings(sourceUrl: string, options: CollectOptions): Promise<CollectResult> {
    const maxPages = Math.max(1, options.maxPages);
    const delay = options.requestDelayMs ?? DEFAULT_REQUEST_DELAY_MS;

    const jobs: JobDetails[] = [];
    const seenIds = new Set<string>();
    let pagesScanned = 0;
    let nextUrl: string | null = sourceUrl;
    let reachedEnd = false;

    while (nextUrl && pagesScanned < maxPages) {
      if (options.signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }

      if (pagesScanned > 0) {
        await sleep(delay, options.signal);
      }

      const page = await this.fetchPage(
        nextUrl,
        options.signal ? { signal: options.signal } : undefined,
      );
      assertPageOk(page);

      const parsed = parseListingPage(page.body, page.url);
      pagesScanned += 1;

      let added = 0;
      for (const job of parsed.jobs) {
        if (seenIds.has(job.externalId)) continue;
        seenIds.add(job.externalId);
        jobs.push(job);
        added += 1;
      }

      options.onPage?.({
        pageNumber: parsed.pageNumber,
        url: page.url,
        jobsOnPage: parsed.jobs.length,
      });

      if (parsed.jobs.length === 0) {
        reachedEnd = true;
        break;
      }

      nextUrl = parsed.nextPageUrl;
      if (!nextUrl) {
        reachedEnd = true;
        break;
      }

      // Защита от зацикливания, если пагинация ведёт на ту же страницу.
      if (added === 0 && pagesScanned > 1) {
        reachedEnd = true;
        break;
      }
    }

    return { jobs, pagesScanned, reachedEnd };
  }

  async inspectApplication(_job: JobDetails): Promise<ApplicationFormAnalysis> {
    throw new AdapterError('NOT_SUPPORTED', 'Анализ формы появится в Phase 6');
  }

  async submitSimpleApplication(
    _job: JobDetails,
    _coverLetter: string,
  ): Promise<ApplicationResult> {
    throw new AdapterError('NOT_SUPPORTED', 'Автоотклики появятся в Phase 7');
  }
}
