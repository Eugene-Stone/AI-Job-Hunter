export type RejectionKind = 'AI' | 'HARD' | 'STACK' | 'UNAVAILABLE' | 'USER';

export interface RejectionReasonInput {
  /** Жёсткие исключения, найденные детерминированно по заголовку/компании. */
  hardExclusions: Array<{ label: string; terms: string[] }>;
  reviewReason: string | null;
  evaluationCategory: 'MATCH' | 'REVIEW' | 'REJECT' | null;
  evaluationReasons: string[];
  evaluationHardExclusions: string[];
  applicationAvailable: boolean | null;
}

/**
 * Короткая человекочитаемая причина отклонения для списка вакансий.
 * Приоритет: жёсткое исключение → причина из ручного разбора → оценка AI →
 * недоступность формы отклика.
 */
export function buildRejectionReason(input: RejectionReasonInput): string {
  const hard = input.hardExclusions[0];
  if (hard) {
    const terms = hard.terms.length > 0 ? `: ${hard.terms.join(', ')}` : '';
    return `Жёсткое исключение «${hard.label}»${terms}`;
  }

  if (input.reviewReason && input.reviewReason.trim()) {
    return input.reviewReason.trim();
  }

  if (input.evaluationHardExclusions.length > 0 && input.evaluationReasons.length > 0) {
    return input.evaluationReasons[0] ?? 'Жёсткое исключение';
  }

  if (input.evaluationCategory === 'REJECT' && input.evaluationReasons.length > 0) {
    return input.evaluationReasons[0] ?? 'AI отклонил вакансию';
  }

  if (input.applicationAvailable === false) {
    return 'Отклик недоступен: нет формы/кнопки или не выполнены требования сайта (страна, язык, зарплата).';
  }

  return 'Отклонена без подробной причины.';
}
