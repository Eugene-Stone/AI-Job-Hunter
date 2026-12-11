/**
 * Запускает electron-vite с очищенным `ELECTRON_RUN_AS_NODE`
 * (см. `scripts/electron-env.mjs`).
 *
 * Используется скриптами dev/start, чтобы приложение запускалось и из
 * терминала, унаследовавшего режим «Electron как Node».
 */
import { spawn } from 'node:child_process';
import { electronEnv } from './electron-env.mjs';

const [command = 'dev', ...args] = process.argv.slice(2);

const child = spawn('electron-vite', [command, ...args], {
  stdio: 'inherit',
  env: electronEnv(),
  // На Windows electron-vite — это .cmd-шим, его нужно запускать через shell.
  shell: process.platform === 'win32',
});

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => child.kill(signal));
}

child.on('error', (error) => {
  console.error(`[electron-vite] failed to start: ${error.message}`);
  process.exit(1);
});

child.on('exit', (code, signal) => {
  process.exit(signal ? 1 : (code ?? 0));
});
