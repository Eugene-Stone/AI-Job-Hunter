/**
 * Окружение для запуска Electron.
 *
 * Некоторые окружения (IDE, терминалы агентов, CI) экспортируют
 * `ELECTRON_RUN_AS_NODE=1`. С этой переменной Electron стартует как обычный
 * Node.js: модуль `electron` не отдаёт API, и main-процесс падает на
 * `electron.app.setName(...)`.
 *
 * Приложению этот режим не нужен, поэтому переменная удаляется только из
 * окружения дочернего процесса. Родительский процесс (IDE, агент, shell) её
 * сохраняет — глобально ничего не меняется.
 */
export function electronEnv(extra = {}) {
  const env = { ...process.env, ...extra };
  delete env.ELECTRON_RUN_AS_NODE;
  return env;
}
