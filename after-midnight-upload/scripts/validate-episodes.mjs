#!/usr/bin/env node
// 사용법: npm run validate
// scenarios/ 아래의 모든 에피소드를 스키마 + 참조 무결성 검사합니다. 오류가 있으면 종료 코드 1.
import { loadEpisodes, checkEpisode } from './lib/episodes.mjs';

let failed = false;
const eps = loadEpisodes();
if (eps.length === 0) console.log('⚠️  scenarios/ 에 에피소드가 없습니다.');

for (const { folder, data, error } of eps) {
  if (error) {
    failed = true;
    console.log(`❌ ${folder}: ${error}`);
    continue;
  }
  const { errors, warnings } = checkEpisode(folder, data);
  if (errors.length) failed = true;
  console.log(`${errors.length ? '❌' : '✅'} ${folder} — ${data.meta?.title ?? ''}`);
  errors.forEach((e) => console.log(`   오류: ${e}`));
  warnings.forEach((w) => console.log(`   경고: ${w}`));
}
process.exit(failed ? 1 : 0);
