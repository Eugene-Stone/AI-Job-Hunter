import { describe, expect, it } from 'vitest';
import { parseDouDetail, parseDouListingPage, parseDouSalary } from './parse';

const listHtml = `
<ul class="vacancies-list">
  <li class="l-vacancy">
    <div class="date">9 грудня 2026</div>
    <div class="title">
      <a class="vt" href="https://jobs.dou.ua/companies/acme/vacancies/12345/?from=list">Senior React Developer</a>
      <strong>в <a class="company" href="https://jobs.dou.ua/companies/acme/"><img>Acme</a></strong>
      <span class="cities bi bi-geo-alt-fill"> Київ, віддалено</span>
    </div>
    <div class="sh-info">Build React applications.</div>
    <span class="salary">$2500–3500</span>
  </li>
</ul>`;

describe('DOU listing parser', () => {
  it('parses title, company, salary, location and canonical URL', () => {
    const parsed = parseDouListingPage(
      listHtml,
      'https://jobs.dou.ua/vacancies/?category=Front+End',
    );
    expect(parsed.jobs).toHaveLength(1);
    expect(parsed.jobs[0]).toMatchObject({
      externalId: '12345',
      canonicalUrl: 'https://jobs.dou.ua/companies/acme/vacancies/12345/',
      title: 'Senior React Developer',
      company: 'Acme',
      location: 'Київ, віддалено',
      salaryMin: 2500,
      salaryMax: 3500,
      salaryCurrency: 'USD',
      workFormat: 'remote',
      publishedAt: '2026-12-09T00:00:00.000Z',
    });
  });

  it('parses from/to salary forms', () => {
    expect(parseDouSalary('від $3000')).toEqual({ min: 3000, max: null, currency: 'USD' });
    expect(parseDouSalary('до $2700')).toEqual({ min: null, max: 2700, currency: 'USD' });
  });
});

describe('DOU detail parser', () => {
  it('extracts title, company, place and description', () => {
    const html = `
      <div class="b-compinfo"><div class="l-n"><a href="/companies/acme/">Acme</a></div></div>
      <div class="l-vacancy">
        <div class="date">9 грудня 2026</div>
        <h1 class="g-h2">Senior React Developer</h1>
        <span class="place bi">Київ, віддалено</span>
        <div class="b-typo vacancy-section"><p>React &amp; TypeScript</p><ul><li>Next.js</li></ul></div>
      </div>`;
    const detail = parseDouDetail(html);
    expect(detail.title).toBe('Senior React Developer');
    expect(detail.company).toBe('Acme');
    expect(detail.location).toBe('Київ, віддалено');
    expect(detail.description).toContain('React & TypeScript');
    expect(detail.description).toContain('Next.js');
  });
});
