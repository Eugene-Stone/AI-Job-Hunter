import { app } from 'electron';
import type { AppInfo } from '@shared/contracts';
import { APP_EDITION } from '@shared/edition';

export function getAppInfo(): AppInfo {
  return {
    name: app.getName(),
    edition: APP_EDITION,
    version: app.getVersion(),
    electronVersion: process.versions.electron ?? 'unknown',
    chromeVersion: process.versions.chrome ?? 'unknown',
    nodeVersion: process.versions.node,
    platform: process.platform,
    arch: process.arch,
    isPackaged: app.isPackaged,
    userDataPath: app.getPath('userData'),
  };
}
