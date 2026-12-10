import type { ApplicationFormInspection, DetectedFormField } from '../shared/types';

/**
 * Work.ua: форма отклика открывается модальным окном на странице вакансии.
 * Вкладки «Вибрати збережене резюме» / «Завантажити резюме», файл, опциональный
 * сопроводительный текст и чекбокс «Надсилати мені схожі вакансії».
 */
export function analyzeWorkUaApplicationForm(html: string): ApplicationFormInspection {
  if (/id="already-sent-top"/i.test(html) || /Ви вже відгукалися на цю вакансію/i.test(html)) {
    return {
      classification: 'UNSUPPORTED',
      fields: [],
      questions: [],
      supportsCvUpload: true,
      reason: 'Вы уже откликались на эту вакансию на Work.ua.',
      fieldsDetailed: [],
      applicationState: 'ALREADY_APPLIED',
      resumeOptions: [],
      salaryEditable: false,
      salaryWarning: false,
      salaryHint: null,
      eligibilityIssues: [],
    };
  }

  const hasApplyButton = /data-open-react-send-resume-modal="true"/i.test(html);
  const hasJobseeker =
    /id="js-info"[^>]*data-jobseeker-id="\d+"/i.test(html) ||
    /data-jobseeker-id="\d+"[^>]*id="js-info"/i.test(html);

  if (!hasApplyButton) {
    return {
      classification: 'UNSUPPORTED',
      fields: [],
      questions: [],
      supportsCvUpload: false,
      reason: 'Кнопка отклика Work.ua не найдена.',
      fieldsDetailed: [],
      applicationState: 'UNKNOWN',
      resumeOptions: [],
      salaryEditable: false,
      salaryWarning: false,
      salaryHint: null,
      eligibilityIssues: [],
    };
  }

  if (!hasJobseeker) {
    return {
      classification: 'UNSUPPORTED',
      fields: [],
      questions: [],
      supportsCvUpload: true,
      reason: 'Для отклика на Work.ua требуется вход в аккаунт.',
      fieldsDetailed: [],
      applicationState: 'UNKNOWN',
      resumeOptions: [],
      salaryEditable: false,
      salaryWarning: false,
      salaryHint: null,
      eligibilityIssues: ['Требуется вход на Work.ua'],
    };
  }

  const fields: DetectedFormField[] = [
    {
      name: 'resume',
      type: 'file',
      label: 'Файл резюме',
      required: true,
    },
    {
      name: 'description',
      type: 'textarea',
      label: 'Сопроводительный текст',
      required: false,
    },
    {
      name: 'sendFamiliar',
      type: 'checkbox',
      label: 'Надсилати мені схожі вакансії',
      required: false,
    },
  ];

  return {
    classification: 'SIMPLE',
    fields: fields.map((field) => field.label),
    questions: [],
    supportsCvUpload: true,
    reason: 'Простая форма Work.ua: загрузка файла резюме и необязательный сопроводительный текст.',
    fieldsDetailed: fields,
    applicationState: 'NOT_APPLIED',
    resumeOptions: [],
    salaryEditable: false,
    salaryWarning: false,
    salaryHint: null,
    eligibilityIssues: [],
  };
}
