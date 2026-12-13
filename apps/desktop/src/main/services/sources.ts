import { net } from 'electron';
import {
  createSource,
  deleteSource,
  listSources,
  reorderSources,
  seedSources,
  updateSource,
  type SourceRecord,
} from '@ai-vacancy-hunter/database';
import type { SourceCreateInput, SourceUpdateInput } from '@ai-vacancy-hunter/domain';
import type { SourceDto, SourceTestResult } from '@shared/contracts';
import { logger } from '../logger';
import { getDatabase } from './database';
import { DEFAULT_SOURCES } from './source-seed';

function toIso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function toDto(row: SourceRecord): SourceDto {
  return {
    id: row.id,
    name: row.name,
    domain: row.domain,
    searchUrl: row.searchUrl,
    adapterKey: row.adapterKey as SourceDto['adapterKey'],
    enabled: row.enabled,
    scanIntervalMinutes: row.scanIntervalMinutes,
    lastScanAt: toIso(row.lastScanAt),
    lastSuccessAt: toIso(row.lastSuccessAt),
    lastError: row.lastError,
    notes: row.notes,
    sortOrder: row.sortOrder,
  };
}

/** Идемпотентно создаёт стартовые 12 источников при пустой таблице. */
export async function initDefaultSources(): Promise<number> {
  const created = await seedSources(getDatabase().db, DEFAULT_SOURCES);
  if (created > 0) {
    logger.info('default sources seeded', { count: created });
  }
  return created;
}

export async function getSources(): Promise<SourceDto[]> {
  const rows = await listSources(getDatabase().db);
  return rows.map(toDto);
}

export async function addSource(input: SourceCreateInput): Promise<SourceDto> {
  const created = await createSource(getDatabase().db, input);
  return toDto(created);
}

export async function editSource(input: SourceUpdateInput): Promise<SourceDto | undefined> {
  const updated = await updateSource(getDatabase().db, input);
  return updated ? toDto(updated) : undefined;
}

export async function removeSource(id: string): Promise<boolean> {
  return deleteSource(getDatabase().db, id);
}

export async function applySourceOrder(ids: string[]): Promise<number> {
  await reorderSources(getDatabase().db, ids);
  return ids.length;
}

/**
 * Одиночная сетевая проверка URL по кнопке пользователя.
 * Не обходит ограничения: это обычный HEAD-запрос, без ретраев и маскировки.
 */
export async function testSourceUrl(url: string): Promise<SourceTestResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);

  try {
    const response = await net.fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      signal: controller.signal,
    });

    const note =
      response.status === 403 || response.status === 405
        ? ' (сайт может запрещать автоматические проверки)'
        : '';

    return {
      reachable: true,
      statusCode: response.status,
      message: `HTTP ${response.status}${note}`,
    };
  } catch (error) {
    const aborted = error instanceof Error && error.name === 'AbortError';
    return {
      reachable: false,
      statusCode: null,
      message: aborted ? 'Превышено время ожидания' : 'Сайт недоступен или запрос заблокирован',
    };
  } finally {
    clearTimeout(timer);
  }
}
