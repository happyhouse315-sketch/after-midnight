/**
 * 게임 엔진 상태·행동·뷰 타입.
 * - GameState  : 🔒 서버 전용 전체 상태 (두 사람의 개인 정보 포함)
 * - PlayerView : 한 플레이어에게 보내도 안전하도록 잘라낸 정보
 * 주의: Deno(Edge Function)에서도 쓰므로 상대 경로 import 에 .ts 확장자를 붙입니다.
 */
import type { EnvironmentFx, Evidence, GamePhase, Seat } from '../episode.ts';

export type Scalar = string | number | boolean;

export interface PlayerState {
  userId: string;
  name: string;
  location: string;
  visited: string[];
  talked: string[];
  evidence: string[]; // 개인 수첩
}

export type LogKind = 'narration' | 'scene' | 'scare' | 'evidence' | 'system' | 'move' | 'share';

export interface LogEntry {
  id: number;
  at: number;
  to: 'both' | Seat;
  kind: LogKind;
  text: string;
  speaker?: string;
  fx?: EnvironmentFx;
}

export interface EnvState {
  fx: EnvironmentFx;
  until: number; // ms epoch. 0 = 계속
  location?: string; // 없으면 건물 전체
}

export interface GameState {
  v: 1;
  episodeId: string;
  episodeVersion: number;
  phase: GamePhase;
  startedAt: number;
  players: Record<Seat, PlayerState>;
  flags: Record<string, Scalar>;
  counters: Record<string, number>;
  unlockedLocations: string[];
  lockedLocations: string[];
  sharedEvidence: string[];
  firedEvents: string[];
  usedInteractions: string[];
  npcLocations: Record<string, string | null>;
  testimonies: string[];
  contradicted: string[];
  actionCount: number;
  env: EnvState[];
  log: LogEntry[];
  logSeq: number;
}

/* ───────── 행동 (클라이언트 → 서버) ───────── */

export type GameAction =
  | { type: 'sync' }
  | { type: 'move'; to: string }
  | { type: 'interact'; object: string; interaction: string }
  | { type: 'share'; evidence: string };

export type ActionError =
  | 'BAD_ACTION'
  | 'CANNOT_MOVE'
  | 'NOT_HERE'
  | 'NO_EVIDENCE'
  | 'ALREADY_SHARED'
  | 'NOT_INVESTIGATION';

/* ───────── 뷰 (서버 → 클라이언트, 플레이어별) ───────── */

export interface EvidenceCard extends Evidence {
  shared: boolean;
}

export interface ViewObject {
  id: string;
  name: string;
  sprite: string;
  pos: [number, number];
  interactions: { id: string; label: string; done: boolean; together: boolean }[];
  done: boolean; // 모든 1회성 조사 완료
}

export interface ViewLocation {
  id: string;
  name: string;
  description: string;
  background: string;
  ambience: EnvironmentFx[];
  dark: boolean;
  objects: ViewObject[];
  npcs: { id: string; name: string; sprite: string; profile: string }[];
  exits: { id: string; name: string; accessible: boolean }[];
}

export interface PlayerView {
  episodeId: string;
  phase: GamePhase;
  serverTime: number;
  me: { seat: Seat; name: string; location: string };
  partner: { seat: Seat; name: string; location: string; locationName: string; together: boolean };
  location: ViewLocation;
  map: { id: string; name: string; visited: boolean; accessible: boolean; here: Seat[] }[];
  notebook: EvidenceCard[];
  board: EvidenceCard[];
  log: LogEntry[];
  env: EnvState[];
}

export interface ActionResult {
  ok: boolean;
  error?: ActionError;
  view: PlayerView;
}
