#!/usr/bin/env node
/**
 * Готовит демонстрационный каталог данных для скриншотов лендинга.
 *
 * - создаёт userData в demo/user-data (игнорируется Git);
 * - применяет SQL-миграции приложения;
 * - наполняет БД вымышленными вакансиями, оценками, проверками и профилем;
 * - кладёт демо-CTF (PDF) и базовое сопроводительное письмо.
 *
 * Никакие реальные данные пользователя не используются.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..');
const demoData = join(here, 'user-data');
const dbDir = join(demoData, 'data');
const dbFile = join(dbDir, 'app.db');

rmSync(demoData, { recursive: true, force: true });
mkdirSync(dbDir, { recursive: true });
mkdirSync(join(demoData, 'files', 'cv'), { recursive: true });

const db = new DatabaseSync(dbFile);
db.exec('PRAGMA foreign_keys = ON');

// --- Миграции (те же SQL-файлы, что в пакете database) -----------------------
const drizzleDir = join(repoRoot, 'packages/database/drizzle');
const journal = JSON.parse(readFileSync(join(drizzleDir, 'meta/_journal.json'), 'utf8'));
db.exec(`CREATE TABLE IF NOT EXISTS __app_migrations (
  tag TEXT PRIMARY KEY NOT NULL,
  applied_at INTEGER NOT NULL
);`);

for (const entry of [...journal.entries].sort((a, b) => a.idx - b.idx)) {
  const sql = readFileSync(join(drizzleDir, `${entry.tag}.sql`), 'utf8');
  for (const statement of sql.split('--> statement-breakpoint')) {
    const trimmed = statement.trim();
    if (trimmed) db.exec(trimmed);
  }
  db.prepare('INSERT INTO __app_migrations (tag, applied_at) VALUES (?, ?)').run(
    entry.tag,
    Date.now(),
  );
}

// --- Хелперы ----------------------------------------------------------------
const now = Date.now();
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const iso = (ms) => new Date(ms).toISOString();
const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const json = (value) => JSON.stringify(value);
const bool = (value) => (value === null ? null : value ? 1 : 0);

function insert(table, row) {
  const keys = Object.keys(row);
  const placeholders = keys.map(() => '?').join(', ');
  db.prepare(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${placeholders})`).run(
    ...keys.map((key) => row[key]),
  );
}

// --- Профиль ----------------------------------------------------------------
const profile = {
  fullName: 'Олена Ковальчук',
  email: 'olena.kovalchuk@example.com',
  phone: '+380 (44) 000-00-00',
  location: 'Київ, Україна',
  workFormats: ['remote', 'hybrid'],
  allowOfficeOrUnknown: true,
  employmentTypes: ['full-time'],
  desiredTitles: ['Senior Frontend Engineer', 'React Developer', 'Frontend Team Lead'],
  seniority: 'Senior',
  yearsExperience: 6,
  englishLevel: 'Upper-Intermediate (B2)',
  mainTechnologies: ['React', 'TypeScript', 'Next.js', 'Redux Toolkit', 'CSS Modules'],
  additionalTechnologies: ['Node.js', 'Vite', 'Playwright', 'GraphQL', 'Storybook'],
  cmsExperience: [],
  portfolioUrl: 'https://example.com/portfolio',
  githubUrl: 'https://github.com/olena-kovalchuk',
  linkedinUrl: 'https://www.linkedin.com/in/olena-kovalchuk',
  minSalary: 4500,
  salaryCurrency: 'USD',
  salaryPeriod: 'monthly',
  workAuthorization: ['Україна', 'ЄС (віддалено)'],
  exclusions: [
    {
      id: 'ex-night-shift',
      label: 'Нічні зміни',
      enabled: true,
      hard: true,
      terms: ['night shift', 'нічна зміна', 'нічні зміни'],
    },
    {
      id: 'ex-relocation',
      label: 'Обовʼязковий переїзд за кордон',
      enabled: true,
      hard: false,
      terms: ['relocation is required', 'релокація обовʼязкова'],
    },
  ],
  additionalPreferences:
    'Цікавить продуктовий продукт із сильною інженерною культурою: code review, тести, дизайн-система. Готова до технічного інтервʼю англійською.',
};

insert('candidate_profile', {
  id: 'default',
  profile_json: json(profile),
  updated_at: now,
});

// --- Источники --------------------------------------------------------------
const sources = [
  {
    id: 'src-djinni',
    name: 'Djinni',
    domain: 'djinni.co',
    searchUrl: 'https://djinni.co/jobs/?primary_keyword=React&region=remote',
    adapterKey: 'djinni',
    weight: 62,
    currency: 'USD',
  },
  {
    id: 'src-dou',
    name: 'DOU',
    domain: 'jobs.dou.ua',
    searchUrl: 'https://jobs.dou.ua/vacancies/?category=Front-End&remote',
    adapterKey: 'dou',
    weight: 38,
    currency: 'USD',
  },
  {
    id: 'src-robota',
    name: 'Robota.ua',
    domain: 'robota.ua',
    searchUrl: 'https://robota.ua/zapros/frontend-developer/ukraine',
    adapterKey: 'robota',
    weight: 34,
    currency: 'грн',
  },
  {
    id: 'src-workua',
    name: 'Work.ua',
    domain: 'www.work.ua',
    searchUrl: 'https://www.work.ua/jobs-remote-front-end/',
    adapterKey: 'workua',
    weight: 26,
    currency: 'грн',
  },
];

for (const [index, source] of sources.entries()) {
  insert('sources', {
    id: source.id,
    name: source.name,
    domain: source.domain,
    search_url: source.searchUrl,
    adapter_key: source.adapterKey,
    enabled: 1,
    scan_interval_minutes: 120,
    last_scan_at: now - (1 + index) * 42 * MINUTE,
    last_success_at: now - (1 + index) * 42 * MINUTE,
    last_error: null,
    notes: null,
    sort_order: index + 1,
    created_at: now - 21 * DAY,
    updated_at: now - 42 * MINUTE,
  });
}

// --- Вымышленные вакансии ---------------------------------------------------
const curated = [
  {
    title: 'Senior React Engineer',
    company: 'Nova Digital',
    sourceIndex: 0,
    location: 'Віддалено',
    workFormat: 'remote',
    salary: [5000, 6500, 'USD'],
    status: 'MATCH',
    score: 94,
    confidence: 0.93,
    available: true,
    form: true,
  },
  {
    title: 'Frontend Developer (React + TypeScript)',
    company: 'Kolo Software',
    sourceIndex: 1,
    location: 'Віддалено',
    workFormat: 'remote',
    salary: [4000, 5500, 'USD'],
    status: 'MATCH',
    score: 91,
    confidence: 0.9,
    available: true,
    form: true,
  },
  {
    title: 'React Native Developer',
    company: 'Misto Labs',
    sourceIndex: 2,
    location: 'Київ · Віддалено',
    workFormat: 'remote',
    salary: [70000, 95000, 'грн'],
    status: 'REVIEW',
    score: 68,
    confidence: 0.72,
    available: true,
    form: true,
  },
  {
    title: 'Full-stack JavaScript Developer',
    company: 'Vesna Tech',
    sourceIndex: 0,
    location: 'Віддалено',
    workFormat: 'remote',
    salary: [4500, 6000, 'USD'],
    status: 'MATCH',
    score: 88,
    confidence: 0.86,
    available: true,
    form: true,
  },
  {
    title: 'Frontend Engineer, Design Systems',
    company: 'Ruta Studio',
    sourceIndex: 3,
    location: 'Львів · Гібрид',
    workFormat: 'hybrid',
    salary: [55000, 75000, 'грн'],
    status: 'MATCH',
    score: 86,
    confidence: 0.84,
    available: true,
    form: true,
  },
  {
    title: 'Senior Frontend Developer (Next.js)',
    company: 'Hreben Solutions',
    sourceIndex: 1,
    location: 'Віддалено',
    workFormat: 'remote',
    salary: [5500, 7000, 'USD'],
    status: 'MATCH',
    score: 93,
    confidence: 0.92,
    available: true,
    form: true,
  },
  {
    title: 'React Developer (Product)',
    company: 'Vidno',
    sourceIndex: 0,
    location: 'Віддалено',
    workFormat: 'remote',
    salary: [3800, 5000, 'USD'],
    status: 'REVIEW',
    score: 64,
    confidence: 0.68,
    available: true,
    form: true,
  },
  {
    title: 'TypeScript Developer',
    company: 'Syla Data',
    sourceIndex: 2,
    location: 'Віддалено',
    workFormat: 'remote',
    salary: [60000, 85000, 'грн'],
    status: 'MATCH',
    score: 84,
    confidence: 0.81,
    available: true,
    form: true,
  },
  {
    title: 'Frontend Team Lead',
    company: 'Dnipro Cloud',
    sourceIndex: 0,
    location: 'Віддалено',
    workFormat: 'remote',
    salary: [6000, 8000, 'USD'],
    status: 'MATCH',
    score: 90,
    confidence: 0.88,
    available: true,
    form: true,
  },
  {
    title: 'Middle React Developer',
    company: 'Zoria Apps',
    sourceIndex: 3,
    location: 'Київ',
    workFormat: 'office',
    salary: [45000, 60000, 'грн'],
    status: 'REVIEW',
    score: 62,
    confidence: 0.66,
    available: true,
    form: true,
  },
];

const titles = [
  'Frontend Developer (React)',
  'React Engineer',
  'JavaScript Developer',
  'Frontend Developer (Vue to React)',
  'Full-stack Developer (Node.js + React)',
  'Senior JavaScript Engineer',
  'Frontend Developer, Marketing Sites',
  'React Developer (SaaS)',
  'UI Engineer',
  'Frontend Developer (TypeScript)',
  'Web Developer (React)',
  'Frontend Engineer (Platform)',
];

const companies = [
  'Terek Labs',
  'Chysto',
  'Polissia Soft',
  'Kalyna Digital',
  'Murava',
  'Yasno Studio',
  'Sich Code',
  'Obrii Systems',
  'Lileya Apps',
  'Verkhovyna Tech',
  'Zelenyi Kit',
  'Horizon Web',
  'Sonyashnyk Digital',
  'Dzvin Studio',
  'Krynytsia Soft',
];

const locations = [
  ['Віддалено', 'remote'],
  ['Київ · Віддалено', 'remote'],
  ['Львів · Гібрид', 'hybrid'],
  ['Київ', 'office'],
  ['Україна · Віддалено', 'remote'],
];

const rejectedRoles = [
  [
    'PHP Developer',
    'Starosvit Web',
    'STACK',
    'Не подходит стек: PHP, Laravel. В вакансии нет: React, TypeScript.',
  ],
  [
    'QA Automation Engineer',
    'Kalyna Digital',
    'STACK',
    'Не подходит стек: Playwright-тести. В вакансии нет: React, TypeScript.',
  ],
  [
    'Java Engineer',
    'Obrii Systems',
    'STACK',
    'Не подходит стек: Java, Spring. В вакансии нет: React, TypeScript.',
  ],
  [
    'Data Analyst',
    'Syla Data',
    'AI',
    'Забагато аналітики та SQL, мало фронтенд-розробки — не відповідає профілю.',
  ],
  [
    'DevOps Engineer',
    'Dnipro Cloud',
    'AI',
    'Роль інфраструктурна: Kubernetes, CI/CD, Terraform. Досвіду з цим недостатньо.',
  ],
  [
    'Product Designer',
    'Ruta Studio',
    'AI',
    'Потрібен дизайнер, а не інженер. Немає відповідності профілю.',
  ],
  [
    'Project Manager',
    'Vesna Tech',
    'AI',
    'Роль менеджерська, без розробки. Не відповідає очікуванням.',
  ],
  [
    'Node.js Backend Engineer',
    'Terek Labs',
    'AI',
    'Переважно бекенд: NestJS, PostgreSQL, черги. Фронтенду майже немає.',
  ],
  [
    'iOS Developer',
    'Lileya Apps',
    'STACK',
    'Не подходит стек: iOS, Swift. В вакансии нет: React, TypeScript.',
  ],
  [
    'Ruby Developer',
    'Murava',
    'STACK',
    'Не подходит стек: Ruby, Rails. В вакансии нет: React, TypeScript.',
  ],
  [
    'WordPress Developer',
    'Horizon Web',
    'STACK',
    'Не подходит стек: WordPress, PHP. В вакансии нет: React, TypeScript.',
  ],
  [
    'Angular Developer',
    'Sich Code',
    'STACK',
    'Не подходит стек: Angular. В вакансии нет: React, TypeScript.',
  ],
  ['Sales Manager', 'Yasno Studio', 'HARD', 'Жёсткое исключение «Нічні зміни»: нічні зміни.'],
  [
    'Support Engineer (Night shift)',
    'Zelenyi Kit',
    'HARD',
    'Жёсткое исключение «Нічні зміни»: night shift.',
  ],
  ['Office Manager', 'Dzvin Studio', 'HARD', 'Жёсткое исключение «Нічні зміни»: нічні зміни.'],
  [
    'Frontend Developer (India only)',
    'Krynytsia Soft',
    'UNAVAILABLE',
    'Отклик недоступен: нет формы/кнопки или не выполнены требования сайта (страна, язык, зарплата).',
  ],
  [
    'Senior Frontend Developer (US only)',
    'Horizon Web',
    'UNAVAILABLE',
    'Отклик недоступен: нет формы/кнопки или не выполнены требования сайта (страна, язык, зарплата).',
  ],
  [
    'React Developer (On-site, Warsaw)',
    'Chysto',
    'UNAVAILABLE',
    'Отклик недоступен: нет формы/кнопки или не выполнены требования сайта (страна, язык, зарплата).',
  ],
  [
    'Performance Marketing Specialist',
    'Murava',
    'AI',
    'Пропозиція нижча за домовлену вилку, стек застарілий.',
  ],
  [
    'Engineering Manager (Platform)',
    'Obrii Systems',
    'AI',
    'Багато менеджменту і мало коду — не те, що шукаю.',
  ],
  ['Junior Data Analyst', 'Lileya Apps', 'AI', 'Рівень junior: завдань замало для senior-профілю.'],
  [
    'Marketing Site Editor',
    'Krynytsia Soft',
    'AI',
    'Переважно верстка лендінгів без React-розробки.',
  ],
  [
    'Webflow Developer',
    'Dzvin Studio',
    'STACK',
    'Не подходит стек: Webflow, jQuery. В вакансии нет: React, TypeScript.',
  ],
  [
    'Short-term Content Developer',
    'Zoria Apps',
    'AI',
    'Короткий контракт на 1 місяць — не відповідає очікуванням.',
  ],
];

const simDescriptions = [
  (job) =>
    `Ми шукаємо ${job.title} у продуктову команду. Проєкт — вебплатформа з мільйоном користувачів, активна робота з React, TypeScript і Next.js. ` +
    `Працюємо спринтами по два тижні, є code review, автоматичні тести та дизайн-система. ` +
    `Формат — ${job.location.includes('Гібрид') ? 'гібрид із офісом у Львові' : 'повністю віддалений'}, гнучкий графік. ` +
    `Очікуємо досвід від 4 років, англійська на рівні читання документації та щоденних стендапів.`,
  (job) =>
    `${job.company} розширює фронтенд-команду. Завдання: розвиток клієнтської частини на React і TypeScript, ` +
    `інтеграція з REST API, оптимізація продуктивності та доступності. Використовуємо Vite, Redux Toolkit, Storybook і Playwright. ` +
    `Ми цінуємо ініціативу, якісні PR і вміння пояснювати рішення. Компенсація обговорюється за результатами інтервʼю.`,
];

const requirementsPool = [
  'React 18+, TypeScript, сучасні хуки',
  'Досвід із Next.js (App Router)',
  'Розуміння CSS-архітектури та дизайн-систем',
  'Досвід із Redux Toolkit або Zustand',
  'Тестування: Vitest / Playwright',
  'Англійська B2+ для щоденної комунікації',
  'Досвід роботи в Scrum-команді',
  'Уважність до доступності (a11y)',
];

const matchReasons = [
  'Стек збігається з профілем: React, TypeScript, Next.js.',
  'Рівень senior відповідає шести рокам досвіду.',
  'Віддалений формат і гнучкий графік збігаються з очікуваннями.',
  'Зарплатна вилка перекриває мінімальні очікування.',
  'Є досвід із дизайн-системами та тестами.',
];

const reviewReasons = [
  'Не вказано точний стек, частина вимог потребує уточнення.',
  'Вилка зарплати не вказана — потрібно уточнити на інтервʼю.',
  'Формат роботи змішаний: частина команди в офісі.',
];

const rejectReasons = [
  'Не вистачає досвіду з необхідним стеком.',
  'Роль не відповідає профілю кандидата.',
  'Рівень вимог вищий за підтверджений досвід.',
];

const matchedPool = [
  'React',
  'TypeScript',
  'Next.js',
  'Redux Toolkit',
  'Дизайн-системи',
  'Англійська B2',
];

const missingPool = ['GraphQL-фрагменти у продакшені', 'Досвід із монорепозиторієм Nx'];

const concernsPool = [
  'В описі немає деталей про процес релізів.',
  'Команда розподілена між кількома часовими поясами.',
];

const formFields = [
  { name: 'name', type: 'text', label: 'Імʼя', required: true },
  { name: 'email', type: 'email', label: 'Email', required: true },
  { name: 'linkedin', type: 'url', label: 'LinkedIn', required: false },
  { name: 'resume', type: 'file', label: 'Резюме', required: true },
  { name: 'message', type: 'textarea', label: 'Супровідний лист', required: false },
];

const simpleAnalysis = {
  analysisVersion: 1,
  classification: 'SIMPLE',
  fields: formFields,
  questions: [],
  supportsCvUpload: true,
  applicationState: 'NOT_APPLIED',
  eligibilityIssues: [],
  resumeOptions: [],
  resumeMatch: true,
  ourCvName: 'olena-kovalchuk-cv.pdf',
  salaryHint: null,
};

const complexAnalysis = {
  analysisVersion: 1,
  classification: 'COMPLEX',
  fields: formFields.slice(0, 3),
  questions: [
    'Опишіть проєкт, де ви відповідали за архітектуру фронтенду.',
    'Які метрики продуктивності вважаєте ключовими?',
    'Чи маєте досвід менторства junior-розробників?',
  ],
  supportsCvUpload: false,
  applicationState: 'NOT_APPLIED',
  eligibilityIssues: [],
  resumeOptions: [],
  resumeMatch: null,
  ourCvName: null,
  salaryHint: null,
};

const chosenSources = [];
for (const source of sources) for (let i = 0; i < source.weight; i += 1) chosenSources.push(source);

let jobIndex = 0;
const jobs = [];
let discoveredCursor = now - 25 * MINUTE;

function nextSource() {
  return chosenSources[jobIndex % chosenSources.length];
}

function makeJob(overrides) {
  const source = overrides.source ?? nextSource();
  const index = jobIndex;
  jobIndex += 1;
  const discoveredAt = overrides.discoveredAt ?? discoveredCursor;
  discoveredCursor -= 37 * MINUTE + (index % 5) * 11 * MINUTE;
  const [salaryMin, salaryMax, salaryCurrency] = overrides.salary ?? [null, null, null];
  const id = overrides.id ?? `job-${String(index + 1).padStart(3, '0')}`;
  const canonicalUrl = overrides.canonicalUrl ?? `https://example.com/jobs/${id}`;
  const job = {
    id,
    sourceId: source.id,
    externalId: `ext-${id}`,
    canonicalUrl,
    title: overrides.title,
    company: overrides.company,
    location: overrides.location,
    workFormat: overrides.workFormat,
    employmentType: 'full-time',
    salaryMin,
    salaryMax,
    salaryCurrency,
    salaryPeriod: 'monthly',
    description: overrides.description,
    requirementsJson: json(overrides.requirements ?? requirementsPool.slice(0, 5)),
    publishedAt: discoveredAt - 2 * DAY,
    discoveredAt,
    contentHash: sha256(canonicalUrl),
    status: overrides.status ?? 'DISCOVERED',
    applicationAvailable: overrides.applicationAvailable ?? null,
    rejectionReason: overrides.rejectionReason ?? null,
    rejectionKind: overrides.rejectionKind ?? null,
    appliedAt: overrides.appliedAt ?? null,
    formAnalysisJson: overrides.formAnalysisJson ?? null,
    formAnalysisVersion: overrides.formAnalysisJson ? 1 : null,
    duplicateOfId: null,
    createdAt: discoveredAt,
    updatedAt: discoveredAt,
  };
  jobs.push(job);
  return job;
}

// Курируемые вакансии — первые строки списка.
for (const item of curated) {
  const source = sources[item.sourceIndex];
  const description = simDescriptions[jobIndex % simDescriptions.length]({
    title: item.title,
    company: item.company,
    location: item.location,
  });
  makeJob({
    source,
    title: item.title,
    company: item.company,
    location: item.location,
    workFormat: item.workFormat,
    salary: item.salary,
    description,
    status: item.status,
    applicationAvailable: item.available,
    formAnalysisJson: item.form ? json(simpleAnalysis) : null,
    discoveredAt: now - (25 + jobIndex * 40) * MINUTE,
  });
}

// Остальные активные вакансии основного списка.
const activePlan = [
  ['MATCH', 27],
  ['REVIEW', 10],
  ['DISCOVERED', 76],
];
let activeIndex = 0;
for (const [status, count] of activePlan) {
  for (let i = 0; i < count; i += 1) {
    const source = nextSource();
    const title = titles[activeIndex % titles.length];
    const company = companies[(activeIndex * 3 + 1) % companies.length];
    const [location, workFormat] = locations[(activeIndex * 5 + 2) % locations.length];
    const isUah = source.currency === 'грн';
    const base = isUah ? 42000 + (activeIndex % 6) * 9000 : 3000 + (activeIndex % 5) * 800;
    const salary = isUah ? [base, base + 18000, 'грн'] : [base, base + 1500, 'USD'];
    const available = status === 'DISCOVERED' && activeIndex >= 79 ? null : true;
    makeJob({
      source,
      title,
      company,
      location,
      workFormat,
      salary,
      description: simDescriptions[activeIndex % simDescriptions.length]({
        title,
        company,
        location,
      }),
      status,
      applicationAvailable: available,
      formAnalysisJson: activeIndex % 9 === 0 ? null : json(simpleAnalysis),
    });
    activeIndex += 1;
  }
}

// Сложные формы — отдельный аккордеон.
for (let i = 0; i < 6; i += 1) {
  const source = nextSource();
  const title = titles[(i + 4) % titles.length];
  const company = companies[(i * 4 + 3) % companies.length];
  const [location, workFormat] = locations[(i + 1) % locations.length];
  makeJob({
    source,
    title,
    company,
    location,
    workFormat,
    salary: source.currency === 'грн' ? [50000, 70000, 'грн'] : [3500, 5000, 'USD'],
    description: simDescriptions[i % simDescriptions.length]({ title, company, location }),
    status: 'DISCOVERED',
    applicationAvailable: null,
    formAnalysisJson: json(complexAnalysis),
  });
}

// Отклонённые.
for (const [title, company, kind, reason] of rejectedRoles) {
  const source = nextSource();
  makeJob({
    source,
    title,
    company,
    location: 'Віддалено',
    workFormat: 'remote',
    salary: source.currency === 'грн' ? [40000, 60000, 'грн'] : [2500, 4000, 'USD'],
    description: `${company} шукає ${title}. Розглядаємо кандидатів з релевантним досвідом.`,
    status: 'REJECTED',
    applicationAvailable: false,
    rejectionReason: reason,
    rejectionKind: kind,
    formAnalysisJson: null,
  });
}

// Отклики, отмеченные вручную.
for (let i = 0; i < 7; i += 1) {
  const source = nextSource();
  const title = titles[(i + 2) % titles.length];
  const company = companies[(i * 5 + 2) % companies.length];
  const [location, workFormat] = locations[i % locations.length];
  makeJob({
    source,
    title,
    company,
    location,
    workFormat,
    salary: source.currency === 'грн' ? [55000, 75000, 'грн'] : [4000, 5500, 'USD'],
    description: simDescriptions[i % simDescriptions.length]({ title, company, location }),
    status: 'APPLIED_MANUALLY',
    applicationAvailable: false,
    appliedAt: now - (2 + i) * DAY,
    formAnalysisJson: json(simpleAnalysis),
  });
}

for (const job of jobs) {
  insert('jobs', {
    id: job.id,
    source_id: job.sourceId,
    external_id: job.externalId,
    canonical_url: job.canonicalUrl,
    title: job.title,
    company: job.company,
    location: job.location,
    work_format: job.workFormat,
    employment_type: job.employmentType,
    salary_min: job.salaryMin,
    salary_max: job.salaryMax,
    salary_currency: job.salaryCurrency,
    salary_period: job.salaryPeriod,
    description: job.description,
    requirements_json: job.requirementsJson,
    published_at: Math.round(job.publishedAt),
    discovered_at: Math.round(job.discoveredAt),
    content_hash: job.contentHash,
    status: job.status,
    application_available: bool(job.applicationAvailable),
    rejection_reason: job.rejectionReason,
    rejection_kind: job.rejectionKind,
    applied_at: job.appliedAt ? Math.round(job.appliedAt) : null,
    form_analysis_json: job.formAnalysisJson,
    form_analysis_version: job.formAnalysisVersion,
    duplicate_of_id: null,
    created_at: Math.round(job.createdAt),
    updated_at: Math.round(job.updatedAt),
  });
}

// --- Оценки -----------------------------------------------------------------
let evaluationCount = 0;

function addEvaluation(job, category, score, confidence) {
  evaluationCount += 1;
  const reasons =
    category === 'MATCH' ? matchReasons : category === 'REVIEW' ? reviewReasons : rejectReasons;
  insert('job_evaluations', {
    id: `eval-${String(evaluationCount).padStart(3, '0')}`,
    job_id: job.id,
    provider: 'openai-compatible',
    model: 'gpt-4o-mini',
    prompt_version: 'vacancy-eval-v5',
    category,
    score,
    confidence,
    reasons_json: json(reasons),
    matched_requirements_json: json(
      category === 'REJECT' ? matchedPool.slice(0, 2) : matchedPool.slice(0, 4),
    ),
    missing_requirements_json: json(category === 'MATCH' ? missingPool.slice(0, 1) : missingPool),
    concerns_json: json(category === 'MATCH' ? concernsPool.slice(0, 1) : concernsPool),
    hard_exclusions_json: json([]),
    raw_response_redacted: null,
    duration_ms: 1400 + (evaluationCount % 8) * 420,
    evaluated_at: Math.round(job.discoveredAt + 15 * MINUTE),
  });
}

// Оценки курируемых вакансий.
for (const item of curated) {
  const job = jobs.find((candidate) => candidate.title === item.title);
  addEvaluation(job, item.score >= 80 ? 'MATCH' : 'REVIEW', item.score, item.confidence);
}

// Оценки остальных MATCH/REVIEW.
for (const job of jobs) {
  if (job.status === 'MATCH' && !curated.some((item) => item.title === job.title)) {
    addEvaluation(job, 'MATCH', 76 + (evaluationCount % 17), 0.78 + (evaluationCount % 16) / 100);
  } else if (job.status === 'REVIEW' && !curated.some((item) => item.title === job.title)) {
    addEvaluation(job, 'REVIEW', 45 + (evaluationCount % 22), 0.78 + (evaluationCount % 14) / 100);
  }
}

// Оценки отклонённых с kind = AI.
for (const job of jobs.filter((candidate) => candidate.rejectionKind === 'AI')) {
  addEvaluation(job, 'REJECT', 8 + (evaluationCount % 18), 0.6 + (evaluationCount % 20) / 100);
}

// --- Проверки (review items) ------------------------------------------------
const reviewJobs = jobs.filter((job) => job.status === 'REVIEW').slice(0, 9);

reviewJobs.forEach((job, index) => {
  insert('review_items', {
    id: `review-${String(index + 1).padStart(2, '0')}`,
    job_id: job.id,
    reason_code: index % 3 === 0 ? 'COMPLEX_FORM' : 'AI_UNCERTAIN',
    reason_text:
      index % 3 === 0
        ? 'Форма відгуку містить додаткові питання — потрібна ручна перевірка.'
        : 'AI не впевнений у відповідності профілю — потрібне рішення людини.',
    detected_questions_json: json(index % 3 === 0 ? complexAnalysis.questions : []),
    screenshot_path: null,
    user_notes: null,
    status: index % 4 === 0 ? 'READY_FOR_USER' : 'NEEDS_REVIEW',
    created_at: Math.round(job.discoveredAt + 20 * MINUTE),
    updated_at: Math.round(job.discoveredAt + 20 * MINUTE),
  });
});

// --- CV и базовое письмо ----------------------------------------------------
function demoPdf(text) {
  // Небольшой валидный PDF с «пустым» комментарием-паддингом, чтобы размер файла
  // выглядел правдоподобно в интерфейсе.
  const header = '%PDF-1.4\n' + `%${'demo'.repeat(24_000)}\n`;
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${text.length + 40} >>\nstream\nBT /F1 12 Tf 60 780 Td (${text}) Tj ET\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];
  let body = header;
  const offsets = [];
  for (const object of objects) {
    offsets.push(body.length);
    body += object;
  }
  const xrefOffset = body.length;
  body += 'xref\n0 6\n0000000000 65535 f \n';
  for (const offset of offsets) {
    body += `${String(offset).padStart(10, '0')} 00000 n \n`;
  }
  body += `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}

const cvBuffer = demoPdf('Olena Kovalchuk - Senior Frontend Engineer - CV demo');
const cvDigest = sha256(cvBuffer);
const cvStoredName = `cv-${cvDigest.slice(0, 12)}.pdf`;
writeFileSync(join(demoData, 'files', 'cv', cvStoredName), cvBuffer);

insert('app_settings', {
  key: 'documents.cv',
  value_json: json({
    originalName: 'olena-kovalchuk-cv.pdf',
    storedName: cvStoredName,
    size: cvBuffer.byteLength,
    sha256: cvDigest,
    modifiedAt: iso(now - 4 * DAY),
    updatedAt: iso(now - 4 * DAY),
  }),
  updated_at: now - 4 * DAY,
});

const baseLetter = `Вітаю! Мене звати Олена, я Senior Frontend Engineer з шістьма роками досвіду у продуктових командах. Розробляю інтерфейси на React і TypeScript, люблю складні UI-задачі та якісний код. Готова обговорити деталі вакансії та показати приклади робіт.`;
insert('app_settings', {
  key: 'documents.coverLetter',
  value_json: json({
    text: baseLetter,
    hash: sha256(baseLetter),
    updatedAt: iso(now - 3 * DAY),
  }),
  updated_at: now - 3 * DAY,
});

// Сформированное письмо для первой вакансии (карточка в галерее).
const firstJob = jobs[0];
const letterText = `Вітаю!

Мене зацікавила вакансія Senior React Engineer у Nova Digital. Останні шість років я розробляю інтерфейси на React і TypeScript: від дизайн-системи до складних форм і таблиць із великими даними. У попередній команді переписала легасі-модуль на Next.js, що зменшило час завантаження на 40%.

Працюю з тестами (Vitest, Playwright) і беру участь у code review.

Портфоліо: https://example.com/portfolio
GitHub: https://github.com/olena-kovalchuk
LinkedIn: https://www.linkedin.com/in/olena-kovalchuk

Буду рада розповісти докладніше на інтервʼю.

З повагою,
Олена Ковальчук`;
insert('app_settings', {
  key: `applications.generatedCoverLetter.${firstJob.id}`,
  value_json: json({
    jobId: firstJob.id,
    text: letterText,
    model: 'gpt-4o-mini',
    generatedAt: iso(now - 12 * MINUTE),
    durationMs: 2450,
    hash: sha256(letterText),
  }),
  updated_at: now - 12 * MINUTE,
});

// Настройки писем для демо: украинский язык и лимит 800 символов.
insert('app_settings', {
  key: 'settings.coverLetters',
  value_json: json({ defaultLanguage: 'uk', maxCharacters: 800 }),
  updated_at: now - 3 * DAY,
});

// Настройки оценки AI и заполненный фильтр стека для наглядности профиля.
insert('app_settings', {
  key: 'settings.evaluation',
  value_json: json({
    minMatchScore: 70,
    minConfidence: 0.75,
    useResumeInEvaluation: false,
    stackFilter: {
      enabled: false,
      skills: ['React', 'TypeScript', 'Next.js', 'Node.js', 'GraphQL', 'Playwright'],
      requiredTechnologies: ['React', 'Next.js'],
      undesirableTechnologies: ['Angular', 'Vue.js', 'PHP', 'Laravel'],
    },
  }),
  updated_at: now - 3 * DAY,
});

// --- Итоги ----------------------------------------------------------------
const count = (sql) => db.prepare(sql).get().value;
console.log('Демо-данные готовы:', {
  file: dbFile,
  jobs: count('SELECT COUNT(*) AS value FROM jobs'),
  available: count('SELECT COUNT(*) AS value FROM jobs WHERE application_available = 1'),
  evaluations: count('SELECT COUNT(*) AS value FROM job_evaluations'),
  reviews: count(
    "SELECT COUNT(*) AS value FROM review_items WHERE status IN ('NEEDS_REVIEW','READY_FOR_USER')",
  ),
});
db.close();
