import { describe, expect, it } from 'vitest';
import {
  candidateProfileSchema,
  createEmptyCandidateProfile,
  defaultAiSettings,
  defaultLimitSettings,
  findExclusionMatches,
  sourceCreateSchema,
} from './index';

describe('candidate profile', () => {
  it('starts without hard exclusions', () => {
    const profile = createEmptyCandidateProfile();

    expect(profile.fullName).toBe('');
    expect(profile.workFormats).toEqual(['remote']);
    expect(profile.exclusions).toEqual([]);
  });

  it('does not share exclusion arrays between profiles', () => {
    const first = createEmptyCandidateProfile();
    const second = createEmptyCandidateProfile();

    first.exclusions.push({
      id: 'custom',
      label: 'Custom',
      enabled: true,
      hard: true,
      terms: ['custom-term'],
    });
    expect(second.exclusions).toEqual([]);
  });

  it('rejects malformed URLs', () => {
    expect(() => candidateProfileSchema.parse({ portfolioUrl: 'not-a-url' })).toThrow();
    expect(candidateProfileSchema.parse({ portfolioUrl: '' }).portfolioUrl).toBe('');
    expect(candidateProfileSchema.parse({ githubUrl: 'https://github.com/user' }).githubUrl).toBe(
      'https://github.com/user',
    );
  });

  it('validates years of experience and salary ranges', () => {
    expect(candidateProfileSchema.parse({ yearsExperience: 5 }).yearsExperience).toBe(5);
    expect(() => candidateProfileSchema.parse({ yearsExperience: -1 })).toThrow();
    expect(() => candidateProfileSchema.parse({ minSalary: -10 })).toThrow();
  });
});

describe('settings defaults', () => {
  it('uses Flash as the initial model but keeps provider-neutral settings', () => {
    const ai = defaultAiSettings();
    expect(ai.model).toBe('Flash');
    expect(ai.baseUrl).toBe('https://api.deepseek.com/v1');
  });

  it('uses conservative application limits', () => {
    expect(defaultLimitSettings()).toMatchObject({
      maxApplicationsPerRun: 1,
      maxApplicationsPerDay: 5,
      minActionDelayMs: 3000,
    });
  });
});

describe('source validation', () => {
  it('applies create defaults', () => {
    const parsed = sourceCreateSchema.parse({
      name: 'Test',
      searchUrl: 'https://example.com/jobs',
      adapterKey: 'generic',
    });

    expect(parsed.enabled).toBe(true);
    expect(parsed.scanIntervalMinutes).toBe(120);
    expect(parsed.notes).toBe('');
  });

  it('rejects a non-http URL', () => {
    expect(() =>
      sourceCreateSchema.parse({
        name: 'Test',
        searchUrl: 'javascript:alert(1)',
        adapterKey: 'generic',
      }),
    ).toThrow();
  });
});

describe('exclusions from profile settings', () => {
  it('honours a customised exclusion rule', () => {
    const profile = createEmptyCandidateProfile();
    profile.exclusions.push({
      id: 'custom-rule',
      label: 'Custom',
      enabled: true,
      hard: true,
      terms: ['defense', 'drones'],
    });

    expect(findExclusionMatches('Defense systems', profile.exclusions)).toHaveLength(1);
    expect(findExclusionMatches('Frontend developer', profile.exclusions)).toHaveLength(0);
  });
});
