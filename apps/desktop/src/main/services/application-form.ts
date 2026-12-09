import type { BrowserAutomation, BrowserFilePayload } from '@ai-job-hunter/browser';
import type { CandidateProfile } from '@ai-job-hunter/domain';

export interface FillJob {
  salaryMax: number | null;
  salaryCurrency: string | null;
}

export interface FillCoverLetter {
  text: string;
}

export interface FillCv {
  metadata: { originalName: string } | null;
}

export interface FillOutcome {
  filled: string[];
  skipped: string[];
}

function normalizeResumeName(value: string): string {
  return value
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[^a-z0-9а-яіїєґ]+/gi, '');
}

/**
 * Заполняет простую форму Djinni через абстракцию браузера.
 * Вынесено отдельно от Electron, чтобы покрывать сценарии мок-тестами.
 */
export async function fillApplicationFormWithAutomation(
  automation: BrowserAutomation,
  job: FillJob,
  coverLetter: FillCoverLetter,
  cv: FillCv,
  profile: CandidateProfile,
): Promise<FillOutcome> {
  const filled: string[] = [];
  const skipped: string[] = [];

  const messageSelector = 'textarea[name="message"]';
  if (!(await automation.isVisible(messageSelector))) {
    await automation.click(
      'a.js-inbox-toggle-reply-form, button.js-inbox-toggle-reply-form, a:has-text("Відгукнутися"), button:has-text("Відгукнутися"), a:has-text("Откликнуться")',
    );
  }
  await automation.waitFor(messageSelector);
  await automation.fill(messageSelector, coverLetter.text);
  filled.push('Сопроводительное письмо');

  const nameSelector = 'input[name="name"]';
  if (profile.fullName.trim() && (await automation.isVisible(nameSelector))) {
    await automation.fill(nameSelector, profile.fullName.trim());
    filled.push('Имя');
  }

  const linkedinSelector = 'input[name="linkedin"], input[name="linkedin_url"]';
  if (profile.linkedinUrl.trim() && (await automation.isVisible(linkedinSelector))) {
    await automation.fill(linkedinSelector, profile.linkedinUrl.trim());
    filled.push('LinkedIn');
  }

  const resumeSelector = 'select[name="cv_file_upload_id"]';
  if (await automation.isVisible(resumeSelector)) {
    const metadata = cv.metadata;
    if (metadata) {
      const options = await automation.getSelectOptions(resumeSelector);
      const target = metadata.originalName;
      const match =
        options.find(
          (option) => normalizeResumeName(option.label) === normalizeResumeName(target),
        ) ??
        options.find((option) =>
          normalizeResumeName(option.label).includes(normalizeResumeName(target)),
        );
      if (match) {
        await automation.selectOption(resumeSelector, match.value);
        filled.push(`Резюме: ${match.label}`);
      } else {
        skipped.push('Резюме с именем файла не найдено среди вариантов');
      }
    } else {
      skipped.push('Резюме (CV) не загружено');
    }
  } else {
    skipped.push('Поле выбора резюме не найдено');
  }

  const salarySelector = 'input[name="salary_changed"]';
  if (job.salaryMax !== null) {
    const currencyMatches =
      !profile.salaryCurrency ||
      !job.salaryCurrency ||
      profile.salaryCurrency === job.salaryCurrency;
    const expectationsTooHigh = profile.minSalary !== null && profile.minSalary > job.salaryMax;
    const shouldAdjust = expectationsTooHigh || profile.minSalary === null;

    if (shouldAdjust && currencyMatches) {
      if (!(await automation.isVisible(salarySelector))) {
        try {
          await automation.click(
            'a:has-text("Змінити для цієї вакансії"), button:has-text("Змінити для цієї вакансії"), a:has-text("Изменить для этой вакансии"), button:has-text("Изменить для этой вакансии")',
          );
        } catch {
          skipped.push('Не удалось открыть поле изменения зарплаты');
        }
      }

      if (await automation.isVisible(salarySelector)) {
        await automation.fill(salarySelector, String(job.salaryMax));
        await automation.press(salarySelector, 'Tab').catch(() => undefined);
        filled.push(
          `Зарплата: ${job.salaryMax} ${job.salaryCurrency ?? ''} (изменено для вакансии)`.trim(),
        );
      } else {
        skipped.push('Поле зарплаты не найдено после нажатия «Изменить»');
      }
    } else if (!currencyMatches) {
      skipped.push('Валюта зарплаты в профиле и вакансии отличается');
    }
  } else {
    skipped.push('Верхняя граница зарплаты не указана');
  }

  return { filled, skipped };
}

/** Заполнение простой формы DOU: сообщение и файл резюме. */
export async function fillDouApplicationFormWithAutomation(
  automation: BrowserAutomation,
  coverLetter: FillCoverLetter,
  cvFile: BrowserFilePayload | null,
): Promise<FillOutcome> {
  const filled: string[] = [];
  const skipped: string[] = [];

  if (!(await automation.isVisible('textarea[name="descr"]'))) {
    await automation.click('#reply-btn-id, a:has-text("Відгукнутися на вакансію")');
  }
  await automation.waitFor('textarea[name="descr"]');
  await automation.fill('textarea[name="descr"]', coverLetter.text);
  filled.push('Сопроводительное письмо');

  if (cvFile) {
    try {
      await automation.setInputFiles('input[name="user_cv"]', cvFile);
      filled.push('Резюме (файл)');
    } catch {
      skipped.push('Не удалось прикрепить файл резюме');
    }
  } else {
    skipped.push('Резюме (CV) не загружено');
  }

  return { filled, skipped };
}
