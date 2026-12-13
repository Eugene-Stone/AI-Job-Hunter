import {
  type CollectResult,
  type JobDetails,
  type PageInfo,
  type RobotaListItem,
} from '@ai-vacancy-hunter/source-adapters';
import {
  countRobotaCards,
  parseRobotaDetail,
  parseRobotaListingPage,
  parseRobotaPaginator,
  toRobotaJobDetails,
} from '@ai-vacancy-hunter/source-adapters';
import { sleep } from '@ai-vacancy-hunter/source-adapters';
import { backgroundHeadless, getBrowserAutomation, readBrowserPage } from './browser';

interface RobotaCollectOptions {
  maxPages: number;
  requestDelayMs: number;
  signal?: AbortSignal;
  onPage?: (info: PageInfo) => void;
}

function abortIfNeeded(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
}

/**
 * Robota.ua закрывает обычные HTTP-запросы Cloudflare (403), а рекомендации
 * доступны только в авторизованной сессии. Поэтому и список, и карточки
 * собираем в Camoufox.
 *
 * Поиск использует ссылки пагинации `.../params;page=N`, рекомендации —
 * кликабельные div'ы. В обоих случаях сначала прокручиваем страницу: карточки
 * рендерятся лениво (по 20 штук), без прокрутки в HTML попадает только часть.
 */
export async function collectRobotaListings(
  sourceUrl: string,
  options: RobotaCollectOptions,
): Promise<CollectResult> {
  const headless = await backgroundHeadless();
  let page = await readBrowserPage(sourceUrl, { headless });
  let currentUrl = page.url;
  let html = page.html;
  const automation = getBrowserAutomation();
  const maxPages = Math.max(1, options.maxPages);

  const items: RobotaListItem[] = [];
  const seen = new Set<string>();
  let pagesScanned = 0;
  let reachedEnd = false;

  const renderAllCards = async (): Promise<void> => {
    let previous = -1;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      abortIfNeeded(options.signal);
      const count = countRobotaCards(html);
      if (count === previous) return;
      previous = count;
      await automation.scrollToBottom();
      await sleep(600, options.signal);
      html = await automation.content();
    }
  };

  while (pagesScanned < maxPages) {
    abortIfNeeded(options.signal);
    try {
      await automation.waitFor('a.card', 15_000);
    } catch {
      // Пустая выдача — это не ошибка адаптера.
    }

    await renderAllCards();
    html = await automation.content();

    const parsed = parseRobotaListingPage(html, currentUrl);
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

    const paginator = parseRobotaPaginator(html, currentUrl);
    if (paginator.nextUrl) {
      page = await readBrowserPage(paginator.nextUrl, { headless });
      currentUrl = page.url;
      html = page.html;
      continue;
    }

    if (paginator.pageNumber !== null) {
      const beforeFirst = parsed.jobs[0]?.externalId ?? null;
      try {
        await automation.click(
          `santa-pagination .paginator > div:text-is("${paginator.pageNumber}")`,
        );
      } catch {
        reachedEnd = true;
        break;
      }

      let changed = false;
      for (let attempt = 0; attempt < 10; attempt += 1) {
        await sleep(500, options.signal);
        html = await automation.content();
        const first = parseRobotaListingPage(html, currentUrl).jobs[0]?.externalId ?? null;
        if (first !== beforeFirst) {
          changed = true;
          break;
        }
      }
      if (!changed) {
        reachedEnd = true;
        break;
      }
      continue;
    }

    reachedEnd = true;
    break;
  }

  const jobs: JobDetails[] = [];

  for (const item of items) {
    abortIfNeeded(options.signal);
    try {
      await sleep(options.requestDelayMs, options.signal);
      await readBrowserPage(item.canonicalUrl, { headless });
      try {
        await automation.waitFor('[data-id="vacancy-title"]', 12_000);
      } catch {
        // Страница могла отрендериться без заголовка — парсим что есть.
      }
      const detailHtml = await automation.content();
      jobs.push(toRobotaJobDetails(item, parseRobotaDetail(detailHtml)));
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      jobs.push(
        toRobotaJobDetails(item, {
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
