export type AccessBlockKind = 'CAPTCHA' | 'LOGIN' | 'FORBIDDEN' | 'UNKNOWN';

export interface AccessBlock {
  kind: AccessBlockKind;
  message: string;
}

function visibleText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Определяет ситуации, в которых автоматическая отправка должна остановиться:
 * CAPTCHA, редирект на login, 403/429. Сайт при этом не обходим.
 */
export function detectAccessBlock(html: string, url: string): AccessBlock | null {
  const text = visibleText(html);
  const lowerUrl = url.toLowerCase();

  if (
    /(captcha|recaptcha|hcaptcha|cf-turnstile|just a moment|перевірте, що ви не робот|подтвердите, что вы не робот|я не робот|i'm not a robot)/i.test(
      text,
    )
  ) {
    return {
      kind: 'CAPTCHA',
      message: 'Сайт требует CAPTCHA. Автоматическая отправка остановлена.',
    };
  }

  const loginUrl = /\/(login|signin|sign-in|auth)(\/|\?|$)/i.test(lowerUrl);
  const loginForm = /name="password"/i.test(html) && /(увійти|войти|sign in|log in)/i.test(text);
  if (loginUrl || loginForm) {
    return {
      kind: 'LOGIN',
      message: 'Сессия истекла: сайт показывает страницу входа. Войдите и повторите.',
    };
  }

  if (
    /(403 forbidden|access denied|доступ заборонено|доступ запрещен|429 too many|too many requests)/i.test(
      text,
    )
  ) {
    return {
      kind: 'FORBIDDEN',
      message: 'Сайт ограничил доступ (403/429). Автоматическая отправка остановлена.',
    };
  }

  return null;
}
