/**
 * Запускает собранное приложение в изолированном каталоге данных, ждёт
 * подтверждения, что renderer получил данные через IPC, и удаляет временные файлы.
 * Это проверка сборки, а не тест бизнес-логики.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import electronPath from 'electron';

const entry = resolve('apps/desktop/out/main/index.js');
const userDataDirectory = mkdtempSync(join(tmpdir(), 'ajh-smoke-'));

console.log(`[smoke] user data: ${userDataDirectory}`);

const child = spawn(electronPath, [entry], {
  stdio: 'inherit',
  env: {
    ...process.env,
    AJH_SMOKE_TEST: '1',
    AJH_USER_DATA_DIR: userDataDirectory,
  },
});

let finished = false;

function cleanup(code) {
  if (finished) return;
  finished = true;
  rmSync(userDataDirectory, { recursive: true, force: true });
  console.log(`[smoke] finished with exit code ${code}`);
  process.exit(code);
}

child.on('error', (error) => {
  console.error('[smoke] failed to start electron:', error.message);
  cleanup(1);
});

child.on('exit', (code, signal) => {
  if (signal) {
    console.error(`[smoke] electron terminated by signal ${signal}`);
    cleanup(1);
    return;
  }
  cleanup(code ?? 1);
});
