import { describe, expect, it } from 'vitest';
import { detectAccessBlock } from './access';

describe('access block detection', () => {
  it('detects CAPTCHA', () => {
    expect(
      detectAccessBlock('<div>Перевірте, що ви не робот</div>', 'https://djinni.co/jobs/1/')?.kind,
    ).toBe('CAPTCHA');
  });

  it('detects login pages', () => {
    expect(
      detectAccessBlock('<form name="password"></form>', 'https://djinni.co/login/')?.kind,
    ).toBe('LOGIN');
  });

  it('detects 403 and 429', () => {
    expect(detectAccessBlock('<h1>403 Forbidden</h1>', 'https://djinni.co/jobs/1/')?.kind).toBe(
      'FORBIDDEN',
    );
    expect(detectAccessBlock('429 Too Many Requests', 'https://djinni.co/jobs/1/')?.kind).toBe(
      'FORBIDDEN',
    );
  });

  it('does not block a normal form', () => {
    expect(
      detectAccessBlock(
        '<form id="apply_form"><textarea name="message"></textarea><button type="submit">Надіслати відгук</button></form>',
        'https://djinni.co/jobs/1/',
      ),
    ).toBeNull();
  });
});
