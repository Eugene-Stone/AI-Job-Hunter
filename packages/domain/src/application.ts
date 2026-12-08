import type { JobStatus } from './status';

export type FormClassification = 'SIMPLE' | 'COMPLEX' | 'UNSUPPORTED';

export interface ApplicationReadinessInput {
  jobStatus: JobStatus;
  evaluationCategory: 'MATCH' | 'REVIEW' | 'REJECT' | null;
  score: number;
  confidence: number;
  missingMandatoryRequirements: number;
  hardExclusions: number;
  siteEligible: boolean | null;
  formClassification: FormClassification | null;
  hasCoverLetter: boolean;
  hasCv: boolean;
  cvSupportedByForm: boolean;
  allowCoverLetterOnly: boolean;
  adapterSupportsSubmit: boolean;
  autoApplyEnabled: boolean;
  alreadyApplied: boolean;
  limitsReached: boolean;
  thresholds: { minMatchScore: number; minConfidence: number };
}

export type ReadinessCheckId =
  | 'not_applied'
  | 'evaluation_match'
  | 'score'
  | 'confidence'
  | 'mandatory_requirements'
  | 'exclusions'
  | 'site_requirements'
  | 'form_analyzed'
  | 'form_simple'
  | 'cover_letter'
  | 'cv'
  | 'adapter_submit'
  | 'auto_apply_enabled'
  | 'limits';

export interface ReadinessCheck {
  id: ReadinessCheckId;
  ok: boolean;
}

export interface ApplicationReadiness {
  ready: boolean;
  checks: ReadinessCheck[];
}

const APPLIED_STATUSES: JobStatus[] = ['APPLIED', 'APPLIED_MANUALLY'];

/**
 * Детерминированная проверка перед любым откликом. Ни одно условие нельзя
 * «обойти» доверием к модели: всё решает код.
 */
export function evaluateApplicationReadiness(
  input: ApplicationReadinessInput,
): ApplicationReadiness {
  const checks: ReadinessCheck[] = [
    { id: 'not_applied', ok: !input.alreadyApplied && !APPLIED_STATUSES.includes(input.jobStatus) },
    {
      id: 'evaluation_match',
      ok: input.evaluationCategory === 'MATCH',
    },
    {
      id: 'score',
      ok: input.score >= input.thresholds.minMatchScore,
    },
    {
      id: 'confidence',
      ok: input.confidence >= input.thresholds.minConfidence,
    },
    {
      id: 'mandatory_requirements',
      ok: input.missingMandatoryRequirements === 0,
    },
    {
      id: 'exclusions',
      ok: input.hardExclusions === 0,
    },
    {
      id: 'site_requirements',
      ok: input.siteEligible === true,
    },
    {
      id: 'form_analyzed',
      ok: input.formClassification !== null,
    },
    {
      id: 'form_simple',
      ok: input.formClassification === 'SIMPLE',
    },
    {
      id: 'cover_letter',
      ok: input.hasCoverLetter,
    },
    {
      id: 'cv',
      ok: input.cvSupportedByForm ? input.hasCv : input.allowCoverLetterOnly,
    },
    {
      id: 'adapter_submit',
      ok: input.adapterSupportsSubmit,
    },
    {
      id: 'auto_apply_enabled',
      ok: input.autoApplyEnabled,
    },
    {
      id: 'limits',
      ok: !input.limitsReached,
    },
  ];

  return {
    ready: checks.every((check) => check.ok),
    checks,
  };
}
