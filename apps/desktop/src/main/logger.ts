type LogLevel = 'info' | 'warn' | 'error';

type LogMeta = Record<string, unknown>;

/**
 * Структурированный лог в stdout. Файловые логи, ротация и редактирование
 * секретов появятся вместе с сервисом логирования (Phase 9); здесь важно
 * не писать ничего лишнего на диск.
 */
function write(level: LogLevel, message: string, meta?: LogMeta): void {
  const entry = {
    ts: new Date().toISOString(),
    level,
    message,
    ...(meta ? { meta } : {}),
  };
  const line = JSON.stringify(entry);

  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  info: (message: string, meta?: LogMeta) => write('info', message, meta),
  warn: (message: string, meta?: LogMeta) => write('warn', message, meta),
  error: (message: string, meta?: LogMeta) => write('error', message, meta),
};
