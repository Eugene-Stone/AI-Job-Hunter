import { contextBridge } from 'electron';
import type { DesktopApi } from '@shared/contracts';
import { isPersonalEdition } from '@shared/edition';
import { commonApi } from './common';
import { personalApi } from './personal';

/**
 * Единственный мост между renderer и main. В Production personal-методы
 * не добавляются в window.api.
 */
const api = {
  ...commonApi,
  ...(isPersonalEdition ? personalApi : {}),
} as DesktopApi;

contextBridge.exposeInMainWorld('api', api);
