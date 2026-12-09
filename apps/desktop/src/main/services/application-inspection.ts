import { robotaApplyUrl } from '@ai-job-hunter/source-adapters';
import { backgroundHeadless, readBrowserPage } from './browser';

function isRobota(url: string): boolean {
  try {
    return new URL(url).hostname === 'robota.ua';
  } catch {
    return false;
  }
}

function isRobotaApplied(html: string): boolean {
  return /Ви відгукнулись|Відгукнутися повторно/i.test(html);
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

  if (!isRobota(canonicalUrl)) {
    return readBrowserPage(canonicalUrl, { headless });
  }

  const vacancy = await readBrowserPage(canonicalUrl, { headless });
  if (isRobotaApplied(vacancy.html) || !/Відгукнутись/i.test(vacancy.html)) {
    return vacancy;
  }

  return readBrowserPage(robotaApplyUrl(canonicalUrl), { headless });
}
