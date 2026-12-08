import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { AdapterError } from '../shared/errors';
import type { FetchPage } from '../shared/types';
import { DjinniAdapter } from './adapter';
import { extractJobPostings, parseListingPage } from './parse';

const fixture = readFileSync(new URL('./__fixtures__/listing.html', import.meta.url), 'utf8');
const pageUrl = 'https://djinni.co/jobs/?search_type=basic-search&primary_keyword=Fullstack&page=1';

const emptyPage = `<!doctype html><html><body>
  <script type="application/ld+json">[]</script>
</body></html>`;

function fetcher(pages: Record<string, { status: number; body: string }>): FetchPage {
  return async (url) => {
    const page = pages[url];
    if (!page) {
      return { status: 404, url, body: 'not found' };
    }
    return { status: page.status, url, body: page.body };
  };
}

describe('Djinni JSON-LD parser', () => {
  it('extracts job details from the listing page', () => {
    const jobs = extractJobPostings(fixture);
    expect(jobs).toHaveLength(2);

    const [first, second] = jobs;
    expect(first).toMatchObject({
      externalId: '900001',
      title: 'Senior Frontend Developer (React)',
      company: 'Acme & Co',
      workFormat: 'remote',
      location: 'PRT',
      salaryMin: 3000,
      salaryMax: 4000,
      salaryCurrency: 'USD',
      salaryPeriod: 'monthly',
      employmentType: 'full-time',
    });
    expect(first?.canonicalUrl).toBe('https://djinni.co/jobs/900001-senior-frontend-developer/');
    expect(first?.description).toContain('React & TypeScript');

    expect(second).toMatchObject({
      externalId: '900002',
      employmentType: 'contract',
      salaryMin: null,
      salaryCurrency: null,
      location: 'UKR',
      workFormat: 'unknown',
    });
  });

  it('finds the next page URL preserving filters', () => {
    const parsed = parseListingPage(fixture, pageUrl);

    expect(parsed.pageNumber).toBe(1);
    expect(parsed.nextPageUrl).toBe(
      'https://djinni.co/jobs/?search_type=basic-search&primary_keyword=Fullstack&page=2',
    );
  });

  it('accepts string location requirements without dropping the job', () => {
    const html = `<script type="application/ld+json">${JSON.stringify([
      {
        '@type': 'JobPosting',
        identifier: 123,
        title: 'Frontend Developer',
        url: 'https://djinni.co/jobs/123-frontend/',
        applicantLocationRequirements: ['Ukraine', 'Poland'],
      },
    ])}</script>`;

    const jobs = extractJobPostings(html);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.location).toBe('Ukraine, Poland');
  });

  it('reports a layout change when JSON-LD is absent', () => {
    expect(() => extractJobPostings('<html><body>no data</body></html>')).toThrowError(
      AdapterError,
    );
  });
});

describe('DjinniAdapter', () => {
  it('tests the connection', async () => {
    const adapter = new DjinniAdapter(fetcher({ [pageUrl]: { status: 200, body: fixture } }));
    const result = await adapter.testConnection(pageUrl);

    expect(result.ok).toBe(true);
    expect(result.listingsFound).toBe(2);
  });

  it('collects pages until the end and deduplicates ids', async () => {
    const page2 =
      'https://djinni.co/jobs/?search_type=basic-search&primary_keyword=Fullstack&page=2';
    const adapter = new DjinniAdapter(
      fetcher({
        [pageUrl]: { status: 200, body: fixture },
        [page2]: { status: 200, body: emptyPage },
      }),
    );

    const pages: number[] = [];
    const result = await adapter.collectListings(pageUrl, {
      maxPages: 5,
      requestDelayMs: 0,
      onPage: (info) => pages.push(info.pageNumber),
    });

    expect(result.jobs).toHaveLength(2);
    expect(result.pagesScanned).toBe(2);
    expect(result.reachedEnd).toBe(true);
    expect(pages).toEqual([1, 2]);
  });

  it('surfaces rate limiting', async () => {
    const adapter = new DjinniAdapter(
      fetcher({ [pageUrl]: { status: 429, body: 'too many requests' } }),
    );

    const test = await adapter.testConnection(pageUrl);
    expect(test.ok).toBe(false);
    expect(test.message).toContain('частоту');

    await expect(
      adapter.collectListings(pageUrl, { maxPages: 1, requestDelayMs: 0 }),
    ).rejects.toMatchObject({ code: 'RATE_LIMITED' });
  });

  it('does not pretend that application support exists', async () => {
    const adapter = new DjinniAdapter(vi.fn() as unknown as FetchPage);
    const jobs = extractJobPostings(fixture);

    await expect(adapter.inspectApplication(jobs[0]!)).rejects.toMatchObject({
      code: 'NOT_SUPPORTED',
    });
  });
});
