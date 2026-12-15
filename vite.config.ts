import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

// GitHub Pages 배포 시 저장소 이름이 base 경로가 됩니다. (예: /after-midnight/)
// 로컬/Vercel 배포는 VITE_BASE 미설정 → '/'
export default defineConfig({
  base: process.env.VITE_BASE ?? '/',
  plugins: [react()],
  resolve: {
    alias: {
      '@shared': fileURLToPath(new URL('./shared', import.meta.url)),
    },
  },
  server: { host: true, port: 5173 },
});
