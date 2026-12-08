export type BrowserPhase =
  'not-installed' | 'ready' | 'installing' | 'starting' | 'running' | 'error';

export interface BrowserInstallation {
  installed: boolean;
  version: string | null;
  installDir: string;
}

export interface BrowserStatusSnapshot {
  provider: string;
  phase: BrowserPhase;
  installed: boolean;
  version: string | null;
  installDir: string;
  profilePath: string;
  running: boolean;
  lastError: string | null;
}

export interface LaunchOptions {
  headless: boolean;
}

export interface BrowserProvider {
  readonly id: string;
  getInstallation(): Promise<BrowserInstallation>;
  install(): Promise<BrowserInstallation>;
  launch(options: LaunchOptions & { profilePath: string }): Promise<void>;
  openPage(url: string): Promise<void>;
  getPageHtml(): Promise<{ html: string; url: string }>;
  close(): Promise<void>;
  isRunning(): boolean;
}

export type BrowserErrorCode =
  'NOT_INSTALLED' | 'INSTALL_FAILED' | 'LAUNCH_FAILED' | 'NAVIGATION_FAILED' | 'CLOSE_FAILED';

export class BrowserError extends Error {
  readonly code: BrowserErrorCode;

  constructor(code: BrowserErrorCode, message: string) {
    super(message);
    this.name = 'BrowserError';
    this.code = code;
  }
}
