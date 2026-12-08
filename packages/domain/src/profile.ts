import { z } from 'zod';
import { DEFAULT_EXCLUSION_RULES, exclusionRuleSchema } from './exclusions';
import { optionalHttpUrlSchema } from './validation';

export const WORK_FORMATS = ['remote', 'hybrid', 'office'] as const;
export const EMPLOYMENT_TYPES = ['full-time', 'part-time', 'contract', 'freelance'] as const;
export const SALARY_PERIODS = ['monthly', 'hourly', 'annual'] as const;

export type WorkFormat = (typeof WORK_FORMATS)[number];
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];
export type SalaryPeriod = (typeof SALARY_PERIODS)[number];

const shortText = (max: number) => z.string().trim().max(max);
const stringList = (maxItems: number, maxLength: number) =>
  z.array(z.string().trim().min(1).max(maxLength)).max(maxItems);

function defaultExclusionRules(): z.infer<typeof exclusionRuleSchema>[] {
  return DEFAULT_EXCLUSION_RULES.map((rule) => ({ ...rule, terms: [...rule.terms] }));
}

/**
 * Профиль кандидата. Все значения вводит пользователь; приложение ничего не
 * додумывает и не предзаполняет чувствительные поля.
 */
export const candidateProfileSchema = z.object({
  fullName: shortText(200).default(''),
  email: shortText(254).default(''),
  phone: shortText(50).default(''),
  location: shortText(200).default(''),

  workFormats: z.array(z.enum(WORK_FORMATS)).default(['remote']),
  allowOfficeOrUnknown: z.boolean().default(true),
  employmentTypes: z.array(z.enum(EMPLOYMENT_TYPES)).default(['full-time']),
  desiredTitles: stringList(20, 120).default([]),
  seniority: shortText(80).default(''),
  yearsExperience: z.number().min(0).max(80).nullable().default(null),
  englishLevel: shortText(80).default(''),

  mainTechnologies: stringList(40, 60).default([]),
  additionalTechnologies: stringList(40, 60).default([]),
  cmsExperience: stringList(20, 60).default([]),

  portfolioUrl: optionalHttpUrlSchema.default(''),
  githubUrl: optionalHttpUrlSchema.default(''),
  linkedinUrl: optionalHttpUrlSchema.default(''),

  minSalary: z.number().min(0).max(10_000_000).nullable().default(null),
  salaryCurrency: shortText(10).default(''),
  salaryPeriod: z.enum(SALARY_PERIODS).default('monthly'),

  workAuthorization: stringList(20, 120).default([]),

  exclusions: z.array(exclusionRuleSchema).default(defaultExclusionRules),

  additionalPreferences: z.string().trim().max(5000).default(''),
});

export type CandidateProfile = z.infer<typeof candidateProfileSchema>;

export function createEmptyCandidateProfile(): CandidateProfile {
  return candidateProfileSchema.parse({});
}
