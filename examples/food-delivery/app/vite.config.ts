import { defineConfig } from 'vite';
import { forkfulApi } from './src/server/api-plugin';

// `npm run dev` / `npm run preview`: the site + the local API on one port (server mode).
// `npm run build:playground`: a static site whose data lives in the visitor's browser (mode "playground").
export default defineConfig(({ mode }) => ({
  plugins: mode === 'playground' ? [] : [forkfulApi()],
  server: { port: 5300, strictPort: true },
  preview: { port: 5300, strictPort: true },
}));
