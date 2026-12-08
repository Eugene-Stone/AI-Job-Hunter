/**
 * Единственный словарь интерфейса. Никаких строковых литералов в компонентах:
 * позже сюда добавляется второй язык (en/uk) без правок UI.
 */
export const ru = {
  'app.name': 'AI Job Hunter',
  'app.tagline': 'Поиск вакансий и отклики под контролем',

  'nav.dashboard': 'Обзор',
  'nav.sources': 'Источники',
  'nav.vacancies': 'Вакансии',
  'nav.review': 'Ручной разбор',
  'nav.applications': 'Отклики',
  'nav.profile': 'Профиль и документы',
  'nav.settings': 'Настройки',

  'shell.autoApplyOff': 'Автоотклики выключены',
  'shell.autoApplyOffHint': 'Отклики отправляются только после явного включения',
  'theme.label': 'Тема',
  'theme.system': 'Как в системе',
  'theme.light': 'Светлая',
  'theme.dark': 'Тёмная',

  'dashboard.title': 'Обзор',
  'dashboard.subtitle': 'Состояние приложения и локальной базы данных',
  'dashboard.stat.jobs': 'Вакансий найдено',
  'dashboard.stat.review': 'Ждут разбора',
  'dashboard.stat.applications': 'Подтверждённых откликов',
  'dashboard.stat.sources': 'Источников включено',
  'dashboard.system.title': 'Среда выполнения',
  'dashboard.system.version': 'Версия приложения',
  'dashboard.system.electron': 'Electron',
  'dashboard.system.chrome': 'Chromium',
  'dashboard.system.node': 'Node.js',
  'dashboard.system.platform': 'Платформа',
  'dashboard.system.mode': 'Режим',
  'dashboard.system.mode.dev': 'разработка',
  'dashboard.system.mode.prod': 'установленное приложение',
  'dashboard.system.dataPath': 'Каталог данных',
  'dashboard.db.title': 'Локальная база данных',
  'dashboard.db.status': 'Статус',
  'dashboard.db.status.ok': 'Работает',
  'dashboard.db.status.error': 'Ошибка',
  'dashboard.db.file': 'Файл',
  'dashboard.db.schema': 'Версия схемы',
  'dashboard.db.migrations': 'Применено миграций',
  'dashboard.safety.title': 'Безопасный режим по умолчанию',
  'dashboard.safety.text':
    'Сбор и анализ работают, автоматическая отправка откликов отключена. Сложные и неопределённые формы попадут в ручной разбор. Жёсткие исключения (например, военная тематика) блокируют отклик при любом решении модели.',
  'dashboard.action.scan': 'Запустить сканирование',
  'dashboard.action.scanHint': 'Появится в Phase 4 вместе с первым адаптером',
  'dashboard.loading': 'Загрузка…',
  'dashboard.error': 'Не удалось получить данные',

  'sources.title': 'Источники',
  'sources.subtitle': 'Поисковые URL и состояние адаптеров',
  'sources.empty.title': 'Источники ещё не настроены',
  'sources.empty.text':
    'В Phase 2 здесь появятся 13 стартовых URL с сохранением фильтров, включение/выключение, тест соединения и группировка по домену.',

  'vacancies.title': 'Вакансии',
  'vacancies.subtitle': 'Найденные вакансии, оценка и дубликаты',
  'vacancies.empty.title': 'Пока пусто',
  'vacancies.empty.text':
    'Список заполнится после Phase 4, когда заработает сбор вакансий. Оценка и причины появятся в Phase 5.',

  'review.title': 'Ручной разбор',
  'review.subtitle': 'Вакансии, требующие решения человека',
  'review.empty.title': 'Очередь пуста',
  'review.empty.text':
    'В Phase 6 сюда будут попадать анкеты, нестандартные вопросы, неизвестные формы и любые неопределённые случаи — без автоматической отправки.',

  'applications.title': 'Отклики',
  'applications.subtitle': 'История только подтверждённых откликов',
  'applications.empty.title': 'Откликов нет',
  'applications.empty.text':
    'Отправка появится в Phase 7 и только для простых проверенных форм. Неподтверждённая отправка никогда не считается успешной.',

  'profile.title': 'Профиль и документы',
  'profile.subtitle': 'Данные кандидата, CV и сопроводительное письмо',
  'profile.empty.title': 'Профиль не заполнен',
  'profile.empty.text':
    'В Phase 2 появятся поля профиля, загрузка PDF-резюме с проверкой, редактор одного сопроводительного письма и список жёстких исключений.',

  'settings.title': 'Настройки',
  'settings.subtitle': 'Провайдер AI, браузер, лимиты и хранение данных',
  'settings.appearance.title': 'Оформление',
  'settings.appearance.theme': 'Тема интерфейса',
  'settings.later.title': 'Появятся в следующих фазах',
  'settings.later.text':
    'AI-провайдер (base URL, ключ, модель), лимиты откликов, параметры браузера, пути хранения и экспорт данных будут добавлены в Phase 2–3.',

  'notfound.title': 'Страница не найдена',
  'notfound.text': 'Такого раздела нет.',
  'notfound.back': 'Вернуться на обзор',
} as const;

export type MessageKey = keyof typeof ru;

export function t(key: MessageKey): string {
  return ru[key];
}
