// 3·4단계 엔진 테스트: 심문·증거 제시·조합·구조·보고서·엔딩
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Episode, Seat } from '../shared/episode.ts';
import { applyAction, buildView, createInitialState } from '../shared/engine/index.ts';
import type { GameAction, GameState } from '../shared/engine/index.ts';

const ep: Episode = JSON.parse(readFileSync(new URL('../scenarios/ep00-tutorial/episode.json', import.meta.url), 'utf8'));
const players = { p1: { userId: 'u1', name: '한도윤' }, p2: { userId: 'u2', name: '서지헌' } };
let clock = 1_000_000;

function step(s: GameState, seat: Seat, a: GameAction, expectError?: string) {
  clock += 1000;
  const r = applyAction(ep, s, seat, a, clock);
  assert.equal(r.error, expectError, `${seat} ${JSON.stringify(a)} → ${r.error}`);
  return r.state;
}
const v = (s: GameState, seat: Seat) => buildView(ep, s, seat, clock);
const lastText = (s: GameState, seat: Seat) => v(s, seat).log.at(-1)!.text;

/** 선반까지: p1 이 열쇠 → 둘 다 기록보관실 → p2 가 선반(→ p2 위험, p1 복도로) */
function toShelf() {
  let s = createInitialState(ep, players, clock);
  s = step(s, 'p1', { type: 'interact', object: 'obj_desk', interaction: 'int_desk_search' });
  for (const seat of ['p1', 'p2'] as Seat[]) {
    s = step(s, seat, { type: 'move', to: 'hallway' });
    s = step(s, seat, { type: 'interact', object: 'obj_footprints', interaction: 'int_footprints' });
    s = step(s, seat, { type: 'move', to: 'archive' });
  }
  return step(s, 'p2', { type: 'interact', object: 'obj_shelf', interaction: 'int_shelf' });
}

test('심문: 대화 선택지 → 진술 해금(두 사람 모두 보드에서 봄) → 대화 종료', () => {
  let s = createInitialState(ep, players, clock);
  s = step(s, 'p1', { type: 'talk', npc: 'npc_guard' }, 'NPC_NOT_HERE'); // 복도에 있음
  s = step(s, 'p1', { type: 'move', to: 'hallway' });
  s = step(s, 'p1', { type: 'talk', npc: 'npc_guard' });
  assert.equal(v(s, 'p1').dialogue?.choices.length, 4);
  assert.equal(v(s, 'p2').dialogue, null);
  assert.ok(v(s, 'p2').log.some((l) => l.text.includes('심문하기 시작했다')));
  s = step(s, 'p1', { type: 'choose', index: 0 });
  assert.ok(lastText(s, 'p1').includes('23시 40분'));
  assert.deepEqual(v(s, 'p2').testimonies.map((t) => t.id), ['t_guard_alibi'], '진술은 공동 정보');
  s = step(s, 'p1', { type: 'choose', index: 0 }); // 다른 걸 묻는다
  assert.equal(v(s, 'p1').dialogue?.choices.length, 4);
  s = step(s, 'p1', { type: 'choose', index: 3 }); // 아닙니다
  assert.equal(v(s, 'p1').dialogue, null);
  step(s, 'p1', { type: 'choose', index: 0 }, 'NOT_TALKING');
});

test('조건부 선택지: 경비원이 걸레를 알아봐야 청소부에게 걸레를 추궁할 수 있다', () => {
  let s = toShelf();
  s = step(s, 'p1', { type: 'move', to: 'archive' });
  s = step(s, 'p1', { type: 'rescue' });
  s = step(s, 'p1', { type: 'move', to: 'hallway' });
  s = step(s, 'p1', { type: 'move', to: 'office' });
  s = step(s, 'p1', { type: 'talk', npc: 'npc_cleaner' });
  assert.equal(v(s, 'p1').dialogue?.choices.length, 3);
  s = step(s, 'p1', { type: 'leaveTalk' });
  s = step(s, 'p1', { type: 'move', to: 'hallway' });
  s = step(s, 'p1', { type: 'present', npc: 'npc_guard', evidence: 'ev_mop' });
  assert.ok(lastText(s, 'p1').includes('빨간 테이프'));
  s = step(s, 'p1', { type: 'move', to: 'office' });
  s = step(s, 'p1', { type: 'talk', npc: 'npc_cleaner' });
  assert.equal(v(s, 'p1').dialogue?.choices.length, 4, '새 선택지가 열림');
});

test('구조 이벤트: 정전 → 둘이 떨어짐 → 피해자는 못 움직임 → 동료가 구하면 성공·전기 복구', () => {
  let s = toShelf();
  assert.equal(s.players.p1.location, 'hallway', '행동하지 않은 쪽은 복도로 밀려남');
  const vic = v(s, 'p2').danger!;
  const res = v(s, 'p1').danger!;
  assert.equal(vic.role, 'victim');
  assert.equal(res.role, 'rescuer');
  assert.equal(res.canRescue, false);
  s = step(s, 'p2', { type: 'move', to: 'hallway' }, 'IN_DANGER');
  s = step(s, 'p1', { type: 'rescue' }, 'NOT_HERE');
  s = step(s, 'p1', { type: 'move', to: 'archive' });
  assert.equal(v(s, 'p1').danger!.canRescue, true);
  s = step(s, 'p1', { type: 'rescue' });
  assert.equal(s.danger, null);
  assert.equal(s.flags['danger:dng_stairs'], 'rescued');
  assert.equal(s.flags.power, true, '분기 이벤트: 전기 복구');
  assert.ok(!s.flags.partner_injured);
});

test('구조 실패: 시간 초과 시 sync 만으로도 판정, 시간 벌기(+15초)는 1회', () => {
  let s = toShelf();
  const deadline = s.danger!.deadline;
  s = step(s, 'p2', { type: 'stall', index: 0 });
  assert.equal(s.danger!.deadline, deadline + 15_000);
  step(s, 'p2', { type: 'stall', index: 0 }, 'BAD_ACTION');
  step(s, 'p1', { type: 'stall', index: 0 }, 'BAD_ACTION');
  clock = s.danger!.deadline + 1;
  s = step(s, 'p1', { type: 'sync' });
  assert.equal(s.danger, null);
  assert.equal(s.flags.partner_injured, true);
  assert.equal(s.flags['danger:dng_stairs'], 'failed');
  assert.equal(s.flags.power, true);
});

test('증거 조합: 개인 수첩끼리는 안 되고, 보드에 올려야 성립. 결과는 공동 보드로', () => {
  let s = toShelf();
  s = step(s, 'p1', { type: 'combine', evidence: ['ev_footprint', 'ev_mop'] });
  assert.ok(lastText(s, 'p1').includes('공동 보드에 올려서'));
  assert.ok(!s.sharedEvidence.includes('ev_bleach_trail'));
  s = step(s, 'p1', { type: 'combine', evidence: ['ev_key', 'ev_mop'] });
  assert.ok(lastText(s, 'p1').includes('연결고리를 찾지 못했다'));
  s = step(s, 'p1', { type: 'share', evidence: 'ev_footprint' });
  assert.ok(!s.players.p2.evidence.includes('ev_footprint'), '공유하면 양쪽 수첩에서 보드로 이동');
  s = step(s, 'p2', { type: 'combine', evidence: ['ev_mop', 'ev_footprint'] });
  assert.ok(s.sharedEvidence.includes('ev_bleach_trail'));
  step(s, 'p1', { type: 'combine', evidence: ['ev_hacked', 'ev_mop'] }, 'NO_EVIDENCE');
});

test('증거 제시: 틀린 증거 → 반박, 맞는 증거 → 모순 성립·자백 (두 사람 모두 봄)', () => {
  let s = toShelf();
  s = step(s, 'p1', { type: 'move', to: 'archive' });
  s = step(s, 'p1', { type: 'rescue' });
  s = step(s, 'p1', { type: 'share', evidence: 'ev_footprint' });
  s = step(s, 'p1', { type: 'combine', evidence: ['ev_footprint', 'ev_mop'] });
  s = step(s, 'p1', { type: 'move', to: 'hallway' });
  s = step(s, 'p1', { type: 'move', to: 'office' });
  step(s, 'p1', { type: 'present', npc: 'npc_cleaner', evidence: 'ev_mop', testimony: 't_cleaner_never' }, 'BAD_ACTION'); // 아직 진술 안 들음
  s = step(s, 'p1', { type: 'talk', npc: 'npc_cleaner' });
  s = step(s, 'p1', { type: 'choose', index: 0 });
  s = step(s, 'p1', { type: 'present', npc: 'npc_cleaner', evidence: 'ev_mop', testimony: 't_cleaner_never' });
  assert.ok(lastText(s, 'p1').includes('어쨌다는'));
  assert.equal(s.counters.wrong_present, 1);
  s = step(s, 'p1', { type: 'present', npc: 'npc_cleaner', evidence: 'ev_bleach_trail', testimony: 't_cleaner_never' });
  assert.ok(s.contradicted.includes('t_cleaner_never'));
  assert.equal(s.flags.confession, true);
  assert.ok(v(s, 'p2').log.some((l) => l.text.includes('제 아버지 사건')), '자백은 파트너도 봄');
  assert.equal(v(s, 'p2').testimonies.find((t) => t.id === 't_cleaner_never')?.contradicted, true);
});

function solved() {
  let s = toShelf();
  s = step(s, 'p1', { type: 'move', to: 'archive' });
  s = step(s, 'p1', { type: 'rescue' });
  s = step(s, 'p1', { type: 'share', evidence: 'ev_footprint' });
  s = step(s, 'p1', { type: 'combine', evidence: ['ev_footprint', 'ev_mop'] });
  s = step(s, 'p1', { type: 'move', to: 'hallway' });
  s = step(s, 'p1', { type: 'move', to: 'office' });
  s = step(s, 'p1', { type: 'talk', npc: 'npc_cleaner' });
  s = step(s, 'p1', { type: 'choose', index: 0 });
  return step(s, 'p1', { type: 'present', npc: 'npc_cleaner', evidence: 'ev_bleach_trail', testimony: 't_cleaner_never' });
}

test('🔒 보고서 양식·정답은 보고서 단계 전까지 뷰에 없음', () => {
  const s = solved();
  const view = v(s, 'p1');
  assert.equal(view.report, null);
  assert.equal(view.result, null);
  const json = JSON.stringify(view);
  for (const secret of ['m_family', 't_b', '가족과 관련된', 'solution']) assert.ok(!json.includes(secret), secret);
});

test('공동 보고서: 수정하면 서명 초기화, 두 사람 서명 시 제출 → 진엔딩 100점', () => {
  let s = solved();
  s = step(s, 'p2', { type: 'openReport' });
  assert.equal(s.phase, 'report');
  step(s, 'p1', { type: 'move', to: 'hallway' }, 'NOT_INVESTIGATION');
  assert.equal(v(s, 'p1').report?.culprit.options.length, 2);
  step(s, 'p1', { type: 'sign', value: true }, 'BAD_REPORT'); // 빈 보고서
  step(s, 'p1', { type: 'reportEdit', field: 'culprit', value: 'npc_ghost' }, 'BAD_REPORT');
  step(s, 'p1', { type: 'reportEvidence', evidence: ['ev_footprint_not_on_board'] }, 'BAD_REPORT');
  s = step(s, 'p1', { type: 'reportEdit', field: 'culprit', value: 'npc_guard' });
  s = step(s, 'p2', { type: 'reportEdit', field: 'motive', value: 'm_family' });
  s = step(s, 'p2', { type: 'reportEdit', field: 'truth', value: 't_b' });
  s = step(s, 'p1', { type: 'reportEvidence', evidence: ['ev_bleach_trail'] });
  s = step(s, 'p1', { type: 'sign', value: true });
  assert.deepEqual(s.report.signed, ['p1']);
  s = step(s, 'p2', { type: 'reportEdit', field: 'culprit', value: 'npc_cleaner' }); // 파트너가 범인 정정
  assert.deepEqual(s.report.signed, [], '내용이 바뀌면 서명 무효');
  s = step(s, 'p1', { type: 'sign', value: true });
  s = step(s, 'p2', { type: 'sign', value: true });
  assert.equal(s.phase, 'ending');
  assert.equal(s.result?.score, 100);
  assert.equal(s.result?.endingId, 'true');
  const r = v(s, 'p2').result!;
  assert.equal(r.reveal.culprit, '윤미숙');
  assert.ok(v(s, 'p1').log.some((l) => l.text.includes('25년 전 미제사건')));
  step(s, 'p1', { type: 'move', to: 'hallway' }, 'NOT_INVESTIGATION');
});

test('엔딩 분기: 범인만 맞히면 "절반의 진실", 다 틀리면 "반려된 보고서", 부상 시 "상처 입은 밤"', () => {
  const finish = (s: GameState, culprit: string, motive: string, truth: string) => {
    s = step(s, 'p1', { type: 'openReport' });
    s = step(s, 'p1', { type: 'reportEdit', field: 'culprit', value: culprit });
    s = step(s, 'p1', { type: 'reportEdit', field: 'motive', value: motive });
    s = step(s, 'p1', { type: 'reportEdit', field: 'truth', value: truth });
    s = step(s, 'p1', { type: 'reportEvidence', evidence: ['ev_duty_log'] });
    s = step(s, 'p1', { type: 'sign', value: true });
    return step(s, 'p2', { type: 'sign', value: true });
  };
  assert.equal(finish(solved(), 'npc_cleaner', 'm_money', 't_a').result?.endingId, 'partial');
  const bad = finish(solved(), 'npc_guard', 'm_money', 't_a').result!;
  assert.equal(bad.endingId, 'bad');
  assert.equal(bad.score, 0);

  let s = toShelf();
  clock = s.danger!.deadline + 1;
  s = step(s, 'p1', { type: 'sync' }); // 구조 실패
  s = step(s, 'p1', { type: 'share', evidence: 'ev_footprint' });
  s = step(s, 'p1', { type: 'combine', evidence: ['ev_footprint', 'ev_mop'] });
  s = step(s, 'p1', { type: 'openReport' });
  for (const [field, value] of [['culprit', 'npc_cleaner'], ['motive', 'm_family'], ['truth', 't_b']] as const) s = step(s, 'p1', { type: 'reportEdit', field, value });
  s = step(s, 'p1', { type: 'reportEvidence', evidence: ['ev_bleach_trail'] });
  s = step(s, 'p1', { type: 'sign', value: true });
  s = step(s, 'p2', { type: 'sign', value: true });
  assert.equal(s.result?.endingId, 'bittersweet');
});

test('재접속 호환: 2단계 세이브(새 필드 없음)도 그대로 이어서 진행', () => {
  const s = createInitialState(ep, players, clock) as unknown as Record<string, unknown>;
  for (const k of ['usedCombinations', 'danger', 'report', 'result']) delete s[k];
  const old = s as unknown as GameState;
  delete (old.players.p1 as { dialogue?: unknown }).dialogue;
  const r = applyAction(ep, old, 'p1', { type: 'move', to: 'hallway' }, clock);
  assert.equal(r.error, undefined);
  assert.ok(buildView(ep, r.state, 'p2', clock).testimonies);
  assert.ok(buildView(ep, old, 'p1', clock), '옛 세이브로도 뷰 생성');
});
