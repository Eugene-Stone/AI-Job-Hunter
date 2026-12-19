# AGENTS.md

## Після обнулення контексту

Не покладайся на підсумок попередньої сесії. Перед будь-якими змінами:

1. Перечитай `README.md`, цей `AGENTS.md`, `CHANGELOG.md` (розділ `[Unreleased]`) та
   `docs/ROADMAP.md`.
2. Перечитай усі `docs/**/*.md`, які стосуються задачі. Для загального контексту —
   `docs/DECISIONS.md`, `docs/BACKLOG.md`, `docs/BLOCKERS.md`,
   `docs/TECHNICAL_SPECIFICATION.md`.
3. Перевір `git status` і `git diff`, щоб не перезаписати ручні правки користувача.
4. З'ясуй актуальний стан: останні коміти, віддалений `origin/main`, відкриті процеси
   застосунку, артефакти релізу.

## Проєкт і структура

- **AI Vacancy Hunter** — безкоштовний локальний десктопний застосунок для пошуку роботи
  (Україна): збір вакансій з Djinni, DOU, Robota.ua, Work.ua, AI-оцінка, супровідні листи.
- GitHub: `https://github.com/Eugene-Stone/AI-Vacancy-Hunter` (публічний, MIT).
- Сайт: `https://ai-vacancy-hunter.vercel.app/` (окремий репозиторій, див. нижче).
- Монорепозиторій pnpm 12 + Node 22.15–24:
  - `apps/desktop` — Electron 43 + React 19 + TypeScript (main / preload / renderer);
  - `packages/domain` — типи, zod-схеми, правила, статуси;
  - `packages/database` — libsql/SQLite, drizzle-схема й міграції (`drizzle/`);
  - `packages/ai` — OpenAI-сумісний клієнт, промпти, валідація відповідей;
  - `packages/source-adapters` — адаптери Djinni, DOU, Robota.ua, Work.ua;
  - `packages/browser` — Camoufox/Chromium, Playwright-автоматизація;
  - `demo/` — вигадані демо-дані та скрипти запису скріншотів/відео;
  - `scripts/` — збірка, CI-перевірки, реліз, рендер HTML у PNG, social preview.
- Стек фіксований: React/Vite/Electron 43.9.1, pnpm 12.23.0, TypeScript 5.9.3,
  `camoufox@0.5.9`, `playwright-core@1.62.1` (не оновлювати вище без перевірки peer).

## Правила роботи з користувачем і комітами

- Спілкуйся з користувачем **по-русски**.
- Для русского текста (вычитка, типографика, очистка от нейрослопа, редактура, UX-тексты, деловая переписка) или по прямому упоминанию `ru-text` — вызывай глобально установленный навык `ru-text` (и `ru-check`/`ru-score` при необходимости). Навык русскоязычный: для украинских текстов из него можно брать только общие принципы (типографика, антислоп, UX/деловая редактура), а орфографию, пунктуацию и нормы украинского языка проверять отдельно.
- Будь-які українські тексти (документація, README, CHANGELOG, реліз-ноути, статті, інтерфейс) складай і вичитуй з урахуванням текстових скілів `ua-text` / `ua-check` (за потреби `ua-score`): типографіка, чистота мови, структура й антислоп. Не покладайся на пам’ять після обнулення контексту — звіряйся зі скілами перед здачею тексту.
- Після завершеного логічного етапу роби **коміт і push** у `main` (вимога власника);
  не додавай агента як `Co-authored-by` / співавтора.
- Не перезаписуй ручні правки користувача в документації, скріншотах і описах релізів.
- Не комітуй реальні донат-реквізити, API-ключі, CV, бази даних, cookies, `.env.local`,
  `release/`, `_temp/`, `demo/user-data/`, `demo/screenshots/`, `demo/video/`.
- Після змін, помітних користувачам (функції, виправлення, зміни поведінки/інтерфейсу),
  обовʼязково оновлюй `CHANGELOG.md` (розділ `Unreleased`) у тому ж коміті.
- Не змінюй і не пуш інші репозиторії поза робочою директорією (наприклад, сусідній
  лендинг `../AI-Vacancy-Hunter-Site`) без явного підтвердження користувача.
- Windows-установщик збирай і перевіряй лише на Windows.
- Публічні GitHub Releases містять **лише Production Edition**; Personal Edition —
  локальна збірка власника.

## Дві редакції: Production і Personal

Редакція задається compile-time змінною `AVH_EDITION=personal|production`:

- **Production** (`build:production`, `package:production`, публічний реліз):
  без розділу «Відгуки», пакетної відправки, лімітів відгуків, support-сторінки,
  без відладочних перемикачів браузера (завжди `headless=false` для ручного входу,
  `showBackgroundWindow=false` для фонових перевірок), на «Огляді» **немає** плитки
  «Доступно для відгуку» і немає блоку технічної інформації.
- **Personal** (`pnpm dev` за замовчуванням, `package:personal`): усі personal-функції,
  відладочні перемикачі браузера, плитка «Доступно для відгуку», а технічна інформація
  на «Огляді» згорнута в `<details>` «Технічна інформація».
- Дані: `app.setName('AI Vacancy Hunter')` (dev/Production) або
  `AI Vacancy Hunter Personal` (встановлена Personal). Каталоги:
  macOS `~/Library/Application Support/AI Vacancy Hunter`,
  Windows `%APPDATA%\AI Vacancy Hunter`.
- Одноразова міграція старих даних: `apps/desktop/src/main/legacy-user-data.ts`
  (`AI Job Hunter` → `AI Vacancy Hunter`, `AI Job Hunter Personal` → `... Personal`).
- `isPersonalEdition` з `@shared/edition` використовується і в main, і в renderer;
  у main personal-поля примусово скидаються, навіть якщо прийшли через IPC.

## Запуск і перевірки

```bash
corepack enable pnpm
pnpm install
pnpm dev                 # Personal dev (Vite dev server + Electron)
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build               # збірка поточної редакції з AVH_EDITION (типово personal)
pnpm smoke               # smoke-запуск
pnpm build:production && pnpm check:production
```

- `scripts/electron-vite.mjs` очищає `ELECTRON_RUN_AS_NODE` (його експортують деякі
  IDE/агенти; без очищення Electron стартує як Node і падає на `app.setName`).
  Якщо запускаєш бінарник Electron напряму — використовуй `env -u ELECTRON_RUN_AS_NODE`.
- Production-перезбірка для показу без установщика:
  `pnpm build:production`, потім із `apps/desktop`:
  `env -u ELECTRON_RUN_AS_NODE ../../node_modules/electron/dist/Electron.app/Contents/MacOS/Electron out/main/index.js`.
- Ізольований «чистий» запуск (не зачіпає реальні дані):
  `HOME=/tmp/... AVH_USER_DATA_DIR=/tmp/... pnpm dev` (порожній `HOME` також імітує
  відсутність Camoufox). Без override dev/Production використовують реальну БД власника.
- Після запуску в фоні завершуй процеси акуратно (не залишай Electron/electron-vite;
  `pkill -f "scripts/electron-vite.mjs"`, `pkill -f "node_modules/electron/dist/Electron.app/Contents/MacOS/Electron"`).
- CI (`.github/workflows/ci.yml`): `push` у `main`, `pull_request`, `workflow_dispatch`;
  запускає install, lint, format:check, typecheck, test, build. Бейдж у README.

## Змінні оточення

- `AVH_EDITION` — `personal` (типово) / `production`.
- `AVH_USER_DATA_DIR` — перекриває `userData` (smoke/тести/чистий запуск).
- `AVH_IMPORT_CV_PATH` — діагностичний імпорт CV.
- `AVH_DONATION_URL`, `AVH_DONATION_CARD` — реквізити донатів лише через build-time
  або gitignored `.env.local`; у репозиторії значень немає, без них блок підтримки
  прихований.
- `AVH_SMOKE_TEST`, `AVH_BROWSER_SMOKE`, `AVH_AVAILABILITY_SMOKE`, `AVH_SCAN_SMOKE` — smoke.
- `AVH_APP_BINARY` — шлях до бінарника застосунку для демо-скриптів.

## Дані, БД і приватність

- SQLite/libsql у `userData/data/app.db`; міграції drizzle у `packages/database/drizzle`
  (поточна схема v6). Нові міграції додавати через drizzle, не редагувати старі.
- Реальні дані користувача (CV, профіль, cookies, ключі) ніколи не відкривати для змін
  в тестах/демо й не комітити. Для експериментів — тимчасовий `AVH_USER_DATA_DIR`.
- API-ключ AI шифрується через Electron `safeStorage` (Keychain/DPAPI). У dev-запуску
  ключ, збережений установленою збіркою, може не розшифруватися (`failed to decrypt stored secret`) —
  це нормально для dev; ключ вводиться заново.
- AI-провайдер OpenAI-сумісний: Base URL + модель + API-ключ. Ollama не перевіряє ключ,
  але застосунок вимагає непорожній ключ (наприклад `ollama`). Моделі автозавантажуються
  після «Зберегти»; під полем моделі показується «Знайдено моделей: N».
- AI-оцінка за замовчуванням не надсилає контакти/CV; текст резюме йде провайдеру лише
  при явній opt-in настройці «Враховувати текст резюме при AI-оцінці» (очищений від
  контактів/посилань, до 6000 символів) або при генерації листа.
  Таймаут запиту 45 с (90 с для безкоштовних моделей OpenRouter).

## Важливі семантики даних (не зламати!)

- Статуси вакансій: активні `DISCOVERED`, `MATCH`, `REVIEW`; відправлені
  `APPLIED`, `APPLIED_MANUALLY`; відхилені/недоступні `REJECTED`
  (`rejectionKind`: `UNAVAILABLE`, `USER`, `HARD`, `STACK`, `AI`).
- «Вже відгукувалися» = `APPLIED` + `APPLIED_MANUALLY` (не таблиця `applications`!).
- «Недоступні» = `REJECTED` + `rejectionKind='UNAVAILABLE'`;
  «Відхилені» = `REJECTED` без `UNAVAILABLE`.
- «Складні форми» = активні вакансії з `formAnalysisJson.classification='COMPLEX'`.
  Основний список = без `COMPLEX`, без `REJECTED/APPLIED/APPLIED_MANUALLY`,
  `applicationAvailable` = `NULL` або `true`.
- Плитки «Огляду»:
  - «Вакансій вже розглянуто» (`jobsReviewed`) = `APPLIED` + `APPLIED_MANUALLY` + `REJECTED`;
  - «Очікують розгляду» (`reviewPending`) = активні + (`COMPLEX` або
    `applicationAvailable` = `NULL`/`true`) — основний доступний список + складні форми;
  - «Доступно для відгуку» (`jobsAvailable`, лише Personal) = активні прості
    (`!= COMPLEX`) + `applicationAvailable=true`;
  - «Надісланих відгуків» (`applicationsSent`) = `APPLIED` + `APPLIED_MANUALLY`.
- Пакетна відправка відгуків (Personal): `applications.batchStart(limit?)`; якщо `limit`
  не передано — усі доступні кандидати; ліміт перевіряється на 1..доступні; денний ліміт
  із налаштувань лишається. Кількість обирається в діалозі, поля «максимум за запуск»
  в UI немає (поле в БД лишено для сумісності).
- Пакетна генерація листів: мова `auto | uk | en | ru`; примусові мови перевіряються
  валідацією `matchesCoverLetterLanguage`; діалог вибору мови перед запуском.
- Помилки з main-процесу приходять російськими рядками; нові відомі повідомлення
  додавай до `backendErrorKeys` у `apps/desktop/src/renderer/src/i18n/index.ts`.

## UI та i18n

- Інтерфейс централізований: `apps/desktop/src/renderer/src/i18n/{uk,ru}.ts`,
  типово українська (`localStorage['avh.locale']`), тема `localStorage['avh.theme']`.
  Літерали в компонентах заборонені; додавай ключі в обидва словники.
- Огляд: онбординг-чекліст першого запуску (4 обовʼязкові кроки + необовʼязковий AI-ключ;
  картка зникає після виконання обовʼязкових); лічильники сканування приховані до першого
  запуску/результатів; технічна інформація — у Налаштуваннях → «Дані та приватність»,
  у Personal також згорнута на Огляді.
- «Вакансії»: кнопка «Сканувати зараз» запускає скан усіх увімкнених джерел; окремої
  кнопки «Оновити список» немає (список оновлюється автоматично).
- «Джерела»: перемикач з підписом «Увімкнено/Вимкнено», бейдж «Адаптер готовий»,
  плюралізація лічильника; у Production немає dev-перемикачів браузера.
- AI-ключ необовʼязковий: без нього працюють збір, фільтри, перевірка доступності,
  винятки й ручна робота; недоступні AI-оцінка та листи. Це явно позначено в UI/документації.
- Готові ідеї для майбутніх покращень «Огляду» — `docs/ROADMAP.md`.

## Демо, скриншоты и видео

- Для будь-яких демонстрацій (скриншоти, GIF, відео, лендинг, соцмережі) — **лише
  вигадані дані** з `demo/seed-demo.mjs` (профіль «Олена Ковальчук», вакансії/компанії
  вигадані). Ніколи не показуй реальні CV, профіль, БД, cookies, шляхи користувача, ключі;
  шляхи в UI маскуються як `/Users/olena/...`.
- Тема для демо — **світла** (`avh.theme=light`), скрипти виставляють примусово.
- Скрипти: `demo/seed-demo.mjs`, `demo/capture-screenshots.mjs`, `demo/generate-slides.mjs`,
  `demo/record-demo.mjs --final` (пише `docs/media/demo.mp4` і `demo.gif`; запис через
  `Page.captureScreenshot` з clip 1280×800, не screencast — інакше зʼявляються поля).
- HTML→PNG: `scripts/render-html.mjs` / `scripts/lib/render-html.mjs` (Electron,
  окремий тимчасовий профіль; не використовувати debugger у прихованому вікні — був segfault).
- `scripts/generate-social-preview.mjs` → `docs/images/social-preview.png` (1280×640);
  social preview завантажено в налаштуваннях GitHub власником.
- Публічні матеріали про застосунок (статті, пости, сайт, соцмережі) пишемо лише про
  **Production Edition**. Не згадуємо Personal Edition, автоматичне надсилання відгуків,
  пакетну відправку відгуків, ліміти відгуків, debug-перемикачі браузера та інші приховані
  personal-функції.
- Статті для промо лежать у `_temp/promotion/articles/` (не комітяться); поруч із
  відформатованими версіями зберігаються копії `* (до форматирования).md`.

## Промо-відео та Shorts у `_temp`

- Робоча зона відео — `_temp/promotion/video/` (окремий git-репозиторій `_temp`, у
  основний репозиторій не комітиться). Повна мапа, команди й правила — у
  `_temp/promotion/video/README.md`; коміти й push для відео робити в `_temp/main`.
- `shorts/` — промо-Short: `configs/`, `scripts/` (`scripts-UA.md`, `metadata.md`), `tools/`,
  `projects/short-01/`…`projects/short-30/` (`sub-NN.png`, `short-NN-approved.mp4`).
  Шаблон без вступного інтро (голос і відео з 0:00) і без нижньої кнопки
  «Безкоштовно • macOS і Windows» на фоні.
- `shorts-nonpromo/` — non-promo Shorts з такою самою верхньою структурою:
  `configs/`, `scripts/` (`scripts-UA.md` і `metadata.md` — 100 сценаріїв і
  метаданих; повні відео й конфіги наразі для `01–05` у
  `projects/short-01/`…`projects/short-05/`), `README.md`, `TEMPLATE.md`,
  `build_nonpromo.py`.
- `assets/` — спільні асети Shorts; `voice/shorts-voice/output/{promo,nonpromo}/` —
  озвучка; `result/{shorts,shorts-nonpromo,long-video}/` — готові відео.
- Довгі відео — `long-video/<проєкт>/`: зараз `video-1/` (основне відео для YouTube,
  озвучка ElevenLabs — архів) і `google-api/` (нове відео про безкоштовний API-ключ
  Google, сценарий і розкадровка готові, чекає запис Google AI Studio). У кожного
  проєкту свої `scripts/` (`script-UA.md`, `script-UA-pauses.md`, `metadata.md`),
  `recording/` (сирі записи; у `google-api/recording/` не комітяться),
  `voice/`, `youtube/`; у `video-1/` ще `sources/` (картки, музика, скрипти монтажу).
  Готові відео — `result/long-video/`: `<назва>.mp4` (готовий варіант: голос +
  музика), `<назва>-silent.mp4` (лише відеоряд, без звуку), `<назва>-music.mp4`
  (лише фонова музика, без озвучки). Приставку `-voiced` не використовуємо.
  Аудіо довгих відео зберігаємо лише в одному форматі — WAV (`audio-N.wav` за
  розділами й `voiceover.wav` цілком); дублюючі MP3 не створюємо.
- `shorts/configs/*.json` посилаються на записи `long-video/video-1/recording/...`;
  старого `sources/recording/` і `sources/` більше немає.
- Озвучка довгих відео — за тими самими правилами, що й Shorts: Supertonic 3 (F2,
  резерв F1/M1), ударення лише в `stress-dictionary.md`, сценарії без `+`, латиниця
  фонетично, паузи `\PAUSE<N>\`, типографіка за `ua-text`. `generate_short_voice.py`
  застосовує словник автоматично; `stress_check.py` перевіряє й
  `long-video/*/scripts/script-UA*.md`. Після зміни словника перегенеровувати демо
  `voice/shorts-voice/generate_stress_demo.py`. Деталі —
  `_temp/promotion/video/long-video/README.md` і `voice/README.md`.
- Проблемні слова з перевіреними удареннями для Shorts і довгих відео зберігаються в
  `_temp/promotion/video/stress-dictionary.md` — це єдине місце з удареннями;
  сценарії та конфіги пишуться без `+`. `generate_short_voice.py` застосовує
  словник перед озвучкою автоматично. Після зміни словника генерувати демо
  `voice/shorts-voice/generate_stress_demo.py` (`output/stress-demo/stress-demo.wav`
  / `.mp3`, список — `stress-demo.txt`). Обидва збирачі перед збіркою автоматично
  запускають `_temp/promotion/video/stress_check.py`, який перевіряє валідність
  словника й відсутність ручних `+` у сценаріях/конфігах; `stress_check.py --kind all`
  додатково перевіряє сценарії довгих відео.
- Обидва збирачі підтримують `--audio-only`; повний цикл перевірки ударень і збірки
  описано в `_temp/promotion/video/README.md`.
- Помічені зміни користувача в `_temp` (нові або відредаговані файли, зокрема в
  `promotion/articles/` і `promotion/video/`) комітити й пушити в `_temp/main` без
  окремого підтвердження — власник це дозволив.

## Реліз, лендинг і зовнішні ресурси

- Реліз `v0.1.0` (2026-12-14): Production Edition; асети macOS arm64/x64 DMG +
  `SHA256SUMS-macos.txt`, Windows x64 `.exe` + `SHA256SUMS-windows.txt` (додано
  Windows-агентом). Джерело ТЗ/нотаток: `docs/RELEASE.md`, `docs/RELEASE_CHECKLIST.md`,
  `docs/RELEASE_NOTES_0.1.0.md`.
- Публічний реліз збирається `pnpm release:production` (package + check:production +
  check:release + checksums); Personal-артефакти в GitHub Releases не завантажуються.
  Windows-збірку додає Windows-агент у той самий реліз.
- **Важливо:** поточні асети GitHub Release `v0.1.0` можуть бути старішими за останні
  зміни в `main`; після змін для Production потрібна пересборка/перезаливка асетів
  (узгоджуй з користувачем; не змінюй опис релізу без потреби — історія вже оновлена).
- Лендинг `../AI-Vacancy-Hunter-Site` (Next.js static export, Vercel):
  окремий git-репозиторій `Eugene-Stone/AI-Vacancy-Hunter-Site`; редагувати/пушити
  лише з явного дозволу. У ньому: star CTA, SEO keywords (uk/ru/en), structured data,
  помітка про необовʼязковий AI-ключ. Живий сайт може відставати від `main`, якщо
  Vercel не задеплоїв автоматично.
- **Обовʼязково при кожному новому публічному релізі:** оновити версію на лендингу
  `../AI-Vacancy-Hunter-Site`:
  - `src/app/components/sections/DownloadSection.tsx` — константу `RELEASE_VERSION`
    (від неї будуються прямі посилання на асети `releases/download/vX.Y.Z/...`;
    перевірити шаблони імен `AI-Vacancy-Hunter-{version}-arm64.dmg`,
    `...-x64.dmg`, `...-x64.exe` відповідно до фактичних асетів релізу);
  - `src/app/structured-data.json` — `SoftwareApplication.softwareVersion`;
  - після пушу перевірити деплой Vercel і доступність/скачування прямих посилань.
- Корисні команди перевірки посилань/релізу: `gh release view v0.1.0 -R Eugene-Stone/AI-Vacancy-Hunter`,
  `curl -sIL <asset-url>`. Соціальні посилання на зірку ведуть на корінь репозиторію
  (`/stargazers` віддає 404 для ботів/curl).
- Відомі обмеження: немає Apple Developer ID/Windows code-signing (Gatekeeper/SmartScreen
  попередження); Windows-перевірка встановлення — вручну на Windows-машині.

## Статьи и публикации на DOU / в блогах

- Язык статьи: украинский.
- Материал уникальный, ранее нигде не опубликованный (исключение: авторские блоги).
- Объём: минимум 8 000 знаков, лучше больше.
- Только от первого лица. Статьи о коллегах не публикуем (исключение: упоминание работы с командой над проектом, о котором рассказывает автор).
- Без рекламного и пиарного тона.
- Официальное правило DOU запрещает генерировать текст статьи ИИ. По решению владельца для наших статей это правило можно не применять, если текст получается живым, в стиле первой статьи (история от первого лица, конкретный опыт, трудности и выводы), без шаблонного AI-стиля, канцелярита и нейрослопа.
- Профиль автора на DOU должен быть заполнен (фото на аватарке, компания, должность) — ответственность владельца.
- Редакция оставляет за собой право выбирать заголовок и иллюстрации.
- После публикации автор активно отвечает на комментарии и вопросы сообщества.
- Для техстатей с кодом: фрагменты кода добавлять текстом, не картинками (см. топік «Підсвітка коду у технічних статтях на DOU»).
- Изображения автор готовит сам. Официальное правило DOU не допускает логотипы компаний/продуктов/проектов, но по решению владельца на скриншотах нашего некоммерческого приложения можно оставлять логотип и название AI Vacancy Hunter (первые статьи уже опубликованы с ними). Сторонние логотипы не добавлять.
- Обязательная структура: короткое вступление о себе и том, кому будет полезна статья; подзаголовки; примеры из собственного опыта; итоговый вывод.
- Ссылки на проект размещать умеренно и ненавязчиво, 2–4 ссылки в конце статьи (ориентир — первая статья: GitHub, сайт, релиз/инструкция). Не вставлять ссылки в каждый абзац и не устраивать спам ссылками; примеры URL в блоках кода не считаются.
- Публичные статьи пишем только о Production Edition (без Personal-функций). Длинные тире не используем; вместо «лендінг» пишем «сайт».
- Черновики статей и исходники «до форматирования» лежат в `_temp/promotion/articles/` (не коммитятся).

## Карта документації

- `README.md` — огляд продукту, встановлення, розробка; `README.en.md` — English.
- `CHANGELOG.md` — історія змін (оновлювати завжди для користувацьких змін).
- `CONTRIBUTING.md`, `.github/ISSUE_TEMPLATE/*`, `.github/pull_request_template.md`.
- `demo/README.md` — вигадані дані та запис скріншотів/відео.
- `docs/INSTALL.md` — встановлення macOS/Windows; `docs/USER_GUIDE.md` — посібник.
- `docs/TECHNICAL_SPECIFICATION.md`, `AI_Vacancy_Hunter_Technical_Specification.md` (копія ТЗ).
- `docs/IMPLEMENTATION_PLAN.md`, `docs/DECISIONS.md`, `docs/BACKLOG.md`,
  `docs/ROADMAP.md`, `docs/BLOCKERS.md`.
- `docs/RELEASE.md`, `docs/RELEASE_CHECKLIST.md`, `docs/RELEASE_NOTES_0.1.0.md`.
- `docs/WINDOWS_NOTES.md`, `docs/WINDOWS_BUILD_TZ.md`, `docs/REPOSITORY_INVENTORY.md`.
- `docs/adapters/*.md` — опис адаптерів джерел.
- `_temp/promotion/video/README.md` — локальна (gitignored) робоча зона промо-відео,
  Shorts і довгих роликів; `_temp/promotion/video/long-video/README.md` — карта
  довгих відео та єдині правила озвучки (як у Shorts).
