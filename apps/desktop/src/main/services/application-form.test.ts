import { describe, expect, it } from 'vitest';
import { createEmptyCandidateProfile } from '@ai-vacancy-hunter/domain';
import type {
  BrowserAutomation,
  BrowserFilePayload,
  BrowserSelectOption,
} from '@ai-vacancy-hunter/browser';
import {
  fillApplicationFormWithAutomation,
  fillDouApplicationFormWithAutomation,
  fillRobotaApplicationFormWithAutomation,
  fillWorkUaApplicationFormWithAutomation,
} from './application-form';

class FakeAutomation implements BrowserAutomation {
  readonly calls: string[] = [];
  readonly visible = new Set<string>(['textarea[name="message"]']);
  readonly options = new Map<string, BrowserSelectOption[]>();
  salaryOpened = false;
  html = '';
  checkboxChecked = true;

  async waitFor(selector: string): Promise<void> {
    this.calls.push(`wait:${selector}`);
    this.visible.add(selector);
  }

  async isVisible(selector: string): Promise<boolean> {
    if (selector === 'input[name="salary_changed"]' && this.salaryOpened) return true;
    return selector
      .split(',')
      .map((part) => part.trim())
      .some((part) => this.visible.has(part));
  }

  async isChecked(selector: string): Promise<boolean> {
    this.calls.push(`checked:${selector}`);
    return this.checkboxChecked;
  }

  async exists(selector: string): Promise<boolean> {
    if (selector.startsWith('input[type="file"]')) return true;
    return this.visible.has(selector);
  }

  async click(selector: string): Promise<void> {
    this.calls.push(`click:${selector}`);
    if (selector.includes('Змінити для цієї вакансії')) {
      this.salaryOpened = true;
      this.visible.add('input[name="salary_changed"]');
    }
    if (selector.includes('reply-btn-id')) {
      this.visible.add('textarea[name="descr"]');
    }
    if (selector === 'santa-checkbox label' || selector.startsWith('label[for^="sendFamiliar"]')) {
      this.checkboxChecked = false;
    }
  }

  async fill(selector: string, value: string): Promise<void> {
    this.calls.push(`fill:${selector}=${value}`);
  }

  async setInputFiles(selector: string, paths: string | string[]): Promise<void> {
    this.calls.push(`files:${selector}=${String(paths)}`);
  }

  async chooseFile(
    selector: string,
    files: string | string[] | BrowserFilePayload | BrowserFilePayload[],
  ): Promise<void> {
    this.calls.push(`choose:${selector}=${String(files)}`);
  }

  async press(selector: string, key: string): Promise<void> {
    this.calls.push(`press:${selector}:${key}`);
  }

  async getSelectOptions(selector: string): Promise<BrowserSelectOption[]> {
    return this.options.get(selector) ?? [];
  }

  async selectOption(selector: string, value: string): Promise<void> {
    this.calls.push(`select:${selector}=${value}`);
  }

  async screenshot(): Promise<void> {
    // not used
  }

  async content(): Promise<string> {
    return this.html;
  }

  async url(): Promise<string> {
    return 'https://djinni.co/jobs/1/';
  }

  async scrollToBottom(): Promise<void> {
    this.calls.push('scroll:bottom');
  }
}

const profile = createEmptyCandidateProfile();
profile.fullName = 'Yevhen Kameniev';
profile.linkedinUrl = 'https://linkedin.com/in/eugene-stone';
profile.minSalary = 2000;
profile.salaryCurrency = 'USD';

const coverLetter = { text: 'Hello!' };
const cv = { metadata: { originalName: '_CV_Yevhen-Kameniev.pdf' } };

describe('application form filling', () => {
  it('fills message, resume and adjusts salary to the vacancy upper bound', async () => {
    const automation = new FakeAutomation();
    automation.visible.add('select[name="cv_file_upload_id"]');
    automation.options.set('select[name="cv_file_upload_id"]', [
      { value: '1', label: '_CV_Yevhen-Kameniev.pdf' },
      { value: '2', label: '_CV_Yevhen-Kameniev_EN.pdf' },
    ]);

    const result = await fillApplicationFormWithAutomation(
      automation,
      { salaryMax: 1400, salaryCurrency: 'USD' },
      coverLetter,
      cv,
      profile,
    );

    expect(result.filled).toContain('Сопроводительное письмо');
    expect(result.filled).toContain('Резюме: _CV_Yevhen-Kameniev.pdf');
    expect(result.filled.some((item) => item.includes('1400'))).toBe(true);
    expect(automation.calls).toContain('fill:input[name="salary_changed"]=1400');
    expect(automation.calls.some((call) => call.startsWith('select:'))).toBe(true);
    expect(automation.calls.some((call) => call.includes('submit'))).toBe(false);
  });

  it('does not change salary when expectations fit the range', async () => {
    const automation = new FakeAutomation();
    const result = await fillApplicationFormWithAutomation(
      automation,
      { salaryMax: 3000, salaryCurrency: 'USD' },
      coverLetter,
      cv,
      { ...profile, minSalary: 2000 },
    );

    expect(result.filled.some((item) => item.includes('Зарплата'))).toBe(false);
    expect(automation.calls.some((call) => call.includes('salary_changed'))).toBe(false);
  });

  it('fills name and LinkedIn when the fields appear', async () => {
    const automation = new FakeAutomation();
    automation.visible.add('input[name="name"]');
    automation.visible.add('input[name="linkedin"]');

    const result = await fillApplicationFormWithAutomation(
      automation,
      { salaryMax: null, salaryCurrency: null },
      coverLetter,
      cv,
      profile,
    );

    expect(result.filled).toContain('Имя');
    expect(result.filled).toContain('LinkedIn');
    expect(automation.calls).toContain('fill:input[name="name"]=Yevhen Kameniev');
    expect(automation.calls).toContain(
      'fill:input[name="linkedin"], input[name="linkedin_url"]=https://linkedin.com/in/eugene-stone',
    );
  });

  it('reports a missing resume option instead of pretending it selected one', async () => {
    const automation = new FakeAutomation();
    automation.visible.add('select[name="cv_file_upload_id"]');
    automation.options.set('select[name="cv_file_upload_id"]', [
      { value: '1', label: 'Other CV.pdf' },
    ]);

    const result = await fillApplicationFormWithAutomation(
      automation,
      { salaryMax: null, salaryCurrency: null },
      coverLetter,
      cv,
      profile,
    );

    expect(result.skipped).toContain('Резюме с именем файла не найдено среди вариантов');
    expect(automation.calls.some((call) => call.startsWith('select:'))).toBe(false);
  });
});

describe('DOU form filling', () => {
  it('opens the reply form, fills the message and attaches the CV file', async () => {
    const automation = new FakeAutomation();
    automation.visible.delete('textarea[name="message"]');

    const result = await fillDouApplicationFormWithAutomation(
      automation,
      { text: 'Hello DOU!' },
      { name: '_CV_Yevhen-Kameniev.pdf', mimeType: 'application/pdf', buffer: Buffer.from('pdf') },
    );

    expect(result.filled).toContain('Сопроводительное письмо');
    expect(result.filled).toContain('Резюме (файл)');
    expect(automation.calls).toContain('fill:textarea[name="descr"]=Hello DOU!');
    expect(automation.calls.some((call) => call.includes('files:input[name="user_cv"]'))).toBe(
      true,
    );
  });
});

describe('Robota.ua form filling', () => {
  it('selects the existing resume by filename and disables the similar-jobs email', async () => {
    const automation = new FakeAutomation();
    automation.visible.add('santa-radio-button');
    automation.visible.add('textarea[name="cover-letter"]');
    automation.html = `
      <santa-radio-button>
        <input type="radio" hidden value="1" id="radio-button--A1">
        <label for="radio-button--A1"><div class="radio checked"></div>Other.pdf</label>
      </santa-radio-button>
      <santa-radio-button>
        <input type="radio" hidden value="2" id="radio-button--B1">
        <label for="radio-button--B1"><div class="radio"></div>_CV_Yevhen-Kameniev.pdf09.12.26</label>
      </santa-radio-button>`;

    const result = await fillRobotaApplicationFormWithAutomation(
      automation,
      { text: 'Hello Robota!' },
      { name: '_CV_Yevhen-Kameniev.pdf', mimeType: 'application/pdf', buffer: Buffer.from('pdf') },
    );

    expect(result.filled).toContain('Сопроводительное письмо');
    expect(result.filled).toContain('Резюме: _CV_Yevhen-Kameniev.pdf');
    expect(result.filled).toContain('Подписка на похожие вакансии отключена');
    expect(automation.calls).toContain('fill:textarea[name="cover-letter"]=Hello Robota!');
    expect(automation.calls).toContain('click:label[for="radio-button--B1"]');
    expect(automation.checkboxChecked).toBe(false);
    expect(automation.calls.some((call) => call.includes('files:#inputFile'))).toBe(false);
  });
});

describe('Work.ua form filling', () => {
  it('uploads the CV, enables the cover letter and disables similar jobs email', async () => {
    const automation = new FakeAutomation();
    automation.visible.add('[role="dialog"]');
    automation.visible.add('textarea#description');

    const result = await fillWorkUaApplicationFormWithAutomation(
      automation,
      { text: 'Hello Work.ua!' },
      { name: '_CV_Yevhen-Kameniev.pdf', mimeType: 'application/pdf', buffer: Buffer.from('pdf') },
    );

    expect(result.filled).toContain('Резюме (файл)');
    expect(result.filled).toContain('Сопроводительный текст');
    expect(automation.calls).toContain('fill:textarea#description=Hello Work.ua!');
    expect(
      automation.calls.some((call) => call.includes('files:input[type="file"][accept*=".pdf"]')),
    ).toBe(true);
    expect(automation.checkboxChecked).toBe(false);
  });
});
