import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // relative paths, so the build runs from any folder or host
  server: { port: 5173, strictPort: true },
  build: { chunkSizeWarningLimit: 900 },
});
