import { describe, expect, it } from 'vitest';
import { analyzeWorkUaApplicationForm } from './form';

const formHtml = `
<html><body>
  <div id="js-info" data-jobseeker-id="14460205" data-id="5801562">
    <h1 id="h1-name">Front-End програміст</h1>
    <button data-open-react-send-resume-modal="true" data-user-id="14460205" data-id="5801562">Відгукнутися</button>
  </div>
  <div role="dialog">
    <button role="tab">Вибрати збережене резюме</button>
    <button role="tab">Завантажити резюме</button>
  </div>
</body></html>`;

describe('Work.ua form analysis', () => {
  it('classifies the apply modal as a simple form', () => {
    const analysis = analyzeWorkUaApplicationForm(formHtml);
    expect(analysis.classification).toBe('SIMPLE');
    expect(analysis.applicationState).toBe('NOT_APPLIED');
    expect(analysis.supportsCvUpload).toBe(true);
    expect(analysis.questions).toEqual([]);
  });

  it('detects an already sent application', () => {
    const analysis = analyzeWorkUaApplicationForm(
      '<div id="already-sent-top">Ви вже відгукалися на цю вакансію 24.11.2026</div>',
    );
    expect(analysis.applicationState).toBe('ALREADY_APPLIED');
    expect(analysis.classification).toBe('UNSUPPORTED');
  });

  it('requires login for the apply form', () => {
    const analysis = analyzeWorkUaApplicationForm(
      '<button data-open-react-send-resume-modal="true">Відгукнутися</button>',
    );
    expect(analysis.classification).toBe('UNSUPPORTED');
    expect(analysis.reason).toContain('вход');
  });

  it('reports a missing apply button', () => {
    const analysis = analyzeWorkUaApplicationForm('<h1 id="h1-name">Вакансія</h1>');
    expect(analysis.classification).toBe('UNSUPPORTED');
    expect(analysis.applicationState).toBe('UNKNOWN');
  });
});
