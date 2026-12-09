import { decodeEntities, normalizeWhitespace } from '../shared/html';
import type { JobDetails, WorkFormat } from '../shared/types';

export interface DouListItem {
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

export interface DouListingPage {
  jobs: DouListItem[];
  pageNumber: number;
}

function textOf(html: string): string {
  return normalizeWhitespace(
    decodeEntities(html.replace(/<[^>]+>/g, ' '))
      .replace(/\u00a0/g, ' ')
      .trim(),
  );
}

export function canonicalDouUrl(raw: string): string {
  const url = new URL(raw, 'https://jobs.dou.ua');
  url.search = '';
  url.hash = '';
  url.hostname = 'jobs.dou.ua';
  url.protocol = 'https:';
  return url.toString();
}

export function externalIdFromUrl(url: string): string | null {
  return /\/vacancies\/(\d+)\//.exec(url)?.[1] ?? null;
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

function parseDouDate(value: string): string | null {
  const match = /(\d{1,2})\s+([а-яіїєґ]+)\s+(\d{4})/i.exec(value);
  if (!match) return null;
  const month = MONTHS[(match[2] ?? '').toLowerCase()];
  if (month === undefined) return null;
  return new Date(Date.UTC(Number(match[3] ?? '0'), month, Number(match[1] ?? '1'))).toISOString();
}

export function parseDouSalary(value: string): {
  min: number | null;
  max: number | null;
  currency: string | null;
} {
  const text = textOf(value).replace(/\s+/g, ' ');
  const currency = /\$|usd/i.test(text)
    ? 'USD'
    : /€|eur/i.test(text)
      ? 'EUR'
      : /грн|uah/i.test(text)
        ? 'UAH'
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

function parseWorkFormat(value: string): WorkFormat {
  const text = value.toLowerCase();
  if (text.includes('віддалено') || text.includes('remote')) return 'remote';
  if (text.includes('гібрид') || text.includes('hybrid')) return 'hybrid';
  if (text.includes('офіс') || text.includes('office')) return 'office';
  return 'unknown';
}

export function parseDouListingPage(html: string, pageUrl: string): DouListingPage {
  const jobs: DouListItem[] = [];
  const items = html.matchAll(/<li class="l-vacancy[^"]*">([\s\S]*?)<\/li>/gi);

  for (const item of items) {
    const body = item[1] ?? '';
    const link = /<a class="vt" href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(body);
    if (!link) continue;
    const canonicalUrl = canonicalDouUrl(link[1] ?? '');
    const externalId = externalIdFromUrl(canonicalUrl);
    if (!externalId) continue;

    const title = textOf(link[2] ?? '');
    const companyMatch = /<a class="company[^"]*"[^>]*>([\s\S]*?)<\/a>/i.exec(body);
    const company = companyMatch ? textOf(companyMatch[1] ?? '') : null;
    const cities = /<span class="cities[^"]*">([\s\S]*?)<\/span>/i.exec(body)?.[1] ?? '';
    const location = textOf(cities).replace(/^,\s*/, '') || null;
    const salary = /<span class="salary">([\s\S]*?)<\/span>/i.exec(body)?.[1] ?? '';
    const salaryInfo = parseDouSalary(salary);
    const date = /<div class="date">([\s\S]*?)<\/div>/i.exec(body)?.[1] ?? '';
    const shortInfo = /<div class="sh-info">([\s\S]*?)<\/div>/i.exec(body)?.[1] ?? '';

    jobs.push({
      externalId,
      canonicalUrl,
      title,
      company,
      location,
      workFormat: parseWorkFormat(`${location ?? ''} ${textOf(shortInfo)}`),
      salaryMin: salaryInfo.min,
      salaryMax: salaryInfo.max,
      salaryCurrency: salaryInfo.currency,
      publishedAt: parseDouDate(textOf(date)),
      shortInfo: textOf(shortInfo),
    });
  }

  const pageNumber = Number(new URL(pageUrl).searchParams.get('page') ?? '1') || 1;
  return { jobs, pageNumber };
}

export interface DouDetail {
  title: string | null;
  company: string | null;
  location: string | null;
  description: string;
  publishedAt: string | null;
}

function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim();
}

export function parseDouDetail(html: string): DouDetail {
  const title = /<h1 class="g-h2">([\s\S]*?)<\/h1>/i.exec(html)?.[1];
  const company = /<div class="l-n">\s*<a[^>]*>([\s\S]*?)<\/a>/i.exec(html)?.[1];
  const place = /<span class="place[^"]*">([\s\S]*?)<\/span>/i.exec(html)?.[1];
  const date = /<div class="date">([\s\S]*?)<\/div>/i.exec(html)?.[1];
  // Описание может содержать вложенные div, поэтому режем не по первому </div>,
  // а до следующего смыслового блока страницы.
  const sectionStart = html.indexOf('<div class="b-typo vacancy-section">');
  let section = '';
  if (sectionStart >= 0) {
    const tail = html.slice(sectionStart + '<div class="b-typo vacancy-section">'.length);
    const endCandidates = ['<div class="likely"', '<div class="reply"', '<div class="cell m-hide"']
      .map((marker) => tail.indexOf(marker))
      .filter((index) => index >= 0);
    const end = endCandidates.length > 0 ? Math.min(...endCandidates) : tail.length;
    section = tail.slice(0, end);
  }

  return {
    title: title ? textOf(title) : null,
    company: company ? textOf(company) : null,
    location: place ? textOf(place) : null,
    description: section ? htmlToText(section) : '',
    publishedAt: date ? parseDouDate(textOf(date)) : null,
  };
}

export function toDouJobDetails(item: DouListItem, detail: DouDetail): JobDetails {
  const location = detail.location ?? item.location;
  return {
    externalId: item.externalId,
    canonicalUrl: item.canonicalUrl,
    title: detail.title ?? item.title,
    company: detail.company ?? item.company,
    description: detail.description || item.shortInfo,
    location,
    workFormat:
      parseWorkFormat(`${location ?? ''} ${detail.description}`) !== 'unknown'
        ? parseWorkFormat(`${location ?? ''} ${detail.description}`)
        : item.workFormat,
    employmentType: null,
    salaryMin: item.salaryMin,
    salaryMax: item.salaryMax,
    salaryCurrency: item.salaryCurrency,
    salaryPeriod: item.salaryCurrency ? 'monthly' : null,
    requirements: [],
    publishedAt: detail.publishedAt ?? item.publishedAt,
  };
}
