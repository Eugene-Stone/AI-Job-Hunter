import { describe, expect, it } from 'vitest';
import {
  analyzeRobotaApplicationForm,
  findRobotaResumeOption,
  parseRobotaResumeOptions,
} from './form';

const applyHtml = `
<html><body>
  <div class="santa-bg-white">
    <p>Відгук на вакансію</p>
    <p>Оберіть спосіб відгуку</p>
    <p>Ваше резюме</p>
    <santa-radio-button>
      <input type="radio" hidden name="radio-group--R1" value="24249287" id="radio-button--R1">
      <label for="radio-button--R1"><div class="radio checked"></div><div>Full-Stack Developer (React/Next.js/Strapi/Payload CMS) Професійне</div></label>
    </santa-radio-button>
    <santa-radio-button>
      <input type="radio" hidden name="radio-group--R1" value="23368489" id="radio-button--U1">
      <label for="radio-button--U1"><div class="radio"></div><div>_CV_Yevhen-Kameniev.pdf09.12.26 20:47</div></label>
    </santa-radio-button>
    <label>Прикріпити файл з резюме</label>
    <input type="file" id="inputFile" class="santa-hidden">
    <p>Відгукнутися без резюме</p>
    <div class="santa-block"><div class="santa-py-10"><p>Додати супровідний лист</p></div></div>
    <textarea name="cover-letter" placeholder="Введіть текст супровідного листа"></textarea>
    <santa-checkbox><label><input type="checkbox" id="checkbox_1"><span>Присилати схожі вакансії на email</span></label></santa-checkbox>
    <button type="button">Продовжити</button>
  </div>
</body></html>`;

describe('Robota.ua form analysis', () => {
  it('classifies the apply page as a simple form and lists resume files', () => {
    const analysis = analyzeRobotaApplicationForm(applyHtml);
    expect(analysis.classification).toBe('SIMPLE');
    expect(analysis.applicationState).toBe('NOT_APPLIED');
    expect(analysis.supportsCvUpload).toBe(true);
    expect(analysis.questions).toEqual([]);
    expect(analysis.resumeOptions).toContain('_CV_Yevhen-Kameniev.pdf');
  });

  it('finds the existing resume by original filename', () => {
    const options = parseRobotaResumeOptions(applyHtml);
    expect(options).toHaveLength(2);
    expect(findRobotaResumeOption(options, '_CV_Yevhen-Kameniev.pdf')).toMatchObject({
      id: 'radio-button--U1',
      value: '23368489',
      filename: '_CV_Yevhen-Kameniev.pdf',
    });
    expect(findRobotaResumeOption(options, 'other.pdf')).toBeNull();
  });

  it('detects an already sent application', () => {
    const analysis = analyzeRobotaApplicationForm(
      '<div>Ви відгукнулись 24 листопада 2026</div><button>Відгукнутися повторно</button>',
    );
    expect(analysis.applicationState).toBe('ALREADY_APPLIED');
    expect(analysis.classification).toBe('UNSUPPORTED');
  });

  it('reports an unsupported page when no apply form is present', () => {
    const analysis = analyzeRobotaApplicationForm('<div>Вакансія недоступна</div>');
    expect(analysis.classification).toBe('UNSUPPORTED');
    expect(analysis.applicationState).toBe('UNKNOWN');
  });
});
