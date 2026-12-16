import { existsSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const asar = require('@electron/asar');
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const releaseRoot = resolve(repoRoot, 'release/production');

const forbidden = [
  'data/app.db',
  'app.db',
  'browser-profiles',
  'files/cv',
  'Cookies',
  'Local Storage',
  'Network Persistent State',
];

function fail(message) {
  console.error(`[release-check] FAIL: ${message}`);
  process.exitCode = 1;
}

if (!existsSync(releaseRoot)) fail('release/production does not exist');

let checked = 0;

function checkResources(label, resources) {
  for (const name of ['app.db', 'browser-profiles', 'files']) {
    if (existsSync(join(resources, name))) fail(`${name} found in ${label}`);
  }
  const asarPath = join(resources, 'app.asar');
  if (!existsSync(asarPath)) return;
  const entries = asar.listPackage(asarPath);
  for (const entry of entries) {
    const normalized = entry.replace(/\\/g, '/');
    if (forbidden.some((item) => normalized.endsWith(item))) {
      fail(`forbidden entry in app.asar (${label}): ${normalized}`);
    }
  }
}

for (const directory of readdirSync(releaseRoot)) {
  const appDir = join(releaseRoot, directory);
  if (directory.startsWith('mac')) {
    const app = readdirSync(appDir).find((name) => name.endsWith('.app'));
    if (!app) continue;
    checked += 1;
    checkResources(app, join(appDir, app, 'Contents', 'Resources'));
  }
  if (directory === 'linux-unpacked') {
    checked += 1;
    checkResources('linux-unpacked', join(appDir, 'resources'));
  }
  if (directory === 'win-unpacked') {
    checked += 1;
    checkResources('win-unpacked', join(appDir, 'resources'));
    if (process.platform === 'win32') {
      const nativeModules = [
        ['@libsql/win32-x64-msvc', 'next to @libsql'],
        ['impit-win32-x64-msvc', 'next to impit'],
      ];
      for (const [relative, label] of nativeModules) {
        const native = join(
          appDir,
          'resources',
          'app.asar.unpacked',
          'node_modules',
          ...relative.split('/'),
        );
        if (existsSync(native) && !existsSync(join(native, 'vcruntime140.dll'))) {
          fail(
            `VC++ runtime is not bundled ${label}; install VC++ Redistributable on the build machine`,
          );
        }
      }
    }
  }
}

const artifacts = readdirSync(releaseRoot).filter(
  (file) =>
    (file.endsWith('.dmg') ||
      file.endsWith('.exe') ||
      file.endsWith('.rpm') ||
      file.endsWith('.AppImage')) &&
    !file.includes('blockmap'),
);
if (artifacts.length === 0) fail('no DMG, EXE, RPM, or AppImage artifacts found');
if (checked === 0) fail('no packaged app directories found');
if (process.exitCode !== 1) {
  console.log(
    `[release-check] OK: ${artifacts.length} artifact(s), ${checked} app bundle(s) checked`,
  );
  console.log(
    `[release-check] ${artifacts.map((file) => `release/production/${file}`).join(', ')}`,
  );
}
