import type { ApplicationFormAnalysis } from '../shared/types';

export interface DetectedField {
  name: string;
  type: string;
  label: string;
  required: boolean;
}

export type DjinniFormAnalysis = ApplicationFormAnalysis & {
  fieldsDetailed: DetectedField[];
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
export function analyzeDjinniApplicationForm(html: string): DjinniFormAnalysis {
  const form = /<form\b[^>]*id="apply_form"[^>]*>([\s\S]*?)<\/form>/i.exec(html);
  if (!form) {
    return {
      classification: 'UNSUPPORTED',
      fields: [],
      questions: [],
      supportsCvUpload: false,
      reason:
        'Форма отклика не найдена. Возможно, требуется вход на сайт или форма недоступна без сессии.',
      fieldsDetailed: [],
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
    /<select\b[^>]*name="[^"]*(resume|cv|file)[^"]*"/i.test(body) ||
    /(Додати резюме|Добавить резюме)/i.test(body);

  const questions = fields
    .filter(
      (field) =>
        field.type === 'textarea' || /message|motivation|question|answer|cover/i.test(field.name),
    )
    .map((field) => field.label);

  if (fields.length === 0) {
    return {
      classification: 'UNSUPPORTED',
      fields: [],
      questions: [],
      supportsCvUpload,
      reason: 'В форме отклика не найдено полей, которые можно заполнить автоматически.',
      fieldsDetailed: [],
    };
  }

  const standard = new Set(['email', 'name', 'phone']);
  const onlyStandard = fields.every((field) => standard.has(field.name) || field.type === 'file');

  if (onlyStandard && questions.length === 0) {
    return {
      classification: 'SIMPLE',
      fields: fields.map((field) => field.label),
      questions: [],
      supportsCvUpload,
      reason: 'Только стандартные контактные поля и (опционально) загрузка CV.',
      fieldsDetailed: fields,
    };
  }

  const reason = supportsCvUpload
    ? 'Есть содержательные поля, требуется ручная проверка; резюме можно выбрать или прикрепить.'
    : 'Есть содержательные поля, требуется ручная проверка; загрузка или выбор резюме не обнаружены (возможно, не выполнен вход).';

  return {
    classification: 'COMPLEX',
    fields: fields.map((field) => field.label),
    questions,
    supportsCvUpload,
    reason,
    fieldsDetailed: fields,
  };
}
