import { describe, expect, it } from 'vitest';
import {
  evaluateApplicationReadiness,
  isRoleRelevant,
  jobStatusForEvaluation,
  type ApplicationReadinessInput,
} from './application';

const base: ApplicationReadinessInput = {
  jobStatus: 'MATCH',
  roleRelevant: true,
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

  it('requires a relevant frontend/fullstack/React role', () => {
    expect(failed({ roleRelevant: false })).toContain('role_relevant');
  });

  it('blocks hard exclusions', () => {
    expect(failed({ hardExclusions: 1 })).toContain('exclusions');
  });

  it('recognises frontend, fullstack and React titles', () => {
    expect(isRoleRelevant('Senior React Engineer', '')).toBe(true);
    expect(isRoleRelevant('Full Stack Developer', '')).toBe(true);
    expect(isRoleRelevant('Frontend Developer', '')).toBe(true);
    expect(isRoleRelevant('Sales Manager', 'Work with clients')).toBe(false);
  });

  it('does not reject a frontend role just because another stack is used', () => {
    expect(isRoleRelevant('Angular Developer', 'Frontend on Angular')).toBe(true);
    expect(isRoleRelevant('Frontend Developer', 'Vue.js and Nuxt')).toBe(true);
    expect(isRoleRelevant('Frontend Developer', 'SvelteKit application')).toBe(true);
    expect(isRoleRelevant('Frontend Developer', 'React and legacy Angular')).toBe(true);
    expect(isRoleRelevant('React Native Developer', 'iOS and Android')).toBe(true);
  });

  it('still rejects roles unrelated to frontend/fullstack', () => {
    expect(isRoleRelevant('iOS Developer', 'Swift and UIKit')).toBe(false);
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

  it('marks unverified form checks as pending rather than blocking', () => {
    const result = evaluateApplicationReadiness({ ...base, formClassification: null });
    const pendingIds = result.checks.filter((check) => check.pending).map((check) => check.id);
    expect(pendingIds).toContain('form_analyzed');
    expect(pendingIds).toContain('form_simple');
    expect(result.ready).toBe(false);
  });

  it('requires a cover letter', () => {
    expect(failed({ hasCoverLetter: false })).toContain('cover_letter');
  });

  it('respects CV policy', () => {
    expect(failed({ hasCv: true, formClassification: null })).not.toContain('cv');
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

describe('workflow status after AI evaluation', () => {
  it('does not reject a role-relevant vacancy just because AI said REJECT', () => {
    expect(jobStatusForEvaluation('REJECT', { roleRelevant: true, hardExclusion: false })).toBe(
      'REVIEW',
    );
  });

  it('never rejects a vacancy based only on AI verdict, but honours hard exclusions', () => {
    expect(jobStatusForEvaluation('REJECT', { roleRelevant: false, hardExclusion: false })).toBe(
      'REVIEW',
    );
    expect(jobStatusForEvaluation('MATCH', { roleRelevant: true, hardExclusion: true })).toBe(
      'REJECTED',
    );
  });

  it('keeps MATCH and REVIEW categories', () => {
    expect(jobStatusForEvaluation('MATCH', { roleRelevant: true, hardExclusion: false })).toBe(
      'MATCH',
    );
    expect(jobStatusForEvaluation('REVIEW', { roleRelevant: false, hardExclusion: false })).toBe(
      'REVIEW',
    );
  });
});
