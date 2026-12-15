#!/usr/bin/env node
// 사용법: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run sync:episodes
// 검증을 통과한 에피소드를 Supabase episodes 테이블에 업서트합니다.
// - meta 컬럼: 공개 정보(로비 목록)
// - data 컬럼: 전체 데이터(정답 포함) — RLS로 클라이언트 접근 차단, 서버(Edge Function)만 읽음
// GitHub Actions(.github/workflows/sync-episodes.yml)에서 scenarios/** 변경 시 자동 실행됩니다.
import { createClient } from '@supabase/supabase-js';
import { loadEpisodes, checkEpisode, publicMeta } from './lib/episodes.mjs';

const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 환경 변수가 필요합니다.');
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false } });

let failed = false;
for (const { folder, data, error } of loadEpisodes()) {
  if (error || checkEpisode(folder, data).errors.length) {
    console.log(`⏭  ${folder}: 검증 실패로 건너뜀 (npm run validate 로 확인)`);
    failed = true;
    continue;
  }
  const { error: dbErr } = await db.from('episodes').upsert({
    id: data.meta.id,
    version: data.meta.version,
    meta: publicMeta(data),
    data,
    published: true,
    updated_at: new Date().toISOString(),
  });
  if (dbErr) {
    failed = true;
    console.log(`❌ ${folder}: ${dbErr.message}`);
  } else console.log(`☁️  ${folder} v${data.meta.version} 동기화 완료`);
}
process.exit(failed ? 1 : 0);
