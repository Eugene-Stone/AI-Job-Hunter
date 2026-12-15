import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  isWindowStateVisible,
  parseWindowState,
  readWindowState,
  writeWindowState,
} from './window-state';

let directory: string | null = null;

afterEach(() => {
  if (directory) {
    rmSync(directory, { recursive: true, force: true });
    directory = null;
  }
});

describe('window state persistence', () => {
  it('parses valid state and rejects malformed values', () => {
    expect(
      parseWindowState({ width: 1400.4, height: 900.6, x: -1200, y: 40, isMaximized: true }),
    ).toEqual({ width: 1400, height: 901, x: -1200, y: 40, isMaximized: true });
    expect(parseWindowState({ width: 0, height: 900 })).toBeNull();
    expect(parseWindowState({ width: 1400, height: '900' })).toBeNull();
    expect(parseWindowState(null)).toBeNull();
  });

  it('reads and writes state from the userData file', () => {
    directory = mkdtempSync(join(tmpdir(), 'avh-window-state-'));
    const file = join(directory, 'window-state.json');
    expect(readWindowState(file)).toBeNull();

    writeWindowState(file, { width: 1200, height: 800, x: 20, y: 30, isMaximized: false });
    expect(readWindowState(file)).toEqual({
      width: 1200,
      height: 800,
      x: 20,
      y: 30,
      isMaximized: false,
    });
  });

  it('detects when saved coordinates are no longer on any display', () => {
    const displays = [{ x: 0, y: 0, width: 1920, height: 1080 }];
    expect(
      isWindowStateVisible(
        { width: 1200, height: 800, x: 100, y: 80, isMaximized: false },
        displays,
      ),
    ).toBe(true);
    expect(
      isWindowStateVisible(
        { width: 1200, height: 800, x: 3000, y: 80, isMaximized: false },
        displays,
      ),
    ).toBe(false);
  });
});
