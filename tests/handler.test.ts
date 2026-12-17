// Edge Function 로직을 메모리 DB 로 테스트 (권한·동시성·초기화)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Episode } from '../shared/episode.ts';
import type { GameState, PlayerView } from '../shared/engine/index.ts';
import { handleAction, type GameDb, type RoomInfo } from '../supabase/functions/game-action/handler.ts';

const ep: Episode = JSON.parse(readFileSync(new URL('../scenarios/ep00-tutorial/episode.json', import.meta.url), 'utf8'));
const ROOM = '7d1c2f0e-1111-4222-8333-944455556666';
const A = 'user-a', B = 'user-b', C = 'user-c';

function memDb(status = 'playing') {
  const room: RoomInfo = { status, episodeId: ep.meta.id, players: [{ userId: A, seat: 'p1', name: '한도윤' }, { userId: B, seat: 'p2', name: '서지헌' }] };
  let row: { state: GameState; rev: number } | null = null;
  const views = new Map<string, { view: PlayerView; rev: number }>();
  const calls = { load: 0, save: 0, episode: 0 };
  const tick = () => new Promise((r) => setTimeout(r, Math.random() * 5));
  const db: GameDb = {
    load: async (id) => {
      calls.load++;
      await tick();
      if (id !== ROOM) return null;
      return { room: structuredClone(room), episodeVersion: ep.meta.version, state: row ? structuredClone(row.state) : null, rev: row?.rev ?? 0 };
    },
    getEpisode: async (id, version) => { calls.episode++; return id === ep.meta.id && version === ep.meta.version ? ep : null; },
    // save_game RPC 와 같은 의미: rev 검사 + 상태 + 뷰 + 방 상태를 한 번에 (원자적)
    save: async (_id, prev, state, vs, finish) => {
      calls.save++;
      await tick();
      if (prev < 0) { if (row) return false; row = { state, rev: 0 }; }
      else { if (!row || row.rev !== prev) return false; row = { state, rev: prev + 1 }; }
      for (const v of vs) { const cur = views.get(v.userId); if (!cur || cur.rev <= row.rev) views.set(v.userId, { view: v.view, rev: row.rev }); }
      if (finish) room.status = 'finished';
      return true;
    },
  };
  return {
    db, calls,
    views: { get: (u: string) => views.get(u)?.view, get size() { return views.size; } },
    get row() { return row; },
    get status() { return room.status; },
  };
}

test('멤버가 아니면 거부, 대기실 상태면 거부, 잘못된 요청 거부', async () => {
  const m = memDb();
  assert.equal((await handleAction(m.db, C, { roomId: ROOM, action: { type: 'sync' } }, 0)).body.error, 'NOT_MEMBER');
  assert.equal((await handleAction(memDb('lobby').db, A, { roomId: ROOM, action: { type: 'sync' } }, 0)).body.error, 'NOT_PLAYING');
  assert.equal((await handleAction(m.db, A, { roomId: 'x', action: { type: 'sync' } }, 0)).status, 400);
  assert.equal((await handleAction(m.db, A, { roomId: ROOM, action: { type: 'move', to: { evil: 1 } } }, 0)).body.error, 'BAD_ACTION');
  assert.equal((await handleAction(m.db, A, { roomId: ROOM, action: { type: 'move', to: 'x'.repeat(500) } }, 0)).body.error, 'BAD_ACTION');
});

test('두 사람이 동시에 첫 sync → 상태는 하나만 생성, 두 뷰 모두 저장', async () => {
  const m = memDb();
  const [a, b] = await Promise.all([
    handleAction(m.db, A, { roomId: ROOM, action: { type: 'sync' } }, 1000),
    handleAction(m.db, B, { roomId: ROOM, action: { type: 'sync' } }, 1000),
  ]);
  assert.ok(a.body.ok && b.body.ok);
  assert.equal(a.body.view!.me.seat, 'p1');
  assert.equal(b.body.view!.me.seat, 'p2');
  assert.equal(m.views.size, 2);
});

test('동시에 행동해도 둘 다 반영된다 (낙관적 잠금 재시도)', async () => {
  const m = memDb();
  await handleAction(m.db, A, { roomId: ROOM, action: { type: 'sync' } }, 1000);
  const rs = await Promise.all([
    handleAction(m.db, A, { roomId: ROOM, action: { type: 'move', to: 'hallway' } }, 2000),
    handleAction(m.db, B, { roomId: ROOM, action: { type: 'interact', object: 'obj_desk', interaction: 'int_desk_search' } }, 2000),
  ]);
  assert.ok(rs.every((r) => r.body.ok), JSON.stringify(rs.map((r) => r.body.error)));
  assert.equal(m.row!.state.players.p1.location, 'hallway');
  assert.ok(m.row!.state.players.p2.evidence.includes('ev_key'));
  assert.equal(m.row!.state.actionCount, 2);
  // 상대 뷰도 갱신되어 위치가 보인다
  assert.equal(m.views.get(B)!.partner.location, 'hallway');
});

test('규칙 위반 행동은 오류 + 현재 뷰 반환, 상태 불변', async () => {
  const m = memDb();
  await handleAction(m.db, A, { roomId: ROOM, action: { type: 'sync' } }, 1000);
  const rev = m.row!.rev;
  const r = await handleAction(m.db, A, { roomId: ROOM, action: { type: 'move', to: 'archive' } }, 2000);
  assert.equal(r.body.error, 'CANNOT_MOVE');
  assert.ok(r.body.view);
  assert.equal(m.row!.rev, rev);
});

test('새 행동들의 입력 검사', async () => {
  const m = memDb();
  const bad = [
    { type: 'choose', index: -1 }, { type: 'choose', index: 1.5 }, { type: 'combine', evidence: ['a'] },
    { type: 'combine', evidence: ['a', 7] }, { type: 'sign', value: 'yes' }, { type: 'reportEdit', field: 'hack', value: 'x' },
    { type: 'present', npc: 'n', evidence: 'e', testimony: 3 },
  ];
  for (const action of bad) assert.equal((await handleAction(m.db, A, { roomId: ROOM, action }, 0)).body.error, 'BAD_ACTION', JSON.stringify(action));
  const ok = await handleAction(m.db, A, { roomId: ROOM, action: { type: 'talk', npc: 'npc_cleaner' } }, 0);
  assert.ok(ok.body.ok);
  assert.equal(ok.body.view!.dialogue?.name, '윤미숙');
});

test('엔딩 도달 시 방이 finished 로 바뀌고, 이후에는 결과 보기(sync)만 가능', async () => {
  const m = memDb();
  const act = async (u: string, action: unknown) => (await handleAction(m.db, u, { roomId: ROOM, action }, 5000)).body;
  await act(A, { type: 'openReport' });
  for (const [field, value] of [['culprit', 'npc_guard'], ['motive', 'm_money'], ['truth', 't_a']]) await act(A, { type: 'reportEdit', field, value });
  await act(A, { type: 'reportEvidence', evidence: ['ev_duty_log'] });
  await act(A, { type: 'sign', value: true });
  const end = await act(B, { type: 'sign', value: true });
  assert.equal(end.view!.result?.endingId, 'bad');
  assert.equal(m.status, 'finished');
  assert.ok((await act(A, { type: 'sync' })).ok);
  assert.equal((await act(A, { type: 'move', to: 'hallway' })).error, 'NOT_PLAYING');
});

test('⚡ 왕복 최소화: 평소 행동 1회 = 읽기 1회 + 저장 1회', async () => {
  const m = memDb();
  await handleAction(m.db, A, { roomId: ROOM, action: { type: 'sync' } }, 1000); // 최초 생성
  m.calls.load = 0; m.calls.save = 0;
  const r = await handleAction(m.db, A, { roomId: ROOM, action: { type: 'move', to: 'hallway' } }, 2000);
  assert.ok(r.body.ok);
  assert.deepEqual([m.calls.load, m.calls.save], [1, 1]);
  m.calls.load = 0; m.calls.save = 0;
  await handleAction(m.db, A, { roomId: ROOM, action: { type: 'sync' } }, 3000);
  assert.deepEqual([m.calls.load, m.calls.save], [1, 0], '변화 없는 sync 는 저장하지 않음');
});

test('⚡ 인증과 조회가 동시에 진행되고, 인증 실패 시 아무것도 저장하지 않음', async () => {
  const m = memDb();
  let authDone = false;
  const slowAuth = new Promise<string | null>((res) => setTimeout(() => { authDone = true; res(A); }, 30));
  const p = handleAction(m.db, slowAuth, { roomId: ROOM, action: { type: 'sync' } }, 1000);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(m.calls.load, 1, '인증을 기다리기 전에 조회가 시작됨');
  assert.equal(authDone, false);
  assert.ok((await p).body.ok);

  const m2 = memDb();
  const r = await handleAction(m2.db, Promise.resolve(null), { roomId: ROOM, action: { type: 'move', to: 'hallway' } }, 1000);
  assert.equal(r.status, 401);
  assert.equal(m2.calls.save, 0);
  assert.equal(m2.row, null);
});

test('동시 행동 10개가 몰려도 전부 반영되고 rev 순서가 지켜짐', async () => {
  const m = memDb();
  await handleAction(m.db, A, { roomId: ROOM, action: { type: 'sync' } }, 1000);
  const acts = Array.from({ length: 10 }, (_, i) => handleAction(m.db, i % 2 ? A : B, { roomId: ROOM, action: { type: 'sync' } }, 2000 + i));
  const moves = [
    handleAction(m.db, A, { roomId: ROOM, action: { type: 'move', to: 'hallway' } }, 3000),
    handleAction(m.db, B, { roomId: ROOM, action: { type: 'interact', object: 'obj_desk', interaction: 'int_desk_search' } }, 3000),
  ];
  const rs = await Promise.all([...acts, ...moves]);
  assert.ok(rs.every((r) => r.body.ok || r.body.error === 'CONFLICT'));
  assert.ok(moves.length && (await Promise.all(moves)).every((r) => r.body.ok));
  assert.equal(m.row!.state.players.p1.location, 'hallway');
  assert.ok(m.row!.state.players.p2.evidence.includes('ev_key'));
  assert.equal(m.views.get(B)!.partner.location, 'hallway', '상대 뷰가 최신 상태');
});
