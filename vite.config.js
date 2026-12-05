import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Le serveur Vite sert le dossier /client et proxifie /api vers le backend Express (port 3001).
export default defineConfig({
  root: 'client',
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3001',
    },
  },
});