/**
 * 플레이어별 뷰 생성 — "이 사람이 지금 알아도 되는 것"만 담습니다.
 * 들어가지 않는 것: 미발견 증거, 상대의 개인 수첩, 효과·조건 규칙, 조합 결과, 정답, 상대만 본 텍스트
 */
import type { Episode, Seat } from '../episode.ts';
import { evaluate, isAccessible, other, resolveText, setClock } from './conditions.ts';
import { normalize, testimonyAvailable } from './engine.ts';
import { choiceKey, isNavChoice } from './qol.ts';
import type { EvidenceCard, GameState, PlayerView, ViewDanger, ViewReport, ViewResult, ViewTestimony } from './types.ts';

const VIEW_LOG = 150;

export function buildView(ep: Episode, state: GameState, seat: Seat, now: number): PlayerView {
  const s = normalize(structuredClone(state));
  setClock(now);
  const me = s.players[seat];
  const pSeat = other(seat);
  const partner = s.players[pSeat];
  const locById = (id: string) => ep.locations.find((l) => l.id === id)!;
  const loc = locById(me.location);

  const card = (id: string, shared: boolean): EvidenceCard | null => {
    const ev = ep.evidence.find((e) => e.id === id);
    return ev ? { ...ev, shared } : null;
  };

  // 숨겨진 방은 열리기 전까지 존재 자체를 알려주지 않음
  const shown = (id: string) => {
    const l = ep.locations.find((x) => x.id === id);
    return !(l?.hidden && !isAccessible(ep, s, id, seat));
  };
  // 지도: 두 사람 중 누군가 가본 곳 + 지금 장소에서 이어진 곳
  const known = new Set([...me.visited, ...partner.visited, ...loc.exits.filter(shown), partner.location]);

  return {
    episodeId: ep.meta.id,
    phase: s.phase,
    serverTime: now,
    me: { seat, name: me.name, location: me.location },
    partner: {
      seat: pSeat,
      name: partner.name,
      location: partner.location,
      locationName: locById(partner.location).name,
      together: partner.location === me.location,
    },
    location: {
      id: loc.id,
      name: loc.name,
      description: resolveText(loc.description, seat),
      background: loc.background,
      ambience: loc.ambience ?? [],
      dark: Boolean(loc.dark),
      objects: loc.objects
        .filter((o) => evaluate(o.visibleWhen, ep, s, seat))
        .map((o) => {
          const together = partner.location === me.location;
          const interactions = o.interactions.map((i) => {
            const key = `${o.id}/${i.id}`;
            const rec = me.examined?.[key];
            const usedUp = Boolean(i.once && s.usedInteractions.includes(key));
            const possible = !usedUp && evaluate(i.requires, ep, s, seat) && (i.mode !== 'together' || together);
            const status: 'new' | 'seen' | 'locked' | 'retry' = !rec ? 'new' : rec.r === 'done' ? 'seen' : possible ? 'retry' : 'locked';
            return {
              id: i.id,
              label: i.label,
              done: usedUp,
              together: i.mode === 'together',
              status,
              ...(rec ? { record: rec.text } : {}),
            };
          });
          const st = interactions.map((i) => i.status);
          return {
            id: o.id,
            name: o.name,
            sprite: o.sprite,
            pos: o.pos,
            interactions,
            done: o.interactions.every((i) => i.once) && interactions.every((i) => i.done),
            state: (st.includes('retry') ? 'retry'
              : interactions.every((i) => i.status === 'seen' || i.done) ? 'seen'
              : st.some((x) => x !== 'new') ? 'partial'
              : 'new') as 'new' | 'partial' | 'seen' | 'retry',
          };
        }),
      npcs: ep.npcs
        .filter((n) => s.npcLocations[n.id] === loc.id)
        .map((n) => ({ id: n.id, name: n.name, sprite: n.sprite, profile: n.profile })),
      exits: loc.exits.filter(shown).map((id) => ({ id, name: locById(id).name, accessible: isAccessible(ep, s, id, seat) })),
    },
    map: ep.locations
      .filter((l) => known.has(l.id))
      .map((l) => ({
        id: l.id,
        name: l.name,
        visited: me.visited.includes(l.id) || partner.visited.includes(l.id),
        accessible: isAccessible(ep, s, l.id, seat),
        here: (['p1', 'p2'] as Seat[]).filter((x) => s.players[x].location === l.id),
      })),
    notebook: me.evidence.map((id) => card(id, false)).filter((x): x is EvidenceCard => !!x),
    board: s.sharedEvidence.filter((id) => !s.archived.includes(id)).map((id) => card(id, true)).filter((x): x is EvidenceCard => !!x),
    archive: s.archived.map((id) => card(id, true)).filter((x): x is EvidenceCard => !!x).map((c) => ({ ...c, archived: true })),
    log: s.log.filter((e) => e.to === 'both' || e.to === seat).slice(-VIEW_LOG),
    env: s.env.filter((e) => (e.until === 0 || e.until > now) && (!e.location || e.location === me.location)),
    dialogue: dialogueView(ep, s, seat),
    testimonies: testimonyView(ep, s, seat),
    danger: dangerView(ep, s, seat),
    report: s.phase === 'report' || s.phase === 'ending' ? reportView(ep, s) : null,
    result: s.phase === 'ending' && s.result ? resultView(ep, s) : null,
    // 이름표(label)가 있고 아직 안 끝난 타이머만 화면에 표시
    timers: Object.entries(s.timers)
      .filter(([, t]) => t.label && t.deadline > now && s.phase === 'investigation')
      .map(([id, t]) => ({ id, label: t.label!, deadline: t.deadline })),
  };
}

function dialogueView(ep: Episode, s: GameState, seat: Seat): PlayerView['dialogue'] {
  const d = s.players[seat].dialogue;
  const npc = d && ep.npcs.find((n) => n.id === d.npc);
  const node = npc?.dialogue.nodes[d!.node];
  if (!d || !npc || !node || s.npcLocations[npc.id] !== s.players[seat].location) return null;
  const p = s.players[seat];
  const hubSeen = p.hubSeen?.includes(`${npc.id}:${d!.node}`);
  const choices = (node.choices ?? [])
    .filter((c) => evaluate(c.requires, ep, s, seat))
    .map((c, index) => {
      const key = `${npc.id}:${choiceKey(d!.node, c)}`;
      const nav = isNavChoice(npc, c);
      return {
        index,
        label: c.label,
        nav,
        exit: c.next === null && !c.effects?.length,
        asked: !nav && Boolean(p.asked?.includes(key)),
        isNew: !nav && Boolean(hubSeen) && !p.choiceSeen?.includes(key),
      };
    });
  return { npc: npc.id, name: npc.name, choices };
}

/** 두 사람이 알게 된 진술 (수사 보드 공유 정보) */
function testimonyView(ep: Episode, s: GameState, seat: Seat): ViewTestimony[] {
  return ep.npcs.flatMap((n) =>
    (n.testimonies ?? [])
      .filter((t) => testimonyAvailable({ ep, s, actor: seat }, t.id))
      .map((t) => ({ id: t.id, npc: n.id, npcName: n.name, statement: t.statement, contradicted: s.contradicted.includes(t.id) })),
  );
}

function dangerView(ep: Episode, s: GameState, seat: Seat): ViewDanger | null {
  const d = s.danger;
  const dg = d && ep.dangers?.find((x) => x.id === d.id);
  if (!d || !dg) return null;
  const victim = d.victim === seat;
  return {
    title: dg.title,
    role: victim ? 'victim' : 'rescuer',
    text: victim ? dg.victimText : dg.rescuerText,
    deadline: d.deadline,
    rescueLocationName: ep.locations.find((l) => l.id === dg.rescue.location)?.name ?? '',
    canRescue: !victim && s.players[seat].location === dg.rescue.location && evaluate(dg.rescue.requires, ep, s, seat),
    rescueLabel: dg.rescue.label,
    stalls: victim ? (dg.victimActions ?? []).map((v, index) => ({ index, label: v.label, used: d.stallsUsed.includes(index) })) : [],
  };
}

/** 보고서 양식 — 선택지만, 정답은 없음 */
function reportView(ep: Episode, s: GameState): ViewReport {
  const f = ep.report;
  return {
    culprit: {
      prompt: f.culprit.prompt,
      options: f.culprit.options.map((id) => {
        const n = ep.npcs.find((x) => x.id === id);
        return { id, name: n?.name ?? id, sprite: n?.sprite ?? id };
      }),
    },
    motive: { prompt: f.motive.prompt, options: f.motive.options },
    truth: { prompt: f.truth.prompt, options: f.truth.options },
    keyEvidence: f.keyEvidence,
    extra: (f.extra ?? []).map((q) => ({ id: q.id, prompt: q.prompt, options: q.options })),
    draft: s.report.draft,
    signed: s.report.signed,
  };
}

/** 🔓 엔딩 이후에만 정답 공개 */
function resultView(ep: Episode, s: GameState): ViewResult {
  const sol = ep.solution;
  return {
    ...s.result!,
    reveal: {
      culprit: ep.npcs.find((n) => n.id === sol.culprit)?.name ?? sol.culprit,
      motive: ep.report.motive.options.find((o) => o.id === sol.motive)?.text ?? '',
      truth: ep.report.truth.options.find((o) => o.id === sol.truth)?.text ?? '',
      keyEvidence: sol.keyEvidence.map((id) => ep.evidence.find((e) => e.id === id)?.name ?? id),
      extra: Object.fromEntries(
        (ep.report.extra ?? []).map((q) => [q.id, q.options.find((o) => o.id === sol.extra?.[q.id])?.text ?? '']),
      ),
    },
  };
}
