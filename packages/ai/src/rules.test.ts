import { describe, expect, it } from 'vitest';
import { finalizeDecision } from './rules';

const thresholds = { minMatchScore: 70, minConfidence: 0.75 };

const baseDecision = {
  category: 'MATCH' as const,
  score: 80,
  confidence: 0.9,
  missingMandatoryRequirements: [] as string[],
  requiresHumanReview: false,
};

describe('finalizeDecision', () => {
  it('keeps a clean MATCH eligible for automation', () => {
    const result = finalizeDecision({
      decision: baseDecision,
      thresholds,
      exclusions: [],
    });

    expect(result.category).toBe('MATCH');
    expect(result.autoApplyEligible).toBe(true);
  });

  it('forces REJECT when a hard exclusion matches, regardless of the model', () => {
    const result = finalizeDecision({
      decision: baseDecision,
      thresholds,
      exclusions: [
        { ruleId: 'military-defense', label: 'Военная тематика', matchedTerms: ['military'] },
      ],
    });

    expect(result.category).toBe('REJECT');
    expect(result.autoApplyEligible).toBe(false);
    expect(result.reasons.join(' ')).toContain('Жёсткое исключение');
  });

  it('keeps MATCH by score even with missing mandatory requirements, but blocks automation', () => {
    const result = finalizeDecision({
      decision: {
        ...baseDecision,
        missingMandatoryRequirements: ['5 years of React'],
      },
      thresholds,
      exclusions: [],
    });

    expect(result.category).toBe('MATCH');
    expect(result.autoApplyEligible).toBe(false);
    expect(result.reasons.join(' ')).toContain('обязательное требование');
  });

  it('warns about low confidence but keeps the score-based category', () => {
    const result = finalizeDecision({
      decision: { ...baseDecision, confidence: 0.5 },
      thresholds,
      exclusions: [],
    });

    expect(result.category).toBe('MATCH');
    expect(result.autoApplyEligible).toBe(false);
    expect(result.reasons.join(' ')).toContain('Уверенность модели ниже порога');
  });

  it('downgrades a score below the MATCH threshold to REVIEW', () => {
    const result = finalizeDecision({
      decision: { ...baseDecision, score: 40 },
      thresholds,
      exclusions: [],
    });

    expect(result.category).toBe('REVIEW');
    expect(result.autoApplyEligible).toBe(false);
  });

  it('respects requiresHumanReview for automation only', () => {
    const result = finalizeDecision({
      decision: { ...baseDecision, requiresHumanReview: true },
      thresholds,
      exclusions: [],
    });

    expect(result.category).toBe('MATCH');
    expect(result.autoApplyEligible).toBe(false);
  });

  it('derives category from the 0..100 score regardless of model category', () => {
    const atThreshold = finalizeDecision({
      decision: { ...baseDecision, category: 'REVIEW', score: 70, confidence: 0.75 },
      thresholds,
      exclusions: [],
    });
    expect(atThreshold.category).toBe('MATCH');

    const aboveReviewMin = finalizeDecision({
      decision: { ...baseDecision, category: 'REJECT', score: 30 },
      thresholds,
      exclusions: [],
    });
    expect(aboveReviewMin.category).toBe('REVIEW');

    const belowReviewMin = finalizeDecision({
      decision: { ...baseDecision, category: 'MATCH', score: 29 },
      thresholds,
      exclusions: [],
    });
    expect(belowReviewMin.category).toBe('REJECT');
  });
});
