import {
  parseWorkUaDetail,
  parseWorkUaListingPage,
  parseWorkUaNextPageUrl,
  toWorkUaJobDetails,
  type CollectResult,
  type JobDetails,
  type PageInfo,
  type WorkUaListItem,
} from '@ai-vacancy-hunter/source-adapters';
import { sleep } from '@ai-vacancy-hunter/source-adapters';
import { backgroundHeadless, getBrowserAutomation, readBrowserPage } from './browser';

interface WorkUaCollectOptions {
  maxPages: number;
  requestDelayMs: number;
  signal?: AbortSignal;
  onPage?: (info: PageInfo) => void;
}

function abortIfNeeded(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
}

/**
 * Work.ua закрывает обычные HTTP-запросы (403), поэтому список и карточки
 * собираем в браузере с авторизованной сессией.
 */
export async function collectWorkUaListings(
  sourceUrl: string,
  options: WorkUaCollectOptions,
): Promise<CollectResult> {
  const headless = await backgroundHeadless();
  let page = await readBrowserPage(sourceUrl, { headless });
  let currentUrl = page.url;
  const automation = getBrowserAutomation();
  const maxPages = Math.max(1, options.maxPages);

  const items: WorkUaListItem[] = [];
  const seen = new Set<string>();
  let pagesScanned = 0;
  let reachedEnd = false;

  while (pagesScanned < maxPages) {
    abortIfNeeded(options.signal);
    try {
      await automation.waitFor('.card.job-link', 15_000);
    } catch {
      // Пустая выдача — не ошибка адаптера.
    }
    const html = await automation.content();

    const parsed = parseWorkUaListingPage(html, currentUrl);
    for (const item of parsed.jobs) {
      if (seen.has(item.externalId)) continue;
      seen.add(item.externalId);
      items.push(item);
    }

    pagesScanned += 1;
    options.onPage?.({
      pageNumber: pagesScanned,
      url: currentUrl,
      jobsOnPage: parsed.jobs.length,
    });

    if (pagesScanned >= maxPages) break;

    const nextUrl = parseWorkUaNextPageUrl(html, currentUrl);
    if (!nextUrl) {
      reachedEnd = true;
      break;
    }

    page = await readBrowserPage(nextUrl, { headless });
    currentUrl = page.url;
  }

  const jobs: JobDetails[] = [];

  for (const item of items) {
    abortIfNeeded(options.signal);
    try {
      await sleep(options.requestDelayMs, options.signal);
      await readBrowserPage(item.canonicalUrl, { headless });
      try {
        await automation.waitFor('#h1-name', 12_000);
      } catch {
        // Парсим то, что успело отрендериться.
      }
      const detailHtml = await automation.content();
      jobs.push(toWorkUaJobDetails(item, parseWorkUaDetail(detailHtml)));
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      jobs.push(
        toWorkUaJobDetails(item, {
          title: item.title,
          company: item.company,
          location: item.location,
          description: item.shortInfo,
          publishedAt: item.publishedAt,
          salaryMin: item.salaryMin,
          salaryMax: item.salaryMax,
          salaryCurrency: item.salaryCurrency,
          workFormat: item.workFormat,
          employmentType: null,
        }),
      );
    }
  }

  return { jobs, pagesScanned, reachedEnd };
}
