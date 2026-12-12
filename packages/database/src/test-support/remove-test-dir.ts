import { rm } from 'node:fs/promises';

/**
 * Удаляет временный каталог тестовой БД с повторами.
 *
 * libsql на Windows освобождает файл не сразу после close(): удаление падает
 * с EBUSY, хотя через несколько секунд файл уже свободен. Без повторов тесты
 * падают в afterEach, хотя сами проверки проходят.
 */
export async function removeTestDir(
  directory: string,
  attempts = 120,
  delayMs = 500,
): Promise<void> {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      await rm(directory, { recursive: true, force: true });
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  // Антивирус/ФС может держать файл дольше таймаута. Это не ошибка проверок:
  // временный каталог в %TEMP% освободит ОС, а тест не должен падать из-за него.
  console.warn(`[tests] не удалось удалить временный каталог: ${directory}`);
}
