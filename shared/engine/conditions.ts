import type { Condition, Episode, Seat, Text } from '../episode.ts';
import type { GameState } from './types.ts';

export const other = (s: Seat): Seat => (s === 'p1' ? 'p2' : 'p1');

/** 조건식이 참고하는 '현재 시각' — 엔진이 행동을 처리할 때 설정 (순수 함수 유지를 위해 주입식) */
let clock = 0;
export const setClock = (t: number) => void (clock = t);
const now = () => clock;

/** 좌석별 텍스트 → 해당 좌석에게 보일 문장 (없으면 빈 문자열) */
export function resolveText(text: Text | undefined, seat: Seat): string {
  if (!text) return '';
  if (typeof text === 'string') return text;
  return [text.both, text[seat]].filter(Boolean).join('\n');
}

/** 해당 좌석이 볼 수 있는 증거인가 (개인 수첩 또는 공동 보드) */
export function canSee(state: GameState, seat: Seat, evidence: string) {
  return state.sharedEvidence.includes(evidence) || state.players[seat].evidence.includes(evidence);
}

export function isAccessible(ep: Episode, state: GameState, locationId: string, actor: Seat): boolean {
  const loc = ep.locations.find((l) => l.id === locationId);
  if (!loc) return false;
  if (state.lockedLocations.includes(locationId)) return false;
  if (!loc.locked) return true;
  if (state.unlockedLocations.includes(locationId)) return true;
  return loc.unlockWhen ? evaluate(loc.unlockWhen, ep, state, actor) : false;
}

const byCheck = (by: 'any' | 'both' | Seat | undefined, test: (s: Seat) => boolean) =>
  by === 'both' ? test('p1') && test('p2') : by === 'p1' || by === 'p2' ? test(by) : test('p1') || test('p2');

/** 조건식 평가. actor = 지금 행동하는 사람 (at·who 등에 사용) */
export function evaluate(c: Condition | undefined, ep: Episode, state: GameState, actor: Seat): boolean {
  if (!c) return true;
  if ('all' in c) return c.all.every((x) => evaluate(x, ep, state, actor));
  if ('any' in c) return c.any.some((x) => evaluate(x, ep, state, actor));
  if ('not' in c) return !evaluate(c.not, ep, state, actor);
  if ('flag' in c) {
    const v = state.flags[c.flag];
    return c.eq === undefined ? Boolean(v) : v === c.eq;
  }
  if ('counter' in c) {
    const v = state.counters[c.counter] ?? 0;
    return (c.gte === undefined || v >= c.gte) && (c.lte === undefined || v <= c.lte) && (c.eq === undefined || v === c.eq);
  }
  if ('hasEvidence' in c) {
    const h = c.holder ?? 'any';
    if (h === 'shared') return state.sharedEvidence.includes(c.hasEvidence);
    if (h === 'any') return canSee(state, 'p1', c.hasEvidence) || canSee(state, 'p2', c.hasEvidence);
    return canSee(state, h, c.hasEvidence);
  }
  if ('visited' in c) return byCheck(c.by, (s) => state.players[s].visited.includes(c.visited));
  if ('talked' in c) return byCheck(c.by, (s) => state.players[s].talked.includes(c.talked));
  if ('contradicted' in c) return state.contradicted.includes(c.contradicted);
  if ('eventFired' in c) return state.firedEvents.includes(c.eventFired);
  if ('together' in c) return state.players.p1.location === state.players.p2.location;
  if ('at' in c) {
    return c.who === 'both'
      ? state.players.p1.location === c.at && state.players.p2.location === c.at
      : c.who === 'partner'
        ? state.players[other(actor)].location === c.at
        : state.players[actor].location === c.at;
  }
  if ('phase' in c) return state.phase === c.phase;
  if ('seat' in c) return actor === c.seat;
  if ('timerExpired' in c) {
    const t = state.timers?.[c.timerExpired];
    return !!t && now() >= t.deadline;
  }
  if ('timerRunning' in c) {
    const t = state.timers?.[c.timerRunning];
    return !!t && now() < t.deadline;
  }
  return false;
}
