import { writeFile } from 'node:fs/promises';
import { app, dialog } from 'electron';
import type { DataExportResult } from '@shared/contracts';
import { APP_EDITION } from '@shared/edition';
import { logger } from '../logger';
import { getDbHealth, getDatabase } from './database';
import {
  getAiSettings,
  getBrowserSettings,
  getEvaluationSettings,
  getLimitSettings,
} from './settings';

async function count(query: string): Promise<number> {
  const result = await getDatabase().client.execute(query);
  const value = result.rows[0]?.['c'];
  return typeof value === 'number' ? value : Number(value ?? 0);
}

async function groupCounts(query: string): Promise<Record<string, number>> {
  const result = await getDatabase().client.execute(query);
  const counts: Record<string, number> = {};
  for (const row of result.rows) {
    const key = String(row['key'] ?? 'unknown');
    counts[key] = Number(row['c'] ?? 0);
  }
  return counts;
}

/**
 * Диагностический JSON без секретов и персональных данных: версии, состояние БД,
 * счётчики, настройки без ключей и содержимого профиля/CV.
 */
export async function exportDiagnostics(): Promise<DataExportResult> {
  const date = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const selection = await dialog.showSaveDialog({
    title: 'Диагностика AI Vacancy Hunter',
    defaultPath: `ai-vacancy-hunter-diagnostics-${date}.json`,
    filters: [{ name: 'JSON', extensions: ['json'] }],
  });

  if (selection.canceled || !selection.filePath) {
    return { exported: false, path: null, message: 'Экспорт диагностики отменён' };
  }

  try {
    const [ai, browser, evaluation, limits, health] = await Promise.all([
      getAiSettings(),
      getBrowserSettings(),
      getEvaluationSettings(),
      getLimitSettings(),
      Promise.resolve(getDbHealth()),
    ]);

    const payload = {
      generatedAt: new Date().toISOString(),
      app: {
        name: app.getName(),
        version: app.getVersion(),
        edition: APP_EDITION,
        electron: process.versions.electron ?? null,
        chrome: process.versions.chrome ?? null,
        node: process.versions.node,
        platform: process.platform,
        arch: process.arch,
        packaged: app.isPackaged,
      },
      database: {
        status: health.status,
        schemaVersion: health.schemaVersion,
        migrations: health.appliedMigrations.length,
      },
      counts: {
        jobsByStatus: await groupCounts(
          'SELECT status AS key, count(*) AS c FROM jobs GROUP BY status',
        ),
        applicationsByStatus: await groupCounts(
          'SELECT status AS key, count(*) AS c FROM applications GROUP BY status',
        ),
        sources: await count('SELECT count(*) AS c FROM sources'),
        generatedCoverLetters: await count(
          "SELECT count(*) AS c FROM app_settings WHERE key LIKE 'applications.generatedCoverLetter.%'",
        ),
      },
      settings: {
        ai: { baseUrl: ai.baseUrl, model: ai.model, hasApiKey: ai.hasApiKey },
        browser: {
          engine: browser.engine,
          headless: browser.headless,
          showBackgroundWindow: browser.showBackgroundWindow,
        },
        evaluation: {
          minMatchScore: evaluation.minMatchScore,
          minConfidence: evaluation.minConfidence,
          stackFilterEnabled: evaluation.stackFilter.enabled,
        },
        limits: {
          maxApplicationsPerRun: limits.maxApplicationsPerRun,
          maxApplicationsPerDay: limits.maxApplicationsPerDay,
          allowRealSubmission: limits.allowRealSubmission,
          minActionDelayMs: limits.minActionDelayMs,
          maxActionDelayMs: limits.maxActionDelayMs,
          sourceCooldownMinutes: limits.sourceCooldownMinutes,
          maxPagesPerSource: limits.maxPagesPerSource,
        },
      },
      note: 'No API keys, cookies, CV content, profile data or database rows are included.',
    };

    await writeFile(selection.filePath, JSON.stringify(payload, null, 2), 'utf8');
    logger.info('diagnostics exported', { file: selection.filePath });
    return {
      exported: true,
      path: selection.filePath,
      message: 'Диагностика сохранена',
    };
  } catch (error) {
    logger.error('diagnostics export failed', {
      error: error instanceof Error ? error.message : String(error),
    });
    return {
      exported: false,
      path: null,
      message: `Не удалось сохранить диагностику: ${
        error instanceof Error ? error.message : String(error)
      }`,
    };
  }
}
