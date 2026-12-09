import { describe, expect, it } from 'vitest';
import {
  countRobotaCards,
  parseRobotaDetail,
  parseRobotaListingPage,
  parseRobotaPaginator,
  parseRobotaSalary,
  robotaApplyUrl,
} from './parse';

const listHtml = `
<alliance-jobseeker-desktop-vacancies-list>
  <a class="card santa-mb-20 new-design-card" href="/company1/vacancy123">
    <div class="santa-flex santa-flex-col">
      <h2 class="santa-typo-h3">Frontend Developer (React)</h2>
      <div class="santa-mb-10 empty:santa-hidden"><span> 22 000 ₴ &nbsp; </span></div>
      <div class="santa-mb-10 santa-flex santa-items-center">
        <span class="santa-text-red-500 santa-mr-20"> Acme </span>
        <span> Київ <span> (віддалено) </span></span>
      </div>
      <span> Віддалена робота </span>
      <div class="santa-mb-10" hidden=""><p> Build React applications. </p></div>
    </div>
  </a>
  <a class="card santa-mb-20" href="/company2/vacancy456">
    <div class="santa-flex santa-flex-col">
      <h2 class="santa-typo-h3">Fullstack Developer</h2>
      <div class="santa-mb-10 empty:santa-hidden"><span> 40 000 — 45 000 ₴ </span></div>
      <div class="santa-mb-10 santa-flex santa-items-center">
        <span class="santa-mr-20"> Beta </span>
        <span> Львів </span>
      </div>
      <span> В офісі/на місці </span>
    </div>
  </a>
</alliance-jobseeker-desktop-vacancies-list>
<alliance-vacancy-list-recommended-list>
  <a class="card" href="/company3/vacancy999"><h2>Recommended only</h2></a>
</alliance-vacancy-list-recommended-list>`;

describe('Robota.ua listing parser', () => {
  it('parses cards from the main search list and ignores recommendations', () => {
    const parsed = parseRobotaListingPage(listHtml, 'https://robota.ua/zapros/frontend/ukraine');

    expect(parsed.jobs).toHaveLength(2);
    expect(parsed.jobs[0]).toMatchObject({
      externalId: '123',
      canonicalUrl: 'https://robota.ua/company1/vacancy123',
      title: 'Frontend Developer (React)',
      company: 'Acme',
      location: 'Київ (віддалено)',
      workFormat: 'remote',
      salaryMin: 22000,
      salaryMax: 22000,
      salaryCurrency: 'UAH',
      shortInfo: 'Build React applications.',
    });
    expect(parsed.jobs[1]).toMatchObject({
      externalId: '456',
      title: 'Fullstack Developer',
      company: 'Beta',
      location: 'Львів',
      workFormat: 'office',
      salaryMin: 40000,
      salaryMax: 45000,
    });
  });

  it('counts rendered cards inside the main list', () => {
    expect(countRobotaCards(listHtml)).toBe(2);
  });

  it('parses from/to salary forms', () => {
    expect(parseRobotaSalary('від 30 000 ₴')).toEqual({
      min: 30000,
      max: null,
      currency: 'UAH',
    });
    expect(parseRobotaSalary('до $2700')).toEqual({
      min: null,
      max: 2700,
      currency: 'USD',
    });
  });

  it('builds the apply URL for a vacancy', () => {
    expect(robotaApplyUrl('https://robota.ua/company1/vacancy123')).toBe(
      'https://robota.ua/company1/vacancy123/apply?newApply=true',
    );
  });
});

describe('Robota.ua detail parser', () => {
  const html = `
    <h1 data-id="vacancy-title"> Senior React Developer </h1>
    <span class="santa-text-white"> 09 грудня 2026 </span>
    <div class="santa-flex">
      <span data-id="vacancy-city"> Львів</span>
      <span data-id="vacancy-address">Героїв УПА, 73</span>
    </div>
    <span data-id="vacancy-salary-from-to"> 40 000 — 45 000 ₴ </span>
    <div class="badge"> В офісі/на місці </div>
    <div class="badge"> Повна зайнятість </div>
    <div id="description-wrap" class="vacancy-content-markup">
      <p>Build <strong>React</strong> applications.</p>
      <ul><li>Next.js</li></ul>
    </div>`;

  it('extracts title, location, salary, badges and description', () => {
    const detail = parseRobotaDetail(html);
    expect(detail.title).toBe('Senior React Developer');
    expect(detail.location).toBe('Львів, Героїв УПА, 73');
    expect(detail.salaryMin).toBe(40000);
    expect(detail.salaryMax).toBe(45000);
    expect(detail.salaryCurrency).toBe('UAH');
    expect(detail.workFormat).toBe('office');
    expect(detail.employmentType).toBe('Повна зайнятість');
    expect(detail.publishedAt).toBe('2026-12-09T00:00:00.000Z');
    expect(detail.description).toContain('React');
    expect(detail.description).toContain('Next.js');
  });
});

describe('Robota.ua paginator', () => {
  it('extracts the next link from search pagination', () => {
    const paginator = `
      <santa-pagination-with-links>
        <div class="paginator">
          <!----><a class="active" href="https://robota.ua/zapros/frontend/ukraine"> 1 </a>
          <!----><a href="https://robota.ua/zapros/frontend/ukraine/params;page=2"> 2 </a>
        </div>
      </santa-pagination-with-links>`;
    expect(
      parseRobotaPaginator(paginator, 'https://robota.ua/zapros/frontend/ukraine'),
    ).toMatchObject({
      nextUrl: 'https://robota.ua/zapros/frontend/ukraine/params;page=2',
      pageNumber: 2,
    });
  });

  it('extracts the next page number from clickable recommendation pagination', () => {
    const paginator = `
      <santa-pagination>
        <div class="paginator">
          <div class="active"> 1 </div>
          <div> 2 </div>
          <div> 3 </div>
        </div>
      </santa-pagination>`;
    expect(parseRobotaPaginator(paginator, 'https://robota.ua/my/recommendations')).toMatchObject({
      nextUrl: null,
      nextIndex: 2,
      pageNumber: 2,
    });
  });
});
