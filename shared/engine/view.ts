/**
 * 플레이어별 뷰 생성 — "이 사람이 지금 알아도 되는 것"만 담습니다.
 * 들어가지 않는 것: 미발견 증거, 상대의 개인 수첩, 효과·조건 규칙, 조합 결과, 정답, 상대만 본 텍스트
 */
import type { Episode, Seat } from '../episode.ts';
import { evaluate, isAccessible, other, resolveText } from './conditions.ts';
import type { EvidenceCard, GameState, PlayerView } from './types.ts';

const VIEW_LOG = 150;

export function buildView(ep: Episode, s: GameState, seat: Seat, now: number): PlayerView {
  const me = s.players[seat];
  const pSeat = other(seat);
  const partner = s.players[pSeat];
  const locById = (id: string) => ep.locations.find((l) => l.id === id)!;
  const loc = locById(me.location);

  const card = (id: string, shared: boolean): EvidenceCard | null => {
    const ev = ep.evidence.find((e) => e.id === id);
    return ev ? { ...ev, shared } : null;
  };

  // 지도: 두 사람 중 누군가 가본 곳 + 지금 장소에서 이어진 곳
  const known = new Set([...me.visited, ...partner.visited, ...loc.exits, partner.location]);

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
          const interactions = o.interactions.map((i) => ({
            id: i.id,
            label: i.label,
            done: Boolean(i.once && s.usedInteractions.includes(`${o.id}/${i.id}`)),
            together: i.mode === 'together',
          }));
          return {
            id: o.id,
            name: o.name,
            sprite: o.sprite,
            pos: o.pos,
            interactions,
            done: o.interactions.every((i) => i.once) && interactions.every((i) => i.done),
          };
        }),
      npcs: ep.npcs
        .filter((n) => s.npcLocations[n.id] === loc.id)
        .map((n) => ({ id: n.id, name: n.name, sprite: n.sprite, profile: n.profile })),
      exits: loc.exits.map((id) => ({ id, name: locById(id).name, accessible: isAccessible(ep, s, id, seat) })),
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
    board: s.sharedEvidence.map((id) => card(id, true)).filter((x): x is EvidenceCard => !!x),
    log: s.log.filter((e) => e.to === 'both' || e.to === seat).slice(-VIEW_LOG),
    env: s.env.filter((e) => (e.until === 0 || e.until > now) && (!e.location || e.location === me.location)),
  };
}
