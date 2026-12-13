import { join } from 'node:path';
import { BrowserWindow } from 'electron';

/**
 * Единственное окно приложения.
 *
 * Безопасность: context isolation включён, Node в renderer запрещён, preload
 * работает в sandbox и отдаёт только явный список методов. Навигация за пределы
 * приложения и открытие новых окон запрещены; внешние ссылки будут открываться
 * через отдельный разрешённый IPC-метод в следующих фазах.
 */
export function createMainWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1080,
    minHeight: 720,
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
    window.show();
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
