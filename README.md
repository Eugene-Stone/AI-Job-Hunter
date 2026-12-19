# AI Vacancy Hunter

<img src="docs/images/logo.png" width="76" alt="AI Vacancy Hunter" align="right" />

[![Release](https://img.shields.io/github/v/release/Eugene-Stone/AI-Vacancy-Hunter?color=2f6fed&label=release)](https://github.com/Eugene-Stone/AI-Vacancy-Hunter/releases/latest)
[![CI](https://github.com/Eugene-Stone/AI-Vacancy-Hunter/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Eugene-Stone/AI-Vacancy-Hunter/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-1f8a4c.svg)](LICENSE)
[![Platforms](https://img.shields.io/badge/platform-macOS%20%7C%20Windows-2f6fed.svg)](#встановлення)

**Українська** · [English](README.en.md)

Пошук роботи — це робота. AI Vacancy Hunter бере рутину на себе: збирає вакансії
з кількох платформ, прибирає дублікати, оцінює відповідність вашому профілю
і допомагає підготувати відгук.

**[Завантажити останню версію](https://github.com/Eugene-Stone/AI-Vacancy-Hunter/releases/latest)** ·
[Сайт проєкту](https://ai-vacancy-hunter.vercel.app/) ·
[Демо (MP4)](docs/media/demo.mp4) ·
<a href="https://youtu.be/xMRw75-QXEI" target="_blank" rel="noopener noreferrer">Відео на YouTube</a>

![Демо AI Vacancy Hunter](docs/media/demo.gif)

> Демо записано на вигаданих даних (профіль, вакансії та компанії вигадані), у світлій темі.

## Навіщо це потрібно

Замість десятків вкладок, таблиць і повторюваних дій:

- вакансії з Djinni, DOU, Robota.ua і Work.ua — в одному списку;
- AI оцінює відповідність і пояснює результат;
- дублікати й недоступні вакансії не заважають;
- лист під конкретну вакансію готується одним кліком;
- історія відгуків і статуси завжди під рукою.

## Що вміє

- **Збір вакансій** з підтримуваних платформ, включно з пошуком і рекомендаціями.
- **Фільтри й сортування**: роль, стек, формат роботи, джерело, статус.
- **AI-оцінка**: єдина шкала 0–100, пороги MATCH / REVIEW / REJECT, пояснення рішення
  мовою інтерфейсу та час оцінки.
- **Особисті винятки**: правила, які блокують небажані вакансії до AI.
- **Індивідуальні листи**: налаштовуваний ліміт символів (типово 1000), вибір мови,
  посилання на LinkedIn/GitHub/портфоліо, ручне редагування й копіювання.
- **Ручна позначка «Відгукнувся»**: вакансія переходить до історії.
- **Експорт і відновлення даних** між macOS і Windows.
- **Локальність**: профіль, CV, листи й ключі не залишають ваш комп'ютер.
- **Українська, російська та англійська мови інтерфейсу**: українська ввімкнена за
  замовчуванням, мову можна змінити в налаштуваннях.

## Як це працює

1. Встановіть застосунок і вкажіть AI-провайдера.
2. Завантажте PDF-резюме й заповніть профіль.
3. Підготуйте браузер і увійдіть на платформи.
4. Запустіть сканування.
5. Переглядайте вакансії, запускайте AI-оцінку й готуйте листи.

> **Можна працювати без AI-ключа.** Збір вакансій, фільтри, сортування, перевірка доступності,
> особисті винятки та ручна робота працюють локально без AI. AI-ключ потрібен лише для
> AI-оцінки та генерації супровідних листів.

## Встановлення

Готові збірки — у [GitHub Releases](https://github.com/Eugene-Stone/AI-Vacancy-Hunter/releases/latest).

- **macOS 12+**: Intel (x64) і Apple Silicon (arm64);
- **Windows 10/11 x64**: інсталятор NSIS (`.exe`).

Інструкції з першого запуску доступні в посібнику зі встановлення:
**[docs/INSTALL.md](docs/INSTALL.md)**.

## Приватність

Застосунок працює локально. Профіль, CV, листи, cookies і база зберігаються лише
в каталозі даних на вашому комп'ютері й не потрапляють до Git. API-ключ зберігається
в системному сховищі секретів. За замовчуванням AI-оцінка надсилає провайдеру лише дані
вакансії та структурований профіль без контактів і CV; надсилання очищеного тексту
резюме можна явно увімкнути в налаштуваннях оцінювання.

## Підтримати проєкт

AI Vacancy Hunter — безкоштовний відкритий проєкт під ліцензією MIT. Якщо він
допомагає вам шукати роботу, поставте ⭐ зірочку на GitHub — це допомагає іншим
людям знайти застосунок.

[![GitHub stars](https://img.shields.io/github/stars/Eugene-Stone/AI-Vacancy-Hunter?style=social)](https://github.com/Eugene-Stone/AI-Vacancy-Hunter)

Ідеї та повідомлення про помилки — у [Issues](https://github.com/Eugene-Stone/AI-Vacancy-Hunter/issues)
та [Discussions](https://github.com/Eugene-Stone/AI-Vacancy-Hunter/discussions). Коротке
опитування для перших користувачів — [Відгук і опитування](https://github.com/Eugene-Stone/AI-Vacancy-Hunter/issues/new?template=feedback.yml).
Правила внеску — у [CONTRIBUTING.md](CONTRIBUTING.md), історія змін — у [CHANGELOG.md](CHANGELOG.md).

## Для розробників

```bash
corepack enable pnpm
pnpm install
pnpm dev
```

Перевірки:

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm smoke
```

Архітектура та внутрішні деталі — у [`docs/`](docs/). Windows-збирання описано в
[`docs/WINDOWS_NOTES.md`](docs/WINDOWS_NOTES.md), вигадані демо-дані та запис
скриншотів/відео — у [`demo/README.md`](demo/README.md).

## Ліцензія

MIT — див. [`LICENSE`](LICENSE).
