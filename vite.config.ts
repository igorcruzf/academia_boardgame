import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: '/academia_boardgame/',
  plugins: [react()],
  test: {
    include: ['src/**/*.test.ts'],
  },
});
