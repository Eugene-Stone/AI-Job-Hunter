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

**Phase 3 завершена (macOS 12+, Intel):** источники, профиль, документы, настройки,
Camoufox с persistent-профилем и видимым окном. Windows-тестирование — позже.

## Быстрый старт (macOS)

```bash
corepack enable pnpm   # если pnpm ещё не установлен
pnpm install
pnpm dev
```

Проверки перед коммитом:

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm smoke        # собирает и запускает приложение в изолированном каталоге данных
```

Особенности окружения:

- dev-сервер renderer слушает `127.0.0.1:5273`; если порт занят, Vite берёт следующий
  свободный. Других сетевых портов приложение не открывает.
- один экземпляр приложения (single instance lock) — два процесса не откроют одну БД.
- данные приложения: `app.getPath('userData')` → `~/Library/Application Support/AI Job Hunter`.
  Для изолированных проверок можно задать `AJH_USER_DATA_DIR`.
- `pnpm smoke` использует `AJH_SMOKE_TEST=1`, проверяет, что renderer получил данные по IPC,
  и удаляет временный каталог.

## Документация

| Документ                                                             | Содержание                                 |
| -------------------------------------------------------------------- | ------------------------------------------ |
| [`docs/TECHNICAL_SPECIFICATION.md`](docs/TECHNICAL_SPECIFICATION.md) | полное техническое задание                 |
| [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md)         | план фаз, критерии приёмки, текущий статус |
| [`docs/DECISIONS.md`](docs/DECISIONS.md)                             | архитектурные решения (ADR)                |
| [`docs/REPOSITORY_INVENTORY.md`](docs/REPOSITORY_INVENTORY.md)       | инвентаризация репозитория и окружения     |
| [`docs/BLOCKERS.md`](docs/BLOCKERS.md)                               | блокеры и открытые вопросы                 |

## Планируемый стек

- Electron + React + TypeScript, сборка через electron-vite, упаковка electron-builder
- SQLite (`@libsql/client`, N-API) + Drizzle ORM, миграции с первой версии
- Zod для валидации IPC, настроек, ответов LLM и данных адаптеров
- Camoufox + `playwright-core` (за интерфейсом `BrowserProvider`)
- DeepSeek (OpenAI-совместимый API) за интерфейсом `AIProvider`
- Vitest + Testing Library, Playwright Test на локальном mock job-board

## Браузер (Phase 3)

Используется Camoufox. Перед первым открытием сайта:

1. **Настройки → Браузер → «Подготовить браузер»** — скачает сборку (~1,3 ГБ загрузки,
   ~2,7 ГБ на диске) в системный кеш `~/Library/Caches/camoufox`. Это разовая операция,
   в репозиторий ничего не пишется. Браузер не устанавливается как обычное приложение:
   его нет в Launchpad и Applications — это управляемый компонент, который открывается
   кнопками внутри AI Job Hunter.
2. Кнопка **«Браузер»** в строке источника открывает сайт для входа. Профиль
   (`userData/browser-profiles/default`) сохраняет cookies и сессии между запусками.
3. Браузер закрывается при выходе из приложения. Headless-режим — только после проверки
   адаптеров; по умолчанию окно видимое.

## Требования к окружению

- macOS 12 Monterey или новее (Electron 43.9.1; Electron 44+ требует macOS 13)
- Windows 10/11 x64 — цель на потом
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
