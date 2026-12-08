import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EXCLUSION_RULES,
  findExclusionMatches,
  hasHardExclusion,
  type ExclusionRule,
} from './exclusions';

describe('hard exclusions', () => {
  it('blocks military and defense vacancies in English', () => {
    const texts = [
      'Senior Frontend Developer (Defense Tech)',
      'React engineer for a military drone program',
      'We build ammunition tracking software',
      'Work with the armed forces on a new platform',
      'DefTech startup is hiring a UI developer',
    ];

    for (const text of texts) {
      expect(hasHardExclusion(text), text).toBe(true);
    }
  });

  it('blocks Ukrainian and Russian wording', () => {
    const texts = [
      'Frontend розробник у військовий проєкт',
      'Розробка ПЗ для Збройних Сил',
      'Проєкт у сфері озброєння',
      'Робота над безпілотниками',
      'Разработка ПО для военной промышленности',
    ];

    for (const text of texts) {
      expect(hasHardExclusion(text), text).toBe(true);
    }
  });

  it('matches word stems without breaking ordinary words', () => {
    expect(hasHardExclusion('військова промисловість')).toBe(true);
    expect(hasHardExclusion('Frontend developer with a defensive security mindset')).toBe(false);
    expect(hasHardExclusion('Software for warehouse logistics')).toBe(false);
    expect(hasHardExclusion('Warning systems for wind farms')).toBe(false);
  });

  it('reports which rule and terms matched', () => {
    const matches = findExclusionMatches('Military communications platform');
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({
      ruleId: 'military-defense',
      hard: true,
    });
    expect(matches[0]?.matchedTerms).toContain('military');
  });

  it('ignores disabled rules', () => {
    const rules: ExclusionRule[] = [{ ...DEFAULT_EXCLUSION_RULES[0]!, enabled: false }];
    expect(findExclusionMatches('Military communications platform', rules)).toEqual([]);
  });

  it('returns an empty list for empty text', () => {
    expect(findExclusionMatches('   ')).toEqual([]);
  });
});
