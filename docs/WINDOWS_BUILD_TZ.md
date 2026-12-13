# ТЗ для Windows-агента: собрать и проверить Production Edition

## 0. Контекст

- Репозиторий: `https://github.com/Eugene-Stone/AI-Vacancy-Hunter`
- Ветка: **main** (не отдельная ветка, не старый тег).
- Первый macOS-релиз `v0.1.0` уже опубликован: DMG x64/arm64 + `SHA256SUMS-macos.txt`.
- Windows-артефакта в релизе сейчас нет. Его нужно собрать, проверить и добавить.
- Владелец сам обновит локальную копию из Git и запустит агента.
- Сборка и проверка Windows-установщика выполняются **только на Windows**;
  macOS-кросс-сборка для релиза не используется.

## 1. Что уже должно быть на машине

- Windows 10/11 x64.
- Git.
- Node.js `>=22.15 <25` (проверено на 24.x).
- pnpm 12.23.0 через corepack.
- **Microsoft Visual C++ 2015–2022 Redistributable (x64)** — обязательно.
  Без него `afterPack` не сможет вложить `vcruntime140.dll`/`msvcp140.dll`,
  и приложение упадёт на чистой Windows.
- Свободно минимум 6 ГБ.
- Желательно включить Developer Mode (electron-builder использует symlink).
- Интернет для `pnpm install`, Electron, NSIS и Camoufox.

## 2. Обновить проект

В папке проекта:

```powershell
git fetch origin
git checkout main
git pull origin main
```

Проверить, что в проекте есть:

```text
apps/desktop/resources/after-pack.cjs
apps/desktop/electron-builder.production.yml
docs/WINDOWS_NOTES.md
```

Если этих файлов нет — проект не обновлён до актуального `main`.

## 3. Установка зависимостей

```powershell
corepack enable pnpm
pnpm install --frozen-lockfile
```

Проверить Windows-бинарник libsql:

```powershell
Test-Path node_modules\@libsql\win32-x64-msvc
```

Должно быть `True`.

Если Electron не скачался:

```powershell
node node_modules\electron\install.js
```

## 4. Проверки перед сборкой

```powershell
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
```

`pnpm test` на Windows может идти заметно дольше из-за очистки временных
каталогов libsql — это нормально.

## 5. Сборка Production

```powershell
pnpm build:production
pnpm check:production
pnpm package:production
pnpm check:release
```

Ожидаемые артефакты:

```text
release/production/AI-Vacancy-Hunter-0.1.0-x64.exe
release/production/SHA256SUMS-windows.txt
release/production/win-unpacked/
```

Важно: установщик должен быть **assisted NSIS** (`oneClick: false`), а не
одношаговый. Должны быть страницы мастера и выбор каталога.
Каталог установки по умолчанию:

```text
%LOCALAPPDATA%\Programs\AI Vacancy Hunter
```

## 6. Проверить VC++ runtime

`afterPack` должен скопировать runtime DLL в:

```text
release/production/win-unpacked/resources/app.asar.unpacked/node_modules/@libsql/win32-x64-msvc
release/production/win-unpacked/resources/app.asar.unpacked/node_modules/impit-win32-x64-msvc
```

Проверить:

```powershell
Test-Path "release\production\win-unpacked\resources\app.asar.unpacked\node_modules\@libsql\win32-x64-msvc\vcruntime140.dll"
Test-Path "release\production\win-unpacked\resources\app.asar.unpacked\node_modules\impit-win32-x64-msvc\vcruntime140.dll"
```

Если `False`:

1. Установить Microsoft Visual C++ Redistributable x64.
2. Повторить `pnpm package:production`.
3. Убедиться, что в логе нет предупреждения `[after-pack] VC++ runtime DLLs not found`.

## 7. Установка на чистой Windows

1. Запустить `AI-Vacancy-Hunter-0.1.0-x64.exe`.
2. SmartScreen: **«Подробнее» → «Выполнить в любом случае»**.
3. Пройти страницы мастера, установить в каталог по умолчанию.
4. Запустить AI Vacancy Hunter.

Проверить:

- [ ] приложение запускается без ошибки native-модуля;
- [ ] создаётся БД, применяются миграции;
- [ ] на «Обзоре» строка «Редакция: Production»;
- [ ] нет вкладки «Отклики» и personal-кнопок;
- [ ] источники: 4 выключенных (Djinni, DOU, Robota.ua, Work.ua);
- [ ] нет блока «Поддержать» (реквизиты не передавались);
- [ ] фильтр стека пустой и выключен;
- [ ] жёсткие исключения пустые.

Функциональная проверка:

- [ ] AI-ключ сохраняется, соединение проверяется;
- [ ] Camoufox устанавливается и открывается;
- [ ] вход на Work.ua/Robota.ua сохраняется между перезапусками;
- [ ] скан собирает вакансии;
- [ ] AI-оценка сохраняется;
- [ ] «Сформировать отклик» создаёт письмо;
- [ ] письмо редактируется и копируется;
- [ ] «Откликнулся» переносит вакансию в «Уже откликались»;
- [ ] экспорт/восстановление ZIP работает;
- [ ] после восстановления macOS-бэкапа скриншоты открываются.

**Не отправлять реальные отклики** без отдельного разрешения владельца.

## 8. Скриншоты

Установщик изменился на assisted NSIS, старые one-click скриншоты не подходят.
Снять заново:

```text
docs/images/install/windows/
  windows-01-setup.png        — первый экран мастера
  windows-02-smartscreen.png  — SmartScreen
  windows-03-run-anyway.png   — «Выполнить в любом случае»
  windows-04-install.png      — экран установки/каталога
  windows-05-app.png          — главное окно Production
```

Требования: PNG, без личных данных/ключей/email/CV, диалоги целиком.
Можно обновить `docs/INSTALL.md`, если изменился установщик. **Не меняйте
текст GitHub Release**: владелец уже отредактировал его вручную. Добавляйте в релиз
только файлы `.exe` и `SHA256SUMS-windows.txt`.

## 9. Публикация Windows-артефакта

Только после успешной проверки на чистой Windows:

```powershell
gh release upload v0.1.0 `
  release/production/AI-Vacancy-Hunter-0.1.0-x64.exe `
  release/production/SHA256SUMS-windows.txt
```

Не загружать Personal Edition. Не удалять macOS-ассеты и
`SHA256SUMS-macos.txt`. Не редактировать название и описание релиза — только
загрузка Windows-файлов.

## 10. Ограничения

- Не коммитить `node_modules`, `out`, `release`, `data`, CV, cookies и ключи.
- Не коммитить реальные донат-реквизиты и `.env.local`.
- Не менять бизнес-логику macOS без необходимости; минимальные исправления
  Windows-специфичных проблем — можно, с описанием.
- Не обходить CAPTCHA/MFA/anti-bot.
- Не публиковать `.exe`, если не пройдена проверка на чистой Windows.

## 11. Отчёт

Прислать:

- версии Windows/Node/pnpm/Electron;
- результаты всех проверок;
- путь и SHA-256 установщика;
- статус VC++ runtime DLL;
- скриншоты;
- найденные баги и исправления;
- подтверждение, что macOS-ассеты релиза не тронуты.

## 12. Критерий готовности

- [ ] `pnpm test`, typecheck, lint — зелёные.
- [ ] `check:production` и `check:release` — зелёные.
- [ ] NSIS-мастер, установка в `%LOCALAPPDATA%\Programs\AI Vacancy Hunter`.
- [ ] Приложение запускается на чистой Windows без установленного вручную VC++ Runtime.
- [ ] Production-ограничения соблюдены.
- [ ] `SHA256SUMS-windows.txt` создан и проверен.
- [ ] `.exe` и checksum загружены в `v0.1.0`.
