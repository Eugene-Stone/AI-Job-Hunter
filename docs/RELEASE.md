# Релиз Production Edition

Релиз собирается локально: GitHub Actions ограничены, а macOS-артефакты нужно
проверить на реальной машине.

## 1. Подготовка

- [ ] Проверить `docs/RELEASE_CHECKLIST.md`.
- [ ] Поднять версию в `apps/desktop/package.json`.
- [ ] Убедиться, что в репозитории нет CV, профиля, БД, cookies и ключей.
- [ ] Проверить донат-реквизиты (см. ниже).

## 2. Донат-реквизиты

В публичном репозитории `config/donation.ts` содержит пустые значения.
Для релизной сборки передайте реквизиты через build-переменные:

```bash
AJH_DONATION_URL='https://send.monobank.ua/jar/...' \
AJH_DONATION_CARD='0000000000000000' \
pnpm release:production
```

Значения попадут только в renderer-бандл и не будут закоммичены. Для локальной
сборки можно создать gitignored `.env.local` в корне репозитория:

```text
AJH_DONATION_URL=https://...
AJH_DONATION_CARD=0000000000000000
```

Без значений блок поддержки будет скрыт; сборка не падает.

## 3. Сборка и проверки

```bash
pnpm release:production
```

Скрипт выполняет:

1. `pnpm package:production` — сборка под x64 и arm64;
2. `pnpm check:production` — запуск production-сборки и проверка отсутствия
   personal-функций;
3. `pnpm check:release` — проверка, что в DMG/app bundle нет БД, CV, cookies,
   профиля браузера и `.env`.

Артефакты:

```text
release/production/AI-Job-Hunter-<version>-x64.dmg
release/production/AI-Job-Hunter-<version>-arm64.dmg
```

## 4. Публикация

```bash
gh release create v<version> \
  release/production/*.dmg \
  --title "AI Job Hunter <version>" \
  --notes "Первый публичный релиз AI Job Hunter (Production Edition)."
```

Загружать **только** Production-артефакты. Personal Edition в GitHub Releases не
публикуется.

## 5. После релиза

- [ ] Сделать репозиторий публичным (если ещё приватный).
- [ ] Проверить README: установка, первый запуск без подписи, ссылка на релиз.
- [ ] Проверить скачивание DMG на чистой машине.
- [ ] Windows-сборка и проверка — после первого macOS-релиза, на Windows-машине.

## 6. Подпись

Сейчас DMG подписаны ad-hoc. Gatekeeper предупреждает; инструкция — в README.
Переход на Developer ID и нотаризацию описан в `docs/RELEASE_CHECKLIST.md`.
