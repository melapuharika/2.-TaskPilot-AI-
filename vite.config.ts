import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Relative asset paths ensure Vite bundles load correctly inside Forge Custom UI iframes.
  base: './',
  server: {
    port: 5173,
    open: false,
  },
});
