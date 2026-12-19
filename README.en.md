# AI Vacancy Hunter

<img src="docs/images/logo.png" width="76" alt="AI Vacancy Hunter" align="right" />

[![Release](https://img.shields.io/github/v/release/Eugene-Stone/AI-Vacancy-Hunter?color=2f6fed&label=release)](https://github.com/Eugene-Stone/AI-Vacancy-Hunter/releases/latest)
[![CI](https://github.com/Eugene-Stone/AI-Vacancy-Hunter/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Eugene-Stone/AI-Vacancy-Hunter/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-1f8a4c.svg)](LICENSE)
[![Platforms](https://img.shields.io/badge/platform-macOS%20%7C%20Windows-2f6fed.svg)](#installation)

[Українська](README.md) · **English**

Job hunting is a job. AI Vacancy Hunter takes the routine off your hands: it collects
vacancies from several Ukrainian job boards, removes duplicates, scores each vacancy
against your profile with AI, and helps you prepare a tailored application.

**[Download the latest release](https://github.com/Eugene-Stone/AI-Vacancy-Hunter/releases/latest)** ·
[Website](https://ai-vacancy-hunter.vercel.app/) ·
[Demo (MP4)](docs/media/demo.mp4) ·
<a href="https://youtu.be/xMRw75-QXEI" target="_blank" rel="noopener noreferrer">Video on YouTube</a>

![AI Vacancy Hunter demo](docs/media/demo.gif)

> The demo uses fictional data (the profile, vacancies and companies are invented)
> and is recorded in the light theme.

## Why it exists

Instead of dozens of tabs, spreadsheets and repetitive actions:

- vacancies from Djinni, DOU, Robota.ua and Work.ua in one list;
- AI evaluates the fit and explains the result;
- duplicates and unavailable vacancies stay out of the way;
- a cover letter for a specific vacancy is prepared in one click;
- application history and statuses are always at hand.

## Features

- **Vacancy collection** from supported platforms, including search and recommendations.
- **Filters and sorting**: role, stack, work format, source, status.
- **AI evaluation**: unified 0–100 score, MATCH / REVIEW / REJECT thresholds, explanations
  in the UI language and evaluation duration.
- **Personal exclusions**: rules that block unwanted vacancies before AI.
- **Tailored cover letters**: configurable character limit (1000 by default), language
  selection, LinkedIn/GitHub/portfolio links, manual editing and copying.
- **Manual "Applied" mark**: the vacancy moves to history.
- **Data export and restore** between macOS and Windows.
- **Local-first**: your profile, CV, letters and API keys never leave your computer.
- **Ukrainian, Russian and English UI**: Ukrainian is default, the language can be changed
  in settings.

## How it works

1. Install the app and configure an AI provider.
2. Upload your PDF resume and fill in your profile.
3. Prepare the browser and sign in to the job boards.
4. Start a scan.
5. Review vacancies, run AI evaluation and prepare cover letters.

> **You can use the app without an AI key.** Vacancy collection, filters, sorting,
> availability checks, personal exclusion rules and manual work run locally without AI.
> An AI key is only required for AI evaluation and cover letter generation.

## Installation

Ready-to-use builds are on [GitHub Releases](https://github.com/Eugene-Stone/AI-Vacancy-Hunter/releases/latest).

- **macOS 12+**: Intel (x64) and Apple Silicon (arm64);
- **Windows 10/11 x64**: NSIS installer (`.exe`).

First-launch instructions are available in the installation guide:
**[docs/INSTALL.md](docs/INSTALL.md)** (Ukrainian).

## Privacy

The app runs locally. Your profile, CV, letters, cookies and database are stored only
in the data directory on your computer and never get into Git. The API key is stored in
the OS secret storage.

## Support the project

AI Vacancy Hunter is free and open source under the MIT license. If it helps you with
your job search, please ⭐ star the repository on GitHub — it helps other people find
the app.

[![GitHub stars](https://img.shields.io/github/stars/Eugene-Stone/AI-Vacancy-Hunter?style=social)](https://github.com/Eugene-Stone/AI-Vacancy-Hunter)

Ideas and bug reports are welcome in [Issues](https://github.com/Eugene-Stone/AI-Vacancy-Hunter/issues)
and [Discussions](https://github.com/Eugene-Stone/AI-Vacancy-Hunter/discussions). First-time
users can take a short survey in [Feedback & survey](https://github.com/Eugene-Stone/AI-Vacancy-Hunter/issues/new?template=feedback.yml).
Contribution guidelines are in [CONTRIBUTING.md](CONTRIBUTING.md), release history is in [CHANGELOG.md](CHANGELOG.md).

## For developers

```bash
corepack enable pnpm
pnpm install
pnpm dev
```

Checks:

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm smoke
```

Architecture and internals are in [`docs/`](docs/). Windows build notes are in
[`docs/WINDOWS_NOTES.md`](docs/WINDOWS_NOTES.md); fictional demo data and screenshot/video
recording are described in [`demo/README.md`](demo/README.md).

## License

MIT — see [`LICENSE`](LICENSE).
