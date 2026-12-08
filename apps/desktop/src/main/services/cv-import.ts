import { readFile } from 'node:fs/promises';
import { getCandidateProfile, saveCandidateProfile } from '@ai-job-hunter/database';
import {
  extractResumeData,
  mergeResumeIntoProfile,
  type CandidateProfile,
} from '@ai-job-hunter/domain';
import { logger } from '../logger';
import { getDatabase } from './database';

export interface CvImportResult {
  profile: CandidateProfile;
  fields: string[];
}

async function extractPdfText(data: Uint8Array): Promise<string> {
  // unpdf использует serverless-сборку PDF.js и не требует нативных модулей.
  const { extractText, getDocumentProxy } = await import('unpdf');
  const pdf = await getDocumentProxy(data);

  try {
    const result = await extractText(pdf, { mergePages: true });
    return Array.isArray(result.text) ? result.text.join('\n') : result.text;
  } finally {
    await pdf.loadingTask.destroy();
  }
}

/**
 * Извлекает текст PDF локально и дополняет профиль. Текст резюме не уходит
 * в LLM и не сохраняется целиком; в БД попадают только поля профиля.
 */
export async function importProfileFromPdfBuffer(buffer: Uint8Array): Promise<CvImportResult> {
  const text = await extractPdfText(buffer);
  const extracted = extractResumeData(text);
  const db = getDatabase().db;

  const current = await getCandidateProfile(db);
  const { profile, fields } = mergeResumeIntoProfile(current, extracted);

  if (fields.length > 0) {
    await saveCandidateProfile(db, profile);
  }

  logger.info('cv profile import', { fields, textLength: text.length });
  return { profile, fields };
}

export async function importProfileFromPdfFile(filePath: string): Promise<CvImportResult> {
  const buffer = await readFile(filePath);
  return importProfileFromPdfBuffer(buffer);
}
