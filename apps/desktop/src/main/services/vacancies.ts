import { shell } from 'electron';
import { clearJobHistory, getJob, listJobs } from '@ai-job-hunter/database';
import type { JobDetail, VacancyListInput, VacancyListResult } from '@shared/contracts';
import { HandlerError } from '../errors';
import { getEvaluationForJob } from './evaluation';
import { getDatabase } from './database';

function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

function parseRequirements(value: string | null): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
}

export async function listVacancies(input: VacancyListInput): Promise<VacancyListResult> {
  const { items, total, totalAll, available } = await listJobs(getDatabase().db, {
    limit: input.limit,
    offset: input.offset,
    ...(input.search ? { search: input.search } : {}),
    ...(input.sourceId ? { sourceId: input.sourceId } : {}),
    ...(input.status ? { statuses: [input.status] } : {}),
  });

  return {
    total,
    totalAll,
    available,
    items: items.map((row) => ({
      id: row.id,
      sourceId: row.sourceId,
      sourceName: row.sourceName,
      title: row.title,
      company: row.company,
      location: row.location,
      workFormat: row.workFormat,
      employmentType: row.employmentType,
      salaryMin: row.salaryMin,
      salaryMax: row.salaryMax,
      salaryCurrency: row.salaryCurrency,
      salaryPeriod: row.salaryPeriod,
      status: row.status,
      applicationAvailable: row.applicationAvailable,
      canonicalUrl: row.canonicalUrl,
      externalId: row.externalId,
      discoveredAt: row.discoveredAt.toISOString(),
    })),
  };
}

export async function getVacancy(id: string): Promise<JobDetail> {
  const row = await getJob(getDatabase().db, id);
  if (!row) {
    throw new HandlerError('NOT_FOUND', 'Вакансия не найдена');
  }

  return {
    id: row.id,
    sourceId: row.sourceId,
    sourceName: row.sourceName,
    title: row.title,
    company: row.company,
    location: row.location,
    workFormat: row.workFormat,
    employmentType: row.employmentType,
    salaryMin: row.salaryMin,
    salaryMax: row.salaryMax,
    salaryCurrency: row.salaryCurrency,
    salaryPeriod: row.salaryPeriod,
    status: row.status,
    applicationAvailable: row.applicationAvailable,
    canonicalUrl: row.canonicalUrl,
    externalId: row.externalId,
    discoveredAt: row.discoveredAt.toISOString(),
    description: row.description ?? '',
    publishedAt: iso(row.publishedAt),
    requirements: parseRequirements(row.requirementsJson),
    duplicateOfId: row.duplicateOfId,
    evaluation: await getEvaluationForJob(row.id),
  };
}

export async function openVacancy(id: string): Promise<{ opened: boolean; message?: string }> {
  const row = await getJob(getDatabase().db, id);
  if (!row) {
    throw new HandlerError('NOT_FOUND', 'Вакансия не найдена');
  }

  try {
    await shell.openExternal(row.canonicalUrl);
    return { opened: true };
  } catch (error) {
    return {
      opened: false,
      message: error instanceof Error ? error.message : 'Не удалось открыть ссылку',
    };
  }
}

export async function clearVacancyHistory(): Promise<{
  jobsDeleted: number;
  scanRunsDeleted: number;
}> {
  return clearJobHistory(getDatabase().db);
}
