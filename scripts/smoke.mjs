/**
 * Запускает собранное приложение в изолированном каталоге данных, ждёт
 * подтверждения, что renderer получил данные через IPC, и удаляет временные файлы.
 *
 * Важно: smoke считается успешным только если в логе есть маркер готовности.
 * Код выхода Electron ненадёжен (диалог ошибки main-процесса может держать окно
 * открытым), поэтому добавлен жёсткий таймаут с принудительным завершением.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import electronPath from 'electron';
import { electronEnv } from './electron-env.mjs';

const READY_MARKER = 'smoke test: dashboard received IPC data';
const TIMEOUT_MS = 60_000;

const entry = resolve('apps/desktop/out/main/index.js');
const userDataDirectory = mkdtempSync(join(tmpdir(), 'ajh-smoke-'));

console.log(`[smoke] user data: ${userDataDirectory}`);

const child = spawn(electronPath, [entry], {
  stdio: ['ignore', 'pipe', 'pipe'],
  env: electronEnv({
    AJH_SMOKE_TEST: '1',
    AJH_USER_DATA_DIR: userDataDirectory,
  }),
});

let sawReady = false;
let finished = false;

const timeout = setTimeout(() => {
  console.error(`[smoke] timed out after ${TIMEOUT_MS} ms, terminating electron`);
  child.kill('SIGTERM');
  setTimeout(() => child.kill('SIGKILL'), 5_000).unref();
}, TIMEOUT_MS);

child.stdout.on('data', (chunk) => {
  const text = chunk.toString();
  process.stdout.write(text);
  if (text.includes(READY_MARKER)) sawReady = true;
});

child.stderr.on('data', (chunk) => {
  process.stderr.write(chunk.toString());
});

function cleanup(exitCode) {
  if (finished) return;
  finished = true;
  clearTimeout(timeout);
  rmSync(userDataDirectory, { recursive: true, force: true });

  const success = sawReady && exitCode === 0;
  console.log(`[smoke] finished with exit code ${success ? 0 : 1}`);
  process.exit(success ? 0 : 1);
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
  if (!sawReady) {
    console.error('[smoke] renderer never reported IPC readiness');
  }
  cleanup(code ?? 1);
});
