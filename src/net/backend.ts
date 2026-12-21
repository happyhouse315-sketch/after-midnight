import type { EpisodeMeta } from '@shared/episode';
import type { PlayerProfile, RoomSnapshot } from '@shared/player';
import type { ActionResult, GameAction, PlayerView } from '@shared/engine/types';

export interface ChatMessage {
  id: number;
  userId: string;
  body: string;
  at: string; // ISO
  pending?: boolean; // 화면에 먼저 표시한, 아직 서버 확인 전 메시지
}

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

  /* ── 2단계: 게임 ── */
  /** 행동 전송. 판정은 서버(로컬 모드에서는 이 탭)의 엔진이 합니다 */
  gameAction(room: RoomSnapshot, action: GameAction): Promise<ActionResult>;
  /** 내 현재 뷰 (없으면 게임 초기화) */
  getView(room: RoomSnapshot): Promise<PlayerView>;
  /** 내 뷰가 바뀔 때마다 콜백 (상대의 행동 포함) */
  subscribeGame(room: RoomSnapshot, onView: (v: PlayerView) => void): () => void;
  /**
   * 증거 이미지 (data URL 또는 URL). 내가 가진 증거일 때만 받을 수 있고,
   * 아직 이미지가 준비되지 않았으면 null → 화면은 글 설명만 보여줌.
   */
  evidenceImage(room: RoomSnapshot, evidenceId: string): Promise<string | null>;
  loadChat(roomId: string): Promise<ChatMessage[]>;
  sendChat(roomId: string, body: string): Promise<void>;
  subscribeChat(roomId: string, onMessage: (m: ChatMessage) => void): () => void;
}

export const CHAT_MAX = 300;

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
  NOT_MEMBER: '이 방의 수사관이 아닙니다.',
  NOT_PLAYING: '수사가 진행 중인 방이 아닙니다.',
  CANNOT_MOVE: '그쪽으로는 갈 수 없습니다.',
  NOT_HERE: '지금 있는 장소에서는 할 수 없습니다.',
  NO_EVIDENCE: '가지고 있지 않은 증거입니다.',
  ALREADY_SHARED: '이미 공동 보드에 있는 증거입니다.',
  NOT_INVESTIGATION: '지금은 조사할 수 없습니다.',
  BAD_ACTION: '알 수 없는 행동입니다.',
  CONFLICT: '동시에 너무 많은 행동이 들어왔습니다. 다시 시도해 주세요.',
  SERVER_ERROR: '서버 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.',
  FUNCTION_MISSING: '게임 서버 함수(game-action)가 아직 배포되지 않았습니다.',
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
