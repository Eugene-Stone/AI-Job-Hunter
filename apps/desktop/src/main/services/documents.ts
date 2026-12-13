import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, stat, unlink, writeFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { app, dialog } from 'electron';
import { deleteSetting, getSetting, setSetting } from '@ai-vacancy-hunter/database';
import {
  MAX_CV_BYTES,
  PDF_SIGNATURE,
  coverLetterSchema,
  cvMetadataSchema,
  type CoverLetter,
  type CvMetadata,
} from '@ai-vacancy-hunter/domain';
import type { CvActionResult, CvStatus } from '@shared/contracts';
import { logger } from '../logger';
import { importProfileFromPdfBuffer } from './cv-import';
import { getDatabase } from './database';

const CV_KEY = 'documents.cv';
const COVER_LETTER_KEY = 'documents.coverLetter';
const CV_METADATA_SCHEMA = cvMetadataSchema.nullable();

function cvDirectory(): string {
  return join(app.getPath('userData'), 'files', 'cv');
}

function sha256(text: string | Buffer): string {
  return createHash('sha256').update(text).digest('hex');
}

async function readCvMetadata(): Promise<CvMetadata | null> {
  return getSetting(getDatabase().db, CV_KEY, CV_METADATA_SCHEMA, null);
}

export async function getCvStatus(): Promise<CvStatus> {
  const metadata = await readCvMetadata();
  if (!metadata) return { metadata: null, available: false };

  return {
    metadata,
    available: existsSync(join(cvDirectory(), metadata.storedName)),
  };
}

/** Читает сохранённый PDF резюме для локального анализа и генерации письма. */
export async function readCvFile(): Promise<{ metadata: CvMetadata; buffer: Buffer } | null> {
  const metadata = await readCvMetadata();
  if (!metadata) return null;
  const path = join(cvDirectory(), metadata.storedName);
  if (!existsSync(path)) return null;
  return { metadata, buffer: await readFile(path) };
}

export async function pickCv(): Promise<CvActionResult> {
  const selection = await dialog.showOpenDialog({
    title: 'Выберите резюме в формате PDF',
    properties: ['openFile'],
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  });

  const selectedPath = selection.filePaths[0];
  if (selection.canceled || !selectedPath) {
    return { changed: false, status: await getCvStatus(), importedFields: [] };
  }

  try {
    if (extname(selectedPath).toLowerCase() !== '.pdf') {
      return {
        changed: false,
        status: await getCvStatus(),
        message: 'Выбранный файл не является PDF',
        importedFields: [],
      };
    }

    const buffer = await readFile(selectedPath);
    const fileStat = await stat(selectedPath);
    if (buffer.byteLength > MAX_CV_BYTES) {
      return {
        changed: false,
        status: await getCvStatus(),
        message: 'Файл больше 10 МБ',
        importedFields: [],
      };
    }
    if (buffer.subarray(0, PDF_SIGNATURE.length).toString('latin1') !== PDF_SIGNATURE) {
      return {
        changed: false,
        status: await getCvStatus(),
        message: 'Файл не похож на PDF (неверная сигнатура)',
        importedFields: [],
      };
    }

    const digest = sha256(buffer);
    const storedName = `cv-${digest.slice(0, 12)}.pdf`;
    const directory = cvDirectory();
    await mkdir(directory, { recursive: true, mode: 0o700 });

    const previous = await readCvMetadata();
    await writeFile(join(directory, storedName), buffer, { mode: 0o600 });

    if (previous && previous.storedName !== storedName) {
      const previousPath = join(directory, previous.storedName);
      if (existsSync(previousPath)) {
        await unlink(previousPath);
      }
    }

    const now = new Date().toISOString();
    const metadata: CvMetadata = {
      originalName: basename(selectedPath),
      storedName,
      size: buffer.byteLength,
      sha256: digest,
      modifiedAt: fileStat.mtime.toISOString(),
      updatedAt: now,
    };

    await setSetting(getDatabase().db, CV_KEY, CV_METADATA_SCHEMA, metadata);
    logger.info('cv updated', { size: metadata.size });

    let importedFields: string[] = [];
    try {
      const imported = await importProfileFromPdfBuffer(buffer);
      importedFields = imported.fields;
    } catch (error) {
      logger.warn('cv profile import failed', {
        error: error instanceof Error ? error.message : String(error),
      });
    }

    return {
      changed: true,
      status: { metadata, available: true },
      importedFields,
    };
  } catch (error) {
    logger.error('cv import failed', {
      error: error instanceof Error ? error.message : String(error),
    });
    return {
      changed: false,
      status: await getCvStatus(),
      message: 'Не удалось сохранить файл резюме',
      importedFields: [],
    };
  }
}

export async function removeCv(): Promise<CvActionResult> {
  const metadata = await readCvMetadata();

  if (metadata) {
    const path = join(cvDirectory(), metadata.storedName);
    if (existsSync(path)) {
      try {
        await unlink(path);
      } catch (error) {
        logger.warn('cv file removal failed', {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    await deleteSetting(getDatabase().db, CV_KEY);
  }

  return { changed: metadata !== null, status: await getCvStatus(), importedFields: [] };
}

export async function getCoverLetter(): Promise<CoverLetter> {
  return getSetting(getDatabase().db, COVER_LETTER_KEY, coverLetterSchema, {
    text: '',
    hash: '',
    updatedAt: null,
  });
}

export async function saveCoverLetter(text: string): Promise<CoverLetter> {
  const value: CoverLetter = {
    text,
    hash: sha256(text),
    updatedAt: new Date().toISOString(),
  };

  await setSetting(getDatabase().db, COVER_LETTER_KEY, coverLetterSchema, value);
  logger.info('cover letter updated', { characters: text.length, hash: value.hash.slice(0, 12) });
  return value;
}
