import { describe, expect, it } from 'vitest';
import { createEmptyCandidateProfile } from './profile';
import { extractResumeData, mergeResumeIntoProfile } from './resume';

const resume = `Yevhen Kameniev
Frontend / Fullstack Developer
Kyiv, Ukraine
Email: yevhen@example.com
Phone: +380 50 123 4567
GitHub: https://github.com/Eugene-Stone
Portfolio: https://eugene-stone.great-site.net
English: B2
10 years of commercial experience.
Skills: React, Next.js, TypeScript, JavaScript, HTML, CSS, Redux, Tailwind CSS,
Strapi, Payload CMS, Git.`;

describe('resume text extraction', () => {
  it('extracts confident fields from resume text', () => {
    const data = extractResumeData(resume);

    expect(data.fullName).toBe('Yevhen Kameniev');
    expect(data.email).toBe('yevhen@example.com');
    expect(data.phone).toContain('+380');
    expect(data.location).toBe('Kyiv, Ukraine');
    expect(data.githubUrl).toBe('https://github.com/Eugene-Stone');
    expect(data.portfolioUrl).toBe('https://eugene-stone.great-site.net');
    expect(data.englishLevel).toBe('B2');
    expect(data.yearsExperience).toBe(10);
    expect(data.desiredTitles).toContain('Fullstack Developer');
    expect(data.mainTechnologies).toEqual(
      expect.arrayContaining(['React', 'Next.js', 'TypeScript']),
    );
    expect(data.cmsExperience).toEqual(expect.arrayContaining(['Strapi', 'Payload CMS']));
  });

  it('understands Ukrainian level wording and ignores messenger links for portfolio', () => {
    const data = extractResumeData(
      'Англійська: Intermediate (B1). Понад 10 роками комерційного досвіду. Telegram: https://t.me/user Portfolio: https://example.com/work',
    );

    expect(data.englishLevel).toBe('B1');
    expect(data.yearsExperience).toBe(10);
    expect(data.portfolioUrl).toBe('https://example.com/work');
  });

  it('does not invent fields that are absent', () => {
    const data = extractResumeData('Some text without contacts or technologies');

    expect(data.email).toBe('');
    expect(data.phone).toBe('');
    expect(data.yearsExperience).toBeNull();
    expect(data.mainTechnologies).toEqual([]);
  });
});

describe('resume merge', () => {
  it('fills empty fields and preserves manual values', () => {
    const profile = createEmptyCandidateProfile();
    profile.email = 'manual@example.com';
    profile.mainTechnologies = ['Vue'];

    const result = mergeResumeIntoProfile(profile, extractResumeData(resume));

    expect(result.profile.email).toBe('manual@example.com');
    expect(result.profile.fullName).toBe('Yevhen Kameniev');
    expect(result.profile.mainTechnologies).toContain('Vue');
    expect(result.profile.mainTechnologies).toContain('React');
    expect(result.fields).not.toContain('email');
    expect(result.fields).toContain('fullName');
  });

  it('never removes existing exclusions', () => {
    const profile = createEmptyCandidateProfile();
    profile.exclusions.push({
      id: 'custom-rule',
      label: 'Личное правило',
      enabled: true,
      hard: true,
      terms: ['example-term'],
    });
    const result = mergeResumeIntoProfile(profile, extractResumeData(resume));

    expect(result.profile.exclusions).toHaveLength(1);
    expect(result.profile.exclusions[0]?.id).toBe('custom-rule');
    expect(result.profile.exclusions[0]?.enabled).toBe(true);
  });
});
