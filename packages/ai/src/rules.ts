export const REVIEW_MIN_SCORE = 30;

export interface EvaluationThresholds {
  minMatchScore: number;
  minConfidence: number;
}

export interface EvaluationExclusion {
  ruleId: string;
  label: string;
  matchedTerms: string[];
}

export interface FinalizedDecision {
  category: 'MATCH' | 'REVIEW' | 'REJECT';
  reasons: string[];
  autoApplyEligible: boolean;
}

/**
 * Детерминированные правила поверх LLM: модель даёт оценку, но финальную
 * категорию и право на автоотклик определяет код.
 *
 * Жёсткое исключение всегда даёт REJECT, даже если модель поставила MATCH.
 */
export function finalizeDecision(input: {
  decision: {
    category: 'MATCH' | 'REVIEW' | 'REJECT';
    score: number;
    confidence: number;
    missingMandatoryRequirements: string[];
    requiresHumanReview: boolean;
  };
  thresholds: EvaluationThresholds;
  exclusions: EvaluationExclusion[];
}): FinalizedDecision {
  const reasons = [
    ...input.decision.missingMandatoryRequirements.map(
      (item) => `Не выполнено обязательное требование: ${item}`,
    ),
  ];
  let category: FinalizedDecision['category'];

  if (input.exclusions.length > 0) {
    for (const exclusion of input.exclusions) {
      reasons.push(`Жёсткое исключение «${exclusion.label}»: ${exclusion.matchedTerms.join(', ')}`);
    }
    return { category: 'REJECT', reasons, autoApplyEligible: false };
  }

  // Единая шкала 0–100: категорию определяет score, а не самооценка модели.
  // Небольшие расхождения с вакансией нормальны и не должны отправлять
  // почти все вакансии в REVIEW.
  if (input.decision.score >= input.thresholds.minMatchScore) {
    category = 'MATCH';
  } else if (input.decision.score >= REVIEW_MIN_SCORE) {
    category = 'REVIEW';
  } else {
    category = 'REJECT';
  }

  if (input.decision.confidence < input.thresholds.minConfidence) {
    // Уверенность — это не процент совпадения, а самооценка модели.
    // Она не меняет категорию по шкале score, но предупреждает о сомнениях
    // и не даёт считать вакансию готовой к автоматическим действиям.
    reasons.push('Уверенность модели ниже порога');
  }

  const autoApplyEligible =
    category === 'MATCH' &&
    input.decision.score >= input.thresholds.minMatchScore &&
    input.decision.confidence >= input.thresholds.minConfidence &&
    input.decision.missingMandatoryRequirements.length === 0 &&
    !input.decision.requiresHumanReview &&
    input.exclusions.length === 0;

  return { category, reasons, autoApplyEligible };
}
