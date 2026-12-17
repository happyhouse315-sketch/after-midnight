// Supabase Edge Function: game-action  (Deno)
// 배포: GitHub Actions(.github/workflows/functions.yml) 가 자동으로 합니다.
// SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 는 Supabase 가 함수에 자동으로 넣어줍니다.
//
// ⚡ 속도: 클라이언트가 region=eu-west-1(DB와 같은 리전)로 호출합니다.
//    함수↔DB 왕복이 같은 리전 안에서 끝나도록, 호출 1회당 DB 왕복을 2회(읽기 1 + 저장 1)로 줄였습니다.
import { createClient } from 'npm:@supabase/supabase-js@2';
import type { Episode } from '../_shared/episode.ts';
import { type GameDb, handleAction, type Timings } from './handler.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const CORS = {
  'Access-Control-Allow-Origin': '*',
  // x-region: 리전 고정 호출 시 supabase-js 가 붙이는 헤더 → 허용하지 않으면 브라우저 사전 요청(preflight)에서 막힘
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-region',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  // 사전 요청 결과를 브라우저가 캐시 → 매 행동마다 OPTIONS 왕복을 하지 않음 (브라우저별 상한 있음)
  'Access-Control-Max-Age': '86400',
  // 측정용 헤더를 브라우저 JS 에서 읽을 수 있게
  'Access-Control-Expose-Headers': 'server-timing, x-sb-edge-region',
  'Timing-Allow-Origin': '*',
};

// 에피소드 본문 캐시: 버전이 같으면 재사용 (수정 후 meta.version 을 올리면 즉시 갱신)
const EP_TTL = 10 * 60_000;
const epCache = new Map<string, { version: number; at: number; ep: Episode }>();

const db: GameDb = {
  async load(roomId) {
    const { data, error } = await admin.rpc('load_game', { p_room: roomId });
    if (error) throw error;
    if (!data) return null;
    return {
      room: { status: data.status, episodeId: data.episodeId, players: data.players ?? [] },
      episodeVersion: data.episodeVersion ?? null,
      state: data.state ?? null,
      rev: data.rev ?? 0,
    };
  },
  async getEpisode(id, version) {
    const hit = epCache.get(id);
    if (hit && hit.version === version && Date.now() - hit.at < EP_TTL) return hit.ep;
    const { data } = await admin.from('episodes').select('data, version').eq('id', id).eq('published', true).maybeSingle();
    if (!data) return null;
    epCache.set(id, { version: data.version, at: Date.now(), ep: data.data as Episode });
    return data.data as Episode;
  },
  async save(roomId, prevRev, state, views, finish) {
    const { data, error } = await admin.rpc('save_game', {
      p_room: roomId,
      p_prev_rev: prevRev,
      p_state: state,
      p_views: views,
      p_finish: finish,
    });
    if (error) throw error;
    return data === true;
  },
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const timings: Timings = {};
  const json = (body: unknown, status = 200) => {
    const st = Object.entries(timings).map(([k, v]) => `${k};dur=${v}`).join(', ');
    return new Response(JSON.stringify(body), {
      status,
      headers: { ...CORS, 'Content-Type': 'application/json', ...(st ? { 'Server-Timing': st } : {}) },
    });
  };
  if (req.method !== 'POST') return json({ ok: false, error: 'METHOD' }, 405);

  // 인증은 DB 조회와 동시에 진행 (handler 가 저장·판정 전에 반드시 기다림)
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  const auth = admin.auth.getUser(token).then(({ data }) => data?.user?.id ?? null, () => null);

  try {
    const body = await req.json().catch(() => null);
    const r = await handleAction(db, auth, body, Date.now(), timings);
    return json(r.body, r.status);
  } catch (e) {
    console.error(e);
    return json({ ok: false, error: 'SERVER_ERROR' }, 500);
  }
});
