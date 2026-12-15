import { join } from 'node:path';
import { app, BrowserWindow, screen } from 'electron';
import {
  isWindowStateVisible,
  readWindowState,
  writeWindowState,
  type WindowState,
} from './window-state';

const DEFAULT_WIDTH = 1360;
const DEFAULT_HEIGHT = 860;
const MIN_WIDTH = 1080;
const MIN_HEIGHT = 720;
const SAVE_DEBOUNCE_MS = 400;

/**
 * Единственное окно приложения.
 *
 * При первом запуске окно открывается развёрнутым на доступную область экрана.
 * Дальше приложение запоминает размер, позицию и развёрнутость последнего окна
 * (window-state.json в userData) и восстанавливает их при следующем запуске.
 *
 * Безопасность: context isolation включён, Node в renderer запрещён, preload
 * работает в sandbox и отдаёт только явный список методов. Навигация за пределы
 * приложения и открытие новых окон запрещены; внешние ссылки будут открываться
 * через отдельный разрешённый IPC-метод в следующих фазах.
 */
export function createMainWindow(): BrowserWindow {
  const statePath = join(app.getPath('userData'), 'window-state.json');
  const savedState = readWindowState(statePath);
  const displays = screen.getAllDisplays();
  const workAreas = displays.map((display) => display.workArea);
  const maxDisplayWidth = Math.max(...workAreas.map((area) => area.width), DEFAULT_WIDTH);
  const maxDisplayHeight = Math.max(...workAreas.map((area) => area.height), DEFAULT_HEIGHT);
  const validSavedState =
    savedState && isWindowStateVisible(savedState, workAreas) ? savedState : null;

  const width = validSavedState
    ? Math.min(Math.max(validSavedState.width, MIN_WIDTH), maxDisplayWidth)
    : DEFAULT_WIDTH;
  const height = validSavedState
    ? Math.min(Math.max(validSavedState.height, MIN_HEIGHT), maxDisplayHeight)
    : DEFAULT_HEIGHT;
  const position =
    validSavedState !== null && validSavedState.x !== null && validSavedState.y !== null
      ? { x: validSavedState.x, y: validSavedState.y }
      : {};
  const shouldMaximize = savedState ? savedState.isMaximized : true;

  const window = new BrowserWindow({
    width,
    height,
    ...position,
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    show: false,
    title: 'AI Vacancy Hunter',
    backgroundColor: '#0f1115',
    autoHideMenuBar: process.platform !== 'darwin',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      devTools: true,
    },
  });

  window.once('ready-to-show', () => {
    if (shouldMaximize) window.maximize();
    window.show();
  });

  let saveTimer: NodeJS.Timeout | null = null;
  const persistState = (): void => {
    if (window.isDestroyed()) return;
    const bounds = window.getNormalBounds();
    const next: WindowState = {
      width: bounds.width,
      height: bounds.height,
      x: bounds.x,
      y: bounds.y,
      isMaximized: window.isMaximized() || window.isFullScreen(),
    };
    writeWindowState(statePath, next);
  };
  const scheduleSave = (): void => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      persistState();
    }, SAVE_DEBOUNCE_MS);
  };

  window.on('resize', scheduleSave);
  window.on('move', scheduleSave);
  window.on('maximize', scheduleSave);
  window.on('unmaximize', scheduleSave);
  window.on('enter-full-screen', scheduleSave);
  window.on('leave-full-screen', scheduleSave);
  window.on('close', () => {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    persistState();
  });

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  window.webContents.on('will-navigate', (event, url) => {
    // Разрешаем только переходы внутри загруженного приложения (dev-server или file://).
    if (url !== window.webContents.getURL()) {
      event.preventDefault();
    }
  });

  window.webContents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });

  const rendererUrl = process.env['ELECTRON_RENDERER_URL'];
  if (rendererUrl) {
    void window.loadURL(rendererUrl);
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'));
  }

  return window;
}
