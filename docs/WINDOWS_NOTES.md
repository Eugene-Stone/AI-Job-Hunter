# Windows: сборка, проверка и перенос разработки на macOS

Документ для агентов, которые продолжат работу над проектом на **Intel Mac**, но должны
учитывать Windows-специфику. Windows-сборка Production проверена 2026-12-12 на Windows 10
Pro 22H2 (build 19045, x64). Ниже — что важно не сломать и как повторить проверку.

## Главное для агента на macOS

- **Windows-установщик (.exe/NSIS) собирать и проверять на Windows.** electron-builder
  официально не поддерживает надёжную кросс-сборку NSIS с macOS; артефакт для GitHub Release
  должен быть получен на Windows-машине (или в Windows CI). macOS-сборки (DMG) — отдельно.
- Код приложения кроссплатформенный. Правки этого этапа (`backup.ts`, тестовый helper) не
  меняют поведение на macOS и нужны только для корректной работы с файловой системой Windows.
- Не удаляйте повторы при удалении временных каталогов: на Windows libsql/антивирус держат
  файл БД после `close()` и удаление падает с `EBUSY`/`EPERM`. Подробности ниже.
- Пути в бэкапах нормализуются: при восстановлении скриншоты переписываются на актуальный
  каталог (`rewriteRestoredScreenshotPaths`), поэтому mac-бэкап открывается на Windows.

## 1. Окружение и зависимости

- Windows 10/11 x64, Node.js `>=22.15 <25` (проверено на 24.24.0), pnpm 12.23.0, Git.
- `corepack enable pnpm` в `C:\Program Files\nodejs` требует прав администратора. Без них
  рабочий вариант — corepack-шим в пользовательском каталоге:

  ```powershell
  $bin = "$env:LOCALAPPDATA\Temp\opencode\bin"
  corepack enable --install-directory $bin pnpm
  $env:PATH = "$bin;$env:PATH"
  pnpm --version
  ```

  Если PowerShell блокирует `pnpm.ps1` по ExecutionPolicy — удалите `.ps1`-шимы, останутся
  `.cmd`.
- Electron не всегда скачивается postinstall'ом pnpm. Если `node_modules\electron\dist`
  отсутствует:

  ```powershell
  node node_modules\electron\install.js
  ```

- `@libsql/win32-x64-msvc` должен присутствовать (`Test-Path node_modules\@libsql\win32-x64-msvc`).

## 2. Особенности Windows, которые уже учтены в коде

### libsql держит файл БД после `close()`

На Windows `@libsql/client` (native) освобождает файл не мгновенно: `rm`/`unlink` сразу после
`client.close()` падает с `EBUSY`/`EPERM`. Файл освобождается через несколько секунд (иногда
дольше под нагрузкой/антивирусом).

- **Экспорт данных** (`apps/desktop/src/main/services/backup.ts`): временный каталог удаляется
  с повторами и **не превращает успешный экспорт в ошибку**. Не возвращайте одиночный `rm` —
  иначе на Windows UI покажет «Не удалось экспортировать данные», хотя ZIP уже создан.
- **Тесты БД** (`packages/database/src/test-support/remove-test-dir.ts`): `afterEach` удаляет
  временный каталог с повторами (до ~60 с), хук имеет таймаут 120 с. Если убрать повторы,
  `pnpm test` на Windows стабильно падает в `afterEach` (26 тестов), хотя сами проверки
  проходят. На macOS helper работает как раньше и почти не ждёт.
- Полный `pnpm test` на Windows идёт дольше (~3 минуты только на пакет `database`) — это норма.

### Каталог установки и метаданные (косметика)

- Исправлено: установщик теперь **assisted** (`nsis.oneClick: false`) и ставит
  приложение в `%LOCALAPPDATA%\Programs\AI Vacancy Hunter`. Появились страницы мастера,
  выбор каталога и кнопки «Далее/Установить». Старые скриншоты one-click установщика
  больше не актуальны — их нужно переснять после новой сборки.
- `afterPack` (`apps/desktop/resources/after-pack.cjs`) копирует VC++ runtime DLL
  (`vcruntime140`, `msvcp140` и связанные) в каталоги `@libsql/win32-x64-msvc` и
  `impit-win32-x64-msvc`. На машине сборки должен быть установлен
  **Microsoft Visual C++ 2015–2022 Redistributable (x64)** или Visual Studio с CRT;
  иначе hook предупредит, а на чистой Windows приложение снова упадёт с ошибкой
  загрузки native-модуля. `pnpm check:release` на Windows проверяет наличие
  `vcruntime140.dll` рядом с `@libsql`.
- В свойствах EXE `CompanyName = GitHub, Inc.`, потому что в `package.json` нет `author`.
  Для релиза стоит добавить `author` и при необходимости `productName`-метаданные.

### SmartScreen и подпись

- Установщик **не подписан** (`NotSigned`), это ожидаемо. У скачанного из интернета EXE будет
  Mark-of-the-Web и предупреждение SmartScreen: **«Подробнее» → «Выполнить в любом случае»**.
- У локально собранного файла MOTW нет, поэтому SmartScreen при локальной проверке не
  появляется — это не значит, что предупреждения не будет у пользователей.

## 3. Браузер, источники и сессии

- **Work.ua и Robota.ua собираются через Camoufox с авторизованной сессией**, а не обычным
  HTTP (`apps/desktop/src/main/services/workua.ts`, `robota.ts`). Без логина скан вернёт
  0 вакансий.
- Кнопка **«Проверить URL»** использует `net.fetch` (фиксированный User-Agent) и для этих
  сайтов может показывать `HTTP 403` — это ожидаемо и не влияет на скан.
- Чтобы источники работали: **Настройки → Браузер → «Подготовить браузер»**, затем
  **«Открыть для входа»** и войти в Work.ua/Robota.ua руками. Профиль:
  `%APPDATA%\AI Vacancy Hunter\browser-profiles\default`; cookies сохраняются между запусками.
- Установка Camoufox скачивает ~2.2 ГБ распакованных файлов в
  `%LOCALAPPDATA%\camoufox\camoufox\Cache`. На время установки main-процесс занят: UI и
  CDP/Playwright могут не отвечать несколько минут — это не зависание, дождитесь статуса
  «Готов». Повторная установка не требуется, если версия уже есть.
- Anti-bot/CAPTCHA не обходятся. Если сайт требует вход — нужен ручной логин.

## 4. Dev, Personal и Production

- `pnpm dev` запускает **Personal Edition** (по умолчанию `AVH_EDITION=personal`): есть
  «Отклики», «Пробный отклик», «Отправить отклик», personal-лимиты.
- Production проверяется только собранной редакцией:

  ```powershell
  pnpm build:production
  pnpm check:production
  pnpm package:production
  pnpm check:release
  ```

- `check:production` запускает `apps/desktop/out/main/index.js` через Electron из
  `node_modules` (нужен скачанный Electron) и проверяет: редакция production, отсутствие
  `window.api.applications`, вкладки «Отклики», кнопок отправки/готовности.
- `check:release` поддерживает `win-unpacked` и `.exe`; проверяет, что в `resources`/`app.asar`
  нет БД, CV, cookies, профиля браузера и `.env`.
- В Production кнопок реальной отправки нет, `allowRealSubmission` из personal-настроек
  игнорируется. Но в dev/Personal эта настройка действует — не включайте без необходимости.

## 5. Данные, ключи и донат

- Данные: `%APPDATA%\AI Vacancy Hunter` (`data/app.db`, `files/cv`, `files/screenshots`,
  `browser-profiles`). В Git не попадают.
- API-ключ хранится в таблице `secrets` через Windows DPAPI (`safeStorage`), в БД только
  шифротекст. В экспорт ZIP и диагностику ключ не попадает.
- Контрольные суммы: macOS-этап создаёт `SHA256SUMS-macos.txt`, Windows-этап —
  `SHA256SUMS-windows.txt`. Не объединяйте их.
- Донат-реквизиты подставляются на этапе сборки из gitignored `.env.local`
  (`AVH_DONATION_URL`, `AVH_DONATION_CARD`) или переменных окружения — в Git их нет.
  Собранный EXE содержит реквизиты, если они были заданы при сборке.

## 6. Автоматизация проверки (Playwright + Electron)

Проверки выполнялись скриптами в gitignored `_temp/windows-check/` (не коммитятся):
`playwright-core._electron.launch({ executablePath: <installed exe> })`.

Нюансы, которые стоит помнить при повторной автоматизации:

- **Single instance lock**: одновременно может работать только один экземпляр приложения.
  Перед запуском проверки закройте установленное приложение/dev.
- Нативные диалоги (`showSaveDialog`, `showOpenDialog`) в main-процессе подменяются через
  `app.evaluate(({ dialog }) => { dialog.showSaveDialog = async () => ({...}) })`.
- Восстановление из ZIP делает `app.relaunch()` + `app.exit(0)` через ~1.2 с. В тесте либо
  патчим `app.relaunch`/`app.exit`, либо ловим закрытие страницы и запускаем приложение снова:
  следующий старт применит `restore-pending.json`.
- После восстановления mac-бэкапа `secrets` пуст — API-ключ нужно вводить заново (так и
  задумано). Скриншоты получают Windows-пути, файлы переносятся в `files/screenshots`.
- При длинной установке Camoufox не опрашивайте DOM каждые пару секунд: CDP может не отвечать.
  Надёжнее следить за появлением `version.json` в кэше, затем читать UI.

## 7. Быстрый чек-лист Windows-сборки

```powershell
pnpm install --frozen-lockfile
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build:production
pnpm check:production
pnpm package:production
pnpm check:release
# установка (per-user, silent) и запуск
Start-Process .\release\production\AI-Vacancy-Hunter-0.1.0-x64.exe -ArgumentList '/S' -Wait
Start-Process "$env:LOCALAPPDATA\Programs\AI Vacancy Hunter\AI Vacancy Hunter.exe"
```

Артефакт: `release/production/AI-Vacancy-Hunter-<version>-x64.exe`.

## 8. Известные ограничения проверки

- Проверка шла на Windows 10 x64 с очищенным `userData`, а не на чистой VM.
- Для сканов Work.ua/Robota.ua нужен ручной логин в Camoufox (сессия хранится в профиле).
- AI-оценка/письма требуют рабочего ключа провайдера и лимитов аккаунта. На проверке с
  **DeepSeek** (`https://api.deepseek.com/v1`, модель `deepseek-flash`) всё работает:
  соединение ~334 мс, AI-оценка сохраняется (`Score`, `Confidence`, категория), письмо
  генерируется и копируется. Если у OpenRouter не хватает кредитов, он вернёт `HTTP 402` —
  приложение корректно покажет ошибку и пометит вакансию «На разбор» (`Score: 0`,
  `Confidence: 0`), это не баг приложения.
- Обратный перенос Windows → macOS проверялся только по коду/путям: на момент проверки
  macOS-машины не было. Пути переписываются на `files/screenshots` целевой ОС.
- Реальные отклики при проверке не отправлялись.
