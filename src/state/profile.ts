import type { PlayerProfile } from '@shared/player';
import { backend } from '../net';
import { DEFAULT_DETECTIVES } from '../pixel/character';

/**
 * 내 캐릭터(이름+외형)를 기기에 저장.
 * 로컬 테스트 모드에서는 탭마다 다른 캐릭터를 쓰도록 sessionStorage 사용.
 */
const KEY = 'am-profile';
const store = () => (backend.kind === 'local' ? sessionStorage : localStorage);

export function loadProfile(): PlayerProfile | null {
  try {
    const raw = store().getItem(KEY);
    return raw ? (JSON.parse(raw) as PlayerProfile) : null;
  } catch {
    return null;
  }
}

export function saveProfile(p: PlayerProfile) {
  store().setItem(KEY, JSON.stringify(p));
}

/** 저장된 캐릭터가 없으면 좌석에 맞는 기본 수사관 */
export function profileFor(seat: 'p1' | 'p2'): PlayerProfile {
  const saved = loadProfile();
  if (saved) return saved;
  const d = DEFAULT_DETECTIVES[seat === 'p1' ? 0 : 1];
  return { name: d.name, appearance: { ...d.appearance } };
}
