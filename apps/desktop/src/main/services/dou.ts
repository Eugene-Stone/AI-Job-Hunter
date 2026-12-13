import type {
  CollectResult,
  FetchedPage,
  JobDetails,
  PageInfo,
} from '@ai-vacancy-hunter/source-adapters';
import {
  parseDouDetail,
  parseDouListingPage,
  toDouJobDetails,
} from '@ai-vacancy-hunter/source-adapters';
import { backgroundHeadless, getBrowserAutomation, readBrowserPage } from './browser';
import { sleep } from '@ai-vacancy-hunter/source-adapters';

type FetchPage = (url: string, options?: { signal?: AbortSignal }) => Promise<FetchedPage>;

interface DouCollectOptions {
  maxPages: number;
  requestDelayMs: number;
  signal?: AbortSignal;
  onPage?: (info: PageInfo) => void;
  fetchPage: FetchPage;
}

function countItems(html: string): number {
  return (html.match(/class="l-vacancy/g) ?? []).length;
}

/**
 * DOU отдаёт следующие вакансии через POST «Більше вакансій» с CSRF и cookie
 * авторизованной сессии. Поэтому список собираем в Camoufox, а карточки —
 * обычными HTTP-запросами.
 */
export async function collectDouListings(
  sourceUrl: string,
  options: DouCollectOptions,
): Promise<CollectResult> {
  const page = await readBrowserPage(sourceUrl, {
    headless: await backgroundHeadless(),
  });
  const automation = getBrowserAutomation();
  let html = page.html;
  let jobsOnPage = countItems(html);
  let pagesScanned = 1;
  let reachedEnd = false;

  options.onPage?.({
    pageNumber: 1,
    url: page.url,
    jobsOnPage,
  });

  const maxPages = Math.max(1, options.maxPages);

  while (pagesScanned < maxPages) {
    if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    if (!(await automation.isVisible('.more-btn > a'))) {
      reachedEnd = true;
      break;
    }

    const before = jobsOnPage;
    await automation.click('.more-btn > a');

    // Ждём, пока AJAX добавит новые li.l-vacancy.
    for (let attempt = 0; attempt < 10 && jobsOnPage <= before; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 400));
      html = await automation.content();
      jobsOnPage = countItems(html);
    }

    if (jobsOnPage <= before) {
      reachedEnd = true;
      break;
    }

    pagesScanned += 1;
    options.onPage?.({
      pageNumber: pagesScanned,
      url: page.url,
      jobsOnPage: jobsOnPage - before,
    });
  }

  if (!reachedEnd) {
    reachedEnd = !(await automation.isVisible('.more-btn > a'));
  }

  const parsed = parseDouListingPage(html, sourceUrl);
  const jobs: JobDetails[] = [];
  const seen = new Set<string>();

  for (const item of parsed.jobs) {
    if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    if (seen.has(item.externalId)) continue;
    seen.add(item.externalId);

    try {
      await sleep(options.requestDelayMs, options.signal);
      const detail = await options.fetchPage(
        item.canonicalUrl,
        options.signal ? { signal: options.signal } : undefined,
      );
      if (detail.status >= 400) throw new Error(`HTTP ${detail.status}`);
      jobs.push(toDouJobDetails(item, parseDouDetail(detail.body)));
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

  return { jobs, pagesScanned, reachedEnd };
}
