import type { SourceSeed } from '@ai-vacancy-hunter/domain';

/**
 * Стартовые источники: по одному на каждый адаптер. Это только домашние адреса
 * площадок без поисковых фильтров — пользователь сам добавляет реальный поисковый URL
 * и включает источник. Существующие источники не перезаписываются.
 */
export const DEFAULT_SOURCES: readonly SourceSeed[] = [
  {
    name: 'Djinni',
    searchUrl: 'https://djinni.co/',
    adapterKey: 'djinni',
    enabled: false,
    scanIntervalMinutes: 120,
    notes: 'Укажите поисковый URL и включите источник.',
  },
  {
    name: 'DOU',
    searchUrl: 'https://jobs.dou.ua/',
    adapterKey: 'dou',
    enabled: false,
    scanIntervalMinutes: 120,
    notes: 'Укажите поисковый URL и включите источник.',
  },
  {
    name: 'Robota.ua',
    searchUrl: 'https://robota.ua/',
    adapterKey: 'robota',
    enabled: false,
    scanIntervalMinutes: 120,
    notes: 'Укажите поисковый URL и включите источник.',
  },
  {
    name: 'Work.ua',
    searchUrl: 'https://www.work.ua/',
    adapterKey: 'workua',
    enabled: false,
    scanIntervalMinutes: 120,
    notes: 'Укажите поисковый URL и включите источник.',
  },
];
