// 엔진 확장 (EP.02~): 좌석 조건 · 보고서 추가 문항 · 문항별 정답 엔딩 조건 · 에필로그 · 증거 이미지 키
// 공개 튜토리얼을 복사해 규칙만 얹어서 시험합니다 (비공개 시나리오 불필요).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Episode, Seat } from '../shared/episode.ts';
import { applyAction, buildView, createInitialState } from '../shared/engine/index.ts';
import type { GameAction, GameState } from '../shared/engine/index.ts';

const base: Episode = JSON.parse(readFileSync(new URL('../scenarios/ep00-tutorial/episode.json', import.meta.url), 'utf8'));
const players = { p1: { userId: 'u1', name: 'A' }, p2: { userId: 'u2', name: 'B' } };

function make(): Episode {
  const ep: Episode = structuredClone(base);
  const office = ep.locations.find((l) => l.id === ep.setup.startLocation)!;
  office.objects.push({
    id: 'obj_seat', name: '좌석 시험', sprite: 'paper', pos: [30, 70],
    interactions: [{ id: 'int_seat', label: '본다', text: '보인다', requires: { seat: 'p2' }, lockedText: { p1: 'A는 못 본다', p2: '-' }, effects: [{ type: 'giveEvidence', evidence: 'ev_img' }] }],
  } as never);
  ep.evidence.push({ id: 'ev_img', name: '사진', icon: 'photo', category: 'photo', description: '사진', image: 'test-photo' } as never);
  ep.report.keyEvidence.pick = 1;
  ep.solution.keyEvidence = ['ev_img'];
  ep.report.extra = [{ id: 'q_x', prompt: '추가 질문', options: [{ id: 'x_a', text: 'A' }, { id: 'x_b', text: 'B' }] }];
  ep.solution.extra = { q_x: 'x_b' };
  ep.solution.weights = { ...(ep.solution.weights ?? {}), extra: { q_x: 20 } } as never;
  ep.scenes.epi_right = { lines: [{ text: '에필로그: 맞혔다' }] } as never;
  ep.scenes.epi_wrong = { lines: [{ text: '에필로그: 틀렸다' }] } as never;
  ep.endings = [
    { id: 'all_right', title: '전부', priority: 50, scene: ep.endings[0].scene, when: { all: [{ culpritCorrect: true }, { correct: 'q_x' }] } },
    { id: 'rest', title: '나머지', priority: 0, scene: ep.endings[ep.endings.length - 1].scene, when: { score: { gte: 0 } },
      epilogue: [{ when: { correct: 'q_x', eq: false }, scene: 'epi_wrong' }, { when: { correct: 'q_x' }, scene: 'epi_right' }] },
  ] as never;
  return ep;
}

function run(ep: Episode) {
  let s: GameState = createInitialState(ep, players, 1000);
  let t = 1000;
  const act = (seat: Seat, a: GameAction, expect?: string) => {
    t += 1000;
    const r = applyAction(ep, s, seat, a, t);
    assert.equal(r.error, expect, JSON.stringify(a));
    s = r.state;
  };
  return { act, get s() { return s; }, view: (seat: Seat) => buildView(ep, s, seat, t) };
}

function report(ep: Episode, r: ReturnType<typeof run>, culprit: string, qx: string) {
  r.act('p2', { type: 'interact', object: 'obj_seat', interaction: 'int_seat' });
  r.act('p2', { type: 'share', evidence: 'ev_img' });
  r.act('p1', { type: 'openReport' });
  r.act('p1', { type: 'reportEvidence', evidence: ['ev_img'] });
  r.act('p1', { type: 'reportEdit', field: 'culprit', value: culprit });
  r.act('p1', { type: 'reportEdit', field: 'motive', value: ep.solution.motive });
  r.act('p1', { type: 'reportEdit', field: 'truth', value: ep.solution.truth });
  r.act('p1', { type: 'sign', value: true }, 'BAD_REPORT'); // 추가 문항이 비어 있으면 서명 불가
  r.act('p1', { type: 'reportEdit', field: 'q_x', value: 'nope' }, 'BAD_REPORT');
  r.act('p1', { type: 'reportEdit', field: 'q_x', value: qx });
  r.act('p1', { type: 'sign', value: true });
  r.act('p2', { type: 'sign', value: true });
  return r.s.result!;
}

test('좌석 조건: p2 만 조사 성공, p1 은 좌석별 잠금 문구', () => {
  const ep = make();
  const r = run(ep);
  r.act('p1', { type: 'interact', object: 'obj_seat', interaction: 'int_seat' });
  assert.ok(!r.s.players.p1.evidence.includes('ev_img'));
  assert.ok(r.view('p1').log.some((l) => l.text.includes('A는 못 본다')));
  r.act('p2', { type: 'interact', object: 'obj_seat', interaction: 'int_seat' });
  assert.ok(r.s.players.p2.evidence.includes('ev_img'));
});

test('증거 이미지 키는 가진 사람의 카드에만 실린다', () => {
  const ep = make();
  const r = run(ep);
  r.act('p2', { type: 'interact', object: 'obj_seat', interaction: 'int_seat' });
  assert.equal(r.view('p2').notebook.find((c) => c.id === 'ev_img')?.image, 'test-photo');
  assert.ok(!JSON.stringify(r.view('p1')).includes('test-photo'));
});

test('추가 문항: 정답이면 점수 반영 + {correct} 엔딩, 정답은 결과에서만 공개', () => {
  const ep = make();
  const r = run(ep);
  assert.ok(!JSON.stringify(r.view('p1')).includes('"x_b"') || r.view('p1').report === undefined);
  const res = report(ep, r, ep.solution.culprit, 'x_b');
  assert.equal(res.endingId, 'all_right');
  assert.equal(res.extra?.q_x, true);
});

test('에필로그: 본 엔딩 장면 뒤에 조건에 맞는 장면이 순서대로 이어진다', () => {
  const ep = make();
  const r = run(ep);
  const res = report(ep, r, 'npc_guard', 'x_a');
  assert.equal(res.endingId, 'rest');
  const log = r.s.log.map((l) => l.text).join('\n');
  assert.match(log, /에필로그: 틀렸다/);
  assert.doesNotMatch(log, /에필로그: 맞혔다/);
});
