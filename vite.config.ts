import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  // '/' locally; the GitHub Pages build sets BASE_PATH to '/<repo>/' (see .github/workflows/pages.yml)
  base: process.env.BASE_PATH || '/',
  plugins: [react(), tailwindcss()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules')) {
            if (id.includes('@react-three/drei') || id.includes('three-stdlib') || id.includes('camera-controls') || id.includes('maath')) return 'r3f-drei';
            if (id.includes('@react-three/fiber')) return 'r3f';
            if (id.includes('/three/')) return 'three';
            if (id.includes('react-router')) return 'router';
            if (id.includes('react') || id.includes('scheduler')) return 'react';
          }
          return undefined;
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
} as never);
