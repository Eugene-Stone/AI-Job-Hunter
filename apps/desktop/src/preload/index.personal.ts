import { contextBridge } from 'electron';
import type { DesktopApi } from '@shared/contracts';
import { commonApi } from './common';
import { personalApi } from './personal';

/** Personal Edition: общий мост + отклики. */
const api = {
  ...commonApi,
  ...personalApi,
} as DesktopApi;

contextBridge.exposeInMainWorld('api', api);
