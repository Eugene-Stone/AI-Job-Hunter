import { describe, expect, it } from 'vitest';
import { evaluateApplicationReadiness, type ApplicationReadinessInput } from './application';

const base: ApplicationReadinessInput = {
  jobStatus: 'MATCH',
  evaluationCategory: 'MATCH',
  score: 80,
  confidence: 0.9,
  missingMandatoryRequirements: 0,
  hardExclusions: 0,
  siteEligible: true,
  formClassification: 'SIMPLE',
  hasCoverLetter: true,
  hasCv: true,
  cvSupportedByForm: true,
  allowCoverLetterOnly: false,
  adapterSupportsSubmit: true,
  autoApplyEnabled: true,
  alreadyApplied: false,
  limitsReached: false,
  thresholds: { minMatchScore: 65, minConfidence: 0.7 },
};

function failed(input: Partial<ApplicationReadinessInput>): string[] {
  return evaluateApplicationReadiness({ ...base, ...input })
    .checks.filter((check) => !check.ok)
    .map((check) => check.id);
}

describe('application readiness', () => {
  it('is ready only when every condition is satisfied', () => {
    const result = evaluateApplicationReadiness(base);
    expect(result.ready).toBe(true);
    expect(result.checks.every((check) => check.ok)).toBe(true);
  });

  it('blocks already applied vacancies and applied statuses', () => {
    expect(failed({ alreadyApplied: true })).toContain('not_applied');
    expect(failed({ jobStatus: 'APPLIED_MANUALLY' })).toContain('not_applied');
  });

  it('requires MATCH, score and confidence thresholds', () => {
    expect(failed({ evaluationCategory: 'REVIEW' })).toContain('evaluation_match');
    expect(failed({ score: 40 })).toContain('score');
    expect(failed({ confidence: 0.3 })).toContain('confidence');
  });

  it('blocks missing mandatory requirements and hard exclusions', () => {
    expect(failed({ missingMandatoryRequirements: 1 })).toContain('mandatory_requirements');
    expect(failed({ hardExclusions: 1 })).toContain('exclusions');
  });

  it('requires site eligibility', () => {
    expect(failed({ siteEligible: null })).toContain('site_requirements');
    expect(failed({ siteEligible: false })).toContain('site_requirements');
  });

  it('requires an analyzed simple form', () => {
    expect(failed({ formClassification: null })).toContain('form_analyzed');
    expect(failed({ formClassification: 'COMPLEX' })).toContain('form_simple');
    expect(failed({ formClassification: 'UNSUPPORTED' })).toContain('form_simple');
  });

  it('requires a cover letter', () => {
    expect(failed({ hasCoverLetter: false })).toContain('cover_letter');
  });

  it('respects CV policy', () => {
    expect(failed({ hasCv: false, cvSupportedByForm: true })).toContain('cv');
    expect(
      failed({ hasCv: false, cvSupportedByForm: false, allowCoverLetterOnly: false }),
    ).toContain('cv');
    expect(
      failed({ hasCv: false, cvSupportedByForm: false, allowCoverLetterOnly: true }),
    ).not.toContain('cv');
  });

  it('blocks unsupported adapters, disabled automation and limits', () => {
    expect(failed({ adapterSupportsSubmit: false })).toContain('adapter_submit');
    expect(failed({ autoApplyEnabled: false })).toContain('auto_apply_enabled');
    expect(failed({ limitsReached: true })).toContain('limits');
  });
});
