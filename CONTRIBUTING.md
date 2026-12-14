# Як долучитися до AI Vacancy Hunter

Дякуємо за інтерес до проєкту! Нижче — короткі правила, щоб зміни було легко
перевірити й прийняти.

## Повідомити про проблему або запропонувати ідею

- Використовуйте [Issues](https://github.com/Eugene-Stone/AI-Vacancy-Hunter/issues)
  та відповідні шаблони (баг / фіча).
- Для запитань, обговорень і показу своїх сценаріїв є
  [Discussions](https://github.com/Eugene-Stone/AI-Vacancy-Hunter/discussions).
- Перед створенням issue пошукайте, чи немає вже схожої.
- **Ніколи не додавайте** реальні CV, профілі, бази даних, cookies, API-ключі,
  скріншоти з особистими даними або донат-реквізити. Для демонстрацій
  використовуйте вигадані дані з [`demo/seed-demo.mjs`](demo/seed-demo.mjs).

## Розробка

Потрібні Node.js 22.15+ (рекомендовано 24) і pnpm 12.

```bash
corepack enable pnpm
pnpm install
pnpm dev
```

Структура репозиторію:

- `apps/desktop` — Electron-застосунок (main, preload, React renderer);
- `packages/domain` — доменні типи, схеми, правила;
- `packages/database` — схема, міграції та репозиторії (libsql);
- `packages/ai` — промпти й OpenAI-сумісний клієнт;
- `packages/source-adapters` — адаптери Djinni, DOU, Robota.ua, Work.ua;
- `packages/browser` — Camoufox/Playwright-провайдери;
- `docs/` — документація, `demo/` — вигадані дані та запис медіа.

## Перед Pull Request

Запустіть усі перевірки з кореня репозиторію:

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm smoke
```

Вимоги до PR:

- одна логічна зміна на PR, зрозумілий опис «що і чому»;
- нові рядки інтерфейсу — через `apps/desktop/src/renderer/src/i18n/` (без літералів у компонентах);
- нові залежності — лише за реальної потреби, з поясненням у PR;
- оновіть документацію/`CHANGELOG.md`, якщо зміна впливає на користувачів;
- не комітьте секрети, `.env.local`, `release/`, `_temp/`, `demo/user-data/` та інші артефакти з `.gitignore`.

## Демо та скриншоти

Для скриншотів, GIF і відео використовуйте лише вигадані дані з `demo/` і
**світлу тему** — деталі в [`demo/README.md`](demo/README.md) та `AGENTS.md`.

## Ліцензія

Долучаючись до проєкту, ви погоджуєтеся, що ваш внесок поширюється на умовах
ліцензії [MIT](LICENSE).
