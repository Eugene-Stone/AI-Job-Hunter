import { describe, expect, it } from 'vitest';
import type { SourceDto } from '@shared/contracts';
import { orderSourcesForDisplay } from './source-order';

function source(id: string, domain: string, sortOrder: number): SourceDto {
  return {
    id,
    name: id,
    domain,
    searchUrl: `https://${domain}/?q=${id}`,
    adapterKey: 'generic',
    enabled: true,
    scanIntervalMinutes: 120,
    lastScanAt: null,
    lastSuccessAt: null,
    lastError: null,
    notes: '',
    sortOrder,
  };
}

describe('source display order', () => {
  it('groups sources by domain and keeps sort order inside each group', () => {
    const ordered = orderSourcesForDisplay([
      source('work-react', 'work.ua', 9),
      source('dou-react', 'dou.ua', 4),
      source('djinni-fullstack', 'djinni.co', 1),
      source('work-html', 'work.ua', 6),
      source('dou-frontend', 'dou.ua', 2),
      source('djinni-frontend', 'djinni.co', 3),
    ]);

    expect(ordered.map((item) => item.id)).toEqual([
      'djinni-fullstack',
      'djinni-frontend',
      'dou-frontend',
      'dou-react',
      'work-html',
      'work-react',
    ]);
  });
});
