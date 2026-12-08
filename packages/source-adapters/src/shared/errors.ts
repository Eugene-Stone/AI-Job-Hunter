export type AdapterErrorCode =
  | 'SOURCE_BLOCKED'
  | 'AUTH_REQUIRED'
  | 'CAPTCHA_DETECTED'
  | 'LAYOUT_CHANGED'
  | 'RATE_LIMITED'
  | 'NETWORK_ERROR'
  | 'PARSE_ERROR'
  | 'NOT_SUPPORTED';

export class AdapterError extends Error {
  readonly code: AdapterErrorCode;

  constructor(code: AdapterErrorCode, message: string) {
    super(message);
    this.name = 'AdapterError';
    this.code = code;
  }
}
