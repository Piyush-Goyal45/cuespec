import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // Local only by default: the canvas can WRITE your flow files, so it should not be open to the
    // network unless you mean it. CUESPEC_LAN=1 binds 0.0.0.0 so teammates on the LAN can review
    // (Vite prints the Network URL on boot). strictPort fails loudly instead of hopping to 5291.
    host: process.env.CUESPEC_LAN === '1' ? true : 'localhost',
    port: 5290,
    strictPort: true,
    proxy: {
      // Stays on the loopback ON PURPOSE: this proxy runs inside the Vite process, on the same
      // machine as the API, so the browser only ever talks to Vite's own origin. Point it at
      // another host only if the API genuinely moves to a different box.
      // changeOrigin: the API only answers to this computer's own names, also when Vite is open to the LAN.
      '/api': { target: 'http://127.0.0.1:7790', changeOrigin: true },
    },
  },
  preview: {
    host: process.env.CUESPEC_LAN === '1' ? true : 'localhost',
    port: 5290,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
