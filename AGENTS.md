# AGENTS.md

## Після обнулення контексту

Не покладайся на підсумок попередньої сесії. Перед будь-якими змінами:

1. Перечитай `README.md` і цей `AGENTS.md`.
2. Перечитай усі `docs/**/*.md`, які стосуються задачі. Для загального контексту —
   `docs/DECISIONS.md`, `docs/BACKLOG.md`, `docs/BLOCKERS.md`,
   `docs/TECHNICAL_SPECIFICATION.md`.
3. Перевір `git status` і `git diff`, щоб не перезаписати ручні правки користувача.
4. З'ясуй актуальний стан: останні коміти, відкриті гілки, артефакти релізу.

## Карта документації

- `README.md` — огляд продукту, встановлення, розробка.
- `docs/INSTALL.md` — встановлення на macOS і Windows.
- `docs/USER_GUIDE.md` — користувацький посібник.
- `docs/TECHNICAL_SPECIFICATION.md` — технічна специфікація.
- `docs/IMPLEMENTATION_PLAN.md` — план реалізації.
- `docs/DECISIONS.md` — ухвалені рішення.
- `docs/BACKLOG.md` — заплановані задачі.
- `docs/BLOCKERS.md` — відомі блокери.
- `docs/RELEASE.md`, `docs/RELEASE_CHECKLIST.md` — процес і чекліст релізу.
- `docs/RELEASE_NOTES_0.1.0.md` — локальні нотатки релізу (можуть відрізнятися від GitHub).
- `docs/WINDOWS_NOTES.md` — особливості Windows-збирання.
- `docs/WINDOWS_BUILD_TZ.md` — ТЗ для Windows-агента.
- `docs/REPOSITORY_INVENTORY.md` — огляд структури репозиторію.
- `docs/adapters/*.md` — опис адаптерів джерел вакансій.

## Правила

- Общайся с пользователем по-русски.
- Не перезаписуй ручні правки користувача в документації та описах релізів.
- Не комітуй реальні донат-реквізити, API-ключі, CV, бази даних і cookies.
- Windows-установщик збирай і перевіряй лише на Windows.
- Публічні GitHub Releases містять лише Production Edition.
