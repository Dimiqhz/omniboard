import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const contractsSource = fileURLToPath(
  new URL('../../packages/contracts/src/index.ts', import.meta.url),
);
const tokensSource = fileURLToPath(new URL('../../packages/tokens/src/index.ts', import.meta.url));

export default defineConfig({
  plugins: [react()],
  envDir: '../..',
  resolve: {
    alias: { '@omniboard/contracts': contractsSource, '@omniboard/tokens': tokensSource },
  },
  server: { host: '127.0.0.1' },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
  },
});
