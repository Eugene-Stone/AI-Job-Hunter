import { describe, expect, it } from 'vitest';
import { analyzeDouApplicationForm } from './form';

const formHtml = `
<html><body>
  <div class="reply"><a id="reply-btn-id" href="javascript:;">Відгукнутися на вакансію</a></div>
  <form id="replied-id" method="POST" class="replied __hidden">
    <textarea name="descr" id="reply_descr"></textarea>
    <input type="file" id="reply_file" name="user_cv">
    <button class="replied-btn send">Відправити</button>
  </form>
</body></html>`;

describe('DOU form analysis', () => {
  it('classifies the internal message + CV form as simple', () => {
    const analysis = analyzeDouApplicationForm(formHtml);
    expect(analysis.classification).toBe('SIMPLE');
    expect(analysis.applicationState).toBe('NOT_APPLIED');
    expect(analysis.supportsCvUpload).toBe(true);
    expect(analysis.questions).toEqual([]);
  });

  it('detects an external redirect instead of a form', () => {
    const analysis = analyzeDouApplicationForm(
      '<div class="reply"><a class="replied-external" href="https://dou.ua/goto/vacancy/?id=1">Відгукнутися</a></div>',
    );
    expect(analysis.applicationState).toBe('EXTERNAL_REDIRECT');
    expect(analysis.classification).toBe('UNSUPPORTED');
  });

  it('detects an already sent application', () => {
    const analysis = analyzeDouApplicationForm(
      '<form id="replied-id" class="replied sent"><div>Ви відгукнулись на цю вакансію.</div></form>',
    );
    expect(analysis.applicationState).toBe('ALREADY_APPLIED');
  });
});
