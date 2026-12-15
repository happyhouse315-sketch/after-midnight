/**
 * AFTER MIDNIGHT 게임 엔진 — 순수 함수 (DB·네트워크 없음)
 * 서버(Edge Function)와 로컬 테스트 모드가 같은 코드를 실행합니다.
 * 사건 내용은 전혀 모르고, 오직 Episode JSON 규칙대로만 움직입니다.
 */
import type { Effect, Episode, Seat, Target, Text } from '../episode.ts';
import { evaluate, isAccessible, other, resolveText } from './conditions.ts';
import type { ActionError, GameAction, GameState, LogEntry } from './types.ts';

const LOG_LIMIT = 300;
const MAX_EVENT_PASSES = 10;

interface Ctx {
  ep: Episode;
  s: GameState;
  actor: Seat;
  now: number;
  entered: Set<string>; // 이번 행동에서 누군가 들어간 장소
  depth: number;
}

/* ───────── 초기화 ───────── */

export function createInitialState(
  ep: Episode,
  players: Record<Seat, { userId: string; name: string }>,
  now: number,
): GameState {
  const start = ep.setup.startLocation;
  const s: GameState = {
    v: 1,
    episodeId: ep.meta.id,
    episodeVersion: ep.meta.version,
    phase: 'investigation',
    startedAt: now,
    players: {
      p1: { ...players.p1, location: start, visited: [start], talked: [], evidence: [...(ep.setup.initialEvidence?.p1 ?? [])] },
      p2: { ...players.p2, location: start, visited: [start], talked: [], evidence: [...(ep.setup.initialEvidence?.p2 ?? [])] },
    },
    flags: { ...(ep.setup.initialFlags ?? {}) },
    counters: {},
    unlockedLocations: [],
    lockedLocations: [],
    sharedEvidence: [...(ep.setup.initialEvidence?.both ?? [])],
    firedEvents: [],
    usedInteractions: [],
    npcLocations: Object.fromEntries(ep.npcs.map((n) => [n.id, n.location])),
    testimonies: [],
    contradicted: [],
    actionCount: 0,
    env: [],
    log: [],
    logSeq: 0,
  };
  const ctx: Ctx = { ep, s, actor: 'p1', now, entered: new Set([start]), depth: 0 };
  if (ep.setup.openingScene) playScene(ctx, ep.setup.openingScene, 'both');
  const b = ep.setup.briefing;
  if (b?.both) log(ctx, 'both', 'narration', b.both, '브리핑');
  if (b?.p1) log(ctx, 'p1', 'narration', b.p1, '브리핑');
  if (b?.p2) log(ctx, 'p2', 'narration', b.p2, '브리핑');
  runEvents(ctx);
  return s;
}

/* ───────── 행동 처리 ───────── */

export function applyAction(
  ep: Episode,
  prev: GameState,
  actor: Seat,
  action: GameAction,
  now: number,
): { state: GameState; error?: ActionError } {
  const s: GameState = structuredClone(prev);
  const ctx: Ctx = { ep, s, actor, now, entered: new Set(), depth: 0 };
  s.env = s.env.filter((e) => e.until === 0 || e.until > now);

  if (action.type !== 'sync' && s.phase !== 'investigation') return { state: prev, error: 'NOT_INVESTIGATION' };

  const err = handle(ctx, action);
  if (err) return { state: prev, error: err };
  if (action.type !== 'sync') s.actionCount += 1;
  runEvents(ctx);
  return { state: s };
}

function handle(ctx: Ctx, a: GameAction): ActionError | undefined {
  const { ep, s, actor } = ctx;
  const me = s.players[actor];
  const partner = s.players[other(actor)];

  switch (a.type) {
    case 'sync':
      return;

    case 'move': {
      const here = ep.locations.find((l) => l.id === me.location);
      if (!here?.exits.includes(a.to) || !isAccessible(ep, s, a.to, actor)) return 'CANNOT_MOVE';
      const to = ep.locations.find((l) => l.id === a.to)!;
      movePlayer(ctx, actor, a.to);
      log(ctx, other(actor), 'move', `${me.name} 수사관이 ${to.name}(으)로 이동했다.`);
      return;
    }

    case 'interact': {
      const loc = ep.locations.find((l) => l.id === me.location);
      const obj = loc?.objects.find((o) => o.id === a.object);
      const it = obj?.interactions.find((i) => i.id === a.interaction);
      if (!loc || !obj || !it || !evaluate(obj.visibleWhen, ep, s, actor)) return 'NOT_HERE';

      const key = `${obj.id}/${it.id}`;
      if (it.once && s.usedInteractions.includes(key)) {
        log(ctx, actor, 'narration', '이미 조사한 곳이다. 더 나올 것은 없어 보인다.');
        return;
      }
      const together = it.mode === 'together';
      if (together && partner.location !== me.location) {
        log(ctx, actor, 'narration', resolveText(it.lockedText, actor) || '혼자서는 어렵다. 동료와 함께 와야 한다.');
        return;
      }
      if (!evaluate(it.requires, ep, s, actor)) {
        log(ctx, actor, 'narration', resolveText(it.lockedText, actor) || '지금은 아무것도 할 수 없다.');
        return;
      }

      if (it.once) s.usedInteractions.push(key);
      if (together) {
        say(ctx, it.text, 'both', 'narration');
      } else {
        say(ctx, it.text, 'actor', 'narration');
        log(ctx, other(actor), 'system', `${me.name} 수사관이 ${loc.name}에서 ${obj.name}을(를) 조사했다.`);
      }
      runEffects(ctx, it.effects);
      return;
    }

    case 'share': {
      if (s.sharedEvidence.includes(a.evidence)) return 'ALREADY_SHARED';
      if (!me.evidence.includes(a.evidence)) return 'NO_EVIDENCE';
      shareEvidence(ctx, a.evidence, me.name);
      return;
    }

    default:
      return 'BAD_ACTION';
  }
}

/* ───────── 효과 ───────── */

function seatsFor(ctx: Ctx, t: Target | undefined, fallback: Target = 'actor'): Seat[] | 'shared' {
  const target = t ?? fallback;
  if (target === 'both') return 'shared';
  if (target === 'actor') return [ctx.actor];
  if (target === 'partner') return [other(ctx.actor)];
  return [target];
}

const audience = (ctx: Ctx, t: Target | undefined): 'both' | Seat =>
  t === 'both' || t === undefined ? 'both' : t === 'actor' ? ctx.actor : t === 'partner' ? other(ctx.actor) : t;

export function runEffects(ctx: Ctx, effects: Effect[] | undefined) {
  for (const e of effects ?? []) runEffect(ctx, e);
}

function runEffect(ctx: Ctx, e: Effect) {
  const { ep, s } = ctx;
  const evName = (id: string) => ep.evidence.find((x) => x.id === id)?.name ?? id;

  switch (e.type) {
    case 'giveEvidence': {
      const to = seatsFor(ctx, e.to);
      if (to === 'shared') {
        if (s.sharedEvidence.includes(e.evidence)) return;
        s.sharedEvidence.push(e.evidence);
        for (const p of ['p1', 'p2'] as Seat[]) s.players[p].evidence = s.players[p].evidence.filter((x) => x !== e.evidence);
        log(ctx, 'both', 'evidence', `공동 수사 보드에 증거 추가: 「${evName(e.evidence)}」`);
      } else {
        for (const seat of to) {
          if (s.sharedEvidence.includes(e.evidence) || s.players[seat].evidence.includes(e.evidence)) continue;
          s.players[seat].evidence.push(e.evidence);
          log(ctx, seat, 'evidence', `수첩에 증거 기록: 「${evName(e.evidence)}」`);
        }
      }
      return;
    }
    case 'shareEvidence':
      if (!s.sharedEvidence.includes(e.evidence)) shareEvidence(ctx, e.evidence);
      return;
    case 'removeEvidence':
      s.sharedEvidence = s.sharedEvidence.filter((x) => x !== e.evidence);
      for (const p of ['p1', 'p2'] as Seat[]) s.players[p].evidence = s.players[p].evidence.filter((x) => x !== e.evidence);
      return;
    case 'setFlag':
      s.flags[e.flag] = e.value ?? true;
      return;
    case 'addCounter':
      s.counters[e.counter] = (s.counters[e.counter] ?? 0) + (e.amount ?? 1);
      return;
    case 'unlockLocation':
      if (!s.unlockedLocations.includes(e.location)) s.unlockedLocations.push(e.location);
      s.lockedLocations = s.lockedLocations.filter((x) => x !== e.location);
      return;
    case 'lockLocation':
      if (!s.lockedLocations.includes(e.location)) s.lockedLocations.push(e.location);
      return;
    case 'moveNpc':
      s.npcLocations[e.npc] = e.to;
      return;
    case 'unlockTestimony':
      if (!s.testimonies.includes(e.testimony)) s.testimonies.push(e.testimony);
      return;
    case 'playScene':
      playScene(ctx, e.scene, audience(ctx, e.to ?? 'both'));
      return;
    case 'message': {
      const kind = e.style === 'scare' ? 'scare' : e.style === 'system' ? 'system' : 'narration';
      say(ctx, e.text, e.to ?? 'both', kind);
      return;
    }
    case 'fireEvent': {
      const ev = ep.events?.find((x) => x.id === e.event);
      if (ev && ctx.depth < 5) fireEvent(ctx, ev.id);
      return;
    }
    case 'environment':
      s.env = s.env.filter((x) => !(x.fx === e.fx && x.location === e.location));
      s.env.push({ fx: e.fx, until: e.duration ? ctx.now + e.duration * 1000 : 0, location: e.location });
      return;
    case 'movePlayer': {
      const to = seatsFor(ctx, e.who);
      for (const seat of to === 'shared' ? (['p1', 'p2'] as Seat[]) : to) movePlayer(ctx, seat, e.to);
      return;
    }
    case 'danger':
      // 3단계에서 구조 이벤트 UI 와 함께 구현. 지금은 상태만 기록.
      s.flags[`danger:${e.danger}`] = 'pending';
      return;
    case 'setPhase':
      s.phase = e.phase;
      return;
  }
}

function shareEvidence(ctx: Ctx, id: string, byName?: string) {
  const { s, ep } = ctx;
  s.sharedEvidence.push(id);
  for (const p of ['p1', 'p2'] as Seat[]) s.players[p].evidence = s.players[p].evidence.filter((x) => x !== id);
  const name = ep.evidence.find((x) => x.id === id)?.name ?? id;
  log(ctx, 'both', 'share', byName ? `${byName} 수사관이 「${name}」을(를) 공동 보드에 올렸다.` : `「${name}」이(가) 공동 보드에 올라갔다.`);
}

function movePlayer(ctx: Ctx, seat: Seat, to: string) {
  const p = ctx.s.players[seat];
  p.location = to;
  if (!p.visited.includes(to)) p.visited.push(to);
  ctx.entered.add(to);
}

function playScene(ctx: Ctx, id: string, to: 'both' | Seat) {
  const sc = ctx.ep.scenes?.[id];
  if (!sc) return;
  for (const line of sc.lines) {
    if (to === 'both' && typeof line.text === 'string') {
      log(ctx, 'both', 'scene', line.text, line.speaker, line.fx);
      continue;
    }
    for (const seat of to === 'both' ? (['p1', 'p2'] as Seat[]) : [to]) {
      const text = resolveText(line.text, seat);
      if (text) log(ctx, seat, 'scene', text, line.speaker, line.fx);
    }
  }
  runEffects(ctx, sc.effects);
}

/** 텍스트를 좌석별로 풀어서 기록 */
function say(ctx: Ctx, text: Text, to: Target, kind: LogEntry['kind']) {
  const aud = audience(ctx, to);
  if (aud !== 'both') {
    const t = resolveText(text, aud);
    if (t) log(ctx, aud, kind, t);
    return;
  }
  if (typeof text === 'string') return void log(ctx, 'both', kind, text);
  for (const seat of ['p1', 'p2'] as Seat[]) {
    const t = resolveText(text, seat);
    if (t) log(ctx, seat, kind, t);
  }
}

function log(ctx: Ctx, to: 'both' | Seat, kind: LogEntry['kind'], text: string, speaker?: string, fx?: LogEntry['fx']) {
  const s = ctx.s;
  s.logSeq += 1;
  s.log.push({ id: s.logSeq, at: ctx.now, to, kind, text, ...(speaker ? { speaker } : {}), ...(fx ? { fx } : {}) });
  if (s.log.length > LOG_LIMIT) s.log.splice(0, s.log.length - LOG_LIMIT);
}

/* ───────── 돌발 이벤트 ───────── */

function fireEvent(ctx: Ctx, id: string) {
  const ev = ctx.ep.events?.find((x) => x.id === id);
  if (!ev) return;
  if (!ctx.s.firedEvents.includes(id)) ctx.s.firedEvents.push(id);
  ctx.depth += 1;
  runEffects(ctx, ev.effects);
  ctx.depth -= 1;
}

function runEvents(ctx: Ctx) {
  const { ep, s, now } = ctx;
  for (let pass = 0; pass < MAX_EVENT_PASSES; pass++) {
    let fired = false;
    for (const ev of ep.events ?? []) {
      const once = ev.once ?? true;
      if (once && s.firedEvents.includes(ev.id)) continue;
      const t = ev.trigger;
      const triggered =
        t.type === 'condition' ? true
        : t.type === 'actions' ? s.actionCount >= t.count
        : t.type === 'enter' ? ctx.entered.has(t.location)
        : now - s.startedAt >= t.seconds * 1000;
      // 반복 이벤트(once:false)는 조건형/타이머형에서 무한 반복되지 않도록 진입·행동 트리거만 허용
      if (!once && (t.type === 'condition' || t.type === 'timer')) continue;
      if (!triggered || !evaluate(ev.when, ep, s, ctx.actor)) continue;
      // 조건형 이벤트에 when 이 없으면 시작하자마자 발생 — 의도된 동작
      fireEvent(ctx, ev.id);
      fired = true;
    }
    if (!fired) return;
    if (ctx.entered.size) ctx.entered = new Set(); // 진입 트리거는 한 번만
  }
}
