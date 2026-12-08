# AI Job Hunter

Кроссплатформенное десктоп-приложение (Windows/macOS), которое собирает вакансии с
настроенных поисковых URL, оценивает их соответствие профилю кандидата с помощью LLM,
отправляет простые отклики (только там, где это разрешено и проверено) и отправляет
сложные или неопределённые случаи в очередь ручного разбора.

Приложение локальное, рассчитано на одного кандидата. Автоматизация по умолчанию
консервативная: сначала сбор, анализ и ручной разбор; автоотклики выключены, пока
пользователь явно их не включит. CAPTCHA, MFA, anti-bot и ограничения сайтов не обходятся —
источник ставится на паузу и требует действия пользователя.

## Статус

**Phase 0 — инспекция репозитория и план — завершена.**
Код приложения ещё не создан; идёт подготовка фундамента (Phase 1).

## Документация

| Документ | Содержание |
| --- | --- |
| [`docs/TECHNICAL_SPECIFICATION.md`](docs/TECHNICAL_SPECIFICATION.md) | полное техническое задание |
| [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md) | план фаз, критерии приёмки, текущий статус |
| [`docs/DECISIONS.md`](docs/DECISIONS.md) | архитектурные решения (ADR) |
| [`docs/REPOSITORY_INVENTORY.md`](docs/REPOSITORY_INVENTORY.md) | инвентаризация репозитория и окружения |
| [`docs/BLOCKERS.md`](docs/BLOCKERS.md) | блокеры и открытые вопросы |

## Планируемый стек

- Electron + React + TypeScript, сборка через electron-vite, упаковка electron-builder
- SQLite (`better-sqlite3`) + Drizzle ORM, миграции с первой версии
- Zod для валидации IPC, настроек, ответов LLM и данных адаптеров
- Camoufox + `playwright-core` (за интерфейсом `BrowserProvider`)
- DeepSeek (OpenAI-совместимый API) за интерфейсом `AIProvider`
- Vitest + Testing Library, Playwright Test на локальном mock job-board

## Требования к окружению

- Node.js >= 22.15 (проверено на 24.18.0)
- pnpm 12.x (через corepack: `corepack enable pnpm`)

Установка зависимостей и запуск появятся в Phase 1; до этого `package.json` — только
описание workspace.

## Структура

```text
apps/desktop/       Electron main, preload, renderer
packages/           domain, database, browser, ai, job-engine, application-engine, source-adapters
docs/               спецификация, план, решения, блокеры
tests/              фикстуры и mock job-board
scripts/            служебные скрипты
resources/          иконки и статические ресурсы
```

Каталоги создаются по мере реализации фаз.

## Безопасность и приватность

- Renderer без Node.js, только ограниченный preload API; все IPC-сообщения валидируются.
- API-ключи — в OS credential store (Electron `safeStorage`), не в открытом виде в SQLite.
- Профиль, CV, cover letter, cookies, логи и скриншоты — только в `app.getPath('userData')`,
  никогда в репозитории или установщике.
- Текст вакансий и страницы — недоверенные данные; инструкции из них не исполняются.
