import { decodeEntities, normalizeWhitespace } from '../shared/html';
import type { ApplicationFormInspection, DetectedFormField } from '../shared/types';

export interface RobotaResumeOption {
  /** DOM id радиокнопки — по нему кликаем label[for=...]. */
  id: string;
  /** Значение радиокнопки (cvId), которое Robota отправляет в API. */
  value: string;
  label: string;
  filename: string | null;
  checked: boolean;
}

function textOf(html: string): string {
  return normalizeWhitespace(
    decodeEntities(html.replace(/<[^>]+>/g, ' '))
      .replace(/\u00a0/g, ' ')
      .trim(),
  );
}

export function normalizeRobotaResumeName(value: string): string {
  return value
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[^a-z0-9а-яіїєґ]+/gi, '');
}

function extractFilename(label: string): string | null {
  const match = /([^\s<>]+\.(?:pdf|docx?|txt|rtf|odt))/i.exec(label);
  return match?.[1]?.trim() ?? null;
}

/** Разбирает список «Ваше резюме» на странице отклика Robota.ua. */
export function parseRobotaResumeOptions(html: string): RobotaResumeOption[] {
  const options: RobotaResumeOption[] = [];
  const segments = html.matchAll(/<santa-radio-button\b[\s\S]*?<\/santa-radio-button>/gi);

  for (const segment of segments) {
    const body = segment[0] ?? '';
    const input = /<input\b([^>]*type="radio"[^>]*)>/i.exec(body)?.[1];
    if (!input) continue;

    const id = /\bid="([^"]+)"/i.exec(input)?.[1];
    const value = /\bvalue="([^"]+)"/i.exec(input)?.[1];
    if (!id || !value) continue;

    const label = textOf(body);
    const checked =
      /\bclass="[^"]*\bchecked\b[^"]*"/i.test(body) || /\bchecked(?:="[^"]*")?/i.test(input);

    options.push({
      id,
      value,
      label,
      filename: extractFilename(label),
      checked,
    });
  }

  return options;
}

export function findRobotaResumeOption(
  options: readonly RobotaResumeOption[],
  cvName: string,
): RobotaResumeOption | null {
  const target = normalizeRobotaResumeName(cvName);
  if (!target) return null;

  const exact = options.find(
    (option) => option.filename && normalizeRobotaResumeName(option.filename) === target,
  );
  if (exact) return exact;

  return (
    options.find(
      (option) => option.filename && normalizeRobotaResumeName(option.filename).includes(target),
    ) ?? null
  );
}

/**
 * Robota.ua: отдельная Angular-страница отклика `/apply?newApply=true`.
 * Выбор существующего резюме, сопроводительное письмо, загрузка файла и
 * необязательная подписка «Присилати схожі вакансії на email».
 */
export function analyzeRobotaApplicationForm(html: string): ApplicationFormInspection {
  if (/Ви відгукнулись|Відгукнутися повторно/i.test(html)) {
    return {
      classification: 'UNSUPPORTED',
      fields: [],
      questions: [],
      supportsCvUpload: true,
      reason: 'Вы уже откликались на эту вакансию на Robota.ua.',
      fieldsDetailed: [],
      applicationState: 'ALREADY_APPLIED',
      resumeOptions: [],
      salaryEditable: false,
      salaryWarning: false,
      salaryHint: null,
      eligibilityIssues: [],
    };
  }

  const hasResumeChoice = /<santa-radio-button\b/i.test(html);
  const hasCoverLetter = /name="cover-letter"/i.test(html);
  const hasFileUpload =
    /<input\b[^>]*id="inputFile"[^>]*type="file"|<input\b[^>]*type="file"[^>]*id="inputFile"/i.test(
      html,
    );
  const hasApplyPage =
    hasResumeChoice ||
    hasCoverLetter ||
    /Оберіть спосіб відгуку|Додати супровідний лист|Відгукнутися без резюме/i.test(html);

  if (!hasApplyPage) {
    return {
      classification: 'UNSUPPORTED',
      fields: [],
      questions: [],
      supportsCvUpload: false,
      reason: 'Форма отклика Robota.ua не найдена.',
      fieldsDetailed: [],
      applicationState: 'UNKNOWN',
      resumeOptions: [],
      salaryEditable: false,
      salaryWarning: false,
      salaryHint: null,
      eligibilityIssues: [],
    };
  }

  const fields: DetectedFormField[] = [
    {
      name: 'resume',
      type: 'radio',
      label: 'Ваше резюме',
      required: true,
    },
    {
      name: 'cover-letter',
      type: 'textarea',
      label: 'Сопроводительное письмо',
      required: false,
    },
  ];
  if (hasFileUpload) {
    fields.push({
      name: 'inputFile',
      type: 'file',
      label: 'Прикріпити файл з резюме',
      required: false,
    });
  }

  const resumeOptions = parseRobotaResumeOptions(html)
    .map((option) => option.filename ?? option.label)
    .filter(Boolean);

  return {
    classification: 'SIMPLE',
    fields: fields.map((field) => field.label),
    questions: [],
    supportsCvUpload: hasFileUpload,
    reason:
      'Простая форма Robota.ua: выбор резюме, сопроводительное письмо и при необходимости файл.',
    fieldsDetailed: fields,
    applicationState: 'NOT_APPLIED',
    resumeOptions,
    salaryEditable: false,
    salaryWarning: false,
    salaryHint: null,
    eligibilityIssues: [],
  };
}
