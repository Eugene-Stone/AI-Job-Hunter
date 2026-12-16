import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.platform !== 'linux') {
  console.error('[install-linux] This script only supports Linux.');
  process.exit(1);
}

const edition = process.argv[2] === 'personal' ? 'personal' : 'production';
const isPersonal = edition === 'personal';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const unpackedCandidates = [
  resolve(repoRoot, 'release', edition, 'linux-unpacked'),
  resolve(repoRoot, 'release', edition, 'linux-arm64-unpacked'),
];
const unpackedDir = unpackedCandidates.find((candidate) => existsSync(candidate));

if (!unpackedDir) {
  console.error(
    `[install-linux] Unpacked build not found for "${edition}". Run "pnpm package:${edition}" first.`,
  );
  process.exit(1);
}

const appId = isPersonal ? 'ai-vacancy-hunter-personal' : 'ai-vacancy-hunter';
const appName = isPersonal ? 'AI Vacancy Hunter Personal' : 'AI Vacancy Hunter';
const comment =
  'Local desktop app that collects vacancies, removes duplicates, evaluates fit with AI, and prepares cover letters.';

const home = homedir();
const dataHome = process.env.XDG_DATA_HOME || join(home, '.local', 'share');
const installDir = join(dataHome, appId);
const applicationsDir = join(dataHome, 'applications');
const iconsDir = join(dataHome, 'icons', 'hicolor', '512x512', 'apps');
const binDir = join(home, '.local', 'bin');

const sourceIcon = resolve(repoRoot, 'apps', 'desktop', 'resources', 'icon.png');
const installedIcon = join(installDir, 'icon.png');
const hicolorIcon = join(iconsDir, `${appId}.png`);
const executablePath = join(installDir, appId);
const binLinkPath = join(binDir, appId);
const desktopFilePath = join(applicationsDir, `${appId}.desktop`);

rmSync(installDir, { recursive: true, force: true });
mkdirSync(installDir, { recursive: true });
cpSync(unpackedDir, installDir, { recursive: true });

if (!existsSync(executablePath)) {
  console.error(`[install-linux] Expected executable not found: ${executablePath}`);
  process.exit(1);
}
chmodSync(executablePath, 0o755);

copyFileSync(sourceIcon, installedIcon);
mkdirSync(iconsDir, { recursive: true });
copyFileSync(sourceIcon, hicolorIcon);

mkdirSync(binDir, { recursive: true });
rmSync(binLinkPath, { force: true });
symlinkSync(executablePath, binLinkPath);

mkdirSync(applicationsDir, { recursive: true });
const desktopEntry = [
  '[Desktop Entry]',
  'Version=1.0',
  'Type=Application',
  `Name=${appName}`,
  `Comment=${comment}`,
  `Exec=${executablePath} %U`,
  `Icon=${installedIcon}`,
  'Terminal=false',
  'Categories=Utility;',
  'StartupNotify=true',
  `StartupWMClass=${appId}`,
  '',
].join('\n');
writeFileSync(desktopFilePath, desktopEntry, 'utf8');
chmodSync(desktopFilePath, 0o755);

const validate = spawnSync('desktop-file-validate', [desktopFilePath], { stdio: 'inherit' });
if (validate.status !== 0 && !validate.error) {
  process.exit(validate.status ?? 1);
}

spawnSync('update-desktop-database', [applicationsDir], { stdio: 'ignore' });
spawnSync('gtk-update-icon-cache', ['-f', '-t', join(dataHome, 'icons', 'hicolor')], {
  stdio: 'ignore',
});

console.log(`[install-linux] Installed ${appName} to ${installDir}`);
console.log(`[install-linux] Desktop entry: ${desktopFilePath}`);
console.log(`[install-linux] Command symlink: ${binLinkPath}`);
