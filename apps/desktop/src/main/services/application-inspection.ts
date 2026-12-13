import { robotaApplyUrl } from '@ai-vacancy-hunter/source-adapters';
import { backgroundHeadless, getBrowserAutomation, readBrowserPage } from './browser';

function isRobota(url: string): boolean {
  try {
    return new URL(url).hostname === 'robota.ua';
  } catch {
    return false;
  }
}

function isWorkUa(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return host === 'work.ua' || host.endsWith('.work.ua');
  } catch {
    return false;
  }
}

function isRobotaApplied(html: string): boolean {
  return /Ви відгукнулись|Відгукнутися повторно/i.test(html);
}

async function waitForMarker(selector: string, timeoutMs = 10_000): Promise<void> {
  try {
    await getBrowserAutomation().waitFor(selector, timeoutMs);
  } catch {
    // Если маркер не появился, вернём то, что успело отрендериться.
  }
}

/**
 * Загружает страницу, по которой можно разобрать форму отклика.
 * У Robota.ua форма живёт на отдельном маршруте `/apply?newApply=true`,
 * поэтому карточку вакансии открываем только чтобы понять состояние отклика.
 */
export async function readApplicationAnalysisPage(
  canonicalUrl: string,
): Promise<{ html: string; url: string }> {
  const headless = await backgroundHeadless();

  if (isWorkUa(canonicalUrl)) {
    await readBrowserPage(canonicalUrl, { headless });
    await waitForMarker('#h1-name');
    const automation = getBrowserAutomation();
    return { html: await automation.content(), url: await automation.url() };
  }

  if (!isRobota(canonicalUrl)) {
    return readBrowserPage(canonicalUrl, { headless });
  }

  await readBrowserPage(canonicalUrl, { headless });
  // Angular рендерит карточку после загрузки документа: без ожидания можно
  // прочитать пустую оболочку и ошибочно решить, что кнопки/формы нет.
  // Ждём именно кнопку отклика, а не заголовок: заголовок появляется раньше,
  // и по нему нельзя понять, доступна ли форма.
  await waitForMarker('button:has-text("Відгукнутись"), button:has-text("Відгукнутися повторно")');
  const automation = getBrowserAutomation();
  const vacancyHtml = await automation.content();
  const vacancyUrl = await automation.url();

  if (isRobotaApplied(vacancyHtml) || !/Відгукнутись|Відгукнутися/i.test(vacancyHtml)) {
    return { html: vacancyHtml, url: vacancyUrl };
  }

  await readBrowserPage(robotaApplyUrl(canonicalUrl), { headless });
  await waitForMarker(
    'santa-radio-button, p:has-text("Оберіть спосіб відгуку"), textarea[name="cover-letter"]',
  );
  return { html: await automation.content(), url: await automation.url() };
}
