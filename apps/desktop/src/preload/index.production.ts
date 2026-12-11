import { contextBridge } from 'electron';
import type { DesktopApi } from '@shared/contracts';
import { commonApi } from './common';

/** Production Edition: только общие методы, без откликов. */
const api = commonApi as DesktopApi;

contextBridge.exposeInMainWorld('api', api);
