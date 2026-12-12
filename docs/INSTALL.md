# Установка AI Job Hunter

## macOS

1. Скачайте DMG для своей архитектуры:
   - `AI-Job-Hunter-<version>-arm64.dmg` — Apple Silicon;
   - `AI-Job-Hunter-<version>-x64.dmg` — Intel.
2. Откройте DMG и перетащите **AI Job Hunter** в `Applications`.

![Окно DMG](images/install/macos/01-dmg.png)

3. Первый запуск: правый клик по приложению → **Открыть** → **Открыть**.

![Предупреждение Gatekeeper](images/install/macos/02-gatekeeper.png)

4. Если предупреждение осталось, откройте
   **Системные настройки → Конфиденциальность и безопасность** и нажмите
   **«Подтвердить вход»** / **«Всё равно открыть»**.

![Конфиденциальность и безопасность](images/install/macos/03-privacy-security.png)

![Кнопка подтверждения](images/install/macos/04-open-anyway-button.png)

Подтвердите открытие:

![Подтверждение запуска](images/install/macos/05-confirm-open.png)

5. Если macOS пишет, что приложение повреждено:

   ```bash
   xattr -dr com.apple.quarantine "/Applications/AI Job Hunter.app"
   ```

   Затем запустите приложение обычным способом.

Минимальная версия — macOS 12 Monterey.

## Windows

1. Скачайте `AI-Job-Hunter-<version>-x64.exe`.
2. Запустите установщик.
3. Если появилось окно SmartScreen: **«Подробнее» → «Выполнить в любом случае»**.

![SmartScreen](images/install/windows/01-smartscreen.png)

![Подробнее и Выполнить в любом случае](images/install/windows/02-run-anyway.png)

4. Пройдите установку и запустите **AI Job Hunter**.

Установщик не подписан code-signing сертификатом, поэтому SmartScreen может
предупреждать. Это ожидаемо для текущих релизов.

## После установки

1. **Настройки → AI-провайдер**: укажите Base URL, модель и API-ключ.
2. **Профиль и документы**: заполните профиль, загрузите PDF-резюме, проверьте письмо.
3. **Настройки → Браузер → «Подготовить браузер»**. Camoufox скачивается один раз.
4. **«Открыть для входа»** и войдите на площадки, с которых будете собирать вакансии.
   Без авторизации Work.ua и Robota.ua не отдают вакансии.
5. **Источники**: проверьте список и включите нужные.
6. **Обзор → «Запустить сканирование»**.

При первом запуске приложение показывает уведомление, если браузер ещё не установлен,
и ведёт в настройки браузера.

## Проверка контрольной суммы

В релизе есть один файл `SHA256SUMS.txt` с хешами всех артефактов.

macOS:

```bash
shasum -a 256 -c SHA256SUMS.txt
```

Windows PowerShell:

```powershell
Get-FileHash .\AI-Job-Hunter-<version>-x64.exe -Algorithm SHA256
```

Сравните полученный хеш со строкой в `SHA256SUMS.txt`.
