import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export interface WindowState {
  width: number;
  height: number;
  x: number | null;
  y: number | null;
  isMaximized: boolean;
}

export interface RectLike {
  x: number;
  y: number;
  width: number;
  height: number;
}

function finitePositive(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function parseWindowState(raw: unknown): WindowState | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  const width = finitePositive(value['width']);
  const height = finitePositive(value['height']);
  if (width === null || height === null) return null;
  const x = finite(value['x']);
  const y = finite(value['y']);
  return {
    width: Math.round(width),
    height: Math.round(height),
    x: x === null ? null : Math.round(x),
    y: y === null ? null : Math.round(y),
    isMaximized: value['isMaximized'] === true,
  };
}

export function readWindowState(filePath: string): WindowState | null {
  try {
    if (!existsSync(filePath)) return null;
    return parseWindowState(JSON.parse(readFileSync(filePath, 'utf8')));
  } catch {
    return null;
  }
}

export function writeWindowState(filePath: string, state: WindowState): void {
  try {
    mkdirSync(dirname(filePath), { recursive: true });
    writeFileSync(filePath, JSON.stringify(state), 'utf8');
  } catch {
    // Состояние окна не критично для работы приложения.
  }
}

/**
 * Проверяет, что сохранённое окно всё ещё видно на подключённом мониторе
 * (например, после отключения внешнего экрана или смены разрешения).
 */
export function isWindowStateVisible(state: WindowState, workAreas: readonly RectLike[]): boolean {
  if (state.x === null || state.y === null) return true;
  if (workAreas.length === 0) return false;
  return workAreas.some((area) => {
    const overlapX =
      Math.min(state.x! + state.width, area.x + area.width) - Math.max(state.x!, area.x);
    const overlapY =
      Math.min(state.y! + state.height, area.y + area.height) - Math.max(state.y!, area.y);
    return overlapX >= 100 && overlapY >= 60;
  });
}
