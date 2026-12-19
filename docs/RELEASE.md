# Релиз Production Edition

Релиз собирается локально: GitHub Actions ограничены, а артефакты нужно проверить
на реальной машине.

## Две платформы — два этапа

Сначала macOS на основном Mac, затем Windows на Windows-машине. У каждой платформы
свой файл контрольных сумм:

- macOS: `SHA256SUMS-macos.txt`;
- Windows: `SHA256SUMS-windows.txt`.

Не заменяйте один файл другим и не объединяйте их: при обновлении релиза загружайте
только новый файл для соответствующей платформы.

## 1. Подготовка

- [ ] Проверить `docs/RELEASE_CHECKLIST.md`.
- [ ] Поднять версию в `apps/desktop/package.json`.
- [ ] Убедиться, что в репозитории нет CV, профиля, БД, cookies и ключей.
- [ ] Проверить донат-реквизиты (см. ниже).

## 2. Донат-реквизиты

В публичном репозитории `config/donation.ts` содержит пустые значения.
Для релизной сборки передайте реквизиты через build-переменные:

```bash
AVH_DONATION_URL='https://send.monobank.ua/jar/...' \
AVH_DONATION_CARD='0000000000000000' \
pnpm release:production
```

Значения попадут только в renderer-бандл и не будут закоммичены. Для локальной
сборки можно создать gitignored `.env.local` в корне репозитория:

```text
AVH_DONATION_URL=https://...
AVH_DONATION_CARD=0000000000000000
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
   профиля браузера и `.env`;
4. создаётся `SHA256SUMS-macos.txt` только с macOS-артефактами.

Артефакты:

```text
release/production/AI-Vacancy-Hunter-<version>-x64.dmg
release/production/AI-Vacancy-Hunter-<version>-arm64.dmg
release/production/SHA256SUMS-macos.txt
```

## 4. Публикация

```bash
gh release create v<version> \
  release/production/*.dmg \
  --title "AI Vacancy Hunter <version>" \
  --notes-file docs/RELEASE_NOTES_<version>.md
```

В описании релиза обязательно оставляйте в конце блок «Поділіться враженнями» с
ссылками на GitHub, Issues и [опрос первых пользователей](https://github.com/Eugene-Stone/AI-Vacancy-Hunter/issues/new?template=feedback.yml)
(образец — в `docs/RELEASE_NOTES_0.1.3.md`).

Загружать **только** Production-артефакты. Personal Edition в GitHub Releases не
публикуется.

## Windows-этап

На Windows-машине после `pnpm package:production` появится `.exe` и
`SHA256SUMS-windows.txt` (скрипт определяет платформу автоматически). Загрузите их
в тот же GitHub Release:

```powershell
gh release upload v<version> `
  release/production/AI-Vacancy-Hunter-<version>-x64.exe `
  release/production/SHA256SUMS-windows.txt
```

## 5. После релиза

- [ ] Сделать репозиторий публичным (если ещё приватный).
- [ ] Проверить README: установка, первый запуск без подписи, ссылка на релиз.
- [ ] Проверить скачивание DMG на чистой машине.
- [ ] Windows-сборка и проверка — после первого macOS-релиза, на Windows-машине.

## 6. Подпись

Сейчас DMG подписаны ad-hoc. Gatekeeper предупреждает; инструкция — в README.
Переход на Developer ID и нотаризацию описан в `docs/RELEASE_CHECKLIST.md`.
