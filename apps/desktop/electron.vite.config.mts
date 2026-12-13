import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import type { Plugin } from 'vite';

/**
 * Пакеты монорепозитория собираются в бандл, а не внешним require:
 * так они не зависят от node_modules в установленном приложении.
 *
 * ВАЖНО: каждый новый workspace-пакет (@ai-vacancy-hunter/*) нужно добавить сюда,
 * иначе main попытается импортировать его TypeScript-исходники через Node ESM.
 */
const EDITION = process.env.AVH_EDITION ?? 'personal';
if (EDITION !== 'personal' && EDITION !== 'production') {
  throw new Error(`AVH_EDITION must be "personal" or "production", got "${EDITION}"`);
}

const EDITION_DEFINE = {
  __APP_EDITION__: JSON.stringify(EDITION),
};

/**
 * Локальные реквизиты доната читаются из gitignored `.env.local` в корне
 * репозитория. В CI/Windows-сборке их можно передать через AVH_DONATION_URL/CARD.
 */
function readLocalEnv(): Record<string, string> {
  const file = resolve(dirname(fileURLToPath(import.meta.url)), '../../.env.local');
  try {
    const result: Record<string, string> = {};
    for (const rawLine of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const separator = line.indexOf('=');
      if (separator <= 0) continue;
      const key = line.slice(0, separator).trim();
      const value = line
        .slice(separator + 1)
        .trim()
        .replace(/^['"]|['"]$/g, '');
      if (key) result[key] = value;
    }
    return result;
  } catch {
    return {};
  }
}

const LOCAL_ENV = readLocalEnv();

// Реквизиты доната подставляются только в renderer и только на этапе сборки.
const DONATION_DEFINE = {
  __DONATION_URL__: JSON.stringify(
    process.env.AVH_DONATION_URL ?? LOCAL_ENV['AVH_DONATION_URL'] ?? '',
  ),
  __DONATION_CARD__: JSON.stringify(
    process.env.AVH_DONATION_CARD ?? LOCAL_ENV['AVH_DONATION_CARD'] ?? '',
  ),
};

const WORKSPACE_PACKAGES = [
  '@ai-vacancy-hunter/ai',
  '@ai-vacancy-hunter/browser',
  '@ai-vacancy-hunter/database',
  '@ai-vacancy-hunter/domain',
  '@ai-vacancy-hunter/source-adapters',
];

/**
 * CSP для production: без inline-скриптов, без eval, без внешних источников.
 * В dev Vite вставляет inline preamble для React Fast Refresh, поэтому там
 * разрешён 'unsafe-inline' и websocket HMR на localhost.
 */
const PRODUCTION_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-src 'none'",
].join('; ');

const DEVELOPMENT_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'self' ws://127.0.0.1:* ws://localhost:* http://127.0.0.1:* http://localhost:*",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-src 'none'",
].join('; ');

function contentSecurityPolicy(): Plugin {
  return {
    name: 'ai-vacancy-hunter-csp',
    transformIndexHtml: {
      order: 'pre',
      handler(html, context) {
        const csp = context.server ? DEVELOPMENT_CSP : PRODUCTION_CSP;
        return html.replace(
          '<!-- CSP -->',
          `<meta http-equiv="Content-Security-Policy" content="${csp}" />`,
        );
      },
    },
  };
}

export default defineConfig({
  main: {
    define: EDITION_DEFINE,
    plugins: [externalizeDepsPlugin({ exclude: WORKSPACE_PACKAGES })],
    resolve: {
      alias: {
        '@shared': resolve('src/shared'),
      },
    },
  },
  preload: {
    define: EDITION_DEFINE,
    plugins: [externalizeDepsPlugin({ exclude: WORKSPACE_PACKAGES })],
    resolve: {
      alias: {
        '@shared': resolve('src/shared'),
      },
    },
    build: {
      rollupOptions: {
        input: resolve(
          EDITION === 'personal'
            ? 'src/preload/index.personal.ts'
            : 'src/preload/index.production.ts',
        ),
        output: { entryFileNames: 'index.js' },
      },
    },
  },
  renderer: {
    base: './',
    define: { ...EDITION_DEFINE, ...DONATION_DEFINE },
    resolve: {
      alias: {
        '@': resolve('src/renderer/src'),
        '@shared': resolve('src/shared'),
        '@edition/batch-controls': resolve(
          EDITION === 'production'
            ? 'src/renderer/src/features/vacancies/edition/BatchControls.production.tsx'
            : 'src/renderer/src/features/vacancies/edition/BatchControls.personal.tsx',
        ),
        '@edition/vacancy-tools': resolve(
          EDITION === 'production'
            ? 'src/renderer/src/features/vacancies/edition/VacancyApplicationTools.production.tsx'
            : 'src/renderer/src/features/vacancies/edition/VacancyApplicationTools.personal.tsx',
        ),
      },
    },
    server: {
      host: '127.0.0.1',
      // Нестандартный порт + автоматический fallback: на машине могут работать
      // другие автоматизации, занимающие 5173/3000 и т.п.
      port: 5273,
      strictPort: false,
    },
    plugins: [react(), contentSecurityPolicy()],
    build: {
      rollupOptions: {
        input: resolve('src/renderer/index.html'),
      },
    },
  },
});
