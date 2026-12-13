# AI Vacancy Hunter 0.1.0 — Production Edition

Первый публичный релиз приложения для поиска вакансий.

## Возможности

- сбор вакансий с Djinni, DOU, Robota.ua и Work.ua;
- фильтры, сортировка, поиск и история вакансий;
- проверка дубликатов и недоступных вакансий;
- AI-оценка соответствия профилю и стеку;
- профиль кандидата, импорт PDF-резюме;
- индивидуальные сопроводительные письма через AI (до 1000 символов);
- ручная отметка «Откликнулся»;
- браузер Camoufox с постоянным профилем;
- тёмная, светлая и системная темы;
- экспорт резервной копии и восстановление между macOS и Windows;
- диагностический JSON без секретов.

## Installation Guide — macOS

1. Скачайте DMG для своей архитектуры:
   - `AI-Vacancy-Hunter-0.1.0-arm64.dmg` — Apple Silicon;
   - `AI-Vacancy-Hunter-0.1.0-x64.dmg` — Intel.
2. Откройте DMG и перетащите **AI Vacancy Hunter** в `Applications`.

<img src="https://raw.githubusercontent.com/Eugene-Stone/AI-Vacancy-Hunter/main/docs/images/install/macos/01-dmg.png" width="620" alt="Окно DMG" />

3. Первый запуск: правый клик по приложению → **Открыть** → **Открыть**.

<img src="https://raw.githubusercontent.com/Eugene-Stone/AI-Vacancy-Hunter/main/docs/images/install/macos/02-gatekeeper.png" width="420" alt="Предупреждение Gatekeeper" />

4. Если предупреждение осталось: **Системные настройки → Конфиденциальность и
   безопасность → «Подтвердить вход» / «Всё равно открыть»**.

<img src="https://raw.githubusercontent.com/Eugene-Stone/AI-Vacancy-Hunter/main/docs/images/install/macos/03-privacy-security.png" width="620" alt="Конфиденциальность и безопасность" />
<img src="https://raw.githubusercontent.com/Eugene-Stone/AI-Vacancy-Hunter/main/docs/images/install/macos/05-confirm-open.png" width="420" alt="Подтверждение запуска" />

5. Если macOS пишет, что приложение повреждено:

   ```bash
   xattr -dr com.apple.quarantine "/Applications/AI Vacancy Hunter.app"
   ```

Сборка не подписана Apple Developer ID и не нотаризована. Поэтому macOS может
показать предупреждение безопасности только при первом запуске. После разрешения
приложение открывается обычным двойным кликом.

## Installation Guide — Windows

Windows-установщик будет добавлен в этот релиз после сборки и проверки на Windows.
Инструкция ниже описывает первый запуск и появится вместе с `.exe`.

1. Скачайте `AI-Vacancy-Hunter-0.1.0-x64.exe`.
2. Запустите установщик.
3. SmartScreen: **«Подробнее» → «Выполнить в любом случае»**.

<img src="https://raw.githubusercontent.com/Eugene-Stone/AI-Vacancy-Hunter/main/docs/images/install/windows/01-smartscreen.png" width="420" alt="SmartScreen" />
<img src="https://raw.githubusercontent.com/Eugene-Stone/AI-Vacancy-Hunter/main/docs/images/install/windows/02-run-anyway.png" width="420" alt="Выполнить в любом случае" />

4. Пройдите установку и запустите **AI Vacancy Hunter**.

Установщик не подписан code-signing сертификатом, поэтому SmartScreen может
предупреждать при первом запуске.

## После установки

1. Укажите AI-провайдера в **Настройках**.
2. Заполните профиль и загрузите PDF-резюме.
3. В **Настройках → Браузер** нажмите **«Подготовить браузер»**, затем
   **«Открыть для входа»** и войдите на площадки.
4. Запустите сканирование на **Обзоре**.

Подробная инструкция: `docs/INSTALL.md`.

## Контрольные суммы

Контрольные суммы разделены по платформам:

- `SHA256SUMS-macos.txt` — DMG для macOS;
- `SHA256SUMS-windows.txt` — Windows-установщик (появится после Windows-сборки).

macOS:

```bash
shasum -a 256 -c SHA256SUMS-macos.txt
```

## Ограничения

- сборки не подписаны Developer ID; macOS покажет предупреждение Gatekeeper;
- CAPTCHA, MFA и anti-bot не обходятся;
- сложные формы автоматически не заполняются;
- Windows-артефакт добавляется отдельно после сборки на Windows и проверки на чистой системе.
