/* eslint-disable @typescript-eslint/no-require-imports */
const { spawnSync } = require('node:child_process');
const {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');

function escapeSpecValue(value) {
  return String(value ?? '')
    .replace(/%/g, '%%')
    .replace(/[\r\n]+/g, ' ')
    .trim();
}

function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

function findUnpackedDir(outDir) {
  const candidates = ['linux-unpacked', 'linux-arm64-unpacked'];
  for (const name of candidates) {
    const full = join(outDir, name);
    if (existsSync(full)) return { name, path: full };
  }
  return null;
}

function findBuiltRpm(rpmArchDir) {
  if (!existsSync(rpmArchDir)) return null;
  const entry = readdirSync(rpmArchDir).find((file) => file.endsWith('.rpm'));
  return entry ? join(rpmArchDir, entry) : null;
}

/**
 * Electron-builder afterAllArtifactBuild hook: на Linux собирает нативный RPM
 * через системный rpmbuild без использования встроенного fpm (который требует
 * устаревшую libcrypt.so.1 на современных дистрибутивах вроде Fedora).
 */
module.exports = async function afterAllArtifactBuild(buildResult) {
  if (process.platform !== 'linux') return [];

  const rpmbuildCheck = spawnSync('rpmbuild', ['--version'], { stdio: 'ignore' });
  if (rpmbuildCheck.status !== 0) {
    console.warn('[after-all-artifact-build] rpmbuild not found; skipping RPM package build.');
    return [];
  }

  const unpacked = findUnpackedDir(buildResult.outDir);
  if (!unpacked) {
    console.warn('[after-all-artifact-build] linux-unpacked directory not found; skipping RPM.');
    return [];
  }

  const desktopRoot = resolve(__dirname, '..');
  const pkg = JSON.parse(readFileSync(join(desktopRoot, 'package.json'), 'utf8'));
  const config = buildResult.configuration || {};
  const linuxConfig = config.linux || {};

  const productName = config.productName || 'AI Vacancy Hunter';
  const executableName = linuxConfig.executableName || 'ai-vacancy-hunter';
  const version = pkg.version || '0.1.0';
  const rpmVersion = version.replace(/-/g, '_');
  const license = pkg.license || 'MIT';
  const homepage = pkg.homepage || 'https://github.com/Eugene-Stone/AI-Vacancy-Hunter';
  const synopsis =
    linuxConfig.synopsis || 'Local desktop app for collecting and evaluating job vacancies';
  const description =
    linuxConfig.description ||
    pkg.description ||
    'Local desktop app that collects vacancies and evaluates fit with AI.';
  const category = String(linuxConfig.category || 'Utility').replace(/;+$/, '');
  const maintainer = linuxConfig.maintainer || 'Eugene Stone <noreply@github.com>';
  const vendor = linuxConfig.vendor || 'Eugene Stone';

  const isArm64 = unpacked.name.includes('arm64') || process.arch === 'arm64';
  const rpmArch = isArm64 ? 'aarch64' : 'x86_64';

  const artifactPattern =
    config.artifactName || `${productName.replace(/\s+/g, '-')}-\${version}-\${arch}.\${ext}`;
  const rpmFileName = artifactPattern
    .replace(/\$\{version\}/g, version)
    .replace(/\$\{arch\}/g, rpmArch)
    .replace(/\$\{ext\}/g, 'rpm')
    .replace(/\$\{name\}/g, executableName);
  const rpmOutPath = join(buildResult.outDir, rpmFileName);

  const iconPath = resolve(desktopRoot, linuxConfig.icon || 'resources/icon.png');
  const installDir = `/opt/${executableName}`;
  const desktopEntry = [
    '[Desktop Entry]',
    `Name=${escapeSpecValue(productName)}`,
    `Comment=${escapeSpecValue(description)}`,
    `Exec=${installDir}/${executableName} %U`,
    'Terminal=false',
    'Type=Application',
    `Icon=${executableName}`,
    `StartupWMClass=${executableName}`,
    `Categories=${category};`,
    '',
  ].join('\n');

  const rpmTopDir = mkdtempSync(join(tmpdir(), 'avh-rpm-'));
  try {
    for (const dir of ['BUILD', 'BUILDROOT', 'RPMS', 'SOURCES', 'SPECS', 'SRPMS']) {
      mkdirSync(join(rpmTopDir, dir), { recursive: true });
    }

    const desktopSourcePath = join(rpmTopDir, 'SOURCES', `${executableName}.desktop`);
    writeFileSync(desktopSourcePath, desktopEntry, 'utf8');

    const specPath = join(rpmTopDir, 'SPECS', `${executableName}.spec`);
    const specContent = `%global __os_install_post %{nil}
%global debug_package %{nil}

Name:           ${executableName}
Version:        ${rpmVersion}
Release:        1%{?dist}
Summary:        ${escapeSpecValue(synopsis)}
License:        ${escapeSpecValue(license)}
URL:            ${escapeSpecValue(homepage)}
Vendor:         ${escapeSpecValue(vendor)}
Packager:       ${escapeSpecValue(maintainer)}
AutoReqProv:    no
Requires:       gtk3
Requires:       libnotify
Requires:       nss
Requires:       libXScrnSaver
Requires:       (libXtst or libXtst6)
Requires:       xdg-utils
Requires:       at-spi2-core
Requires:       (libuuid or libuuid1)
Requires:       libsecret

%description
${escapeSpecValue(description)}

%install
mkdir -p %{buildroot}${installDir}
cp -a ${shellQuote(unpacked.path)}/. %{buildroot}${installDir}/
mkdir -p %{buildroot}/usr/bin
ln -s ${installDir}/${executableName} %{buildroot}/usr/bin/${executableName}
mkdir -p %{buildroot}/usr/share/applications
install -m 0644 ${shellQuote(desktopSourcePath)} %{buildroot}/usr/share/applications/${executableName}.desktop
mkdir -p %{buildroot}/usr/share/icons/hicolor/512x512@2/apps
install -m 0644 ${shellQuote(iconPath)} %{buildroot}/usr/share/icons/hicolor/512x512@2/apps/${executableName}.png
mkdir -p %{buildroot}/usr/share/pixmaps
install -m 0644 ${shellQuote(iconPath)} %{buildroot}/usr/share/pixmaps/${executableName}.png

%post
if ! { [ -L /proc/self/ns/user ] && unshare --user true >/dev/null 2>&1; }; then
  chmod 4755 ${installDir}/chrome-sandbox 2>/dev/null || true
else
  chmod 0755 ${installDir}/chrome-sandbox 2>/dev/null || true
fi
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database /usr/share/applications >/dev/null 2>&1 || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -f -t /usr/share/icons/hicolor >/dev/null 2>&1 || true
fi

%postun
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database /usr/share/applications >/dev/null 2>&1 || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -f -t /usr/share/icons/hicolor >/dev/null 2>&1 || true
fi

%files
${installDir}
/usr/bin/${executableName}
/usr/share/applications/${executableName}.desktop
/usr/share/icons/hicolor/512x512@2/apps/${executableName}.png
/usr/share/pixmaps/${executableName}.png
`;
    writeFileSync(specPath, specContent, 'utf8');

    console.log(`[after-all-artifact-build] building RPM with rpmbuild -> ${rpmOutPath}`);
    const build = spawnSync(
      'rpmbuild',
      ['-bb', '--target', rpmArch, '--define', `_topdir ${rpmTopDir}`, specPath],
      { stdio: 'inherit' },
    );
    if (build.status !== 0) {
      throw new Error(`rpmbuild exited with status ${build.status ?? 'unknown'}`);
    }

    const builtRpm = findBuiltRpm(join(rpmTopDir, 'RPMS', rpmArch));
    if (!builtRpm) {
      throw new Error(`Built RPM not found in ${join(rpmTopDir, 'RPMS', rpmArch)}`);
    }

    copyFileSync(builtRpm, rpmOutPath);
    console.log(`[after-all-artifact-build] RPM created: ${rpmOutPath}`);
    return [rpmOutPath];
  } finally {
    rmSync(rpmTopDir, { recursive: true, force: true });
  }
};
