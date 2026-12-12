/* eslint-disable @typescript-eslint/no-require-imports */
const { copyFileSync, existsSync } = require('node:fs');
const { join } = require('node:path');

const RUNTIME_DLLS = [
  'vcruntime140.dll',
  'vcruntime140_1.dll',
  'msvcp140.dll',
  'msvcp140_1.dll',
  'msvcp140_2.dll',
  'concrt140.dll',
];

/**
 * Electron-builder afterPack: на Windows добавляет VC++ runtime рядом с
 * нативными модулями @libsql и impit. Без vcruntime140/msvcp140 приложение
 * падает на чистой Windows с "The specified module could not be found".
 */
module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;

  const appOut = context.appOutDir;
  const modules = join(appOut, 'resources', 'app.asar.unpacked', 'node_modules');
  const targets = [
    join(modules, '@libsql', 'win32-x64-msvc'),
    join(modules, 'impit-win32-x64-msvc'),
  ];

  const candidates = [];
  for (const dll of RUNTIME_DLLS) {
    const fromSystem = join(process.env.WINDIR || 'C:\\Windows', 'System32', dll);
    if (existsSync(fromSystem)) {
      candidates.push([dll, fromSystem]);
      continue;
    }
    if (process.env.VCToolsRedistDir) {
      const fromRedist = join(process.env.VCToolsRedistDir, 'x64', 'Microsoft.VC143.CRT', dll);
      if (existsSync(fromRedist)) candidates.push([dll, fromRedist]);
    }
  }

  if (candidates.length === 0) {
    console.warn(
      '[after-pack] VC++ runtime DLLs not found. Install Visual C++ Redistributable ' +
        'on the build machine; otherwise the Windows app may fail on a clean system.',
    );
    return;
  }

  for (const target of targets) {
    if (!existsSync(target)) continue;
    for (const [name, source] of candidates) {
      copyFileSync(source, join(target, name));
    }
  }

  console.log(`[after-pack] bundled ${candidates.length} VC++ runtime DLL(s)`);
};
