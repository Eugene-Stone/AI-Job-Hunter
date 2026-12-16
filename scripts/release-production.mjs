import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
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
const releaseFiles = readdirSync(output).filter(
  (file) =>
    (file.endsWith('.dmg') ||
      file.endsWith('.exe') ||
      file.endsWith('.rpm') ||
      file.endsWith('.AppImage')) &&
    !file.includes('blockmap'),
);

const checksumLines = releaseFiles.map((file) => {
  const hash = createHash('sha256')
    .update(readFileSync(resolve(output, file)))
    .digest('hex');
  return `${hash}  ${file}`;
});
const checksumFileName =
  process.platform === 'darwin'
    ? 'SHA256SUMS-macos.txt'
    : process.platform === 'win32'
      ? 'SHA256SUMS-windows.txt'
      : 'SHA256SUMS-linux.txt';
writeFileSync(resolve(output, checksumFileName), `${checksumLines.join('\n')}\n`, 'utf8');

const artifacts = releaseFiles.map(
  (file) => `${file} (${Math.round(statSync(resolve(output, file)).size / 1024 / 1024)} MB)`,
);

console.log('\n[release] Production artifacts:');
for (const artifact of artifacts) console.log(`  - ${artifact}`);
console.log(`  - ${checksumFileName}`);
console.log('\n[release] Next: upload these files to GitHub Releases.');
