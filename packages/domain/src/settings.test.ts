import { describe, expect, it } from 'vitest';
import {
  BROWSER_ENGINES,
  browserSettingsSchema,
  defaultBrowserSettings,
  isSystemChromiumEngine,
  MANAGED_BROWSER_ENGINES,
  SYSTEM_CHROMIUM_ENGINES,
} from './settings';

describe('browser settings schema', () => {
  it('defaults to camoufox with visible window', () => {
    expect(defaultBrowserSettings()).toEqual({
      engine: 'camoufox',
      headless: false,
      showBackgroundWindow: false,
    });
    expect(browserSettingsSchema.parse({})).toEqual(defaultBrowserSettings());
  });

  it('accepts every supported managed and system browser engine', () => {
    for (const engine of BROWSER_ENGINES) {
      const parsed = browserSettingsSchema.parse({ engine });
      expect(parsed.engine).toBe(engine);
    }
  });

  it('rejects unsupported browser engines', () => {
    expect(() => browserSettingsSchema.parse({ engine: 'duckduckgo' })).toThrow();
    expect(() => browserSettingsSchema.parse({ engine: 'safari' })).toThrow();
  });

  it('distinguishes managed engines from system Chromium engines', () => {
    for (const engine of MANAGED_BROWSER_ENGINES) {
      expect(isSystemChromiumEngine(engine)).toBe(false);
    }
    for (const engine of SYSTEM_CHROMIUM_ENGINES) {
      expect(isSystemChromiumEngine(engine)).toBe(true);
    }
  });
});
