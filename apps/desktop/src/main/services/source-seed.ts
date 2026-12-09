import type { SourceSeed } from '@ai-job-hunter/domain';

/**
 * Стартовый список источников (12 URL).
 * deftech.dou.ua исключён по решению владельца (D-019).
 *
 * URL сохранены байт-в-байт, включая percent-encoding и query-параметры.
 * Это конфигурация, а не логика адаптеров: пользователь может менять её в UI.
 */
export const DEFAULT_SOURCES: readonly SourceSeed[] = [
  {
    name: 'DOU — Front End',
    searchUrl: 'https://jobs.dou.ua/vacancies/?category=Front+End',
    adapterKey: 'dou',
    scanIntervalMinutes: 120,
    notes: '',
  },
  {
    name: 'Djinni — Fullstack',
    searchUrl: 'https://djinni.co/jobs/?search_type=basic-search&primary_keyword=Fullstack&page=1',
    adapterKey: 'djinni',
    scanIntervalMinutes: 120,
    notes: '',
  },
  {
    name: 'Freelancehunt — Frontend',
    searchUrl: 'https://freelancehunt.com/jobs/category/frontend',
    adapterKey: 'freelancehunt',
    scanIntervalMinutes: 180,
    notes: '',
  },
  {
    name: 'Robota.ua — рекомендации',
    searchUrl: 'https://robota.ua/my/recommendations',
    adapterKey: 'robota',
    scanIntervalMinutes: 180,
    notes: 'Персональные рекомендации: требуется авторизованная сессия (Phase 3).',
  },
  {
    name: 'Robota.ua — поиск по Украине',
    searchUrl: 'https://robota.ua/zapros/frontend/ukraine',
    adapterKey: 'robota',
    scanIntervalMinutes: 180,
    notes: 'Поисковая выдача Robota.ua (требуется авторизованная сессия).',
  },
  {
    name: 'Work.ua — HTML',
    searchUrl: 'https://www.work.ua/jobs-html/',
    adapterKey: 'workua',
    scanIntervalMinutes: 120,
    notes: '',
  },
  {
    name: 'Work.ua — верстальник',
    searchUrl:
      'https://www.work.ua/jobs-html-%D0%B2%D0%B5%D1%80%D1%81%D1%82%D0%B0%D0%BB%D1%8C%D0%BD%D0%B8%D0%BA/',
    adapterKey: 'workua',
    scanIntervalMinutes: 120,
    notes: '',
  },
  {
    name: 'Work.ua — разработчик сайтов',
    searchUrl:
      'https://www.work.ua/jobs-%D1%80%D0%BE%D0%B7%D1%80%D0%BE%D0%B1%D0%BD%D0%B8%D0%BA+%D1%81%D0%B0%D0%B9%D1%82%D1%96%D0%B2/',
    adapterKey: 'workua',
    scanIntervalMinutes: 120,
    notes: '',
  },
  {
    name: 'Work.ua — Full Stack',
    searchUrl: 'https://www.work.ua/jobs-full-stack/',
    adapterKey: 'workua',
    scanIntervalMinutes: 120,
    notes: '',
  },
  {
    name: 'Work.ua — React',
    searchUrl: 'https://www.work.ua/jobs-react/',
    adapterKey: 'workua',
    scanIntervalMinutes: 120,
    notes: '',
  },
  {
    name: 'Work.ua — Next.js',
    searchUrl: 'https://www.work.ua/jobs-next/',
    adapterKey: 'workua',
    scanIntervalMinutes: 120,
    notes: '',
  },
  {
    name: 'Work.ua — Frontend',
    searchUrl: 'https://www.work.ua/jobs-frontend/',
    adapterKey: 'workua',
    scanIntervalMinutes: 120,
    notes: '',
  },
];
