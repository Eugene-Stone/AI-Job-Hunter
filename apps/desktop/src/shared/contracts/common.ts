import { z } from 'zod';

export const IPC_ERROR_CODES = [
  'VALIDATION_ERROR',
  'NOT_FOUND',
  'UNAVAILABLE',
  'INTERNAL_ERROR',
] as const;

export const ipcErrorSchema = z.object({
  code: z.enum(IPC_ERROR_CODES),
  message: z.string().min(1),
});

export type IpcError = z.infer<typeof ipcErrorSchema>;
export type IpcErrorCode = (typeof IPC_ERROR_CODES)[number];

export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: IpcError };
