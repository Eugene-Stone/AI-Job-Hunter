import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const edition = process.argv[2];
if (edition !== 'personal' && edition !== 'production') {
  console.error('Usage: node scripts/build-edition.mjs <personal|production>');
  process.exit(1);
}

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const electronVite = resolve(repoRoot, 'node_modules/electron-vite/bin/electron-vite.js');
const result = spawnSync(process.execPath, [electronVite, 'build'], {
  cwd: resolve(repoRoot, 'apps/desktop'),
  env: { ...process.env, AJH_EDITION: edition },
  stdio: 'inherit',
});

process.exit(result.status ?? 1);
