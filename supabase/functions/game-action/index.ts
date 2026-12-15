// Supabase Edge Function: game-action  (Deno)
// 배포: GitHub Actions(.github/workflows/functions.yml) 가 자동으로 합니다.
// SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 는 Supabase 가 함수에 자동으로 넣어줍니다.
import { createClient } from 'npm:@supabase/supabase-js@2';
import type { Episode } from '../_shared/episode.ts';
import { type GameDb, handleAction } from './handler.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

// 에피소드는 자주 바뀌지 않으므로 함수 인스턴스 안에서 1분 캐시
const epCache = new Map<string, { at: number; ep: Episode }>();

const db: GameDb = {
  async getRoom(roomId) {
    const { data: room } = await admin.from('rooms').select('status, episode_id').eq('id', roomId).maybeSingle();
    if (!room) return null;
    const { data: players } = await admin.from('room_players').select('user_id, seat, name').eq('room_id', roomId);
    return {
      status: room.status,
      episodeId: room.episode_id,
      players: (players ?? []).map((p) => ({ userId: p.user_id, seat: p.seat, name: p.name })),
    };
  },
  async getEpisode(id) {
    const hit = epCache.get(id);
    if (hit && Date.now() - hit.at < 60_000) return hit.ep;
    const { data } = await admin.from('episodes').select('data').eq('id', id).eq('published', true).maybeSingle();
    if (!data) return null;
    epCache.set(id, { at: Date.now(), ep: data.data as Episode });
    return data.data as Episode;
  },
  async getState(roomId) {
    const { data } = await admin.from('game_states').select('state, rev').eq('room_id', roomId).maybeSingle();
    return data ? { state: data.state, rev: data.rev } : null;
  },
  async insertState(roomId, state) {
    const { error } = await admin.from('game_states').insert({ room_id: roomId, state, rev: 0 });
    return !error;
  },
  async updateState(roomId, state, prevRev) {
    const { data } = await admin
      .from('game_states')
      .update({ state, rev: prevRev + 1, updated_at: new Date().toISOString() })
      .eq('room_id', roomId)
      .eq('rev', prevRev)
      .select('rev');
    return (data?.length ?? 0) > 0;
  },
  async saveViews(roomId, views, rev) {
    const now = new Date().toISOString();
    await admin
      .from('player_views')
      .upsert(views.map((v) => ({ room_id: roomId, user_id: v.userId, view: v.view, rev, updated_at: now })));
    await admin.from('rooms').update({ updated_at: now }).eq('id', roomId);
  },
  async finishRoom(roomId) {
    await admin.from('rooms').update({ status: 'finished', updated_at: new Date().toISOString() }).eq('id', roomId);
  },
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

  if (req.method !== 'POST') return json({ ok: false, error: 'METHOD' }, 405);
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  const { data: auth } = await admin.auth.getUser(token ?? '');
  if (!auth?.user) return json({ ok: false, error: 'NOT_AUTHENTICATED' }, 401);

  try {
    const body = await req.json().catch(() => null);
    const r = await handleAction(db, auth.user.id, body, Date.now());
    return json(r.body, r.status);
  } catch (e) {
    console.error(e);
    return json({ ok: false, error: 'SERVER_ERROR' }, 500);
  }
});
