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
  const views = new Map<string, PlayerView>();
  const tick = () => new Promise((r) => setTimeout(r, Math.random() * 5));
  const db: GameDb = {
    getRoom: async (id) => (id === ROOM ? room : null),
    getEpisode: async (id) => (id === ep.meta.id ? ep : null),
    getState: async () => { await tick(); return row && structuredClone(row); },
    insertState: async (_id, state) => { await tick(); if (row) return false; row = { state, rev: 0 }; return true; },
    updateState: async (_id, state, prev) => { await tick(); if (!row || row.rev !== prev) return false; row = { state, rev: prev + 1 }; return true; },
    saveViews: async (_id, vs) => { for (const v of vs) views.set(v.userId, v.view); },
    finishRoom: async () => { room.status = 'finished'; },
  };
  return { db, views, get row() { return row; } };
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
  assert.equal((await m.db.getRoom(ROOM))!.status, 'finished');
  assert.ok((await act(A, { type: 'sync' })).ok);
  assert.equal((await act(A, { type: 'move', to: 'hallway' })).error, 'NOT_PLAYING');
});
