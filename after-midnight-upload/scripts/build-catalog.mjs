#!/usr/bin/env node
// 공개 메타만 모아 src/generated/episode-catalog.json 생성 (로컬 모드용 목록)
// ⚠️ 장소·증거·정답 등 사건 내용은 절대 포함하지 않습니다.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEpisodes, checkEpisode, publicMeta } from './lib/episodes.mjs';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'generated', 'episode-catalog.json');
const catalog = loadEpisodes()
  .filter((e) => e.data && checkEpisode(e.folder, e.data).errors.length === 0)
  .map((e) => publicMeta(e.data));
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(catalog, null, 2));
console.log(`📚 에피소드 카탈로그 ${catalog.length}개 생성 → src/generated/episode-catalog.json`);
