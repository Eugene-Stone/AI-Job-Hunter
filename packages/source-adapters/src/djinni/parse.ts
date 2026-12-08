import { z } from 'zod';
import { AdapterError } from '../shared/errors';
import { canonicalizeUrl, decodeEntities, normalizeWhitespace } from '../shared/html';
import type { JobDetails, WorkFormat } from '../shared/types';

const jobPostingSchema = z.object({
  '@type': z.literal('JobPosting'),
  identifier: z.union([z.string(), z.number()]),
  title: z.string(),
  url: z.string(),
  // Остальные поля читаем защищённо: Djinni отдаёт их в разных формах
  // (например, applicantLocationRequirements бывает и объектом, и строкой).
  description: z.unknown().optional(),
  datePosted: z.unknown().optional(),
  employmentType: z.unknown().optional(),
  jobLocationType: z.unknown().optional(),
  hiringOrganization: z.unknown().optional(),
  applicantLocationRequirements: z.unknown().optional(),
  baseSalary: z.unknown().optional(),
});

type JobPosting = z.infer<typeof jobPostingSchema>;

const SCRIPT_PATTERN = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;

function flatten(value: unknown, output: unknown[] = []): unknown[] {
  if (Array.isArray(value)) {
    for (const item of value) flatten(item, output);
  } else if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if (Array.isArray(record['@graph'])) {
      flatten(record['@graph'], output);
    } else {
      output.push(value);
    }
  }
  return output;
}

/**
 * Достаёт JobPosting из JSON-LD блоков. Djinni кладёт в выдачу полные данные
 * вакансии (описание, зарплату, тип занятости), поэтому отдельный запрос
 * за деталями не нужен.
 */
export function extractJobPostings(html: string): JobDetails[] {
  const postings: JobDetails[] = [];
  let sawJsonLd = false;

  for (const match of html.matchAll(SCRIPT_PATTERN)) {
    const raw = match[1]?.trim();
    if (!raw) continue;
    sawJsonLd = true;

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      continue;
    }

    for (const candidate of flatten(parsed)) {
      const result = jobPostingSchema.safeParse(candidate);
      if (result.success) {
        postings.push(toJobDetails(result.data));
      }
    }
  }

  if (!sawJsonLd) {
    throw new AdapterError('LAYOUT_CHANGED', 'На странице не найден JSON-LD с вакансиями');
  }

  return postings;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value : undefined;
}

function toNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function mapPeriod(unit: string | undefined): string | null {
  if (!unit) return null;
  switch (unit.toUpperCase()) {
    case 'MONTH':
      return 'monthly';
    case 'HOUR':
      return 'hourly';
    case 'YEAR':
      return 'annual';
    case 'DAY':
      return 'daily';
    default:
      return unit.toLowerCase();
  }
}

function employmentValues(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === 'string');
  }
  return [];
}

function mapEmploymentType(value: unknown): string | null {
  const values = employmentValues(value);
  const mapped = values.map((item) => {
    switch (item.toUpperCase()) {
      case 'FULL_TIME':
        return 'full-time';
      case 'PART_TIME':
        return 'part-time';
      case 'CONTRACTOR':
        return 'contract';
      case 'TEMPORARY':
        return 'temporary';
      case 'INTERN':
        return 'internship';
      default:
        return item.toLowerCase();
    }
  });
  return mapped.length > 0 ? mapped.join(', ') : null;
}

function parseLocation(posting: JobPosting): string | null {
  const raw = posting.applicantLocationRequirements;
  if (!Array.isArray(raw)) return null;

  const locations: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string') {
      if (item.trim()) locations.push(item.trim());
      continue;
    }
    const record = asRecord(item);
    if (!record) continue;
    const address = asRecord(record['address']);
    const value =
      asString(address?.['addressCountry']) ??
      asString(address?.['addressLocality']) ??
      asString(record['name']);
    if (value) locations.push(value);
  }

  return locations.length > 0 ? [...new Set(locations)].join(', ') : null;
}

function toWorkFormat(posting: JobPosting): WorkFormat {
  return posting.jobLocationType === 'TELECOMMUTE' ? 'remote' : 'unknown';
}

function toJobDetails(posting: JobPosting): JobDetails {
  const salary = asRecord(posting.baseSalary);
  const salaryValue = asRecord(salary?.['value']);
  const min = toNumber(salaryValue?.['minValue']);
  const max = toNumber(salaryValue?.['maxValue']);
  const organization = asRecord(posting.hiringOrganization);
  const description = asString(posting.description) ?? '';

  return {
    externalId: String(posting.identifier),
    canonicalUrl: canonicalizeUrl(posting.url),
    title: normalizeWhitespace(decodeEntities(posting.title)),
    company: asString(organization?.['name'])
      ? normalizeWhitespace(decodeEntities(asString(organization?.['name'])!))
      : null,
    description: decodeEntities(description),
    location: parseLocation(posting),
    workFormat: toWorkFormat(posting),
    employmentType: mapEmploymentType(posting.employmentType),
    salaryMin: min,
    salaryMax: max,
    salaryCurrency: asString(salary?.['currency']) ?? null,
    salaryPeriod: mapPeriod(asString(salaryValue?.['unitText'])),
    requirements: [],
    publishedAt: asString(posting.datePosted) ?? null,
  };
}

export interface ParsedListingPage {
  jobs: JobDetails[];
  pageNumber: number;
  nextPageUrl: string | null;
}

/**
 * Определяет следующую страницу по ссылкам пагинации. URL строится относительно
 * текущей страницы, поэтому фильтры и query-параметры сохраняются.
 */
export function parseListingPage(html: string, pageUrl: string): ParsedListingPage {
  const jobs = extractJobPostings(html);
  const base = new URL(pageUrl);
  const currentPage = Number.parseInt(base.searchParams.get('page') ?? '1', 10) || 1;

  const pageLinks = new Map<number, string>();
  for (const match of html.matchAll(/href=["']([^"']*page=(\d+)[^"']*)["']/gi)) {
    const href = match[1]?.replaceAll('&amp;', '&');
    const number = Number.parseInt(match[2] ?? '', 10);
    if (!href || !Number.isFinite(number) || pageLinks.has(number)) continue;

    try {
      pageLinks.set(number, new URL(href, base).toString());
    } catch {
      // Некорректную ссылку пагинации пропускаем.
    }
  }

  const nextPageUrl = pageLinks.get(currentPage + 1) ?? null;

  return { jobs, pageNumber: currentPage, nextPageUrl };
}
