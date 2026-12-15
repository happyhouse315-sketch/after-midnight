/** 방/플레이어 관련 공용 타입 — 클라이언트와 서버가 함께 사용 */

export type HairStyle = 'short' | 'swept' | 'slick' | 'long';
export type CoatStyle = 'trench' | 'long' | 'jacket';
export type Accessory = 'none' | 'glasses' | 'scarf' | 'hat';

export interface Appearance {
  hair: HairStyle;
  hairColor: number; // 팔레트 인덱스
  skin: number;
  coat: CoatStyle;
  coatColor: number;
  tieColor: number;
  accessory: Accessory;
}

export interface PlayerProfile {
  name: string;
  appearance: Appearance;
}

export type RoomStatus = 'lobby' | 'playing' | 'finished';

export interface RoomPlayer {
  userId: string;
  seat: 'p1' | 'p2';
  name: string;
  appearance: Appearance;
  ready: boolean;
  online: boolean;
}

export interface RoomSnapshot {
  id: string;
  code: string;
  hostId: string;
  episodeId: string;
  status: RoomStatus;
  players: RoomPlayer[];
}

export const NAME_MAX = 10;

export function sanitizeName(raw: string): string {
  return raw.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, NAME_MAX);
}
