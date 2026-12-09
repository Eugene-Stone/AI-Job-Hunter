import { decodeEntities, normalizeWhitespace } from '../shared/html';
import type { JobDetails, WorkFormat } from '../shared/types';

export interface RobotaListItem {
  externalId: string;
  canonicalUrl: string;
  title: string;
  company: string | null;
  location: string | null;
  workFormat: WorkFormat;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string | null;
  publishedAt: string | null;
  shortInfo: string;
}

export interface RobotaListingPage {
  jobs: RobotaListItem[];
  pageNumber: number;
}

function textOf(html: string): string {
  return normalizeWhitespace(
    decodeEntities(html.replace(/<[^>]+>/g, ' '))
      .replace(/\u00a0/g, ' ')
      .trim(),
  );
}

export function canonicalRobotaUrl(raw: string): string {
  const url = new URL(raw, 'https://robota.ua');
  url.search = '';
  url.hash = '';
  url.hostname = 'robota.ua';
  url.protocol = 'https:';
  return url.toString();
}

export function externalIdFromRobotaUrl(url: string): string | null {
  return /\/vacancy(\d+)/.exec(url)?.[1] ?? null;
}

/** Страница отклика Robota.ua открывается как отдельный Angular-маршрут. */
export function robotaApplyUrl(canonicalUrl: string): string {
  return `${canonicalUrl.replace(/\/+$/u, '')}/apply?newApply=true`;
}

const MONTHS: Record<string, number> = {
  січня: 0,
  лютого: 1,
  березня: 2,
  квітня: 3,
  травня: 4,
  червня: 5,
  липня: 6,
  серпня: 7,
  вересня: 8,
  жовтня: 9,
  листопада: 10,
  грудня: 11,
};

export function parseRobotaDate(value: string): string | null {
  const text = textOf(value);
  const words = /(\d{1,2})\s+([а-яіїєґ]+)\s+(\d{4})/i.exec(text);
  if (words) {
    const month = MONTHS[(words[2] ?? '').toLowerCase()];
    if (month !== undefined) {
      return new Date(
        Date.UTC(Number(words[3] ?? '0'), month, Number(words[1] ?? '1')),
      ).toISOString();
    }
  }

  const numeric = /(\d{1,2})\.(\d{1,2})\.(\d{2,4})/.exec(text);
  if (numeric) {
    const year = Number(numeric[3] ?? '0');
    return new Date(
      Date.UTC(
        year < 100 ? 2000 + year : year,
        Number(numeric[2] ?? '1') - 1,
        Number(numeric[1] ?? '1'),
      ),
    ).toISOString();
  }

  return null;
}

export function parseRobotaSalary(value: string): {
  min: number | null;
  max: number | null;
  currency: string | null;
} {
  const text = textOf(value);
  const currency = /₴|грн|uah/i.test(text)
    ? 'UAH'
    : /\$|usd/i.test(text)
      ? 'USD'
      : /€|eur/i.test(text)
        ? 'EUR'
        : null;
  const numbers = [...text.matchAll(/\d[\d\s]*/g)]
    .map((match) => Number(match[0].replace(/\s+/g, '')))
    .filter((number) => Number.isFinite(number));
  if (numbers.length === 0) return { min: null, max: null, currency };

  const fromOnly = /від|from/i.test(text) && numbers.length === 1;
  const toOnly = /до|up to/i.test(text) && numbers.length === 1;
  return {
    min: toOnly ? null : (numbers[0] ?? null),
    max: fromOnly ? null : (numbers[1] ?? numbers[0] ?? null),
    currency,
  };
}

export function parseRobotaWorkFormat(value: string): WorkFormat {
  const text = value.toLowerCase();
  if (text.includes('віддален') || text.includes('remote')) return 'remote';
  if (text.includes('гібрид') || text.includes('hybrid')) return 'hybrid';
  if (text.includes('офіс') || text.includes('office') || text.includes('на місці')) {
    if (text.includes('віддален')) return 'remote';
    return 'office';
  }
  return 'unknown';
}

/**
 * Ограничивает HTML основной выдачей. На странице поиска ниже находится блок
 * «Рекомендовані вакансії», а на странице рекомендаций — отдельный блок
 * «Показати ще». Их карточки не должны попадать в текущую страницу выдачи.
 */
function listingScope(html: string): string {
  const searchStart = html.indexOf('alliance-jobseeker-desktop-vacancies-list');
  if (searchStart >= 0) {
    const recommended = html.indexOf('alliance-vacancy-list-recommended-list', searchStart);
    return html.slice(searchStart, recommended >= 0 ? recommended : undefined);
  }

  const recommendedStart = html.indexOf('alliance-recommended-vacancy-list');
  if (recommendedStart >= 0) {
    const recommendedEnd = html.indexOf('</alliance-recommended-vacancy-list>', recommendedStart);
    return html.slice(recommendedStart, recommendedEnd >= 0 ? recommendedEnd : undefined);
  }

  return html;
}

interface CardChunk {
  attrs: string;
  body: string;
}

function splitCards(scope: string): CardChunk[] {
  const cards: CardChunk[] = [];
  const anchorRe = /<a\b([^>]*)>/gi;
  let current: { attrs: string; bodyStart: number } | null = null;
  let match: RegExpExecArray | null;

  while ((match = anchorRe.exec(scope)) !== null) {
    const attrs = match[1] ?? '';
    if (!/\bclass="[^"]*\bcard\b[^"]*"/i.test(attrs)) continue;
    if (!/\bhref="[^"]*\/vacancy\d+/i.test(attrs)) continue;

    if (current) {
      cards.push({
        attrs: current.attrs,
        body: scope.slice(current.bodyStart, match.index),
      });
    }
    current = { attrs, bodyStart: match.index + match[0].length };
  }

  if (current) {
    cards.push({ attrs: current.attrs, body: scope.slice(current.bodyStart) });
  }

  return cards;
}

function parseCard(card: CardChunk): RobotaListItem | null {
  const href = /href="([^"]+)"/i.exec(card.attrs)?.[1];
  if (!href) return null;

  const canonicalUrl = canonicalRobotaUrl(href);
  const externalId = externalIdFromRobotaUrl(canonicalUrl);
  if (!externalId) return null;

  const titleHtml = /<h2\b[^>]*>([\s\S]*?)<\/h2>/i.exec(card.body)?.[1];
  const title = titleHtml ? textOf(titleHtml) : '';
  if (!title) return null;

  const salaryHtml = /<span\b[^>]*>([^<]*(?:₴|\$|€|грн)[^<]*)<\/span>/i.exec(card.body)?.[1] ?? '';
  const salary = parseRobotaSalary(salaryHtml);

  const companyRow =
    /<div\b[^>]*class="[^"]*santa-mb-10 santa-flex santa-items-center[^"]*"[^>]*>([\s\S]*?)<\/div>/i.exec(
      card.body,
    )?.[1] ?? '';
  const spans = [...companyRow.matchAll(/<span\b[^>]*>([\s\S]*?)<\/span>/gi)]
    .map((match) => textOf(match[1] ?? ''))
    .filter(Boolean);
  const company = spans[0] ?? null;
  const location = spans.slice(1).join(', ') || null;

  const shortInfo =
    /<div\b[^>]*\bhidden=""[^>]*>\s*<p\b[^>]*>([\s\S]*?)<\/p>/i.exec(card.body)?.[1] ?? '';

  const workFormat = parseRobotaWorkFormat(`${textOf(card.body)} ${location ?? ''} ${shortInfo}`);

  return {
    externalId,
    canonicalUrl,
    title,
    company,
    location,
    workFormat,
    salaryMin: salary.min,
    salaryMax: salary.max,
    salaryCurrency: salary.currency,
    publishedAt: null,
    shortInfo: textOf(shortInfo),
  };
}

export function countRobotaCards(html: string): number {
  return splitCards(listingScope(html)).length;
}

export function parseRobotaListingPage(html: string, pageUrl: string): RobotaListingPage {
  const jobs: RobotaListItem[] = [];
  const seen = new Set<string>();

  for (const card of splitCards(listingScope(html))) {
    const item = parseCard(card);
    if (!item || seen.has(item.externalId)) continue;
    seen.add(item.externalId);
    jobs.push(item);
  }

  const pageNumber = Number(/[?&;]page=(\d+)/.exec(pageUrl)?.[1] ?? '1') || 1;
  return { jobs, pageNumber };
}

export interface RobotaDetail {
  title: string | null;
  company: string | null;
  location: string | null;
  description: string;
  publishedAt: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string | null;
  workFormat: WorkFormat;
  employmentType: string | null;
}

function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<\/(p|div|li|h[1-6]|tr|ul|ol)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim();
}

function divContent(html: string, startIndex: number): string {
  // startIndex указывает на открывающий <div ...>. Ищем парный </div>,
  // учитывая вложенные div в описании.
  const openTagEnd = html.indexOf('>', startIndex);
  if (openTagEnd < 0) return '';
  let depth = 1;
  const tagRe = /<\/?div\b[^>]*>/gi;
  tagRe.lastIndex = openTagEnd + 1;
  let match: RegExpExecArray | null;
  while ((match = tagRe.exec(html)) !== null) {
    if (match[0].startsWith('</')) {
      depth -= 1;
      if (depth === 0) return html.slice(openTagEnd + 1, match.index);
    } else {
      depth += 1;
    }
  }
  return html.slice(openTagEnd + 1);
}

export function parseRobotaDetail(html: string): RobotaDetail {
  const titleMatch = /<h1\b[^>]*data-id="vacancy-title"[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  const titleHtml = titleMatch?.[1] ?? '';
  const title = titleHtml ? textOf(titleHtml) : null;

  const city = /data-id="vacancy-city"[^>]*>([\s\S]*?)<\/span>/i.exec(html)?.[1] ?? '';
  const address = /data-id="vacancy-address"[^>]*>([\s\S]*?)<\/span>/i.exec(html)?.[1] ?? '';
  const locationParts = [textOf(city), textOf(address)].filter(Boolean);
  const location = locationParts.length > 0 ? locationParts.join(', ') : null;

  const descriptionStart = html.indexOf('id="description-wrap"');
  const description =
    descriptionStart >= 0
      ? htmlToText(divContent(html, html.lastIndexOf('<div', descriptionStart)))
      : '';

  // Абсолютная дата публикации находится в тултипе сразу после заголовка.
  const header = titleMatch
    ? html.slice(
        titleMatch.index + titleMatch[0].length,
        titleMatch.index + titleMatch[0].length + 4000,
      )
    : '';
  const publishedAt = parseRobotaDate(header);

  const salaryHtml =
    /data-id="vacancy-salary-from-to"[^>]*>([\s\S]*?)<\/span>/i.exec(html)?.[1] ?? '';
  const salary = parseRobotaSalary(salaryHtml);

  const badgeMatches = [...html.matchAll(/<div\b[^>]*class="badge[^"]*"[^>]*>([\s\S]*?)<\/div>/gi)];
  const badges = badgeMatches.map((match) => textOf(match[1] ?? '')).filter(Boolean);
  const badgeText = badges.join(' ');
  const employmentType =
    badges.find((badge) => /зайнятіст|занятост|full|part/i.test(badge)) ?? null;

  return {
    title,
    company: null,
    location,
    description,
    publishedAt,
    salaryMin: salary.min,
    salaryMax: salary.max,
    salaryCurrency: salary.currency,
    workFormat: parseRobotaWorkFormat(`${badgeText} ${location ?? ''}`),
    employmentType,
  };
}

export function toRobotaJobDetails(item: RobotaListItem, detail: RobotaDetail): JobDetails {
  return {
    externalId: item.externalId,
    canonicalUrl: item.canonicalUrl,
    title: detail.title ?? item.title,
    company: detail.company ?? item.company,
    description: detail.description || item.shortInfo,
    location: detail.location ?? item.location,
    workFormat: detail.workFormat !== 'unknown' ? detail.workFormat : item.workFormat,
    employmentType: detail.employmentType,
    salaryMin: detail.salaryMin ?? item.salaryMin,
    salaryMax: detail.salaryMax ?? item.salaryMax,
    salaryCurrency: detail.salaryCurrency ?? item.salaryCurrency,
    salaryPeriod: (detail.salaryCurrency ?? item.salaryCurrency) ? 'monthly' : null,
    requirements: [],
    publishedAt: detail.publishedAt ?? item.publishedAt,
  };
}

export interface RobotaPaginatorState {
  /** Следующая страница по ссылке (поисковая выдача). */
  nextUrl: string | null;
  /** Индекс 1-based внутри `.paginator`, если пагинация рисуется div'ами. */
  nextIndex: number | null;
  pageNumber: number | null;
}

function paginatorHtml(html: string): string {
  const open = /<(santa-pagination(?:-[a-z-]+)?)\b/i.exec(html);
  if (!open || open.index === undefined) return '';
  const tagName = open[1] ?? 'santa-pagination';
  const end = html.indexOf(`</${tagName}>`, open.index);
  return html.slice(open.index, end >= 0 ? end : undefined);
}

/**
 * Разбирает пагинацию Robota.ua. На поиске это ссылки `.../params;page=N`,
 * в рекомендациях — кликабельные div'ы без href.
 */
export function parseRobotaPaginator(html: string, currentUrl: string): RobotaPaginatorState {
  const paginator = paginatorHtml(html);
  if (!paginator) return { nextUrl: null, nextIndex: null, pageNumber: null };

  const activeLink = /<a\b[^>]*class="[^"]*\bactive\b[^"]*"[^>]*>\s*(\d+)\s*<\/a>/i.exec(paginator);
  const activeDiv = /<div\b[^>]*class="[^"]*\bactive\b[^"]*"[^>]*>\s*(\d+)\s*<\/div>/i.exec(
    paginator,
  );
  const current = Number(activeLink?.[1] ?? activeDiv?.[1] ?? '1') || 1;

  const links = [...paginator.matchAll(/<a\b([^>]*)>\s*(\d+)\s*<\/a>/gi)]
    .map((match) => ({
      href: /href="([^"]+)"/i.exec(match[1] ?? '')?.[1] ?? null,
      page: Number(match[2] ?? '0'),
    }))
    .filter((link) => link.href && link.page > current)
    .sort((a, b) => a.page - b.page);

  if (links.length > 0) {
    return {
      nextUrl: new URL(links[0]!.href!, currentUrl).toString(),
      nextIndex: null,
      pageNumber: links[0]!.page,
    };
  }

  const divs = [...paginator.matchAll(/<div\b([^>]*)>\s*(\d+)\s*<\/div>/gi)];
  let index = 0;
  for (const div of divs) {
    index += 1;
    const page = Number(div[2] ?? '0');
    if (page > current) {
      return { nextUrl: null, nextIndex: index, pageNumber: page };
    }
  }

  return { nextUrl: null, nextIndex: null, pageNumber: null };
}
