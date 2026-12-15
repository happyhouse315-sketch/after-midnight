#!/usr/bin/env node
// shared/ (엔진·규격) 를 supabase/functions/_shared/ 로 복사 → Edge Function 이 같은 엔진을 사용
import { cpSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dest = join(root, 'supabase', 'functions', '_shared');
rmSync(dest, { recursive: true, force: true });
cpSync(join(root, 'shared'), dest, { recursive: true });
console.log('⚙️  shared → supabase/functions/_shared 복사 완료');
