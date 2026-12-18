/**
 * 편의성 기능 (모든 에피소드 공통) — 시나리오 JSON 을 바꾸지 않고 구조만 보고 동작합니다.
 *  1. 대화: '허브 노드'(첫인사·질문 목록) 자동 판별, 선택지 키, 변경된 대사(variants)
 *  2. 추리 보드 자동 정리: 더 이상 쓰이지 않는 조합 재료를 기록철로
 */
import type { Condition, DialogueChoice, DialogueNode, Episode, Npc, Seat, Text } from '../episode.ts';
import { evaluate, isAccessible } from './conditions.ts';
import type { GameState } from './types.ts';

/* ───────── 1. 대화 ───────── */

const hubCache = new WeakMap<Npc, Set<string>>();

/**
 * 허브 노드 = 질문 목록으로 '되돌아오는' 노드.
 *  - 대화 시작 노드
 *  - 서로 다른 두 곳 이상에서 이어지는 노드 (예: 모든 답변의 "다른 것을 묻는다"가 가리키는 곳)
 *  - 노드에 "hub": true / false 를 쓰면 직접 지정
 * 허브의 대사는 플레이어당 처음 한 번만 출력하고, 이후에는 질문 목록만 보여줍니다.
 */
export function hubsOf(npc: Npc): Set<string> {
  const hit = hubCache.get(npc);
  if (hit) return hit;
  const nodes = npc.dialogue.nodes;
  const sources = new Map<string, Set<string>>();
  const link = (from: string, to: string | null | undefined) => {
    if (!to) return;
    if (!sources.has(to)) sources.set(to, new Set());
    sources.get(to)!.add(from);
  };
  for (const [id, n] of Object.entries(nodes)) {
    link(id, n.next);
    for (const c of n.choices ?? []) link(id, c.next);
  }
  const hubs = new Set<string>([npc.dialogue.start]);
  for (const [to, from] of sources) if (from.size >= 2) hubs.add(to);
  for (const [id, n] of Object.entries(nodes)) {
    if (n.hub === true) hubs.add(id);
    if (n.hub === false) hubs.delete(id);
  }
  hubCache.set(npc, hubs);
  return hubs;
}

/** 선택지의 안정적인 키 (requires 로 목록이 바뀌어도 같은 선택지는 같은 키) */
export const choiceKey = (node: string, c: DialogueChoice) => `${node}>${c.next ?? '-'}:${c.label}`;

/** 이동용 선택지("다른 것을 묻는다", "됐습니다" 등): 허브로 돌아가거나 대화를 끝내고, 효과가 없음 */
export const isNavChoice = (npc: Npc, c: DialogueChoice) => !c.effects?.length && (c.next === null || hubsOf(npc).has(c.next));

/** 사건 진행에 따라 바뀐 대사: variants 중 조건이 맞는 첫 번째, 없으면 기본 text */
export function nodeText(ep: Episode, s: GameState, seat: Seat, node: DialogueNode): { text: Text; variant: number } {
  const i = node.variants?.findIndex((v) => evaluate(v.when, ep, s, seat)) ?? -1;
  return i >= 0 ? { text: node.variants![i].text, variant: i + 1 } : { text: node.text, variant: 0 };
}

/* ───────── 2. 추리 보드 자동 정리 ───────── */

/** 조건식(또는 어떤 객체 트리) 안에 이 증거를 요구하는 부분이 있는가 */
function refs(tree: unknown, id: string): boolean {
  if (!tree || typeof tree !== 'object') return false;
  if (Array.isArray(tree)) return tree.some((x) => refs(x, id));
  const o = tree as Record<string, unknown>;
  if (o.hasEvidence === id) return true;
  return Object.values(o).some((v) => refs(v, id));
}

/**
 * 이 증거가 앞으로도 쓰일 가능성이 있는가 (보수적으로 판단: 애매하면 '필요')
 * 아직 해금되지 않은 조합·진술·분기까지 모두 봅니다.
 */
export function evidenceNeeded(ep: Episode, s: GameState, id: string): boolean {
  // 아직 하지 않은 조합의 재료
  if (ep.combinations?.some((c) => !s.usedCombinations.includes(c.id) && c.inputs.includes(id))) return true;
  for (const n of ep.npcs) {
    // 아직 무너뜨리지 않은 진술의 반박 증거 / 진술 해금 조건
    for (const t of n.testimonies ?? []) {
      if (!s.contradicted.includes(t.id) && t.contradictedBy.includes(id)) return true;
      if (!s.testimonies.includes(t.id) && refs(t.availableWhen, id)) return true;
    }
    // 효과가 있는 증거 제시 반응 (대사만 있는 반응은 제외)
    if (n.presentReactions?.some((r) => r.evidence === id && (r.effects?.length || refs(r.requires, id)))) return true;
    // 대화 선택지·변경 대사의 조건
    for (const node of Object.values(n.dialogue.nodes)) {
      if (node.choices?.some((c) => refs(c.requires, id))) return true;
      if (node.variants?.some((v) => refs(v.when, id))) return true;
    }
  }
  for (const loc of ep.locations) {
    if (refs(loc.unlockWhen, id) && !isAccessible(ep, s, loc.id, 'p1')) return true;
    for (const o of loc.objects) {
      if (refs(o.visibleWhen, id)) return true;
      for (const it of o.interactions) {
        const usedUp = it.once && s.usedInteractions.includes(`${o.id}/${it.id}`);
        if (!usedUp && refs(it.requires, id)) return true;
      }
    }
  }
  for (const ev of ep.events ?? []) {
    const done = (ev.once ?? true) && s.firedEvents.includes(ev.id);
    if (!done && refs(ev.when, id)) return true;
  }
  if (ep.dangers?.some((d) => refs(d.rescue.requires as Condition | undefined, id))) return true;
  if (ep.endings.some((e) => refs(e.when, id))) return true;
  return false;
}

/**
 * 조합에 이미 쓰인 재료 중 보드에 남아 있고 더 이상 필요 없는 것을 기록철로 옮김.
 * 증거 자체(획득 기록)는 지우지 않으므로 기록철에서 다시 보고, 제시·조합·보고서에도 그대로 쓸 수 있습니다.
 * @returns 이번에 보관된 증거 id
 */
export function sweepArchive(ep: Episode, s: GameState): string[] {
  const usedInputs = new Set(
    (ep.combinations ?? []).filter((c) => s.usedCombinations.includes(c.id)).flatMap((c) => c.inputs),
  );
  const moved: string[] = [];
  for (const id of usedInputs) {
    if (!s.sharedEvidence.includes(id) || s.archived.includes(id)) continue;
    if (evidenceNeeded(ep, s, id)) continue;
    s.archived.push(id);
    moved.push(id);
  }
  return moved;
}

export const ARCHIVE_MESSAGE = '더 이상 필요하지 않은 증거를 기록철에 보관했다.';
