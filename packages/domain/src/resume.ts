import { candidateProfileSchema, type CandidateProfile } from './profile';

const TECH_PATTERNS: Array<[string, RegExp]> = [
  ['React', /\breact(?:\.?js)?\b/i],
  ['Next.js', /\bnext(?:\.?js)?\b/i],
  ['TypeScript', /\btypescript\b/i],
  ['JavaScript', /\bjavascript\b/i],
  ['HTML', /\bhtml5?\b/i],
  ['CSS', /\bcss3?\b/i],
  ['SASS', /\bsass\b/i],
  ['SCSS', /\bscss\b/i],
  ['Redux', /\bredux\b/i],
  ['Tailwind CSS', /\btailwind(?: css)?\b/i],
  ['Node.js', /\bnode(?:\.?js)?\b/i],
  ['Express', /\bexpress(?:\.?js)?\b/i],
  ['GraphQL', /\bgraphql\b/i],
  ['REST API', /\brest(?:ful)?(?: api)?\b/i],
  ['Jest', /\bjest\b/i],
  ['Vitest', /\bvitest\b/i],
  ['Playwright', /\bplaywright\b/i],
  ['Cypress', /\bcypress\b/i],
  ['Webpack', /\bwebpack\b/i],
  ['Vite', /\bvite\b/i],
  ['Git', /\bgit\b/i],
  ['Docker', /\bdocker\b/i],
  ['AWS', /\baws\b/i],
  ['Figma', /\bfigma\b/i],
];

const CMS_PATTERNS: Array<[string, RegExp]> = [
  ['Strapi', /\bstrapi\b/i],
  ['Payload CMS', /\bpayload(?: cms)?\b/i],
  ['WordPress', /\bwordpress\b/i],
  ['Contentful', /\bcontentful\b/i],
  ['Sanity', /\bsanity\b/i],
  ['Drupal', /\bdrupal\b/i],
  ['Tilda', /\btilda\b/i],
];

const TITLE_PATTERNS: Array<[string, RegExp]> = [
  ['Fullstack Developer', /full[\s-]?stack (?:developer|engineer)/i],
  ['Frontend Developer', /front[\s-]?end (?:developer|engineer)/i],
  ['React Developer', /react (?:developer|engineer)/i],
  ['Web Developer', /web (?:developer|engineer)/i],
  ['Software Engineer', /software engineer/i],
];

const CITY_PATTERN =
  /\b(Kyiv|Київ|Kiev|Lviv|Львів|Odesa|Одеса|Dnipro|Дніпро|Kharkiv|Харків|Vinnytsia|Вінниця)\b/i;
const COUNTRY_PATTERN = /\b(Ukraine|Україна|Poland|Польща|Germany|Німеччина)\b/i;

function firstMatch(text: string, pattern: RegExp): string {
  return pattern.exec(text)?.[0]?.trim() ?? '';
}

function unique<T>(values: T[]): T[] {
  return [...new Set(values)];
}

function knownTechs(text: string): { technologies: string[]; cms: string[] } {
  const technologies = TECH_PATTERNS.filter(([, pattern]) => pattern.test(text)).map(
    ([name]) => name,
  );
  const cms = CMS_PATTERNS.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
  return { technologies, cms };
}

function extractName(text: string): string {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, 8);

  for (const line of lines) {
    if (line.length > 50 || /[@\d]|https?:/i.test(line)) continue;
    if (
      /^[A-ZА-ЯІЇЄҐ][\p{L}'’.-]+(?:\s+[A-ZА-ЯІЇЄҐ][\p{L}'’.-]+){1,3}$/u.test(line) &&
      !/developer|engineer|manager|designer|resume|curriculum/i.test(line)
    ) {
      return line;
    }
  }
  return '';
}

function extractLocation(text: string): string {
  const city = firstMatch(text, CITY_PATTERN);
  const country = firstMatch(text, COUNTRY_PATTERN);
  if (city && country) return `${city}, ${country}`;
  return city || country;
}

/**
 * Локальный эвристический разбор текста резюме. Не отправляет данные в LLM.
 * Возвращает только те поля, которые удалось найти с приемлемой уверенностью.
 */
export function extractResumeData(text: string): Partial<CandidateProfile> {
  // PDF-шрифты иногда отдают похожие символы: ĸ вместо к, типографские кавычки.
  const normalized = text.replace(/\r/g, '').replace(/ĸ/g, 'к').replace(/[’‘]/g, "'");
  const { technologies, cms } = knownTechs(normalized);

  const email = firstMatch(normalized, /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  const phone = firstMatch(normalized, /(?:\+?\d[\d\s().-]{8,}\d)/);
  const github = firstMatch(normalized, /https?:\/\/(?:www\.)?github\.com\/[^\s)>"']+/i);
  const linkedin = firstMatch(normalized, /https?:\/\/(?:www\.)?linkedin\.com\/[^\s)>"']+/i);

  const urls = [...normalized.matchAll(/https?:\/\/[^\s)>"']+/gi)].map((m) => m[0]);
  const portfolio = urls.find(
    (url) =>
      !/github\.com|linkedin\.com|djinni\.co|work\.ua|robota\.ua|freelancehunt\.com|t\.me|telegram|wa\.me|whatsapp/i.test(
        url,
      ),
  );

  const englishMatch =
    /(?:english|англійська|английский)[^\n]{0,120}?\b(A1|A2|B1|B2|C1|C2)\b/i.exec(normalized);
  const englishWord = /upper[- ]intermediate/i.test(normalized)
    ? 'B2'
    : /pre[- ]intermediate/i.test(normalized)
      ? 'A2'
      : /intermediate/i.test(normalized)
        ? 'B1'
        : /advanced/i.test(normalized)
          ? 'C1'
          : /elementary/i.test(normalized)
            ? 'A1'
            : '';
  const englishLevel = englishMatch?.[1]?.toUpperCase() ?? englishWord;

  const yearsMatches = [
    ...normalized.matchAll(/(\d{1,2})\+?\s*(?:years?|рок(?:ів|и|ами|ах)?|лет|года)/gi),
  ]
    .map((m) => Number.parseInt(m[1] ?? '', 10))
    .filter((value) => Number.isFinite(value) && value > 0 && value < 40);
  const yearsExperience = yearsMatches.length > 0 ? Math.max(...yearsMatches) : null;

  const desiredTitles = unique(
    TITLE_PATTERNS.filter(([, pattern]) => pattern.test(normalized)).map(([title]) => title),
  ).slice(0, 3);

  const seniority = /senior/i.test(normalized)
    ? 'Senior'
    : /middle/i.test(normalized)
      ? 'Middle'
      : /junior/i.test(normalized)
        ? 'Junior'
        : '';

  return {
    fullName: extractName(normalized),
    email,
    phone,
    location: extractLocation(normalized),
    githubUrl: github,
    linkedinUrl: linkedin,
    portfolioUrl: portfolio ?? '',
    desiredTitles,
    seniority,
    englishLevel,
    yearsExperience,
    mainTechnologies: technologies.slice(0, 6),
    additionalTechnologies: technologies.slice(6),
    cmsExperience: cms,
    workFormats: /\bremote|віддален|удален/i.test(normalized) ? ['remote'] : [],
  };
}

export interface ResumeImportResult {
  profile: CandidateProfile;
  fields: string[];
}

/**
 * Заполняет только пустые поля и объединяет списки технологий, чтобы не затереть
 * данные, которые пользователь уже ввёл вручную.
 */
export function mergeResumeIntoProfile(
  current: CandidateProfile,
  extracted: Partial<CandidateProfile>,
): ResumeImportResult {
  const next: CandidateProfile = {
    ...current,
    workFormats: [...current.workFormats],
    employmentTypes: [...current.employmentTypes],
    desiredTitles: [...current.desiredTitles],
    mainTechnologies: [...current.mainTechnologies],
    additionalTechnologies: [...current.additionalTechnologies],
    cmsExperience: [...current.cmsExperience],
    workAuthorization: [...current.workAuthorization],
    exclusions: current.exclusions.map((rule) => ({ ...rule, terms: [...rule.terms] })),
  };
  const fields: string[] = [];

  const setString = (
    key: 'fullName' | 'email' | 'phone' | 'location' | 'seniority' | 'englishLevel',
  ) => {
    const value = extracted[key];
    if (value && value.trim() && !next[key].trim()) {
      next[key] = value.trim();
      fields.push(key);
    }
  };

  setString('fullName');
  setString('email');
  setString('phone');
  setString('location');
  setString('seniority');
  setString('englishLevel');

  for (const key of ['githubUrl', 'linkedinUrl'] as const) {
    const value = extracted[key];
    if (value && value.trim() && !next[key].trim()) {
      next[key] = value.trim();
      fields.push(key);
    }
  }

  const incomingPortfolio = extracted.portfolioUrl?.trim();
  if (
    incomingPortfolio &&
    (!next.portfolioUrl.trim() || /t\.me|telegram|wa\.me|whatsapp/i.test(next.portfolioUrl))
  ) {
    next.portfolioUrl = incomingPortfolio;
    fields.push('portfolioUrl');
  }

  const mergeList = (
    key: 'desiredTitles' | 'mainTechnologies' | 'additionalTechnologies' | 'cmsExperience',
  ) => {
    const values = extracted[key] ?? [];
    const merged = unique([...next[key], ...values]);
    if (merged.length !== next[key].length) {
      next[key] = merged;
      fields.push(key);
    }
  };

  mergeList('desiredTitles');
  mergeList('mainTechnologies');
  mergeList('additionalTechnologies');
  mergeList('cmsExperience');

  if (next.yearsExperience === null && typeof extracted.yearsExperience === 'number') {
    next.yearsExperience = extracted.yearsExperience;
    fields.push('yearsExperience');
  }

  const workFormats = unique([...next.workFormats, ...(extracted.workFormats ?? [])]);
  if (workFormats.length !== next.workFormats.length) {
    next.workFormats = workFormats;
    fields.push('workFormats');
  }

  return { profile: candidateProfileSchema.parse(next), fields };
}
