import { decodeEntities, normalizeWhitespace } from '../shared/html';
import type { JobDetails, WorkFormat } from '../shared/types';

export interface WorkUaListItem {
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

export interface WorkUaListingPage {
  jobs: WorkUaListItem[];
  pageNumber: number;
}

function textOf(html: string): string {
  return normalizeWhitespace(
    decodeEntities(html.replace(/<[^>]+>/g, ' '))
      .replace(/\u00a0/g, ' ')
      .trim(),
  );
}

/** Work.ua подсвечивает части заголовка span'ами: «Front - End» → «Front-End». */
function cleanTitle(value: string): string {
  return textOf(value).replace(/\s+-\s+/g, '-');
}

export function canonicalWorkUaUrl(raw: string): string {
  const url = new URL(raw, 'https://www.work.ua');
  url.search = '';
  url.hash = '';
  url.hostname = 'www.work.ua';
  url.protocol = 'https:';
  return url.toString();
}

export function externalIdFromWorkUaUrl(url: string): string | null {
  return /\/jobs\/(\d+)\//.exec(url)?.[1] ?? null;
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

export function parseWorkUaDate(value: string): string | null {
  const iso = /(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(value.trim());
  if (iso) {
    return new Date(
      Date.UTC(
        Number(iso[1]),
        Number(iso[2]) - 1,
        Number(iso[3]),
        Number(iso[4] ?? '0'),
        Number(iso[5] ?? '0'),
        Number(iso[6] ?? '0'),
      ),
    ).toISOString();
  }

  const words = /(\d{1,2})\s+([а-яіїєґ]+)\s+(\d{4})/i.exec(value);
  if (words) {
    const month = MONTHS[(words[2] ?? '').toLowerCase()];
    if (month !== undefined) {
      return new Date(Date.UTC(Number(words[3]), month, Number(words[1]))).toISOString();
    }
  }

  return null;
}

export function parseWorkUaSalary(value: string): {
  min: number | null;
  max: number | null;
  currency: string | null;
} {
  const text = textOf(value);
  const currency = /грн|uah/i.test(text)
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

export function parseWorkUaWorkFormat(value: string): WorkFormat {
  const text = value.toLowerCase();
  if (text.includes('дистанційн') || text.includes('віддален') || text.includes('remote')) {
    return 'remote';
  }
  if (text.includes('гібрид') || text.includes('hybrid')) return 'hybrid';
  if (text.includes('офіс') || text.includes('office') || text.includes('на місці')) {
    return 'office';
  }
  return 'unknown';
}

interface CardChunk {
  body: string;
}

function splitCards(html: string): CardChunk[] {
  const startRe = /<div\b(?=[^>]*\bclass="[^"]*\bjob-link\b)(?=[^>]*\bdata-id="\d+")[^>]*>/gi;
  const starts = [...html.matchAll(startRe)];
  return starts.map((match, index) => ({
    body: html.slice(
      (match.index ?? 0) + match[0].length,
      index + 1 < starts.length ? (starts[index + 1]?.index ?? html.length) : html.length,
    ),
  }));
}

function parseCard(card: CardChunk): WorkUaListItem | null {
  const body = card.body;
  const link = /<h2\b[^>]*>[\s\S]*?<a\b[^>]*href="(\/jobs\/\d+\/)"[^>]*>([\s\S]*?)<\/a>/i.exec(
    body,
  );
  if (!link) return null;

  const canonicalUrl = canonicalWorkUaUrl(link[1] ?? '');
  const externalId = externalIdFromWorkUaUrl(canonicalUrl);
  if (!externalId) return null;

  const title = cleanTitle(link[2] ?? '');
  if (!title) return null;

  const companyHtml =
    /glyphicon-company[\s\S]{0,1500}?<span class="strong-600">([\s\S]*?)<\/span>/i.exec(
      body,
    )?.[1] ?? '';
  const salaryHtml =
    /glyphicon-hryvnia-fill[\s\S]{0,1200}?<span class="(?:strong-600|text-default-7)[^"]*">([\s\S]*?)<\/span>/i.exec(
      body,
    )?.[1] ?? '';
  const locationHtml =
    /glyphicon-map-marker[\s\S]{0,600}?<\/span>\s*<span class="">([\s\S]*?)<\/span>/i.exec(
      body,
    )?.[1] ?? '';
  const shortInfo =
    /<p\b[^>]*class="[^"]*ellipsis[^"]*"[^>]*>([\s\S]*?)<\/p>/i.exec(body)?.[1] ?? '';
  const publishedAtRaw = /<time\b[^>]*datetime="([^"]+)"[^>]*>/i.exec(body)?.[1] ?? '';
  const salary = parseWorkUaSalary(salaryHtml);
  const location = textOf(locationHtml) || null;
  const parsedFormat = parseWorkUaWorkFormat(`${textOf(body)} ${location ?? ''}`);
  const workFormat =
    parsedFormat !== 'unknown'
      ? parsedFormat
      : location && !/вся україна/i.test(location)
        ? 'office'
        : 'unknown';

  return {
    externalId,
    canonicalUrl,
    title,
    company: companyHtml ? textOf(companyHtml) : null,
    location,
    workFormat,
    salaryMin: salary.min,
    salaryMax: salary.max,
    salaryCurrency: salary.currency,
    publishedAt: parseWorkUaDate(publishedAtRaw),
    shortInfo: textOf(shortInfo),
  };
}

export function countWorkUaCards(html: string): number {
  return splitCards(html).length;
}

export function parseWorkUaListingPage(html: string, pageUrl: string): WorkUaListingPage {
  const jobs: WorkUaListItem[] = [];
  const seen = new Set<string>();

  for (const card of splitCards(html)) {
    const item = parseCard(card);
    if (!item || seen.has(item.externalId)) continue;
    seen.add(item.externalId);
    jobs.push(item);
  }

  const pageNumber = Number(new URL(pageUrl).searchParams.get('page') ?? '1') || 1;
  return { jobs, pageNumber };
}

export interface WorkUaDetail {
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

function iconText(html: string, icon: string): string {
  const match = new RegExp(
    `glyphicon-${icon}[\\s\\S]{0,600}?<\\/span>\\s*([\\s\\S]*?)<\\/li>`,
    'i',
  ).exec(html);
  return match ? textOf(match[1] ?? '') : '';
}

export function parseWorkUaDetail(html: string): WorkUaDetail {
  const title = cleanTitle(/<h1\b[^>]*id="h1-name"[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1] ?? '');
  const company = textOf(
    /<a\b[^>]*href="\/jobs\/by-company\/\d+\/"[^>]*>[\s\S]*?<span class="strong-500">([\s\S]*?)<\/span>/i.exec(
      html,
    )?.[1] ?? '',
  );

  const descriptionStart = html.indexOf('id="job-description"');
  const description =
    descriptionStart >= 0
      ? htmlToText(divContent(html, html.lastIndexOf('<div', descriptionStart)))
      : '';

  const publishedAtRaw =
    /<time\b[^>]*datetime="([^"]+)"[^>]*>\s*Вакансія від/i.exec(html)?.[1] ?? '';
  const salaryHtml =
    /glyphicon-hryvnia-fill[\s\S]{0,800}?<\/span>\s*<span class="[^"]*">([\s\S]*?)<\/span>/i.exec(
      html,
    )?.[1] ?? '';
  const salary = parseWorkUaSalary(salaryHtml);

  const remoteText = iconText(html, 'remote');
  const mapText = iconText(html, 'map-marker');
  const scheduleText = iconText(html, 'schedule');
  const location = remoteText || mapText || null;
  const parsedFormat = parseWorkUaWorkFormat(
    `${remoteText} ${mapText} ${description.slice(0, 3000)}`,
  );
  const workFormat =
    parsedFormat !== 'unknown'
      ? parsedFormat
      : mapText && !/вся україна/i.test(mapText)
        ? 'office'
        : 'unknown';

  return {
    title: title || null,
    company: company || null,
    location,
    description,
    publishedAt: parseWorkUaDate(publishedAtRaw),
    salaryMin: salary.min,
    salaryMax: salary.max,
    salaryCurrency: salary.currency,
    workFormat,
    employmentType: scheduleText || null,
  };
}

export function toWorkUaJobDetails(item: WorkUaListItem, detail: WorkUaDetail): JobDetails {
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

/** Следующая страница поиска Work.ua: `/jobs-frontend/?page=2`. */
export function parseWorkUaNextPageUrl(html: string, currentUrl: string): string | null {
  const currentPage = Number(new URL(currentUrl).searchParams.get('page') ?? '1') || 1;
  const links = [...html.matchAll(/href="([^"]*[?&]page=(\d+)[^"]*)"/gi)]
    .map((match) => ({
      href: match[1] ?? '',
      page: Number(match[2] ?? '0'),
    }))
    .filter((link) => link.page > currentPage)
    .sort((a, b) => a.page - b.page);

  if (links.length === 0) return null;
  return new URL(links[0]!.href, currentUrl).toString();
}
