import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { migrateLegacyUserData } from './legacy-user-data';

const roots: string[] = [];

function temporaryRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'avh-legacy-user-data-'));
  roots.push(root);
  return root;
}

function seedAppData(directory: string, databaseName = 'app.db'): void {
  mkdirSync(join(directory, 'data'), { recursive: true });
  writeFileSync(join(directory, 'data', databaseName), 'database');
  mkdirSync(join(directory, 'files', 'cv'), { recursive: true });
  writeFileSync(join(directory, 'files', 'cv', 'cv.pdf'), 'cv');
}

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe('migrateLegacyUserData', () => {
  it('renames the legacy directory when the new one does not exist', () => {
    const root = temporaryRoot();
    const legacy = join(root, 'AI Job Hunter');
    const target = join(root, 'AI Vacancy Hunter');
    seedAppData(legacy);

    const result = migrateLegacyUserData(target, ['AI Job Hunter']);

    expect(result).toEqual({ migrated: true, source: legacy });
    expect(existsSync(legacy)).toBe(false);
    expect(existsSync(join(target, 'data', 'app.db'))).toBe(true);
    expect(existsSync(join(target, 'files', 'cv', 'cv.pdf'))).toBe(true);
  });

  it('replaces an empty directory created by Electron', () => {
    const root = temporaryRoot();
    const legacy = join(root, 'AI Job Hunter');
    const target = join(root, 'AI Vacancy Hunter');
    seedAppData(legacy);
    mkdirSync(join(target, 'Cache'), { recursive: true });

    const result = migrateLegacyUserData(target, ['AI Job Hunter']);

    expect(result.migrated).toBe(true);
    expect(existsSync(join(target, 'data', 'app.db'))).toBe(true);
    expect(existsSync(join(target, 'Cache'))).toBe(false);
  });

  it('does not overwrite a directory that already has app data', () => {
    const root = temporaryRoot();
    const legacy = join(root, 'AI Job Hunter');
    const target = join(root, 'AI Vacancy Hunter');
    seedAppData(legacy);
    seedAppData(target, 'new.db');

    const result = migrateLegacyUserData(target, ['AI Job Hunter']);

    expect(result).toEqual({ migrated: false, reason: 'target-has-data' });
    expect(existsSync(join(target, 'data', 'new.db'))).toBe(true);
    expect(existsSync(join(target, 'data', 'app.db'))).toBe(false);
    expect(existsSync(join(legacy, 'data', 'app.db'))).toBe(true);
  });

  it('does nothing when there is no legacy data', () => {
    const root = temporaryRoot();
    const target = join(root, 'AI Vacancy Hunter');

    const result = migrateLegacyUserData(target, ['AI Job Hunter']);

    expect(result).toEqual({ migrated: false, reason: 'no-legacy-data' });
    expect(existsSync(target)).toBe(false);
  });

  it('ignores a legacy directory without app data', () => {
    const root = temporaryRoot();
    const legacy = join(root, 'AI Job Hunter');
    const target = join(root, 'AI Vacancy Hunter');
    mkdirSync(join(legacy, 'Cache'), { recursive: true });

    const result = migrateLegacyUserData(target, ['AI Job Hunter']);

    expect(result).toEqual({ migrated: false, reason: 'no-legacy-data' });
    expect(existsSync(target)).toBe(false);
  });
});
