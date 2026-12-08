import { describe, expect, it } from 'vitest';
import { analyzeDjinniApplicationForm } from './form';

const formHtml = `
<form method="post" id="apply_form" enctype="multipart/form-data" style="display:none">
  <input type="hidden" name="anon_apply" value="true">
  <label for="message">Повідомлення</label>
  <textarea id="message" name="message" placeholder="Розкажіть, що вас зацікавило"></textarea>
  <label for="email">Електронна пошта</label>
  <input type="email" name="email" id="email" required>
  <label for="name_input">Ваше ім'я</label>
  <input type="text" name="name" id="name_input">
  <button name="job_apply" id="job_apply" type="submit">Надіслати відгук</button>
  <input type="hidden" name="csrfmiddlewaretoken" value="x">
</form>`;

const simpleHtml = `
<form id="apply_form">
  <label for="email">Email</label>
  <input type="email" name="email" id="email" required>
  <input type="file" name="cv">
  <button type="submit">Send</button>
</form>`;

describe('Djinni application form analysis', () => {
  it('classifies the standard message and contacts form as simple', () => {
    const analysis = analyzeDjinniApplicationForm(formHtml);

    expect(analysis.classification).toBe('SIMPLE');
    expect(analysis.supportsCvUpload).toBe(false);
    expect(analysis.questions).toEqual([]);
    expect(analysis.fieldsDetailed.map((field) => field.name)).toEqual([
      'message',
      'email',
      'name',
    ]);
    expect(analysis.fieldsDetailed.find((field) => field.name === 'email')?.required).toBe(true);
  });

  it('classifies the real authorized form with resume and salary as simple', () => {
    const html = `
      <form id="apply_form">
        <label for="message">Повідомлення</label>
        <textarea id="message" name="message"></textarea>
        <input type="checkbox" name="save_msg_template">
        <input type="text" name="msg_template_name">
        <label for="cv_file_upload_id">Резюме</label>
        <select name="cv_file_upload_id" id="cv_file_upload_id">
          <option>_CV_Yevhen-Kameniev.pdf</option>
        </select>
        <input type="number" name="salary_changed" value="2000">
        <button type="submit">Надіслати відгук</button>
      </form>`;
    const analysis = analyzeDjinniApplicationForm(html);

    expect(analysis.classification).toBe('SIMPLE');
    expect(analysis.questions).toEqual([]);
    expect(analysis.supportsCvUpload).toBe(true);
    expect(analysis.resumeOptions).toEqual(['_CV_Yevhen-Kameniev.pdf']);
  });

  it('still classifies quiz questions as complex', () => {
    const html = `
      <form id="apply_form">
        <input type="hidden" name="quiz_id" value="1">
        <label for="answer_1_yes">Do you work with KYC?</label>
        <input type="radio" name="answer_1" id="answer_1_yes" value="yes">
        <label for="answer_2">Describe your payments experience</label>
        <textarea name="answer_2" id="answer_2"></textarea>
        <textarea name="message"></textarea>
        <button type="submit">Надіслати відгук</button>
      </form>`;
    const analysis = analyzeDjinniApplicationForm(html);

    expect(analysis.classification).toBe('COMPLEX');
    expect(analysis.questions.length).toBeGreaterThan(0);
  });

  it('classifies a standard contact+CV form as simple', () => {
    const analysis = analyzeDjinniApplicationForm(simpleHtml);

    expect(analysis.classification).toBe('SIMPLE');
    expect(analysis.supportsCvUpload).toBe(true);
    expect(analysis.questions).toEqual([]);
  });

  it('detects a resume selector from the authorized form', () => {
    const html = `
      <form id="apply_form">
        <label for="message">Повідомлення</label>
        <textarea id="message" name="message"></textarea>
        <label for="id_resume">Резюме</label>
        <select name="resume" id="id_resume"><option>_CV.pdf</option></select>
        <a href="#">+ Додати резюме</a>
        <button type="submit">Надіслати відгук</button>
      </form>`;

    const analysis = analyzeDjinniApplicationForm(html);
    expect(analysis.supportsCvUpload).toBe(true);
    expect(analysis.resumeOptions).toEqual(['_CV.pdf']);
    expect(analysis.reason).toContain('резюме');
  });

  it('reports an unavailable form instead of pretending it is simple', () => {
    const analysis = analyzeDjinniApplicationForm('<html><body>login required</body></html>');

    expect(analysis.classification).toBe('UNSUPPORTED');
    expect(analysis.reason).toContain('вход');
  });
});

describe('Djinni application state and salary signals', () => {
  it('detects an existing application', () => {
    const analysis = analyzeDjinniApplicationForm(
      '<html><body>Ви вже відгукнулись на цю вакансію. Відкрити діалог</body></html>',
    );

    expect(analysis.applicationState).toBe('ALREADY_APPLIED');
    expect(analysis.classification).toBe('UNSUPPORTED');
    expect(analysis.reason).toContain('повторно');
  });

  it('detects salary expectation warnings and editability', () => {
    const analysis = analyzeDjinniApplicationForm(`
      <form id="apply_form">
        <textarea name="message"></textarea>
        <p>Зарплатні очікування $2000 Змінити для цієї вакансії</p>
        <p>Ваші зарплатні очікування значно вищі, ніж вказано у вакансії</p>
      </form>`);

    expect(analysis.salaryEditable).toBe(true);
    expect(analysis.salaryWarning).toBe(true);
    expect(analysis.salaryHint).toContain('изменить');
  });
});

describe('Djinni eligibility mismatch', () => {
  it('marks a vacancy with hard profile mismatch as not eligible', () => {
    const analysis = analyzeDjinniApplicationForm(`
      <html><body>
        <div><strong>Ваш профіль не відповідає деяким вимогам, вказаним компанією</strong></div>
        <div class="card card-body">
          <ul class="job-matching-info list-unstyled list-mb-3 font-size-small mb-0">
            <li>
              <svg class="bi bi-svg text-secondary"><use href="/static/icons.svg#exclamation-circle"></use></svg>
              <strong>Ваші зарплатні очікування нижчі, ніж вказано у вакансії</strong>
            </li>
            <li>
              <svg class="bi bi-svg text-danger"><use href="/static/icons.svg#x-circle"></use></svg>
              <span>Ірландія</span>
              <div>Країни, де розглядаємо кандидатів</div>
              <div>В профілі: Україна</div>
            </li>
            <li>
              <svg class="bi bi-svg text-danger"><use href="/static/icons.svg#x-circle"></use></svg>
              <strong>Англійська C1 — Просунутий</strong>
            </li>
          </ul>
        </div>
      </body></html>`);

    expect(analysis.applicationState).toBe('NOT_ELIGIBLE');
    expect(analysis.classification).toBe('UNSUPPORTED');
    expect(analysis.eligibilityIssues.join(' ')).toContain('Ірландія');
    expect(analysis.eligibilityIssues.join(' ')).toContain('Англійська');
    expect(analysis.eligibilityIssues.join(' ')).not.toContain('зарплат');
  });

  it('does not reject a vacancy only because of salary expectations', () => {
    const analysis = analyzeDjinniApplicationForm(`
      <html><body>
        <div><strong>Ваш профіль не відповідає деяким вимогам, вказаним компанією</strong></div>
        <ul class="job-matching-info list-unstyled">
          <li>
            <svg class="bi bi-svg text-secondary"><use href="/static/icons.svg#exclamation-circle"></use></svg>
            <strong>Ваші зарплатні очікування нижчі, ніж вказано у вакансії</strong>
            <div>Ваші очікування: $2000</div>
          </li>
        </ul>
        <form id="apply_form">
          <textarea name="message"></textarea>
          <button type="submit">Надіслати відгук</button>
        </form>
      </body></html>`);

    expect(analysis.applicationState).toBe('NOT_APPLIED');
    expect(analysis.classification).toBe('SIMPLE');
    expect(analysis.eligibilityIssues).toEqual([]);
    expect(analysis.salaryWarning).toBe(true);
  });

  it('treats an existing recruiter dialog as an already sent application', () => {
    const html = `<html><body>
      <div>Ви вже маєте діалог з цим рекрутером.</div>
      <a href="/inbox">Відкрити діалог</a>
      <form id="apply_form"><textarea name="message"></textarea><button type="submit">Надіслати відгук</button></form>
    </body></html>`;
    const analysis = analyzeDjinniApplicationForm(html);
    expect(analysis.applicationState).toBe('ALREADY_APPLIED');
    expect(analysis.classification).toBe('UNSUPPORTED');
  });
});
