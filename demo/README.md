# Демо-данные и запись медиа

В этой папке — **только вымышленные данные** для скриншотов, GIF и видео:
профиль «Олена Ковальчук», вымышленные компании и вакансии. Реальные CV, профиль,
база, cookies и пути пользователя не используются.

> Правило для агентов и контрибьюторов: любые демонстрационные материалы
> (скриншоты, GIF, видео, посты в соцсетях, лендинг) делаем только на этих данных
> и **только в светлой теме** (`localStorage['avh.theme'] = 'light'`). Подробности
> также в `AGENTS.md`.

## Скрипты

| Файл                      | Назначение                                                                                                                              |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `seed-demo.mjs`           | Создаёт `demo/user-data/` с БД, вымышленными 160 вакансиями, оценками, профилем, демо-CV и письмом.                                     |
| `generate-slides.mjs`     | Рендерит интро/аутро слайды для демо-видео (`demo/video/intro.png`, `outro.png`).                                                       |
| `capture-screenshots.mjs` | Снимает скриншоты Production-сборки в `demo/screenshots/`.                                                                              |
| `capture-onboarding.mjs`  | Снимает экран первого запуска на чистом каталоге данных в `docs/images/install/macos/06-first-launch.png`.                              |
| `record-demo.mjs`         | Записывает демо-видео покадрово через CDP `Page.captureScreenshot`; с `--final` собирает `docs/media/demo.mp4` и `docs/media/demo.gif`. |

## Порядок запуска

Нужна собранная Production-версия приложения: `pnpm package:production`.

```bash
# 1. Вымышленные данные (пересоздаются с нуля)
node demo/seed-demo.mjs

# 2. Слайды и скриншоты (опционально)
node demo/generate-slides.mjs
node demo/capture-screenshots.mjs
node demo/capture-onboarding.mjs

# 3. Демо-видео + GIF для README
node demo/record-demo.mjs --final
```

Скрипты сами выставляют светлую тему, скрывают онбординг-баннер и маскируют путь
к каталогу данных как `/Users/olena/Library/Application Support/AI Vacancy Hunter`.
Сгенерированные `demo/user-data/`, `demo/screenshots/`, `demo/video/` в Git не
попадают (см. `.gitignore`); в репозитории лежат только скрипты и итоговые
материалы в `docs/media/` и `docs/images/`.

Для записи на Windows/другой машине можно указать путь к бинарнику приложения
переменной `AVH_APP_BINARY` (поддерживается и в `capture-screenshots.mjs`, и в
`record-demo.mjs`).

## Куда попадают готовые материалы

- `docs/media/demo.mp4` и `docs/media/demo.gif` — демо для README;
- `docs/images/app/overview-light.png` — свежий скриншот «Огляду» (1600×1000)
  из `demo/screenshots/overview@2x.png`;
- `docs/images/social-preview.png` — пересобирается командой
  `env -u ELECTRON_RUN_AS_NODE node scripts/generate-social-preview.mjs`;
- в соседнем репозитории `../AI-Vacancy-Hunter-Site`: скриншоты
  `public/assets/img/screenshot-*.png`, видео `public/assets/media/demo.mp4`
  и обложка `public/assets/img/og-cover.png`.
