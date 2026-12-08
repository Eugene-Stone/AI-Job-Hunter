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
  let category = input.decision.category;

  if (input.exclusions.length > 0) {
    for (const exclusion of input.exclusions) {
      reasons.push(`Жёсткое исключение «${exclusion.label}»: ${exclusion.matchedTerms.join(', ')}`);
    }
    return { category: 'REJECT', reasons, autoApplyEligible: false };
  }

  if (category === 'MATCH') {
    if (input.decision.missingMandatoryRequirements.length > 0) {
      category = 'REVIEW';
      reasons.push('Есть невыполненные обязательные требования');
    }
    if (input.decision.confidence < input.thresholds.minConfidence) {
      category = 'REVIEW';
      reasons.push('Уверенность модели ниже порога');
    }
    if (input.decision.score < input.thresholds.minMatchScore) {
      category = 'REVIEW';
      reasons.push('Score ниже порога для автоматического решения');
    }
    if (input.decision.requiresHumanReview) {
      category = 'REVIEW';
      reasons.push('Модель запросила ручную проверку');
    }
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
