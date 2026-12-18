// 편의성 개선 테스트 (공개 튜토리얼 기준): 대화 반복 방지 · 보드 자동 정리 · 조사 기록
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Episode, Seat } from '../shared/episode.ts';
import { applyAction, buildView, createInitialState } from '../shared/engine/index.ts';
import type { GameAction, GameState } from '../shared/engine/index.ts';
import { evidenceNeeded } from '../shared/engine/qol.ts';

const base: Episode = JSON.parse(readFileSync(new URL('../scenarios/ep00-tutorial/episode.json', import.meta.url), 'utf8'));
const players = { p1: { userId: 'u1', name: '한도윤' }, p2: { userId: 'u2', name: '서지헌' } };

class Run {
  s: GameState;
  t = 1_000_000;
  ep: Episode;
  constructor(ep: Episode = base) {
    this.ep = ep;
    this.s = createInitialState(ep, players, this.t);
  }
  do(seat: Seat, a: GameAction, expect?: string) {
    this.t += 1000;
    const r = applyAction(this.ep, this.s, seat, a, this.t);
    assert.equal(r.error, expect, `${seat} ${JSON.stringify(a)} → ${r.error}`);
    this.s = r.state;
    return this;
  }
  view(seat: Seat) {
    return buildView(this.ep, this.s, seat, this.t);
  }
  pick(seat: Seat, label: string) {
    const c = this.view(seat).dialogue?.choices.find((x) => x.label.includes(label));
    assert.ok(c, `선택지 "${label}" 없음`);
    return this.do(seat, { type: 'choose', index: c.index });
  }
  count(seat: Seat, text: string) {
    return this.view(seat).log.filter((l) => l.text.includes(text)).length;
  }
}
const GREETING = '이 시간에 무슨 일이십니까';
const ANSWER = '23시 40분에 순찰만';

/* ───────── 1. NPC 대화 ───────── */

test('첫인사는 처음 대화할 때만, 다시 말을 걸면 질문 목록이 바로 나온다', () => {
  const r = new Run().do('p1', { type: 'move', to: 'hallway' });
  r.do('p1', { type: 'talk', npc: 'npc_guard' });
  assert.equal(r.count('p1', GREETING), 1);
  r.do('p1', { type: 'leaveTalk' }).do('p1', { type: 'talk', npc: 'npc_guard' });
  assert.equal(r.count('p1', GREETING), 1, '두 번째 대화에서는 첫인사 생략');
  assert.ok(r.view('p1').dialogue?.choices.length, '질문 목록 바로 표시');
});

test('질문을 고르면 답변만 나오고, 곧바로 질문 목록으로 돌아온다 (첫인사 반복 없음)', () => {
  const r = new Run().do('p1', { type: 'move', to: 'hallway' }).do('p1', { type: 'talk', npc: 'npc_guard' });
  r.pick('p1', '지하에 언제');
  assert.equal(r.count('p1', ANSWER), 1);
  const v = r.view('p1');
  assert.ok(v.dialogue?.choices.some((c) => c.label.includes('이상한 점')), '질문 목록으로 복귀');
  assert.ok(!v.dialogue?.choices.some((c) => c.label.includes('다른 걸 묻는다')), '"다른 것을 묻는다" 단계 생략');
  r.pick('p1', '이상한 점');
  assert.equal(r.count('p1', GREETING), 1, '다른 질문에도 첫인사 반복 없음');
});

test('이미 한 질문은 확인 표시, 다시 고르면 답변을 다시 열람', () => {
  const r = new Run().do('p1', { type: 'move', to: 'hallway' }).do('p1', { type: 'talk', npc: 'npc_guard' });
  assert.equal(r.view('p1').dialogue?.choices.find((c) => c.label.includes('지하에 언제'))?.asked, false);
  r.pick('p1', '지하에 언제');
  assert.equal(r.view('p1').dialogue?.choices.find((c) => c.label.includes('지하에 언제'))?.asked, true);
  r.pick('p1', '지하에 언제');
  assert.equal(r.count('p1', ANSWER), 2, '다시 열람 가능');
  const exit = r.view('p1').dialogue?.choices.find((c) => c.label === '아닙니다.');
  assert.equal(exit?.exit, true, '대화 종료 선택지는 종료 표시');
  assert.equal(exit?.asked, false, '이동용 선택지는 확인 표시 대상 아님');
});

test('새로 해금된 질문에 NEW 표시, 한 번 본 뒤에는 사라짐', () => {
  const r = new Run();
  // 청소부와 먼저 대화 (걸레 질문은 아직 잠김)
  r.do('p1', { type: 'talk', npc: 'npc_cleaner' });
  assert.ok(!r.view('p1').dialogue?.choices.some((c) => c.isNew), '첫 대화에는 NEW 없음');
  r.do('p1', { type: 'leaveTalk' });
  // 걸레를 손에 넣고 경비원에게 보여줘서 조건 충족
  r.do('p1', { type: 'interact', object: 'obj_desk', interaction: 'int_desk_search' });
  for (const seat of ['p1', 'p2'] as Seat[]) r.do(seat, { type: 'move', to: 'hallway' }).do(seat, { type: 'move', to: 'archive' });
  r.do('p2', { type: 'interact', object: 'obj_shelf', interaction: 'int_shelf' });
  r.do('p2', { type: 'stall', index: 0 });
  r.do('p1', { type: 'present', npc: 'npc_guard', evidence: 'ev_mop' });
  r.do('p1', { type: 'move', to: 'office' }).do('p1', { type: 'talk', npc: 'npc_cleaner' });
  const mop = r.view('p1').dialogue?.choices.find((c) => c.label.includes('걸레'));
  assert.equal(mop?.isNew, true, '새 질문 NEW');
  assert.ok(!r.view('p1').dialogue?.choices.find((c) => c.label.includes('지하에 내려가'))?.isNew, '기존 질문은 NEW 아님');
  r.do('p1', { type: 'leaveTalk' }).do('p1', { type: 'talk', npc: 'npc_cleaner' });
  assert.equal(r.view('p1').dialogue?.choices.find((c) => c.label.includes('걸레'))?.isNew, false, '한 번 본 뒤 NEW 해제');
});

test('대화 기록은 플레이어별: 파트너는 처음 말을 걸 때 첫인사를 본다', () => {
  const r = new Run();
  for (const seat of ['p1', 'p2'] as Seat[]) r.do(seat, { type: 'move', to: 'hallway' });
  r.do('p1', { type: 'talk', npc: 'npc_guard' }).do('p1', { type: 'leaveTalk' }).do('p1', { type: 'talk', npc: 'npc_guard' });
  r.do('p2', { type: 'talk', npc: 'npc_guard' });
  assert.equal(r.count('p2', GREETING), 1);
  assert.equal(r.count('p1', GREETING), 1);
});

test('사건 진행으로 바뀐 기본 대사(variants)는 바뀐 대사만 1회 출력', () => {
  const ep: Episode = structuredClone(base);
  const guard = ep.npcs.find((n) => n.id === 'npc_guard')!;
  guard.dialogue.nodes.g1.variants = [{ when: { flag: 'power', eq: false }, text: '정전이라니… 형사님들, 괜찮으십니까?' }];
  const r = new Run(ep).do('p1', { type: 'move', to: 'hallway' });
  r.do('p1', { type: 'talk', npc: 'npc_guard' }).do('p1', { type: 'leaveTalk' });
  r.s.flags.power = false; // 정전 발생
  r.do('p1', { type: 'talk', npc: 'npc_guard' });
  assert.equal(r.count('p1', '정전이라니'), 1, '바뀐 대사 1회');
  r.do('p1', { type: 'leaveTalk' }).do('p1', { type: 'talk', npc: 'npc_guard' });
  assert.equal(r.count('p1', '정전이라니'), 1, '바뀐 대사도 반복하지 않음');
  assert.equal(r.count('p1', GREETING), 1);
});

test('확인 상태는 저장·재접속 후 유지되고, 새 게임에서는 초기화', () => {
  const r = new Run().do('p1', { type: 'move', to: 'hallway' }).do('p1', { type: 'talk', npc: 'npc_guard' });
  r.pick('p1', '지하에 언제').do('p1', { type: 'leaveTalk' });
  r.s = JSON.parse(JSON.stringify(r.s)); // DB 저장 → 재접속
  r.do('p1', { type: 'talk', npc: 'npc_guard' });
  assert.equal(r.count('p1', GREETING), 1);
  assert.equal(r.view('p1').dialogue?.choices.find((c) => c.label.includes('지하에 언제'))?.asked, true);
  const fresh = createInitialState(base, players, 0);
  assert.deepEqual(fresh.players.p1.asked, []);
  assert.deepEqual(fresh.players.p1.talkSeen, []);
});

test('2단계 이전 세이브(새 필드 없음)도 그대로 이어서 진행', () => {
  const s = createInitialState(base, players, 0) as unknown as Record<string, unknown>;
  delete s.archived;
  const st = s as unknown as GameState;
  for (const seat of ['p1', 'p2'] as Seat[]) for (const k of ['talkSeen', 'asked', 'choiceSeen', 'hubSeen', 'examined']) delete (st.players[seat] as unknown as Record<string, unknown>)[k];
  const r = applyAction(base, st, 'p1', { type: 'move', to: 'hallway' }, 10);
  assert.equal(r.error, undefined);
  assert.ok(buildView(base, r.state, 'p1', 10).archive);
});

/* ───────── 2. 추리 보드 자동 정리 ───────── */

function toCombine() {
  const r = new Run();
  r.do('p1', { type: 'interact', object: 'obj_desk', interaction: 'int_desk_search' });
  for (const seat of ['p1', 'p2'] as Seat[]) {
    r.do(seat, { type: 'move', to: 'hallway' }).do(seat, { type: 'interact', object: 'obj_footprints', interaction: 'int_footprints' });
    r.do(seat, { type: 'move', to: 'archive' });
  }
  r.do('p2', { type: 'interact', object: 'obj_shelf', interaction: 'int_shelf' });
  r.do('p1', { type: 'move', to: 'archive' }).do('p1', { type: 'rescue' });
  return r.do('p1', { type: 'share', evidence: 'ev_footprint' });
}

test('조합 성공 → 더 이상 쓰이지 않는 재료만 기록철로, 메시지 출력, 두 사람 보드 동기화', () => {
  const r = toCombine();
  r.do('p1', { type: 'combine', evidence: ['ev_footprint', 'ev_mop'] });
  for (const seat of ['p1', 'p2'] as Seat[]) {
    const v = r.view(seat);
    assert.ok(!v.board.some((e) => e.id === 'ev_footprint'), '재료 제거');
    assert.ok(v.archive.some((e) => e.id === 'ev_footprint' && e.archived), '기록철 보관');
    assert.ok(v.board.some((e) => e.id === 'ev_bleach_trail'), '결과는 보드');
    assert.ok(v.board.some((e) => e.id === 'ev_mop'), '효과 있는 제시 반응(경비원)에 필요한 걸레는 유지');
    assert.ok(v.log.some((l) => l.text.includes('더 이상 필요하지 않은 증거를 기록철에 보관했다')));
  }
  assert.ok(r.s.sharedEvidence.includes('ev_footprint'), '증거 데이터·획득 기록은 삭제하지 않음');
});

test('조합 실패 시 증거 유지, 보관된 증거도 제시·보고서에 그대로 사용 가능', () => {
  const r = toCombine();
  r.do('p1', { type: 'combine', evidence: ['ev_key', 'ev_mop'] });
  assert.equal(r.s.archived.length, 0, '실패하면 보관 없음');
  r.do('p1', { type: 'combine', evidence: ['ev_footprint', 'ev_mop'] });
  r.do('p1', { type: 'move', to: 'hallway' }).do('p1', { type: 'move', to: 'office' });
  r.do('p1', { type: 'present', npc: 'npc_cleaner', evidence: 'ev_footprint' }); // 보관된 증거 제시
  r.do('p1', { type: 'openReport' }).do('p1', { type: 'reportEvidence', evidence: ['ev_footprint'] });
  assert.deepEqual(r.s.report.draft.keyEvidence, ['ev_footprint'], '기록철 증거도 보고서에 선택 가능');
});

test('보관 판단은 아직 해금되지 않은 조건까지 고려 (대화 조건·진술·후속 조합)', () => {
  const ep: Episode = structuredClone(base);
  // 가상의 후속 분기: 발자국을 가지고 있어야 열리는 질문
  ep.npcs.find((n) => n.id === 'npc_guard')!.dialogue.nodes.g1.choices!.push({ label: '발자국 얘기', next: 'g3', requires: { hasEvidence: 'ev_footprint' } });
  const s = createInitialState(ep, players, 0);
  s.usedCombinations.push('cmb_bleach');
  s.sharedEvidence.push('ev_footprint', 'ev_mop');
  assert.equal(evidenceNeeded(ep, s, 'ev_footprint'), true, '잠긴 질문 조건에 쓰이면 유지');
  // 아직 무너뜨리지 않은 진술의 반박 증거
  ep.npcs.find((n) => n.id === 'npc_cleaner')!.testimonies![0].contradictedBy.push('ev_key');
  assert.equal(evidenceNeeded(ep, s, 'ev_key'), true);
  s.contradicted.push('t_cleaner_never');
  assert.equal(evidenceNeeded(ep, s, 'ev_key'), false, '진술을 무너뜨린 뒤에는 불필요');
});

test('🔒 보관 판단 근거(남은 조합·조건)는 뷰에 노출되지 않음', () => {
  const r = toCombine();
  for (const seat of ['p1', 'p2'] as Seat[]) {
    const json = JSON.stringify(r.view(seat));
    for (const secret of ['cmb_bleach', 'ev_bleach_trail', 'contradictedBy', 'inputs', 'solution', 'presentReactions']) assert.ok(!json.includes(secret), secret);
  }
});

/* ───────── 3. 오브젝트 조사 ───────── */

test('조사 상태: 처음 → 조사 완료(기록 보관) → 오브젝트 완료 표시', () => {
  const r = new Run();
  const desk = () => r.view('p1').location.objects.find((o) => o.id === 'obj_desk')!;
  assert.equal(desk().state, 'new');
  assert.equal(desk().interactions[0].status, 'new');
  r.do('p1', { type: 'interact', object: 'obj_desk', interaction: 'int_desk_search' });
  assert.equal(desk().interactions[0].status, 'seen');
  assert.ok(desk().interactions[0].record?.includes('열쇠 꾸러미'), '다시 보기용 기록');
  assert.equal(desk().state, 'seen');
});

test('플레이어별 조사 결과는 각자 따로 기록', () => {
  const r = new Run();
  for (const seat of ['p1', 'p2'] as Seat[]) r.do(seat, { type: 'move', to: 'hallway' }).do(seat, { type: 'interact', object: 'obj_footprints', interaction: 'int_footprints' });
  const rec = (seat: Seat) => r.view(seat).location.objects.find((o) => o.id === 'obj_footprints')!.interactions[0].record!;
  assert.ok(rec('p1').includes('표백제'));
  assert.ok(rec('p2').includes('보폭'));
  assert.ok(!rec('p2').includes('표백제'), '상대만 본 결과는 보이지 않음');
});

test('같은 조사를 반복하면 긴 묘사 대신 짧은 안내 (효과·규칙은 그대로)', () => {
  const r = new Run().do('p1', { type: 'move', to: 'hallway' });
  r.do('p1', { type: 'interact', object: 'obj_footprints', interaction: 'int_footprints' });
  r.do('p1', { type: 'interact', object: 'obj_footprints', interaction: 'int_footprints' });
  assert.equal(r.count('p1', '표백제 냄새'), 1, '긴 묘사는 한 번');
  assert.equal(r.count('p1', '앞서 조사한 것과 같다'), 1);
  assert.equal(r.s.players.p1.evidence.filter((e) => e === 'ev_footprint').length, 1);
});

test('막혔던 조사는 조건이 충족되면 "재조사 가능"으로 바뀐다', () => {
  const r = new Run();
  r.do('p1', { type: 'interact', object: 'obj_desk', interaction: 'int_desk_search' });
  r.do('p1', { type: 'move', to: 'hallway' }).do('p1', { type: 'move', to: 'archive' });
  r.do('p1', { type: 'interact', object: 'obj_shelf', interaction: 'int_shelf' }); // 혼자 → 막힘
  const shelf = (seat: Seat) => r.view(seat).location.objects.find((o) => o.id === 'obj_shelf')!;
  assert.equal(shelf('p1').interactions[0].status, 'locked');
  assert.ok(shelf('p1').interactions[0].record?.includes('혼자서는'));
  r.do('p2', { type: 'move', to: 'hallway' }).do('p2', { type: 'move', to: 'archive' });
  assert.equal(shelf('p1').interactions[0].status, 'retry', '동료가 오면 재조사 가능');
  assert.equal(shelf('p1').state, 'retry');
  r.do('p1', { type: 'interact', object: 'obj_shelf', interaction: 'int_shelf' });
  assert.equal(r.view('p2').location.objects.length >= 0, true);
  assert.equal(r.s.players.p1.examined!['obj_shelf/int_shelf'].r, 'done');
  assert.equal(r.s.players.p2.examined!['obj_shelf/int_shelf'].r, 'done', '함께 조사는 두 사람 모두 기록');
});
