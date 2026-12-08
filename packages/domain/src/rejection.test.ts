import { describe, expect, it } from 'vitest';
import { buildRejectionReason } from './rejection';

const base = {
  hardExclusions: [],
  reviewReason: null,
  evaluationCategory: null,
  evaluationReasons: [],
  evaluationHardExclusions: [],
  applicationAvailable: false,
};

describe('rejection reason', () => {
  it('prioritises a hard exclusion', () => {
    expect(
      buildRejectionReason({
        ...base,
        hardExclusions: [{ label: 'Военная тематика', terms: ['батальйон'] }],
      }),
    ).toContain('батальйон');
  });

  it('uses the review queue reason', () => {
    expect(
      buildRejectionReason({
        ...base,
        reviewReason: 'Профиль не соответствует требованиям: регион Ирландия',
      }),
    ).toContain('Ирландия');
  });

  it('uses the AI rejection reason', () => {
    expect(
      buildRejectionReason({
        ...base,
        applicationAvailable: true,
        evaluationCategory: 'REJECT',
        evaluationReasons: ['Не подходит по грейду'],
      }),
    ).toBe('Не подходит по грейду');
  });

  it('explains an unavailable application form', () => {
    expect(buildRejectionReason(base)).toContain('нет формы');
  });
});
