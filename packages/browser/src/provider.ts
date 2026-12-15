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

export interface BrowserSelectOption {
  value: string;
  label: string;
}

export interface BrowserFilePayload {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

/** Действия со страницей для контролируемого заполнения форм. */
export interface BrowserAutomation {
  waitFor(selector: string, timeoutMs?: number): Promise<void>;
  isVisible(selector: string): Promise<boolean>;
  isChecked(selector: string): Promise<boolean>;
  /** Проверяет наличие элемента в DOM без ожидания и без требования видимости. */
  exists(selector: string): Promise<boolean>;
  click(selector: string): Promise<void>;
  fill(selector: string, value: string): Promise<void>;
  setInputFiles(
    selector: string,
    files: string | string[] | BrowserFilePayload | BrowserFilePayload[],
  ): Promise<void>;
  /**
   * Клик по кнопке, которая открывает системный выбор файла, с перехватом
   * file chooser. Нужно для сайтов, где скрытый input создаётся только после
   * нажатия кнопки, а обычный клик оставляет нативное окно висеть.
   */
  chooseFile(
    triggerSelector: string,
    files: string | string[] | BrowserFilePayload | BrowserFilePayload[],
  ): Promise<void>;
  press(selector: string, key: string): Promise<void>;
  getSelectOptions(selector: string): Promise<BrowserSelectOption[]>;
  selectOption(selector: string, value: string): Promise<void>;
  screenshot(path: string): Promise<void>;
  content(): Promise<string>;
  url(): Promise<string>;
  scrollToBottom(): Promise<void>;
}

export interface BrowserProvider {
  readonly id: string;
  getInstallation(): Promise<BrowserInstallation>;
  install(): Promise<BrowserInstallation>;
  /** Удаляет скачанный браузер из системного кеша. */
  removeInstallation(): Promise<void>;
  /** Путь к приложению/исполняемому файлу для системного ярлыка. */
  getShortcutTarget(): Promise<string | null>;
  launch(options: LaunchOptions & { profilePath: string }): Promise<void>;
  openPage(url: string): Promise<void>;
  getPageHtml(): Promise<{ html: string; url: string }>;
  getAutomation(): BrowserAutomation;
  close(): Promise<void>;
  isRunning(): boolean;
}

export type BrowserErrorCode =
  | 'NOT_INSTALLED'
  | 'INSTALL_FAILED'
  | 'REMOVE_FAILED'
  | 'LAUNCH_FAILED'
  | 'NAVIGATION_FAILED'
  | 'CLOSE_FAILED';

export class BrowserError extends Error {
  readonly code: BrowserErrorCode;

  constructor(code: BrowserErrorCode, message: string) {
    super(message);
    this.name = 'BrowserError';
    this.code = code;
  }
}
