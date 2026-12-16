import { createHash } from 'node:crypto';
import { getSetting, setSetting, getJob } from '@ai-vacancy-hunter/database';
import type { CoverLetter } from '@ai-vacancy-hunter/domain';
import {
  AIError,
  MAX_COVER_LETTER_CHARACTERS_LIMIT,
  OpenAICompatibleProvider,
  type CoverLetterLanguage,
  type CoverLetterRejectionReason,
  collectCoverLetterLinks,
  finalizeCoverLetterText,
  matchesCoverLetterLanguage,
  isCompleteCoverLetter,
  isEchoOfCoverLetter,
  isOpenRouterFreeModel,
  isPlausibleCoverLetter,
} from '@ai-vacancy-hunter/ai';
import type { GeneratedCoverLetter } from '@shared/contracts';
import { z } from 'zod';
import { HandlerError } from '../errors';
import { logger } from '../logger';
import { getDatabase } from './database';
import { extractCvTextFromPdf } from './cv-import';
import { getCoverLetter, readCvFile } from './documents';
import { getProfile } from './profile';
import { getAiRuntimeConfig, getCoverLetterSettings } from './settings';

const provider = new OpenAICompatibleProvider();
const PROVIDER_NAME = 'openai-compatible';
const FREE_TIMEOUT_MS = 90_000;

const storedCoverLetterSchema = z.object({
  jobId: z.string(),
  text: z.string().max(MAX_COVER_LETTER_CHARACTERS_LIMIT),
  model: z.string(),
  generatedAt: z.string(),
  durationMs: z.number().int().nonnegative().nullable().default(null),
  hash: z.string(),
});

type StoredCoverLetter = z.infer<typeof storedCoverLetterSchema>;

const storedCoverLetterNullableSchema = storedCoverLetterSchema.nullable();

function storageKey(jobId: string): string {
  return `applications.generatedCoverLetter.${jobId}`;
}

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

function toDto(stored: StoredCoverLetter): GeneratedCoverLetter {
  return {
    jobId: stored.jobId,
    text: stored.text,
    model: stored.model,
    generatedAt: stored.generatedAt,
    durationMs: stored.durationMs ?? null,
  };
}

/** Ранее сформированное письмо для вакансии, если оно уже сохранено. */
export async function getSavedGeneratedCoverLetter(
  jobId: string,
): Promise<GeneratedCoverLetter | null> {
  const stored = await getSetting(
    getDatabase().db,
    storageKey(jobId),
    storedCoverLetterNullableSchema,
    null,
  );
  // Защита от старых «писем», в которые попал текст промпта или инструкции:
  // такое письмо нельзя показывать и тем более отправлять.
  return stored && isPlausibleCoverLetter(stored.text) ? toDto(stored) : null;
}

/**
 * Формирует индивидуальное сопроводительное письмо по вакансии, резюме,
 * профилю и базовому письму из настроек. Результат сохраняется для вакансии
 * и переиспользуется пробным/реальным/пакетным откликом.
 */
export async function generateCoverLetterForJob(
  jobId: string,
  language: CoverLetterLanguage = 'auto',
): Promise<GeneratedCoverLetter> {
  const db = getDatabase().db;
  const job = await getJob(db, jobId);
  if (!job) throw new HandlerError('NOT_FOUND', 'Вакансия не найдена');

  const startedAt = Date.now();

  const cv = await readCvFile();
  if (!cv) {
    throw new HandlerError(
      'UNAVAILABLE',
      'Резюме (CV) не загружено. Загрузите PDF в разделе «Профиль и документы».',
    );
  }

  const base = await getCoverLetter();
  if (base.text.trim().length === 0) {
    throw new HandlerError(
      'UNAVAILABLE',
      'Сопроводительное письмо в профиле не заполнено. Оно нужно как основа для генерации.',
    );
  }

  let cvText = '';
  try {
    cvText = await extractCvTextFromPdf(cv.buffer);
  } catch (error) {
    logger.warn('cv text extraction failed for cover letter', {
      jobId,
      error: error instanceof Error ? error.message : String(error),
    });
  }

  // Если в базовом письме оказались инструкции/заметки вместо текста, не
  // отправляем их модели: иначе она отвечает эхом вместо письма.
  const baseText = isPlausibleCoverLetter(base.text) ? base.text : '';

  const profile = await getProfile();
  const links = collectCoverLetterLinks({
    linkedinUrl: profile.linkedinUrl,
    githubUrl: profile.githubUrl,
    portfolioUrl: profile.portfolioUrl,
    cvText,
  });

  const runtimeConfig = await getAiRuntimeConfig();
  const freeTier = isOpenRouterFreeModel(runtimeConfig.baseUrl, runtimeConfig.model);
  const config = freeTier ? { ...runtimeConfig, timeoutMs: FREE_TIMEOUT_MS } : runtimeConfig;
  const letterSettings = await getCoverLetterSettings();
  const maxCharacters = letterSettings.maxCharacters;

  let text: string | null = null;
  let rejectionReason: CoverLetterRejectionReason | undefined;
  try {
    // До двух попыток: модель иногда отвечает эхом промпта/инструкций,
    // не на языке вакансии или не укладывается в лимит длины. Такой ответ
    // не сохраняем и не отправляем.
    for (let attempt = 0; attempt < 2 && !text; attempt += 1) {
      const result = await provider.generateCoverLetter(
        {
          vacancy: {
            title: job.title,
            company: job.company,
            location: job.location,
            url: job.canonicalUrl,
            description: job.description ?? '',
          },
          candidate: {
            fullName: profile.fullName,
            location: profile.location,
            seniority: profile.seniority,
            yearsExperience: profile.yearsExperience,
            englishLevel: profile.englishLevel,
            desiredTitles: profile.desiredTitles,
            mainTechnologies: profile.mainTechnologies,
            additionalTechnologies: profile.additionalTechnologies,
          },
          cvText,
          baseCoverLetter: baseText,
          links,
          maxCharacters,
          attempt,
          ...(rejectionReason ? { rejectionReason } : {}),
          language,
        },
        config,
      );

      const candidate = finalizeCoverLetterText(result.text, links, maxCharacters);
      const languageMatches = matchesCoverLetterLanguage(
        candidate,
        language,
        job.description ?? '',
      );
      const plausible = isPlausibleCoverLetter(candidate);
      const complete = isCompleteCoverLetter(candidate);
      const echo = isEchoOfCoverLetter(candidate, baseText);
      const valid = plausible && complete && !echo && languageMatches;

      if (valid) {
        text = candidate;
      } else {
        const oversized = result.text.trim().length > maxCharacters;
        rejectionReason = !plausible
          ? 'implausible'
          : !complete
            ? oversized
              ? 'too-long'
              : 'incomplete'
            : echo
              ? 'echo'
              : 'language';
        logger.warn('cover letter rejected by validation', {
          jobId,
          attempt,
          characters: candidate.length,
          maxCharacters,
          reason: rejectionReason,
          plausible,
          complete,
          echo,
          languageMatches,
        });
      }
    }
  } catch (error) {
    if (error instanceof AIError) {
      if (error.code === 'RATE_LIMIT') {
        throw new HandlerError(
          'UNAVAILABLE',
          'Провайдер ограничил частоту запросов (429). Повторите генерацию позже.',
        );
      }
      if (
        error.code === 'AUTH' ||
        error.code === 'BAD_REQUEST' ||
        error.code === 'NOT_FOUND' ||
        error.code === 'INVALID_RESPONSE'
      ) {
        throw new HandlerError('UNAVAILABLE', error.message);
      }
      throw new HandlerError('UNAVAILABLE', `Не удалось сформировать письмо: ${error.message}`);
    }
    throw new HandlerError(
      'UNAVAILABLE',
      `Не удалось сформировать письмо: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  if (!text) {
    throw new HandlerError(
      'UNAVAILABLE',
      'AI не смог сформировать корректное письмо: ответ получился незавершённым, слишком длинным или не на языке вакансии. Попробуйте ещё раз или измените максимальную длину письма в настройках.',
    );
  }

  const durationMs = Date.now() - startedAt;
  const stored: StoredCoverLetter = {
    jobId,
    text,
    model: config.model,
    generatedAt: new Date().toISOString(),
    durationMs,
    hash: sha256(text),
  };
  await setSetting(db, storageKey(jobId), storedCoverLetterSchema, stored);

  logger.info('cover letter generated', {
    jobId,
    characters: text.length,
    links: links.length,
    provider: PROVIDER_NAME,
    language,
    durationMs,
  });

  return toDto(stored);
}

/**
 * Ручная правка уже сформированного письма. Разрешена только для активных
 * вакансий: отправленные, отклонённые и недоступные остаются только для чтения.
 */
export async function saveGeneratedCoverLetter(
  jobId: string,
  text: string,
): Promise<GeneratedCoverLetter> {
  const db = getDatabase().db;
  const job = await getJob(db, jobId);
  if (!job) throw new HandlerError('NOT_FOUND', 'Вакансия не найдена');

  if (
    !['DISCOVERED', 'MATCH', 'REVIEW'].includes(job.status) ||
    job.applicationAvailable === false
  ) {
    throw new HandlerError(
      'UNAVAILABLE',
      'Письмо можно редактировать только для активных вакансий',
    );
  }

  const existing = await getSetting(db, storageKey(jobId), storedCoverLetterNullableSchema, null);
  if (!existing) {
    throw new HandlerError('UNAVAILABLE', 'Сначала сформируйте письмо');
  }

  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (normalized.length === 0) {
    throw new HandlerError('UNAVAILABLE', 'Письмо не может быть пустым');
  }
  const { maxCharacters } = await getCoverLetterSettings();
  if (normalized.length > maxCharacters) {
    throw new HandlerError('UNAVAILABLE', `Письмо длиннее ${maxCharacters} символов`);
  }

  const stored: StoredCoverLetter = {
    ...existing,
    text: normalized,
    generatedAt: new Date().toISOString(),
    hash: sha256(normalized),
  };
  await setSetting(db, storageKey(jobId), storedCoverLetterSchema, stored);
  logger.info('cover letter edited', { jobId, characters: normalized.length });

  return toDto(stored);
}

/**
 * Письмо для отправки отклика. Если для вакансии уже сформировано
 * индивидуальное письмо — используется оно, иначе берётся письмо из настроек
 * профиля. Автоматическая генерация здесь не выполняется.
 */
export async function resolveApplicationCoverLetter(jobId: string): Promise<CoverLetter> {
  const saved = await getSavedGeneratedCoverLetter(jobId);
  if (saved) {
    return {
      text: saved.text,
      hash: sha256(saved.text),
      updatedAt: saved.generatedAt,
    };
  }
  return getCoverLetter();
}
