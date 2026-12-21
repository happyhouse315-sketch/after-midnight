/**
 * AFTER MIDNIGHT 게임 엔진 — 순수 함수 (DB·네트워크 없음)
 * 서버(Edge Function)와 로컬 테스트 모드가 같은 코드를 실행합니다.
 * 사건 내용은 전혀 모르고, 오직 Episode JSON 규칙대로만 움직입니다.
 */
import type { Effect, EndingCondition, Episode, Seat, Target, Text } from '../episode.ts';
import { canSee, evaluate, isAccessible, other, resolveText, setClock } from './conditions.ts';
import type { ActionError, GameAction, GameState, LogEntry, PlayerState, ResultState } from './types.ts';
import { ARCHIVE_MESSAGE, choiceKey, hubsOf, isNavChoice, nodeText, sweepArchive } from './qol.ts';

const LOG_LIMIT = 300;
const MAX_EVENT_PASSES = 10;
const MAX_DIALOGUE_CHAIN = 20;
const SEATS: Seat[] = ['p1', 'p2'];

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
      p1: { ...players.p1, location: start, visited: [start], talked: [], evidence: [...(ep.setup.initialEvidence?.p1 ?? [])], dialogue: null },
      p2: { ...players.p2, location: start, visited: [start], talked: [], evidence: [...(ep.setup.initialEvidence?.p2 ?? [])], dialogue: null },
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
    usedCombinations: [],
    danger: null,
    report: { draft: { keyEvidence: [] }, signed: [] },
    result: null,
    timers: {},
    archived: [],
  };
  normalize(s);
  setClock(now);
  const ctx: Ctx = { ep, s, actor: 'p1', now, entered: new Set([start]), depth: 0 };
  if (ep.setup.openingScene) playScene(ctx, ep.setup.openingScene, 'both');
  const b = ep.setup.briefing;
  if (b?.both) log(ctx, 'both', 'narration', b.both, '브리핑');
  if (b?.p1) log(ctx, 'p1', 'narration', b.p1, '브리핑');
  if (b?.p2) log(ctx, 'p2', 'narration', b.p2, '브리핑');
  runEvents(ctx);
  return s;
}

/** 2단계에서 저장된 세이브에 새 필드를 채워 넣음 (재접속 호환) */
export function normalize(s: GameState): GameState {
  s.usedCombinations ??= [];
  s.danger ??= null;
  s.report ??= { draft: { keyEvidence: [] }, signed: [] };
  s.report.draft.keyEvidence ??= [];
  s.report.draft.extra ??= {};
  s.result ??= null;
  s.timers ??= {};
  s.archived ??= [];
  for (const seat of SEATS) {
    const p = s.players[seat];
    p.dialogue ??= null;
    p.talkSeen ??= [];
    p.asked ??= [];
    p.choiceSeen ??= [];
    p.hubSeen ??= [];
    p.examined ??= {};
  }
  return s;
}

/* ───────── 행동 처리 ───────── */

const PHASE_ACTIONS: Record<GameState['phase'], Set<GameAction['type']>> = {
  investigation: new Set(['sync', 'move', 'interact', 'share', 'talk', 'choose', 'leaveTalk', 'present', 'combine', 'rescue', 'stall', 'openReport']),
  report: new Set(['sync', 'closeReport', 'reportEdit', 'reportEvidence', 'sign']),
  ending: new Set(['sync']),
};

export function applyAction(
  ep: Episode,
  prev: GameState,
  actor: Seat,
  action: GameAction,
  now: number,
): { state: GameState; error?: ActionError } {
  const s: GameState = normalize(structuredClone(prev));
  setClock(now);
  const ctx: Ctx = { ep, s, actor, now, entered: new Set(), depth: 0 };
  s.env = s.env.filter((e) => e.until === 0 || e.until > now);

  const known = Object.values(PHASE_ACTIONS).some((set) => set.has(action?.type));
  if (!known) return { state: prev, error: 'BAD_ACTION' };
  if (!PHASE_ACTIONS[s.phase].has(action.type)) {
    return { state: prev, error: s.phase === 'investigation' ? 'NOT_REPORT' : 'NOT_INVESTIGATION' };
  }

  checkDanger(ctx); // 제한 시간이 지난 구조 이벤트 먼저 처리
  const err = handle(ctx, action);
  if (err) return { state: prev, error: err };
  if (action.type !== 'sync') s.actionCount += 1;
  runEvents(ctx);
  checkDanger(ctx);
  if (s.phase === 'investigation' && sweepArchive(ep, s).length) log(ctx, 'both', 'system', `🗄 ${ARCHIVE_MESSAGE}`);
  return { state: s };
}

function handle(ctx: Ctx, a: GameAction): ActionError | undefined {
  const { ep, s, actor } = ctx;
  const me = s.players[actor];
  const partner = s.players[other(actor)];
  const evName = (id: string) => ep.evidence.find((x) => x.id === id)?.name ?? id;

  switch (a.type) {
    case 'sync':
      return;

    case 'move': {
      if (s.danger?.victim === actor) return 'IN_DANGER';
      const here = ep.locations.find((l) => l.id === me.location);
      if (!here?.exits.includes(a.to) || !isAccessible(ep, s, a.to, actor)) return 'CANNOT_MOVE';
      const to = ep.locations.find((l) => l.id === a.to)!;
      me.dialogue = null;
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
      const rec = me.examined!;
      const blocked = (text: string) => {
        log(ctx, actor, 'narration', text);
        if (rec[key]?.r !== 'done') rec[key] = { r: 'locked', text };
      };
      if (it.once && s.usedInteractions.includes(key)) {
        log(ctx, actor, 'narration', '이미 조사한 곳이다. 더 나올 것은 없어 보인다.');
        return;
      }
      const together = it.mode === 'together';
      if (together && partner.location !== me.location) {
        blocked(resolveText(it.lockedText, actor) || '혼자서는 어렵다. 동료와 함께 와야 한다.');
        return;
      }
      if (!evaluate(it.requires, ep, s, actor)) {
        blocked(resolveText(it.lockedText, actor) || '지금은 아무것도 할 수 없다.');
        return;
      }
      if (it.once) s.usedInteractions.push(key);
      const record = (seat: Seat) => {
        const t = resolveText(it.text, seat);
        if (t) s.players[seat].examined![key] = { r: 'done', text: t };
      };
      if (together) {
        say(ctx, it.text, 'both', 'narration');
        record('p1');
        record('p2');
      } else {
        // 같은 결과를 이미 본 사람에게는 긴 묘사 대신 짧게 (효과는 그대로 적용)
        const mine = resolveText(it.text, actor);
        if (rec[key]?.r === 'done' && rec[key].text === mine) log(ctx, actor, 'narration', '앞서 조사한 것과 같다. (조사 기록에서 다시 볼 수 있다)');
        else say(ctx, it.text, 'actor', 'narration');
        record(actor);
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

    /* ── 3단계: 심문 ── */

    case 'talk': {
      const npc = ep.npcs.find((n) => n.id === a.npc);
      if (!npc || s.npcLocations[npc.id] !== me.location) return 'NPC_NOT_HERE';
      if (!me.talked.includes(npc.id)) me.talked.push(npc.id);
      log(ctx, other(actor), 'system', `${me.name} 수사관이 ${npc.name}을(를) 심문하기 시작했다.`);
      enterNode(ctx, npc.id, npc.dialogue.start);
      return;
    }

    case 'choose': {
      const d = me.dialogue;
      const npc = d && ep.npcs.find((n) => n.id === d.npc);
      const node = npc?.dialogue.nodes[d!.node];
      if (!d || !npc || !node || s.npcLocations[npc.id] !== me.location) return 'NOT_TALKING';
      const choices = (node.choices ?? []).filter((c) => evaluate(c.requires, ep, s, actor));
      const c = choices[a.index];
      if (!c) return 'NOT_TALKING';
      ackChoices(me, npc.id, d.node, choices);
      if (!isNavChoice(npc, c)) addOnce(me.asked!, `${npc.id}:${choiceKey(d.node, c)}`);
      if (!isNavChoice(npc, c)) log(ctx, actor, 'narration', c.label, me.name);
      runEffects(ctx, c.effects);
      if (c.next) enterNode(ctx, npc.id, c.next);
      else me.dialogue = null;
      return;
    }

    case 'leaveTalk': {
      const d = me.dialogue;
      const npc = d && ep.npcs.find((n) => n.id === d.npc);
      const node = npc?.dialogue.nodes[d!.node];
      if (d && npc && node) ackChoices(me, npc.id, d.node, (node.choices ?? []).filter((c) => evaluate(c.requires, ep, s, actor)));
      me.dialogue = null;
      return;
    }

    case 'present': {
      const npc = ep.npcs.find((n) => n.id === a.npc);
      if (!npc || s.npcLocations[npc.id] !== me.location) return 'NPC_NOT_HERE';
      if (!canSee(s, actor, a.evidence)) return 'NO_EVIDENCE';
      me.dialogue = null;

      if (a.testimony) {
        const t = npc.testimonies?.find((x) => x.id === a.testimony);
        if (!t || !testimonyAvailable(ctx, t.id)) return 'BAD_ACTION';
        log(ctx, actor, 'narration', `"${t.statement}" — 이 진술에 「${evName(a.evidence)}」을(를) 들이민다.`, me.name);
        if (s.contradicted.includes(t.id)) {
          log(ctx, actor, 'narration', '이미 무너뜨린 진술이다.');
          return;
        }
        if (t.contradictedBy.includes(a.evidence)) {
          s.contradicted.push(t.id);
          log(ctx, 'both', 'system', `⚡ ${me.name} 수사관이 ${npc.name}의 진술에서 모순을 찾아냈다!`);
          if (t.onContradict) {
            say(ctx, t.onContradict.text, 'both', 'scene', npc.name);
            runEffects(ctx, t.onContradict.effects);
          }
        } else {
          s.counters['wrong_present'] = (s.counters['wrong_present'] ?? 0) + 1;
          say(ctx, t.onWrong?.text ?? '그게 뭐 어쨌다는 겁니까?', 'actor', 'narration', npc.name);
          runEffects(ctx, t.onWrong?.effects);
        }
        return;
      }

      log(ctx, actor, 'narration', `「${evName(a.evidence)}」을(를) 보여준다.`, me.name);
      const r = npc.presentReactions?.find((x) => x.evidence === a.evidence && evaluate(x.requires, ep, s, actor));
      if (r) {
        say(ctx, r.text, 'actor', 'narration', npc.name);
        runEffects(ctx, r.effects);
      } else {
        log(ctx, actor, 'narration', npc.defaultPresentText ?? '……별다른 반응이 없다.', npc.name);
      }
      return;
    }

    /* ── 3단계: 증거 조합 ── */

    case 'combine': {
      const ids = [...new Set(a.evidence)];
      if (ids.length < 2) return 'BAD_ACTION';
      if (!ids.every((id) => canSee(s, actor, id))) return 'NO_EVIDENCE';
      const names = ids.map((id) => `「${evName(id)}」`).join(' + ');
      const combo = ep.combinations?.find((c) => c.inputs.length === ids.length && c.inputs.every((x) => ids.includes(x)));
      if (!combo) {
        log(ctx, actor, 'narration', `${names}\n……둘 사이에서 연결고리를 찾지 못했다.`);
        return;
      }
      if (combo.where === 'shared' && !ids.every((id) => s.sharedEvidence.includes(id))) {
        log(ctx, actor, 'narration', `${names}\n무언가 연결될 것 같다. 두 증거를 모두 공동 보드에 올려서 함께 검토해야 한다.`);
        return;
      }
      if (s.usedCombinations.includes(combo.id)) {
        log(ctx, actor, 'narration', '이미 맞춰본 조합이다.');
        return;
      }
      s.usedCombinations.push(combo.id);
      log(ctx, other(actor), 'system', `${me.name} 수사관이 증거를 조합했다: ${names}`);
      say(ctx, combo.text, combo.where === 'shared' ? 'both' : 'actor', 'narration');
      runEffects(ctx, combo.effects);
      return;
    }

    /* ── 3단계: 동료 구조 ── */

    case 'rescue': {
      const d = s.danger;
      if (!d) return 'NO_DANGER';
      const dg = ep.dangers?.find((x) => x.id === d.id);
      if (!dg || d.victim === actor) return 'BAD_ACTION';
      if (me.location !== dg.rescue.location || !evaluate(dg.rescue.requires, ep, s, actor)) return 'NOT_HERE';
      s.danger = null;
      s.flags[`danger:${dg.id}`] = 'rescued';
      log(ctx, 'both', 'system', `🫱 ${me.name} 수사관이 제때 도착했다!`);
      runEffects(ctx, dg.onSuccess);
      return;
    }

    case 'stall': {
      const d = s.danger;
      const dg = d && ep.dangers?.find((x) => x.id === d.id);
      const va = dg?.victimActions?.[a.index];
      if (!d || !dg || d.victim !== actor || !va || d.stallsUsed.includes(a.index)) return 'BAD_ACTION';
      d.stallsUsed.push(a.index);
      d.deadline += (va.addSeconds ?? 0) * 1000;
      log(ctx, actor, 'narration', va.text);
      if (va.addSeconds) log(ctx, other(actor), 'system', `${me.name} 수사관이 버티고 있다. (+${va.addSeconds}초)`);
      runEffects(ctx, va.effects);
      return;
    }

    /* ── 4단계: 최종 보고서 ── */

    case 'openReport':
      if (s.danger) return 'IN_DANGER';
      s.phase = 'report';
      for (const p of SEATS) s.players[p].dialogue = null;
      log(ctx, 'both', 'system', `📝 ${me.name} 수사관이 최종 보고서를 펼쳤다. 두 사람이 함께 작성하고 서명해야 제출됩니다.`);
      return;

    case 'closeReport':
      s.phase = 'investigation';
      s.report.signed = [];
      log(ctx, 'both', 'system', `${me.name} 수사관이 수사를 더 하자고 했다. (작성 중인 내용은 유지됨)`);
      return;

    case 'reportEdit': {
      const f = ep.report;
      const d = s.report.draft;
      if (a.field === 'culprit' || a.field === 'motive' || a.field === 'truth') {
        const valid =
          a.field === 'culprit' ? f.culprit.options.includes(a.value)
          : a.field === 'motive' ? f.motive.options.some((o) => o.id === a.value)
          : f.truth.options.some((o) => o.id === a.value);
        if (!valid) return 'BAD_REPORT';
        if (d[a.field] === a.value) return;
        d[a.field] = a.value;
      } else {
        const q = f.extra?.find((x) => x.id === a.field);
        if (!q || !q.options.some((o) => o.id === a.value)) return 'BAD_REPORT';
        d.extra ??= {};
        if (d.extra[a.field] === a.value) return;
        d.extra[a.field] = a.value;
      }
      s.report.signed = []; // 내용이 바뀌면 서명 무효
      return;
    }

    case 'reportEvidence': {
      const ids = [...new Set(a.evidence)];
      if (ids.length > ep.report.keyEvidence.pick || !ids.every((id) => s.sharedEvidence.includes(id))) return 'BAD_REPORT';
      s.report.draft.keyEvidence = ids;
      s.report.signed = [];
      return;
    }

    case 'sign': {
      const d = s.report.draft;
      const extraDone = (ep.report.extra ?? []).every((q) => d.extra?.[q.id]);
      if (a.value && (!d.culprit || !d.motive || !d.truth || d.keyEvidence.length === 0 || !extraDone)) return 'BAD_REPORT';
      s.report.signed = s.report.signed.filter((x) => x !== actor);
      if (a.value) s.report.signed.push(actor);
      if (s.report.signed.length === 2) finalize(ctx);
      else if (a.value) log(ctx, other(actor), 'system', `✍️ ${me.name} 수사관이 보고서에 서명했다. 당신의 서명을 기다린다.`);
      return;
    }

    default:
      return 'BAD_ACTION';
  }
}

/* ───────── 대화 ───────── */

const addOnce = (arr: string[], v: string) => void (arr.includes(v) || arr.push(v));

/** 질문 목록을 본 것으로 기록 (다음에 새로 생긴 질문만 NEW 로 표시하기 위해) */
function ackChoices(p: PlayerState, npc: string, node: string, choices: { next: string | null; label: string }[]) {
  addOnce(p.hubSeen!, `${npc}:${node}`);
  for (const c of choices) addOnce(p.choiceSeen!, `${npc}:${choiceKey(node, c as never)}`);
}

/**
 * 대화 노드 진입.
 *  - 허브(첫인사·질문 목록) 대사는 플레이어당 처음 한 번만 출력 → 이후엔 질문 목록만
 *  - 대사가 사건 진행으로 바뀌면(variants) 바뀐 대사만 처음 한 번 출력
 *  - 답변 노드는 고를 때마다 출력 (다시 열람 가능)
 *  - 답변 뒤 선택지가 "다른 것을 묻는다/됐습니다"뿐이면 바로 질문 목록으로 복귀
 */
function enterNode(ctx: Ctx, npcId: string, nodeId: string) {
  const { ep, s, actor } = ctx;
  const npc = ep.npcs.find((n) => n.id === npcId)!;
  const p = s.players[actor];
  const hubs = hubsOf(npc);
  let id: string | undefined = nodeId;
  for (let i = 0; id && i < MAX_DIALOGUE_CHAIN; i++) {
    const node: (typeof npc.dialogue.nodes)[string] | undefined = npc.dialogue.nodes[id];
    if (!node) break;
    const { text, variant } = nodeText(ep, s, actor, node);
    const seenKey = `${npcId}:${id}:${variant}`;
    const visible = (node.choices ?? []).filter((c) => evaluate(c.requires, ep, s, actor));
    const isHub = hubs.has(id);
    if (!(isHub && visible.length && p.talkSeen!.includes(seenKey))) say(ctx, text, 'actor', 'narration', node.speaker ?? npc.name);
    addOnce(p.talkSeen!, seenKey);
    runEffects(ctx, node.effects);
    // 효과로 조건이 바뀌었을 수 있으니 다시 계산
    const choices = (node.choices ?? []).filter((c) => evaluate(c.requires, ep, s, actor));
    if (choices.length) {
      if (!isHub && choices.every((c) => isNavChoice(npc, c))) {
        const back = choices.find((c) => c.next && hubs.has(c.next));
        if (back?.next) {
          addOnce(p.talkSeen!, `${npcId}:${back.next}:${nodeText(ep, s, actor, npc.dialogue.nodes[back.next]).variant}`);
          p.dialogue = { npc: npcId, node: back.next };
        } else p.dialogue = null;
        return;
      }
      p.dialogue = { npc: npcId, node: id };
      return;
    }
    id = node.next;
  }
  p.dialogue = null;
}

export function testimonyAvailable(ctx: { ep: Episode; s: GameState; actor: Seat }, id: string) {
  const t = ctx.ep.npcs.flatMap((n) => n.testimonies ?? []).find((x) => x.id === id);
  if (!t) return false;
  return ctx.s.testimonies.includes(id) || (t.availableWhen ? evaluate(t.availableWhen, ctx.ep, ctx.s, ctx.actor) : false);
}

/* ───────── 구조 이벤트 ───────── */

function startDanger(ctx: Ctx, id: string, who: Target) {
  const dg = ctx.ep.dangers?.find((x) => x.id === id);
  if (!dg || ctx.s.danger) return;
  const t = seatsFor(ctx, who);
  const victim = t === 'shared' ? ctx.actor : t[0];
  ctx.s.danger = { id, victim, deadline: ctx.now + dg.timeLimit * 1000, stallsUsed: [] };
  ctx.s.flags[`danger:${id}`] = 'active';
  ctx.s.players[victim].dialogue = null;
  log(ctx, victim, 'scare', dg.victimText, dg.title);
  log(ctx, other(victim), 'scare', dg.rescuerText, dg.title);
}

function checkDanger(ctx: Ctx) {
  const d = ctx.s.danger;
  if (!d || ctx.now <= d.deadline) return;
  const dg = ctx.ep.dangers?.find((x) => x.id === d.id);
  ctx.s.danger = null;
  if (!dg) return;
  ctx.s.flags[`danger:${dg.id}`] = 'failed';
  log(ctx, 'both', 'scare', '……늦었다. 구조가 제때 이루어지지 못했다.', dg.title);
  runEffects(ctx, dg.onFail);
}

/* ───────── 채점 · 엔딩 ───────── */

function finalize(ctx: Ctx) {
  const { ep, s } = ctx;
  const sol = ep.solution;
  const d = s.report.draft;
  const w = { culprit: 40, motive: 20, truth: 20, keyEvidence: 20, ...(sol.weights ?? {}) };
  const keyTotal = Math.min(ep.report.keyEvidence.pick, sol.keyEvidence.length);
  const keyHit = d.keyEvidence.filter((x) => sol.keyEvidence.includes(x)).length;
  const r = { culprit: d.culprit === sol.culprit, motive: d.motive === sol.motive, truth: d.truth === sol.truth };
  const extraQs = ep.report.extra ?? [];
  const extra = Object.fromEntries(extraQs.map((q) => [q.id, !!d.extra?.[q.id] && d.extra[q.id] === sol.extra?.[q.id]]));
  const wx = (id: string) => sol.weights?.extra?.[id] ?? 10;
  const max = w.culprit + w.motive + w.truth + w.keyEvidence + extraQs.reduce((t, q) => t + wx(q.id), 0);
  const raw =
    (r.culprit ? w.culprit : 0) + (r.motive ? w.motive : 0) + (r.truth ? w.truth : 0) +
    w.keyEvidence * Math.min(1, keyHit / Math.max(1, keyTotal)) +
    extraQs.reduce((t, q) => t + (extra[q.id] ? wx(q.id) : 0), 0);
  const score = Math.round((raw / max) * 100);
  const correct: Record<string, boolean> = { ...extra, ...r };

  const ending = [...ep.endings].sort((a, b) => b.priority - a.priority).find((e) => evaluateEnding(e.when, ctx, score, correct)) ??
    [...ep.endings].sort((a, b) => a.priority - b.priority)[0];
  const result: ResultState = { endingId: ending.id, title: ending.title, score, ...r, keyHit, keyTotal, ...(extraQs.length ? { extra } : {}) };
  s.result = result;
  s.phase = 'ending';
  s.danger = null;
  log(ctx, 'both', 'system', '📝 최종 보고서가 제출되었다.');
  playScene(ctx, ending.scene, 'both');
  for (const ep2 of ending.epilogue ?? []) if (evaluateEnding(ep2.when, ctx, score, correct)) playScene(ctx, ep2.scene, 'both');
}

function evaluateEnding(c: EndingCondition, ctx: Ctx, score: number, correct: Record<string, boolean>): boolean {
  if ('score' in c) return (c.score.gte === undefined || score >= c.score.gte) && (c.score.lte === undefined || score <= c.score.lte);
  if ('culpritCorrect' in c) return c.culpritCorrect === correct.culprit;
  if ('correct' in c) return !!correct[c.correct] === (c.eq ?? true);
  if ('all' in c) return (c.all as EndingCondition[]).every((x) => evaluateEnding(x, ctx, score, correct));
  if ('any' in c) return (c.any as EndingCondition[]).some((x) => evaluateEnding(x, ctx, score, correct));
  return evaluate(c, ctx.ep, ctx.s, ctx.actor);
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
        for (const p of SEATS) s.players[p].evidence = s.players[p].evidence.filter((x) => x !== e.evidence);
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
      for (const p of SEATS) s.players[p].evidence = s.players[p].evidence.filter((x) => x !== e.evidence);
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
      for (const p of SEATS) if (s.players[p].dialogue?.npc === e.npc) s.players[p].dialogue = null;
      return;
    case 'unlockTestimony':
      if (!s.testimonies.includes(e.testimony)) {
        s.testimonies.push(e.testimony);
        const t = ep.npcs.flatMap((n) => (n.testimonies ?? []).map((x) => ({ ...x, npc: n.name }))).find((x) => x.id === e.testimony);
        if (t) log(ctx, 'both', 'system', `🗒 진술 기록: ${t.npc} — "${t.statement}"`);
      }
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
      if (ev && ctx.depth < 5 && !((ev.once ?? true) && s.firedEvents.includes(ev.id))) fireEvent(ctx, ev.id);
      return;
    }
    case 'environment':
      s.env = s.env.filter((x) => !(x.fx === e.fx && x.location === e.location));
      s.env.push({ fx: e.fx, until: e.duration ? ctx.now + e.duration * 1000 : 0, location: e.location });
      return;
    case 'movePlayer': {
      const to = seatsFor(ctx, e.who);
      for (const seat of to === 'shared' ? SEATS : to) {
        s.players[seat].dialogue = null;
        movePlayer(ctx, seat, e.to);
      }
      return;
    }
    case 'danger':
      startDanger(ctx, e.danger, e.who);
      return;
    case 'setPhase':
      s.phase = e.phase;
      return;
    case 'startTimer':
      s.timers[e.timer] = { deadline: ctx.now + e.seconds * 1000, ...(e.label ? { label: e.label } : {}) };
      return;
    case 'clearTimer':
      delete s.timers[e.timer];
      return;
    case 'resolveDanger': {
      const d = s.danger;
      const dg = d && ep.dangers?.find((x) => x.id === d.id);
      if (!d || !dg) return;
      s.danger = null;
      s.flags[`danger:${dg.id}`] = e.success ? 'rescued' : 'failed';
      runEffects(ctx, e.success ? dg.onSuccess : dg.onFail);
      return;
    }
  }
}

function shareEvidence(ctx: Ctx, id: string, byName?: string) {
  const { s, ep } = ctx;
  s.sharedEvidence.push(id);
  for (const p of SEATS) s.players[p].evidence = s.players[p].evidence.filter((x) => x !== id);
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
    for (const seat of to === 'both' ? SEATS : [to]) {
      const text = resolveText(line.text, seat);
      if (text) log(ctx, seat, 'scene', text, line.speaker, line.fx);
    }
  }
  runEffects(ctx, sc.effects);
}

/** 텍스트를 좌석별로 풀어서 기록 */
function say(ctx: Ctx, text: Text, to: Target, kind: LogEntry['kind'], speaker?: string) {
  const aud = audience(ctx, to);
  if (aud !== 'both') {
    const t = resolveText(text, aud);
    if (t) log(ctx, aud, kind, t, speaker);
    return;
  }
  if (typeof text === 'string') return void log(ctx, 'both', kind, text, speaker);
  for (const seat of SEATS) {
    const t = resolveText(text, seat);
    if (t) log(ctx, seat, kind, t, speaker);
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
  if (s.phase !== 'investigation') return;
  for (let pass = 0; pass < MAX_EVENT_PASSES; pass++) {
    let fired = false;
    for (const ev of ep.events ?? []) {
      const once = ev.once ?? true;
      if (once && s.firedEvents.includes(ev.id)) continue;
      const t = ev.trigger;
      // 반복 이벤트(once:false)는 무한 반복을 막기 위해 진입·행동 트리거만 허용
      if (!once && (t.type === 'condition' || t.type === 'timer')) continue;
      const triggered =
        t.type === 'condition' ? true
        : t.type === 'actions' ? s.actionCount >= t.count
        : t.type === 'enter' ? ctx.entered.has(t.location)
        : now - s.startedAt >= t.seconds * 1000;
      if (!triggered || !evaluate(ev.when, ep, s, ctx.actor)) continue;
      fireEvent(ctx, ev.id);
      fired = true;
    }
    if (!fired) return;
    if (ctx.entered.size) ctx.entered = new Set(); // 진입 트리거는 한 번만
  }
}
