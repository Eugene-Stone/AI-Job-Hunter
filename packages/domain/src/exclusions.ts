/**
 * Жёсткие исключения (hard exclusions).
 *
 * Проверяются детерминированно, до и независимо от LLM. Совпадение включённого правила
 * с `hard: true` означает: вакансия не может быть откликнута автоматически, даже если
 * модель поставила высокий score. Это защита от ошибок модели и prompt injection.
 *
 * Термин с `*` на конце — совпадение по началу слова (для языков с окончаниями:
 * «військов*» → «військовий», «військова»). Термин без `*` — точное слово.
 */
import { z } from 'zod';

export interface ExclusionRule {
  id: string;
  label: string;
  enabled: boolean;
  hard: boolean;
  terms: string[];
}

export const exclusionRuleSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).max(200),
  enabled: z.boolean(),
  hard: z.boolean(),
  terms: z.array(z.string().min(1).max(100)).min(1),
});

export interface ExclusionMatch {
  ruleId: string;
  label: string;
  hard: boolean;
  matchedTerms: string[];
}

const MILITARY_TERMS = [
  // English
  'military',
  'defence',
  'defense',
  'deftech',
  'def tech',
  'armed forces',
  'warfare',
  'combat',
  'weapon*',
  'ammunition',
  'munition*',
  'missile*',
  'artillery',
  'battlefield',
  'war',
  // Ukrainian / Russian
  'військов*',
  'военн*',
  'збройн*',
  'озброєнн*',
  'вооружен*',
  'армія',
  'армії',
  'армия',
  'армии',
  'боєприпас*',
  'боеприпас*',
  'мобілізац*',
  'мобилизац*',
  'бпла',
  'батальйон*',
  'battalion*',
  'бригад*',
  'зсу',
  'всу',
  'тероборон*',
  'безпілотник*',
  'беспилотник*',
  'Мадяра',
  'птахи Мадяра',
  'птахимадяра',
];

export const DEFAULT_EXCLUSION_RULES: readonly ExclusionRule[] = [
  {
    id: 'military-defense',
    label: 'Военная тематика и оборонная промышленность',
    enabled: true,
    hard: true,
    terms: MILITARY_TERMS,
  },
];

function normalize(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function termPattern(term: string): RegExp {
  const normalized = normalize(term).trim();
  const isPrefix = normalized.endsWith('*');
  const body = escapeRegExp(isPrefix ? normalized.slice(0, -1) : normalized);
  // Левая граница: термин не должен начинаться внутри другого слова.
  // Для префиксов правая граница не ставится, чтобы ловить окончания.
  const right = isPrefix ? '' : '(?![\\p{L}\\p{N}])';
  return new RegExp(`(?<![\\p{L}\\p{N}])${body}${right}`, 'u');
}

/**
 * Возвращает все совпавшие правила. Пустой массив — исключений не найдено.
 * Отключённые правила игнорируются.
 */
export function findExclusionMatches(
  text: string,
  rules: readonly ExclusionRule[] = DEFAULT_EXCLUSION_RULES,
): ExclusionMatch[] {
  const haystack = normalize(text);
  if (haystack.trim().length === 0) {
    return [];
  }

  const matches: ExclusionMatch[] = [];
  for (const rule of rules) {
    if (!rule.enabled) continue;

    const matchedTerms: string[] = [];
    for (const term of rule.terms) {
      if (termPattern(term).test(haystack)) {
        matchedTerms.push(term);
      }
    }

    if (matchedTerms.length > 0) {
      matches.push({
        ruleId: rule.id,
        label: rule.label,
        hard: rule.hard,
        matchedTerms,
      });
    }
  }

  return matches;
}

export function hasHardExclusion(
  text: string,
  rules: readonly ExclusionRule[] = DEFAULT_EXCLUSION_RULES,
): boolean {
  return findExclusionMatches(text, rules).some((match) => match.hard);
}
