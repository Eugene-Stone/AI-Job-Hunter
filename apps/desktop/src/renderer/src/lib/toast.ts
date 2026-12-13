export type ToastTone = 'success' | 'error' | 'info';

export interface ToastPayload {
  text: string;
  tone: ToastTone;
}

export const TOAST_EVENT = 'avh:toast';

export function showToast(text: string, tone: ToastTone = 'success'): void {
  window.dispatchEvent(new CustomEvent<ToastPayload>(TOAST_EVENT, { detail: { text, tone } }));
}
