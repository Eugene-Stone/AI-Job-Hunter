import { describe, expect, it } from 'vitest';
import {
  countWorkUaCards,
  parseWorkUaDetail,
  parseWorkUaListingPage,
  parseWorkUaNextPageUrl,
  parseWorkUaSalary,
} from './parse';

const listHtml = `
<div id="pjax-job-list">
  <div class="card card-hover card-visited wordwrap job-link" data-id="5801562" data-position="1">
    <div class="mb-lg mt-sm">
      <h2 class="my-0">
        <a tabindex="-1" href="/jobs/5801562/" title="Front-End програміст">Front-End програміст (Vue.js, Nuxt.js)</a>
      </h2>
    </div>
    <div class="text-indent">
      <span class="glyphicon glyphicon-hryvnia-fill"></span>
      <span class="strong-600">25 000 – 125 000&nbsp;грн</span>
    </div>
    <div class="text-indent">
      <span class="glyphicon glyphicon-company"></span>
      <span class="mr-xs"><span class="strong-600">Танграм, група компаній</span></span>
    </div>
    <div class="text-indent">
      <span class="glyphicon glyphicon-map-marker"></span><span class="">Львів, </span>
    </div>
    <p class="ellipsis ellipsis-line text-default-7">Frontend-розробка.</p>
    <time datetime="2026-12-09 17:26:03" class="text-default-7">9 грудня</time>
  </div>
  <div class="card card-hover job-link mt-sm" data-id="5801563" data-position="2">
    <div class="mb-lg mt-sm">
      <h2 class="my-0"><a href="/jobs/5801563/" title="Remote Frontend">Remote Frontend</a></h2>
    </div>
    <div class="text-indent">
      <span class="glyphicon glyphicon-company"></span>
      <span class="mr-xs"><span class="strong-600">Acme</span></span>
    </div>
    <div class="text-indent">
      <span class="glyphicon glyphicon-map-marker"></span><span class="">Вся Україна</span>
    </div>
    <span>Дистанційна робота</span>
  </div>
</div>`;

describe('Work.ua listing parser', () => {
  it('parses cards, salary, company, location and date', () => {
    const parsed = parseWorkUaListingPage(listHtml, 'https://www.work.ua/jobs-frontend/');
    expect(parsed.jobs).toHaveLength(2);
    expect(parsed.jobs[0]).toMatchObject({
      externalId: '5801562',
      canonicalUrl: 'https://www.work.ua/jobs/5801562/',
      title: 'Front-End програміст (Vue.js, Nuxt.js)',
      company: 'Танграм, група компаній',
      location: 'Львів,',
      salaryMin: 25000,
      salaryMax: 125000,
      salaryCurrency: 'UAH',
      workFormat: 'office',
      publishedAt: '2026-12-09T17:26:03.000Z',
      shortInfo: 'Frontend-розробка.',
    });
    expect(parsed.jobs[1]).toMatchObject({
      externalId: '5801563',
      title: 'Remote Frontend',
      company: 'Acme',
      workFormat: 'remote',
    });
  });

  it('counts job cards', () => {
    expect(countWorkUaCards(listHtml)).toBe(2);
  });

  it('parses salary and skips non-numeric salaries', () => {
    expect(parseWorkUaSalary('25 000 – 125 000 грн')).toEqual({
      min: 25000,
      max: 125000,
      currency: 'UAH',
    });
    expect(parseWorkUaSalary('Гідна (залежить від кваліфікації)').min).toBeNull();
  });

  it('extracts the next page URL', () => {
    expect(
      parseWorkUaNextPageUrl(
        '<a href="/jobs-frontend/?page=2">2</a>',
        'https://www.work.ua/jobs-frontend/',
      ),
    ).toBe('https://www.work.ua/jobs-frontend/?page=2');
  });
});

describe('Work.ua detail parser', () => {
  const html = `
    <div id="js-info" data-jobseeker-id="14460205" data-id="5801562">
      <h1 class="h2" id="h1-name">Front-End програміст (Vue.js, Nuxt.js)</h1>
      <a href="/jobs/by-company/28512/" class="inline"><span class="strong-500">Танграм, група компаній</span></a>
      <ul>
        <li><span class="glyphicon glyphicon-hryvnia-fill"></span><span class="text-default-7">Гідна (залежить від кваліфікації)</span></li>
        <li><span class="glyphicon glyphicon-remote" title="Місце роботи"></span> Дистанційна робота</li>
        <li><span class="glyphicon glyphicon-schedule"></span>Повна зайнятість</li>
        <li><span class="glyphicon glyphicon-map-marker"></span><span class="">Київ, </span></li>
      </ul>
      <time datetime="2026-12-09 17:26:03">Вакансія від 9 грудня 2026</time>
      <div id="job-description" class="company-description">
        <p>Міжнародна група компаній шукає <b>Front-End</b> розробника.</p>
        <ul><li>Vue.js</li><li>Nuxt.js</li></ul>
      </div>
    </div>`;

  it('extracts title, company, location, format and description', () => {
    const detail = parseWorkUaDetail(html);
    expect(detail.title).toBe('Front-End програміст (Vue.js, Nuxt.js)');
    expect(detail.company).toBe('Танграм, група компаній');
    expect(detail.location).toBe('Дистанційна робота');
    expect(detail.workFormat).toBe('remote');
    expect(detail.employmentType).toBe('Повна зайнятість');
    expect(detail.publishedAt).toBe('2026-12-09T17:26:03.000Z');
    expect(detail.salaryMin).toBeNull();
    expect(detail.description).toContain('Front-End');
    expect(detail.description).toContain('Nuxt.js');
  });
});
