// 실행: npm test   (Node 22.18+ 의 TypeScript 직접 실행 사용)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Episode } from '../shared/episode.ts';
import { applyAction, buildView, createInitialState } from '../shared/engine/index.ts';
import type { GameAction, GameState } from '../shared/engine/index.ts';

const ep: Episode = JSON.parse(readFileSync(new URL('../scenarios/ep00-tutorial/episode.json', import.meta.url), 'utf8'));
const T0 = 1_000_000;
const players = { p1: { userId: 'u1', name: '한도윤' }, p2: { userId: 'u2', name: '서지헌' } };

function play(s: GameState, ...steps: [seat: 'p1' | 'p2', a: GameAction][]) {
  for (const [seat, a] of steps) {
    const r = applyAction(ep, s, seat, a, T0 + 1000);
    assert.equal(r.error, undefined, `${seat} ${JSON.stringify(a)} → ${r.error}`);
    s = r.state;
  }
  return s;
}

test('초기 상태: 시작 장소, 공동 증거, 좌석별 브리핑 분리', () => {
  const s = createInitialState(ep, players, T0);
  assert.equal(s.players.p1.location, 'office');
  assert.deepEqual(s.sharedEvidence, ['ev_duty_log']);
  const v1 = buildView(ep, s, 'p1', T0);
  const v2 = buildView(ep, s, 'p2', T0);
  assert.ok(v1.log.some((l) => l.text.includes('경비원 박씨')));
  assert.ok(!v1.log.some((l) => l.text.includes('퇴근 카드')), 'p1 은 p2 의 개인 브리핑을 볼 수 없다');
  assert.ok(v2.log.some((l) => l.text.includes('퇴근 카드')));
});

test('잠긴 장소는 이동 불가, 열쇠를 찾으면 해금', () => {
  let s = createInitialState(ep, players, T0);
  s = play(s, ['p1', { type: 'move', to: 'hallway' }]);
  assert.equal(applyAction(ep, s, 'p1', { type: 'move', to: 'archive' }, T0).error, 'CANNOT_MOVE');
  assert.equal(applyAction(ep, s, 'p1', { type: 'move', to: 'nowhere' }, T0).error, 'CANNOT_MOVE');
  s = play(s, ['p2', { type: 'interact', object: 'obj_desk', interaction: 'int_desk_search' }]);
  assert.ok(s.players.p2.evidence.includes('ev_key'), '열쇠는 찾은 사람 수첩에');
  assert.ok(!s.players.p1.evidence.includes('ev_key'));
  s = play(s, ['p1', { type: 'move', to: 'archive' }]);
  assert.equal(s.players.p1.location, 'archive');
});

test('다른 장소의 오브젝트는 조사 불가 / 1회성 조사 재실행 시 효과 없음', () => {
  let s = createInitialState(ep, players, T0);
  assert.equal(applyAction(ep, s, 'p1', { type: 'interact', object: 'obj_shelf', interaction: 'int_shelf' }, T0).error, 'NOT_HERE');
  s = play(s, ['p1', { type: 'interact', object: 'obj_desk', interaction: 'int_desk_search' }]);
  const before = s.players.p1.evidence.length;
  s = play(s, ['p1', { type: 'interact', object: 'obj_desk', interaction: 'int_desk_search' }]);
  assert.equal(s.players.p1.evidence.length, before);
});

test('개별 탐색: 좌석별로 다른 텍스트, 상대에게는 "조사했다" 알림만', () => {
  let s = createInitialState(ep, players, T0);
  s = play(s, ['p1', { type: 'move', to: 'hallway' }], ['p1', { type: 'interact', object: 'obj_footprints', interaction: 'int_footprints' }]);
  const v1 = buildView(ep, s, 'p1', T0);
  const v2 = buildView(ep, s, 'p2', T0);
  assert.ok(v1.log.some((l) => l.text.includes('표백제 냄새')));
  assert.ok(!v2.log.some((l) => l.text.includes('표백제 냄새')), 'p2 는 p1 의 조사 결과를 모른다');
  assert.ok(v2.log.some((l) => l.text.includes('발자국을(를) 조사했다') || l.text.includes('젖은 발자국을(를) 조사했다')));
  assert.equal(v2.notebook.length, 0, 'p2 수첩에는 아무것도 없다');
});

test('공동 탐색: 함께 있어야 가능 → 공동 보드 지급 → 정전 이벤트', () => {
  let s = createInitialState(ep, players, T0);
  s = play(
    s,
    ['p1', { type: 'interact', object: 'obj_desk', interaction: 'int_desk_search' }],
    ['p1', { type: 'move', to: 'hallway' }],
    ['p1', { type: 'move', to: 'archive' }],
    ['p1', { type: 'interact', object: 'obj_shelf', interaction: 'int_shelf' }],
  );
  assert.ok(!s.sharedEvidence.includes('ev_mop'), '혼자서는 실패');
  assert.ok(s.log.at(-1)!.text.includes('혼자서는'));
  s = play(s, ['p2', { type: 'move', to: 'hallway' }], ['p2', { type: 'move', to: 'archive' }], ['p2', { type: 'interact', object: 'obj_shelf', interaction: 'int_shelf' }]);
  assert.ok(s.sharedEvidence.includes('ev_mop'));
  assert.ok(s.firedEvents.includes('evt_blackout'));
  assert.equal(s.flags.power, false);
  const v = buildView(ep, s, 'p1', T0 + 2000);
  assert.ok(v.env.some((e) => e.fx === 'blackout'), '정전 연출 진행 중');
  assert.equal(buildView(ep, s, 'p1', T0 + 60_000).env.length, 0, '시간이 지나면 정전 연출 종료');
  assert.equal(s.firedEvents.filter((x) => x === 'evt_blackout').length, 1, '이벤트는 한 번만');
  assert.equal(s.players.p1.location, 'hallway', '정전 때 행동하지 않은 쪽은 복도로');
  assert.equal(s.danger?.victim, 'p2');
});

test('증거 공유: 개인 수첩 → 공동 보드, 남의 증거는 공유 불가', () => {
  let s = createInitialState(ep, players, T0);
  s = play(s, ['p1', { type: 'interact', object: 'obj_desk', interaction: 'int_desk_search' }]);
  assert.equal(applyAction(ep, s, 'p2', { type: 'share', evidence: 'ev_key' }, T0).error, 'NO_EVIDENCE');
  assert.equal(buildView(ep, s, 'p2', T0).board.some((e) => e.id === 'ev_key'), false);
  s = play(s, ['p1', { type: 'share', evidence: 'ev_key' }]);
  assert.ok(buildView(ep, s, 'p2', T0).board.some((e) => e.id === 'ev_key'));
  assert.equal(s.players.p1.evidence.includes('ev_key'), false);
  assert.equal(applyAction(ep, s, 'p1', { type: 'share', evidence: 'ev_key' }, T0).error, 'ALREADY_SHARED');
});

test('🔒 뷰에 정답·미발견 증거·규칙이 들어가지 않는다', () => {
  let s = createInitialState(ep, players, T0);
  s = play(s, ['p1', { type: 'move', to: 'hallway' }]);
  for (const seat of ['p1', 'p2'] as const) {
    const json = JSON.stringify(buildView(ep, s, seat, T0));
    for (const secret of ['m_family', 't_b', 'ev_bleach_trail', 'ev_mop', 'solution', 'effects', 'contradictedBy', '제 아버지 사건']) {
      assert.ok(!json.includes(secret), `${seat} 뷰에 "${secret}" 노출`);
    }
  }
});

test('입력 오류 방어: 이상한 행동은 상태를 바꾸지 않는다', () => {
  const s = createInitialState(ep, players, T0);
  const r = applyAction(ep, s, 'p1', { type: 'hack' } as unknown as GameAction, T0);
  assert.equal(r.error, 'BAD_ACTION');
  assert.equal(r.state, s);
});
