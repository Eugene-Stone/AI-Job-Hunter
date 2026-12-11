import { spawnSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function run(command, args) {
  console.log(`\n[release] ${command} ${args.join(' ')}`);
  const result = spawnSync(command, args, {
    cwd: repoRoot,
    env: process.env,
    stdio: 'inherit',
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run('pnpm', ['package:production']);
run('pnpm', ['check:production']);
run('pnpm', ['check:release']);

const output = resolve(repoRoot, 'release/production');
const artifacts = readdirSync(output)
  .filter((file) => file.endsWith('.dmg'))
  .map((file) => `${file} (${Math.round(statSync(resolve(output, file)).size / 1024 / 1024)} MB)`);

console.log('\n[release] Production artifacts:');
for (const artifact of artifacts) console.log(`  - ${artifact}`);
console.log('\n[release] Next: upload only these files to GitHub Releases.');
