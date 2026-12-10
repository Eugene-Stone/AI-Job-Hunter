import type { Page } from 'playwright-core';
import {
  type BrowserAutomation,
  type BrowserFilePayload,
  type BrowserSelectOption,
} from './provider';

/** Общая реализация BrowserAutomation для Playwright-совместимых браузеров. */
export function createPlaywrightAutomation(requirePage: () => Page): BrowserAutomation {
  const page = (): Page => requirePage();

  return {
    waitFor: async (selector: string, timeoutMs = 15_000): Promise<void> => {
      await page().waitForSelector(selector, { state: 'visible', timeout: timeoutMs });
    },
    isVisible: async (selector: string): Promise<boolean> => {
      const element = await page().$(selector);
      return element ? element.isVisible() : false;
    },
    isChecked: async (selector: string): Promise<boolean> => {
      return page().isChecked(selector);
    },
    exists: async (selector: string): Promise<boolean> => {
      return Boolean(await page().$(selector));
    },
    click: async (selector: string): Promise<void> => {
      await page().click(selector);
    },
    fill: async (selector: string, value: string): Promise<void> => {
      await page().fill(selector, value);
    },
    press: async (selector: string, key: string): Promise<void> => {
      await page().press(selector, key);
    },
    setInputFiles: async (
      selector: string,
      files: string | string[] | BrowserFilePayload | BrowserFilePayload[],
    ): Promise<void> => {
      await page().setInputFiles(selector, files);
    },
    chooseFile: async (
      triggerSelector: string,
      files: string | string[] | BrowserFilePayload | BrowserFilePayload[],
    ): Promise<void> => {
      const [chooser] = await Promise.all([
        page().waitForEvent('filechooser'),
        page().click(triggerSelector),
      ]);
      await chooser.setFiles(files);
    },
    getSelectOptions: async (selector: string): Promise<BrowserSelectOption[]> => {
      return page().$$eval(`${selector} option`, (options) =>
        options.map((option) => ({
          value: (option as unknown as { value: string }).value,
          label: ((option as unknown as { textContent: string | null }).textContent ?? '').trim(),
        })),
      );
    },
    selectOption: async (selector: string, value: string): Promise<void> => {
      await page().selectOption(selector, value);
    },
    screenshot: async (path: string): Promise<void> => {
      // JPEG заметно меньше PNG: для отладочных снимков качества 70 достаточно.
      if (/\.jpe?g$/i.test(path)) {
        await page().screenshot({ path, type: 'jpeg', quality: 70, fullPage: true });
      } else {
        await page().screenshot({ path, fullPage: true });
      }
    },
    content: async () => page().content(),
    url: async () => page().url(),
    scrollToBottom: async (): Promise<void> => {
      // Прокручиваем по шагам, а не прыгаем в конец: сайты с intersection
      // observer рендерят ленивые карточки только когда те проходят через
      // видимую область. Прыжок вниз пропускает промежуточные карточки.
      for (let step = 0; step < 400; step += 1) {
        const metrics = (await page().evaluate(
          '({ y: window.scrollY, height: document.body.scrollHeight, viewport: window.innerHeight })',
        )) as { y: number; height: number; viewport: number };
        if (metrics.y + metrics.viewport >= metrics.height - 2) break;
        await page().evaluate('window.scrollBy(0, 600)');
        await new Promise((resolve) => setTimeout(resolve, 120));
      }
    },
  };
}
