import { describe, expect, it } from 'vitest';
import { finalizeDecision } from './rules';

const thresholds = { minMatchScore: 65, minConfidence: 0.7 };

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

  it('downgrades MATCH with missing mandatory requirements to REVIEW', () => {
    const result = finalizeDecision({
      decision: {
        ...baseDecision,
        missingMandatoryRequirements: ['5 years of React'],
      },
      thresholds,
      exclusions: [],
    });

    expect(result.category).toBe('REVIEW');
    expect(result.autoApplyEligible).toBe(false);
    expect(result.reasons.join(' ')).toContain('обязательное требование');
  });

  it('downgrades low confidence to REVIEW', () => {
    const result = finalizeDecision({
      decision: { ...baseDecision, confidence: 0.5 },
      thresholds,
      exclusions: [],
    });

    expect(result.category).toBe('REVIEW');
    expect(result.autoApplyEligible).toBe(false);
  });

  it('downgrades a low score to REVIEW', () => {
    const result = finalizeDecision({
      decision: { ...baseDecision, score: 40 },
      thresholds,
      exclusions: [],
    });

    expect(result.category).toBe('REVIEW');
  });

  it('respects requiresHumanReview', () => {
    const result = finalizeDecision({
      decision: { ...baseDecision, requiresHumanReview: true },
      thresholds,
      exclusions: [],
    });

    expect(result.category).toBe('REVIEW');
    expect(result.autoApplyEligible).toBe(false);
  });

  it('never upgrades REVIEW or REJECT', () => {
    for (const category of ['REVIEW', 'REJECT'] as const) {
      const result = finalizeDecision({
        decision: { ...baseDecision, category },
        thresholds,
        exclusions: [],
      });
      expect(result.category).toBe(category);
      expect(result.autoApplyEligible).toBe(false);
    }
  });
});
