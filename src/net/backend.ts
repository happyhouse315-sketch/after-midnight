import type { EpisodeMeta } from '@shared/episode';
import type { PlayerProfile, RoomSnapshot } from '@shared/player';

/**
 * 네트워크 백엔드 추상화.
 * 화면 코드는 이 인터페이스만 사용합니다 → Supabase 를 다른 서비스로 바꿔도 화면은 그대로.
 *  - SupabaseBackend : 실제 온라인 플레이
 *  - LocalBackend    : 같은 브라우저 탭끼리 통신 (개발·테스트용, 서버 불필요)
 */
export interface Backend {
  readonly kind: 'supabase' | 'local';
  /** 익명 로그인. 같은 기기에서는 같은 userId 를 돌려줌(재접속) */
  init(): Promise<string>;
  userId(): string;
  listEpisodes(): Promise<EpisodeMeta[]>;
  createRoom(episodeId: string, me: PlayerProfile): Promise<RoomSnapshot>;
  joinRoom(code: string, me: PlayerProfile): Promise<RoomSnapshot>;
  getRoom(code: string): Promise<RoomSnapshot>;
  updateMe(roomId: string, me: PlayerProfile, ready: boolean): Promise<void>;
  startGame(roomId: string): Promise<void>;
  leaveRoom(roomId: string): Promise<void>;
  /**
   * 방 구독. 변경될 때마다 최신 스냅샷(온라인 여부 포함)을 콜백으로 전달.
   * 반환값을 호출하면 구독 해제.
   */
  subscribeRoom(room: RoomSnapshot, onChange: (room: RoomSnapshot) => void, onStatus?: (s: ConnectionStatus) => void): () => void;
}

export type ConnectionStatus = 'connecting' | 'online' | 'reconnecting' | 'offline';

/** 서버 오류 코드 → 사용자 메시지 */
export const ERROR_MESSAGES: Record<string, string> = {
  ROOM_NOT_FOUND: '방을 찾을 수 없습니다. 초대 코드를 확인해 주세요.',
  ROOM_FULL: '이미 두 명의 수사관이 배정된 방입니다.',
  ROOM_IN_PROGRESS: '이미 수사가 시작된 방입니다.',
  EPISODE_NOT_FOUND: '에피소드를 찾을 수 없습니다.',
  NOT_HOST: '방장만 수사를 시작할 수 있습니다.',
  NEED_TWO_PLAYERS: '수사관 두 명이 모여야 시작할 수 있습니다.',
  NOT_READY: '두 사람 모두 준비 완료해야 합니다.',
  NOT_IN_LOBBY: '대기실 상태가 아닙니다.',
  INVALID_NAME: '이름은 1~10자로 입력해 주세요.',
  INVALID_APPEARANCE: '캐릭터 정보가 올바르지 않습니다.',
  NOT_AUTHENTICATED: '접속 정보가 만료되었습니다. 새로고침해 주세요.',
};

export class GameError extends Error {
  constructor(public code: string) {
    super(ERROR_MESSAGES[code] ?? code);
  }
}

export function toGameError(e: unknown): GameError {
  if (e instanceof GameError) return e;
  const msg = (e as { message?: string })?.message ?? String(e);
  const code = Object.keys(ERROR_MESSAGES).find((k) => msg.includes(k));
  return new GameError(code ?? msg);
}
