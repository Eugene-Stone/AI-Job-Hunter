const REACT_PATTERN = /\breact(?:\s*native|\.?js)?\b|\bnext\.?js\b/i;

const UNSUPPORTED_STACKS: Array<{ label: string; pattern: RegExp }> = [
  { label: 'Angular', pattern: /\bangular(?:\.?js)?\b/i },
  { label: 'Vue.js', pattern: /\bvue(?:\.?js)?\b|\bnuxt(?:\.?js)?\b/i },
  { label: 'Svelte', pattern: /\bsvelte(?:kit)?\b/i },
  { label: 'iOS', pattern: /\bios\b|\bswift(?:ui)?\b/i },
  { label: 'Laravel', pattern: /\blaravel\b/i },
  { label: 'Shopify', pattern: /\bshopify\b/i },
  { label: 'Java', pattern: /\bjava\b/i },
  {
    label: 'Go',
    pattern: /\bgolang\b|\bgo(?=\s*[/,+&]|\s+(?:developer|engineer|programming|language|lang)\b)/i,
  },
  { label: 'Python', pattern: /\bpython\b/i },
  { label: '.NET', pattern: /\.net\b|\bdotnet\b/i },
  { label: 'PHP', pattern: /\bphp\b/i },
];

export function hasReactStack(title: string, description: string): boolean {
  return REACT_PATTERN.test(`${title}\n${description.slice(0, 6000)}`);
}

/**
 * Стеки, которые пользователь не знает. Если React/Next.js в вакансии нет,
 * такая вакансия не считается релевантной и уходит в «Отклонённые».
 */
export function findUnsupportedStacks(title: string, description: string): string[] {
  const text = `${title}\n${description.slice(0, 6000)}`;
  if (REACT_PATTERN.test(text)) return [];
  return UNSUPPORTED_STACKS.filter((stack) => stack.pattern.test(text)).map((stack) => stack.label);
}

export function unsupportedStackReason(title: string, description: string): string | null {
  const stacks = findUnsupportedStacks(title, description);
  if (stacks.length === 0) return null;
  return `Не подходит стек: ${stacks.join(', ')}. В вакансии нет React/Next.js.`;
}
