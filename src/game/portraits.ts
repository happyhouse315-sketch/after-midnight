import type { Appearance } from '@shared/player';
import { DEFAULT_DETECTIVES } from '../pixel/character';
import doyun from '../assets/portraits/doyun.webp';
import jiheon from '../assets/portraits/jiheon.webp';

/**
 * 대화창 초상화
 *  - 주인공: 기본 외형(한도윤/서지헌 프리셋)과 완전히 같을 때만 표시. 이름은 바꿔도 됨.
 *    외형을 커스터마이즈하면 그림과 안 맞으므로 초상화 없이 이름만 표시한다.
 *  - NPC: 이름 → 그림. (용의자 초상화가 생기면 여기에 추가)
 */
const DETECTIVE_PORTRAITS = [doyun, jiheon]; // DEFAULT_DETECTIVES 순서
const NPC_PORTRAITS: Record<string, string> = {};

const same = (a: Appearance, b: Appearance) =>
  (Object.keys(b) as (keyof Appearance)[]).every((k) => a[k] === b[k]);

export function detectivePortrait(appearance?: Appearance): string | undefined {
  if (!appearance) return undefined;
  const i = DEFAULT_DETECTIVES.findIndex((d) => same(appearance, d.appearance));
  return i >= 0 ? DETECTIVE_PORTRAITS[i] : undefined;
}

type Who = { name: string; appearance: Appearance } | null | undefined;

/** 화자 이름으로 초상화 찾기 (플레이어 이름 우선, 그다음 NPC) */
export function portraitFor(speaker: string | undefined, players: Who[]): string | undefined {
  if (!speaker) return undefined;
  const p = players.find((x) => x && x.name === speaker);
  if (p) return detectivePortrait(p.appearance);
  return NPC_PORTRAITS[speaker];
}
