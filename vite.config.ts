import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Connect, Plugin } from 'vite';

/**
 * 🔒 로컬 테스트 전용: scenarios/<에피소드>/images/<키>.(png|jpg|jpeg|webp) 를
 * /__scenario-images/<에피소드>/<키> 주소로 내 컴퓨터에서만 보여 줍니다.
 * 빌드 결과물(dist)에는 그림이 들어가지 않습니다. 온라인에서는 Supabase 가 권한을 확인해 내려줍니다.
 */
function scenarioImages(): Plugin {
  const root = fileURLToPath(new URL('./scenarios', import.meta.url));
  const types: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
  const handler: Connect.NextHandleFunction = (req, res, next) => {
    const m = /\/__scenario-images\/([a-z0-9][a-z0-9_-]*)\/([a-z0-9][a-z0-9_-]*)(?:\?.*)?$/.exec(req.url ?? '');
    if (!m) return next();
    for (const [ext, mime] of Object.entries(types)) {
      const file = join(root, m[1], 'images', `${m[2]}.${ext}`);
      if (existsSync(file)) {
        res.setHeader('Content-Type', mime);
        res.setHeader('Cache-Control', 'no-store');
        res.end(readFileSync(file));
        return;
      }
    }
    res.statusCode = 404;
    res.end();
  };
  return {
    name: 'scenario-images',
    configureServer: (server) => void server.middlewares.use(handler),
    configurePreviewServer: (server) => void server.middlewares.use(handler),
  };
}

// GitHub Pages 배포 시 저장소 이름이 base 경로가 됩니다. (예: /after-midnight/)
// 로컬/Vercel 배포는 VITE_BASE 미설정 → '/'
export default defineConfig({
  base: process.env.VITE_BASE ?? '/',
  plugins: [react(), scenarioImages()],
  resolve: {
    alias: {
      '@shared': fileURLToPath(new URL('./shared', import.meta.url)),
    },
  },
  server: { host: true, port: 5173 },
});
