# Чек-лист релиза

## Перед сборкой

- [ ] `pnpm format:check`
- [ ] `pnpm lint`
- [ ] `pnpm typecheck`
- [ ] `pnpm test`
- [ ] Проверить, что репозиторий не содержит CV, профилей, БД, ключей и cookies.
- [ ] Проверить `pnpm check:production` после production-сборки.

## macOS: переход с ad-hoc на Developer ID (когда появится подписка)

- [ ] Получить Apple Developer Program и сертификат **Developer ID Application**.
- [ ] В `electron-builder.production.yml` и `electron-builder.personal.yml`:
  - заменить `identity: '-'` на имя сертификата (или использовать `CSC_NAME`/`CSC_LINK`);
  - включить `hardenedRuntime: true`;
  - добавить `entitlements` и `entitlementsInherit` (Electron entitlements);
  - добавить `notarize` (electron-builder 26).
- [ ] Задать `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`
  либо `APPLE_API_KEY`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`.
- [ ] Пересобрать `pnpm package:production`; проверить `codesign -dv` и `spctl`.
- [ ] Проверить первый запуск без предупреждений Gatekeeper.
- [ ] Удалить из README раздел «Первый запуск без подписи».

## macOS

- [ ] `pnpm package:production` создаёт x64 и arm64 DMG.
- [ ] `pnpm package:personal` (только локально).
- [ ] Установить DMG на чистую копию macOS.
- [ ] Проверить первый запуск, создание БД, миграции, открытие окна.
- [ ] Проверить сбор вакансий и AI-оценку.
- [ ] Проверить, что в Production нет вкладки «Отклики» и кнопок отправки.
- [ ] Проверить, что в установщике нет ключей, CV, БД и профиля браузера.
- [ ] Проверить arm64 на Apple Silicon (или хотя бы `file`/`codesign`).
- [ ] Подпись/нотаризация — только при наличии Apple Developer.

## Windows

- [ ] Собрать NSIS-установщик на Windows-машине.
- [ ] Установить на чистую Windows.
- [ ] Проверить первый запуск, БД, сканирование, AI-оценку.
- [ ] Проверить Production: нет откликов и personal-настроек.
- [ ] Проверить SmartScreen (без подписи будет предупреждение).

## Данные

- [ ] Экспорт данных создаёт ZIP.
- [ ] В ZIP нет `secrets` и профиля браузера.
- [ ] Восстановление из ZIP проверено вручную.
- [ ] Ключ API после переноса вводится заново.

## Релиз

- [ ] Версия обновлена в `package.json`.
- [ ] README содержит актуальную инструкцию установки.
- [ ] В GitHub Release загружены только Production-артефакты (macOS x64/arm64 и Windows).
- [ ] Проверены контрольные суммы/размеры артефактов.
- [ ] В описании релиза есть блок «Поділіться враженнями» со ссылками на GitHub,
  Issues и опрос первых пользователей (`feedback.yml`).
- [ ] Лендинг `../AI-Vacancy-Hunter-Site`: обновлены `RELEASE_VERSION` в
  `src/app/components/sections/DownloadSection.tsx` (прямые ссылки на ассеты нового
  релиза) и `softwareVersion` в `src/app/structured-data.json`; проверены ссылки
  скачивания после деплоя Vercel.
- [ ] Репозиторий переведён в публичный (по решению владельца).
