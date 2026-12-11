import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  define: {
    __APP_EDITION__: JSON.stringify(process.env.AJH_EDITION ?? 'personal'),
  },
  resolve: {
    alias: {
      '@': resolve('src/renderer/src'),
      '@shared': resolve('src/shared'),
      '@edition/batch-controls': resolve(
        'src/renderer/src/features/vacancies/edition/BatchControls.personal.tsx',
      ),
      '@edition/vacancy-tools': resolve(
        'src/renderer/src/features/vacancies/edition/VacancyApplicationTools.personal.tsx',
      ),
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['./src/renderer/src/test/setup.ts'],
    restoreMocks: true,
  },
});
