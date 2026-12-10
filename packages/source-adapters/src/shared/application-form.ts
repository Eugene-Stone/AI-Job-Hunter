import { analyzeDjinniApplicationForm } from '../djinni/form';
import { analyzeDouApplicationForm } from '../dou/form';
import { analyzeRobotaApplicationForm } from '../robota/form';
import { analyzeWorkUaApplicationForm } from '../workua/form';
import type { ApplicationFormInspection } from './types';

/** Выбирает анализатор формы по домену вакансии. */
export function analyzeApplicationForm(html: string, url: string): ApplicationFormInspection {
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host === 'jobs.dou.ua' || host.endsWith('.jobs.dou.ua')) {
      return analyzeDouApplicationForm(html);
    }
    if (host === 'robota.ua' || host.endsWith('.robota.ua')) {
      return analyzeRobotaApplicationForm(html);
    }
    if (host === 'work.ua' || host.endsWith('.work.ua')) {
      return analyzeWorkUaApplicationForm(html);
    }
  } catch {
    // Некорректный URL — используем Djinni-анализатор как fallback.
  }
  return analyzeDjinniApplicationForm(html);
}
