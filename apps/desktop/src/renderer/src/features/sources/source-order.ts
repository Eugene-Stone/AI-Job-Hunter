import type { SourceDto } from '@shared/contracts';

/**
 * Группирует источники по домену в том же порядке, что и страница «Джерела»:
 * группы сортируются по домену, внутри группы сохраняется порядок sortOrder.
 */
export function groupSourcesByDomain(sources: SourceDto[]): Array<[string, SourceDto[]]> {
  const map = new Map<string, SourceDto[]>();
  for (const source of sources) {
    const list = map.get(source.domain) ?? [];
    list.push(source);
    map.set(source.domain, list);
  }
  for (const list of map.values()) {
    list.sort((a, b) => a.sortOrder - b.sortOrder);
  }
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
}

export function orderSourcesForDisplay(sources: SourceDto[]): SourceDto[] {
  return groupSourcesByDomain(sources).flatMap(([, items]) => items);
}
