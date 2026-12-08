import type { ApplicationFormAnalysis } from '../shared/types';

export interface DetectedField {
  name: string;
  type: string;
  label: string;
  required: boolean;
}

export type ApplicationState = 'NOT_APPLIED' | 'ALREADY_APPLIED' | 'NOT_ELIGIBLE' | 'UNKNOWN';

export type DjinniFormAnalysis = ApplicationFormAnalysis & {
  fieldsDetailed: DetectedField[];
  applicationState: ApplicationState;
  resumeOptions: string[];
  salaryEditable: boolean;
  salaryWarning: boolean;
  salaryHint: string | null;
  eligibilityIssues: string[];
};

const SKIP_NAMES = new Set(['csrfmiddlewaretoken', 'anon_apply', 'job_apply', 'submit']);

function labelMap(html: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const match of html.matchAll(/<label\b([^>]*)>([\s\S]{0,300}?)<\/label>/gi)) {
    const attrs = match[1] ?? '';
    const text = (match[2] ?? '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const forId = /for="([^"]+)"/i.exec(attrs)?.[1];
    if (forId && text) map.set(forId, text);
  }
  return map;
}

function attr(attrs: string, name: string): string | undefined {
  return new RegExp(`${name}="([^"]*)"`, 'i').exec(attrs)?.[1];
}

/**
 * Разбирает форму отклика Djinni по сохранённому HTML.
 *
 * Форма анонимного отклика содержит textarea "Повідомлення" с просьбой рассказать,
 * почему кандидат подходит. Это содержательный вопрос, поэтому форма считается
 * сложной и уходит в ручной разбор; автоотправка запрещена.
 */
function parseResumeOptions(html: string): string[] {
  const options: string[] = [];
  for (const select of html.matchAll(
    /<select\b[^>]*name="[^"]*(resume|cv|file)[^"]*"[^>]*>([\s\S]*?)<\/select>/gi,
  )) {
    for (const option of (select[2] ?? '').matchAll(/<option\b[^>]*>([\s\S]*?)<\/option>/gi)) {
      const text = (option[1] ?? '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (text) options.push(text);
    }
  }
  return [...new Set(options)];
}

export function analyzeDjinniApplicationForm(html: string): DjinniFormAnalysis {
  // «Відкрити діалог» / «Ви вже маєте діалог» означає, що відгук уже надсилали:
  // Djinni показує кнопку відкриття переписки замість першого відгуку.
  const alreadyApplied =
    /(вже відгукнул|уже откликн|already applied|you have already applied|вже маєте діалог|уже (?:є|есть|имеете|маєте) діалог|відкрити діалог|открыть диалог|open (?:the )?dialog)/i.test(
      html,
    );
  const resumeOptions = parseResumeOptions(html);
  const notEligible =
    /(профіль не відповідає деяким вимогам|профиль не соответствует некоторым требованиям|profile does not meet some requirements)/i.test(
      html,
    );

  const eligibilityIssues: string[] = [];
  if (notEligible) {
    for (const pattern of [
      /Ваш[іи] зарплатні очікування[^<]{0,180}/i,
      /Ваши зарплатные ожидания[^<]{0,180}/i,
      /Країни, де розглядаємо кандидатів[^<]{0,160}/i,
      /Страны, где рассматриваем кандидатов[^<]{0,160}/i,
      /В профілі:[^<]{0,100}/i,
      /В профиле:[^<]{0,100}/i,
      /Англійська[^<]{0,120}/i,
      /Английский[^<]{0,120}/i,
    ]) {
      const match = pattern.exec(html);
      if (match?.[0]) {
        const text = match[0]
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (text && !eligibilityIssues.includes(text)) eligibilityIssues.push(text);
      }
    }
  }

  const salaryEditable = /(Змінити для цієї вакансії|Изменить для этой вакансии)/i.test(html);
  const salaryWarning = /(значно вищі|значительно выше|significantly higher)/i.test(html);
  const salaryHint = salaryEditable
    ? 'Зарплатные ожидания можно изменить для этой вакансии.'
    : null;

  if (alreadyApplied) {
    return {
      classification: 'UNSUPPORTED',
      fields: [],
      questions: [],
      supportsCvUpload: resumeOptions.length > 0,
      reason: 'Вы уже откликнулись на эту вакансию. Djinni не позволяет отправить отклик повторно.',
      fieldsDetailed: [],
      applicationState: 'ALREADY_APPLIED',
      resumeOptions,
      salaryEditable,
      salaryWarning,
      salaryHint,
      eligibilityIssues,
    };
  }

  const form = /<form\b[^>]*id="apply_form"[^>]*>([\s\S]*?)<\/form>/i.exec(html);
  const hasApplyTrigger =
    /js-inbox-toggle-reply-form|id="job_apply"|type="submit"|Надіслати відгук|Отправить отклик/i.test(
      html,
    );

  if (!form || !hasApplyTrigger) {
    return {
      classification: 'UNSUPPORTED',
      fields: [],
      questions: [],
      supportsCvUpload: resumeOptions.length > 0,
      reason:
        'Форма отклика не найдена. Возможно, требуется вход на сайт, активен другой тип аккаунта или форма уже недоступна.',
      fieldsDetailed: [],
      applicationState: notEligible ? 'NOT_ELIGIBLE' : 'UNKNOWN',
      resumeOptions,
      salaryEditable,
      salaryWarning,
      salaryHint,
      eligibilityIssues,
    };
  }

  const body = form[1] ?? '';
  const labels = labelMap(body);
  const fields: DetectedField[] = [];

  for (const match of body.matchAll(/<(input|textarea|select)\b([^>]*)>/gi)) {
    const tag = (match[1] ?? '').toLowerCase();
    const attrs = match[2] ?? '';
    const name = attr(attrs, 'name');
    const type = attr(attrs, 'type') ?? (tag === 'textarea' ? 'textarea' : tag);
    const id = attr(attrs, 'id');

    if (!name || SKIP_NAMES.has(name) || type === 'hidden' || type === 'submit') continue;

    fields.push({
      name,
      type,
      label: (id ? labels.get(id) : undefined) ?? attr(attrs, 'placeholder') ?? name,
      required: /\brequired\b/i.test(attrs),
    });
  }

  const supportsCvUpload =
    /<input\b[^>]*type="file"/i.test(body) ||
    resumeOptions.length > 0 ||
    /(Додати резюме|Добавить резюме)/i.test(body);

  // Стандартные поля отклика Djinni: сопроводительное сообщение, контакты,
  // выбор/загрузка резюме, зарплата и сохранение шаблона. Это простая форма.
  const standardNames = new Set([
    'message',
    'email',
    'name',
    'phone',
    'cv_file_upload_id',
    'salary_changed',
    'save_msg_template',
    'msg_template_name',
  ]);
  const isStandardField = (field: DetectedField): boolean =>
    standardNames.has(field.name) ||
    field.type === 'file' ||
    /(resume|cv|file)/i.test(field.name) ||
    /^(first|last|full)_?name$/i.test(field.name);

  const extraFields = fields.filter((field) => !isStandardField(field));
  const questions = extraFields.map((field) => field.label);

  if (fields.length === 0) {
    return {
      classification: 'UNSUPPORTED',
      fields: [],
      questions: [],
      supportsCvUpload,
      reason: 'В форме отклика не найдено полей, которые можно заполнить автоматически.',
      fieldsDetailed: [],
      applicationState: notEligible ? 'NOT_ELIGIBLE' : 'NOT_APPLIED',
      resumeOptions,
      salaryEditable,
      salaryWarning,
      salaryHint,
      eligibilityIssues,
    };
  }

  if (extraFields.length === 0) {
    return {
      classification: 'SIMPLE',
      fields: fields.map((field) => field.label),
      questions: [],
      supportsCvUpload,
      reason:
        'Простая форма: сообщение, контакты, резюме и зарплата. Анкет и дополнительных вопросов нет.',
      fieldsDetailed: fields,
      applicationState: notEligible ? 'NOT_ELIGIBLE' : 'NOT_APPLIED',
      resumeOptions,
      salaryEditable,
      salaryWarning,
      salaryHint,
      eligibilityIssues,
    };
  }

  const reason = notEligible
    ? `Профиль не соответствует требованиям вакансии. ${eligibilityIssues.join('; ')}`.trim()
    : supportsCvUpload
      ? 'Есть содержательные поля, требуется ручная проверка; резюме можно выбрать или прикрепить.'
      : 'Есть содержательные поля, требуется ручная проверка; загрузка или выбор резюме не обнаружены (возможно, не выполнен вход).';

  return {
    classification: 'COMPLEX',
    fields: fields.map((field) => field.label),
    questions,
    supportsCvUpload,
    reason,
    fieldsDetailed: fields,
    applicationState: notEligible ? 'NOT_ELIGIBLE' : 'NOT_APPLIED',
    resumeOptions,
    salaryEditable,
    salaryWarning,
    salaryHint,
    eligibilityIssues,
  };
}
