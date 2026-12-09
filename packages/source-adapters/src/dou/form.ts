import type { ApplicationFormInspection, DetectedFormField } from '../shared/types';

function stateReason(kind: 'ALREADY_APPLIED' | 'EXTERNAL_REDIRECT'): string {
  return kind === 'ALREADY_APPLIED'
    ? 'Вы уже откликались на эту вакансию на DOU.'
    : 'Отклик на DOU перенаправляет на внешний сайт компании — автоматическая отправка недоступна.';
}

/**
 * DOU: простая форма с сообщением и загрузкой файла резюме.
 * Либо внешний редирект (dou.ua/goto/vacancy), либо уже отправленный отклик.
 */
export function analyzeDouApplicationForm(html: string): ApplicationFormInspection {
  if (/class="replied sent\b|Ви відгукнулись на цю вакансію/i.test(html)) {
    return {
      classification: 'UNSUPPORTED',
      fields: [],
      questions: [],
      supportsCvUpload: true,
      reason: stateReason('ALREADY_APPLIED'),
      fieldsDetailed: [],
      applicationState: 'ALREADY_APPLIED',
      resumeOptions: [],
      salaryEditable: false,
      salaryWarning: false,
      salaryHint: null,
      eligibilityIssues: [],
    };
  }

  const form = /<form\b[^>]*id="replied-id"[^>]*>([\s\S]*?)<\/form>/i.exec(html);
  const hasExternal =
    /class="replied-external"/i.test(html) || /dou\.ua\/goto\/vacancy/i.test(html);

  if (!form || !/name="descr"/i.test(form[1] ?? '')) {
    return {
      classification: 'UNSUPPORTED',
      fields: [],
      questions: [],
      supportsCvUpload: false,
      reason: hasExternal ? stateReason('EXTERNAL_REDIRECT') : 'Форма отклика DOU не найдена.',
      fieldsDetailed: [],
      applicationState: hasExternal ? 'EXTERNAL_REDIRECT' : 'UNKNOWN',
      resumeOptions: [],
      salaryEditable: false,
      salaryWarning: false,
      salaryHint: null,
      eligibilityIssues: [],
    };
  }

  const body = form[1] ?? '';
  const fields: DetectedFormField[] = [
    {
      name: 'descr',
      type: 'textarea',
      label: 'Напишіть трохи про себе і про те, чому вакансія вам підходить',
      required: false,
    },
  ];
  if (/name="user_cv"/i.test(body)) {
    fields.push({
      name: 'user_cv',
      type: 'file',
      label: 'Прикріпіть резюме',
      required: false,
    });
  }

  return {
    classification: 'SIMPLE',
    fields: fields.map((field) => field.label),
    questions: [],
    supportsCvUpload: /name="user_cv"/i.test(body),
    reason: 'Простая форма DOU: сообщение и файл резюме.',
    fieldsDetailed: fields,
    applicationState: 'NOT_APPLIED',
    resumeOptions: [],
    salaryEditable: false,
    salaryWarning: false,
    salaryHint: null,
    eligibilityIssues: [],
  };
}
