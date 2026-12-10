export interface StackFilterSettings {
  enabled: boolean;
  /** Справочник навыков кандидата. */
  skills: string[];
  /** Хотя бы одна из этих технологий должна быть в вакансии при триггере. */
  requiredTechnologies: string[];
  /** Технологии, запускающие дополнительную проверку. */
  undesirableTechnologies: string[];
}

export interface StackFilterResult {
  rejected: boolean;
  reason: string | null;
  matchedUndesirable: string[];
  matchedRequired: string[];
}

/**
 * Короткие псевдонимы для технологий, которые в вакансиях пишут по-разному:
 * Next.js / NextJS, Vue.js / Vue, .NET / dotnet, iOS / Swift.
 */
const TECHNOLOGY_ALIASES: Record<string, string> = {
  'next.js': String.raw`\bnext[\s.]?js\b`,
  nextjs: String.raw`\bnext[\s.]?js\b`,
  'vue.js': String.raw`\bvue(?:[\s.]?js)?\b`,
  vuejs: String.raw`\bvue(?:[\s.]?js)?\b`,
  vue: String.raw`\bvue(?:[\s.]?js)?\b`,
  '.net': String.raw`\b(?:\.net|dotnet)\b`,
  dotnet: String.raw`\b(?:\.net|dotnet)\b`,
  ios: String.raw`\b(?:ios|swift(?:ui)?)\b`,
  // Не считаем обычный английский глагол «go» технологией.
  go: String.raw`\bgolang\b|\bgo(?=\s*[/,+&]|\s+(?:developer|engineer|programming|language|lang)\b)`,
  golang: String.raw`\bgolang\b|\bgo(?=\s*[/,+&]|\s+(?:developer|engineer|programming|language|lang)\b)`,
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function technologyPattern(name: string): RegExp {
  const trimmed = name.trim();
  const alias = TECHNOLOGY_ALIASES[trimmed.toLowerCase()];
  if (alias) return new RegExp(alias, 'i');

  const escaped = escapeRegExp(trimmed)
    .replace(/\\\./g, '[\\s.]?')
    .replace(/\\-/g, '[\\s-]?')
    .replace(/\s+/g, '[\\s-]?');
  const leading = /^\w/u.test(trimmed) ? '\\b' : '';
  const trailing = /\w$/u.test(trimmed) ? '\\b' : '(?![\\w])';
  return new RegExp(`${leading}${escaped}${trailing}`, 'i');
}

function uniqueTechnologies(names: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const name of names) {
    const trimmed = name.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

/** Возвращает технологии из списка, которые встречаются в тексте вакансии. */
export function matchTechnologies(technologies: readonly string[], text: string): string[] {
  return uniqueTechnologies(technologies).filter((technology) =>
    technologyPattern(technology).test(text),
  );
}

/**
 * Настраиваемый фильтр стека.
 *
 * Если в вакансии есть нежелательная технология, вакансия проходит только при
 * наличии хотя бы одной обязательной технологии. Если триггеров нет — правило
 * не применяется. Отсутствие React/Next.js само по себе ничего не отклоняет.
 */
export function evaluateStackFilter(
  title: string,
  description: string,
  settings: StackFilterSettings,
): StackFilterResult {
  if (!settings.enabled) {
    return { rejected: false, reason: null, matchedUndesirable: [], matchedRequired: [] };
  }

  const text = `${title}\n${description.slice(0, 6000)}`;
  const matchedUndesirable = matchTechnologies(settings.undesirableTechnologies, text);
  if (matchedUndesirable.length === 0) {
    return { rejected: false, reason: null, matchedUndesirable: [], matchedRequired: [] };
  }

  const matchedRequired = matchTechnologies(settings.requiredTechnologies, text);
  if (matchedRequired.length > 0) {
    return {
      rejected: false,
      reason: null,
      matchedUndesirable,
      matchedRequired,
    };
  }

  const requiredLabel = uniqueTechnologies(settings.requiredTechnologies).join(', ');
  const reason = requiredLabel
    ? `Не подходит стек: ${matchedUndesirable.join(', ')}. В вакансии нет: ${requiredLabel}.`
    : `Не подходит стек: ${matchedUndesirable.join(', ')}. В вакансии нет обязательных технологий.`;

  return {
    rejected: true,
    reason,
    matchedUndesirable,
    matchedRequired: [],
  };
}
