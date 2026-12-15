import type { JobStatus } from './status';

export type FormClassification = 'SIMPLE' | 'COMPLEX' | 'UNSUPPORTED';

export interface ApplicationReadinessInput {
  jobStatus: JobStatus;
  roleRelevant: boolean;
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
}

export type ReadinessCheckId =
  | 'not_applied'
  | 'role_relevant'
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
  /** Условие ещё не проверено (например, форма не анализировалась) — не блокер. */
  pending?: boolean;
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
      id: 'role_relevant',
      ok: input.roleRelevant,
    },
    {
      id: 'exclusions',
      ok: input.hardExclusions === 0,
    },
    {
      id: 'site_requirements',
      ok: input.siteEligible === true,
      pending: input.siteEligible === null,
    },
    {
      id: 'form_analyzed',
      ok: input.formClassification !== null,
      pending: input.formClassification === null,
    },
    {
      id: 'form_simple',
      ok: input.formClassification === 'SIMPLE',
      pending: input.formClassification === null,
    },
    {
      id: 'cover_letter',
      ok: input.hasCoverLetter,
    },
    {
      id: 'cv',
      // Наличие CV проверяется независимо от того, проанализирована ли форма.
      // Отклик без CV допускается только для простой формы без загрузки резюме.
      ok:
        input.hasCv ||
        (input.formClassification !== null &&
          !input.cvSupportedByForm &&
          input.allowCoverLetterOnly),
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

/**
 * Релевантность роли для автоматического отклика: frontend/fullstack/React.
 * Пользователь разрешил отправлять такие вакансии даже при неполном совпадении.
 */
export function isRoleRelevant(title: string, description: string): boolean {
  // Стек проверяется отдельным настраиваемым фильтром. Здесь важна только роль:
  // frontend/fullstack/React/JS/TS. HTML/CSS-вакансия без React остаётся ролью.
  const text = `${title}\n${description.slice(0, 4000)}`;
  return /(front[\s-]?end|full[\s-]?stack|react(?:\.?js| native)?|next\.?js|javascript|typescript|web developer|ui developer)/i.test(
    text,
  );
}

/**
 * Рабочий статус после AI-оценки. Вердикт AI (включая REJECT) не перемещает
 * вакансию в «Отклонённые»: он хранится в истории оценки и показывается отдельным
 * бейджем «AI: …». В REJECTED вакансия попадает только по жёсткому исключению
 * (а также по фильтру стека, недоступности или ручному решению — эти случаи
 * обрабатываются отдельно с rejectionKind).
 */
export function jobStatusForEvaluation(
  category: 'MATCH' | 'REVIEW' | 'REJECT',
  options: { roleRelevant?: boolean; hardExclusion: boolean },
): JobStatus {
  if (options.hardExclusion) return 'REJECTED';
  if (category === 'MATCH') return 'MATCH';
  return 'REVIEW';
}
