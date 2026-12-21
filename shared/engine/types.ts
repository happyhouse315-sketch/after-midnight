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
  dialogue?: { npc: string; node: string } | null; // 진행 중인 대화
  // ── 편의성 기록 (플레이어별, 새 게임이면 비어서 시작) ──
  talkSeen?: string[]; // 이미 출력된 대사 `npc:node:variant`
  asked?: string[]; // 이미 한 질문 `npc:choiceKey`
  choiceSeen?: string[]; // 목록에서 이미 본 질문 (NEW 판정)
  hubSeen?: string[]; // 질문 목록을 한 번 이상 본 노드 `npc:node`
  examined?: Record<string, { r: 'done' | 'locked'; text: string }>; // 조사 기록 `object/interaction`
}

export interface DangerState {
  id: string;
  victim: Seat;
  deadline: number;
  stallsUsed: number[];
}

export interface ReportDraft {
  culprit?: string;
  motive?: string;
  truth?: string;
  keyEvidence: string[];
  /** 추가 문항 답 { 문항 id: 보기 id } */
  extra?: Record<string, string>;
}

export interface ResultState {
  endingId: string;
  title: string;
  score: number;
  culprit: boolean;
  motive: boolean;
  truth: boolean;
  keyHit: number;
  keyTotal: number;
  /** 추가 문항 정답 여부 */
  extra?: Record<string, boolean>;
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
  // 3·4단계 (이전 세이브에는 없을 수 있음 → normalize 에서 채움)
  usedCombinations: string[];
  danger: DangerState | null;
  report: { draft: ReportDraft; signed: Seat[] };
  result: ResultState | null;
  timers: Record<string, { deadline: number; label?: string }>;
  archived: string[]; // 공동 보드에서 기록철로 옮긴 증거 (데이터는 sharedEvidence 에 그대로 남음)
}

/* ───────── 행동 (클라이언트 → 서버) ───────── */

export type GameAction =
  | { type: 'sync' }
  | { type: 'move'; to: string }
  | { type: 'interact'; object: string; interaction: string }
  | { type: 'share'; evidence: string }
  | { type: 'talk'; npc: string }
  | { type: 'choose'; index: number }
  | { type: 'leaveTalk' }
  | { type: 'present'; npc: string; evidence: string; testimony?: string }
  | { type: 'combine'; evidence: string[] }
  | { type: 'rescue' }
  | { type: 'stall'; index: number }
  | { type: 'openReport' }
  | { type: 'closeReport' }
  | { type: 'reportEdit'; field: string; value: string } // culprit | motive | truth | 추가 문항 id
  | { type: 'reportEvidence'; evidence: string[] }
  | { type: 'sign'; value: boolean };

export type ActionError =
  | 'BAD_ACTION'
  | 'CANNOT_MOVE'
  | 'NOT_HERE'
  | 'NO_EVIDENCE'
  | 'ALREADY_SHARED'
  | 'NOT_INVESTIGATION'
  | 'NPC_NOT_HERE'
  | 'NOT_TALKING'
  | 'IN_DANGER'
  | 'NO_DANGER'
  | 'BAD_REPORT'
  | 'NOT_REPORT';

/* ───────── 뷰 (서버 → 클라이언트, 플레이어별) ───────── */

export interface EvidenceCard extends Evidence {
  shared: boolean;
  archived?: boolean;
}

export interface ViewObject {
  id: string;
  name: string;
  sprite: string;
  pos: [number, number];
  interactions: {
    id: string;
    label: string;
    done: boolean;
    together: boolean;
    /** 나 기준: new 처음 / seen 이미 결과를 봄 / locked 시도했지만 막힘 / retry 막혔었는데 지금은 가능 */
    status: 'new' | 'seen' | 'locked' | 'retry';
    record?: string; // 내가 마지막으로 본 결과 (다시 보기용)
  }[];
  done: boolean; // 모든 1회성 조사 완료
  /** 나 기준 오브젝트 상태 */
  state: 'new' | 'partial' | 'seen' | 'retry';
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

export interface ViewTestimony {
  id: string;
  npc: string;
  npcName: string;
  statement: string;
  contradicted: boolean;
}

export interface ViewDanger {
  title: string;
  role: 'victim' | 'rescuer';
  text: string;
  deadline: number;
  rescueLocationName: string;
  canRescue: boolean; // 구조할 사람이 구조 장소에 있음
  rescueLabel: string;
  stalls: { index: number; label: string; used: boolean }[];
}

export interface ViewReport {
  culprit: { prompt: string; options: { id: string; name: string; sprite: string }[] };
  motive: { prompt: string; options: { id: string; text: string }[] };
  truth: { prompt: string; options: { id: string; text: string }[] };
  keyEvidence: { prompt: string; pick: number };
  extra: { id: string; prompt: string; options: { id: string; text: string }[] }[];
  draft: ReportDraft;
  signed: Seat[];
}

export interface ViewResult extends ResultState {
  reveal: { culprit: string; motive: string; truth: string; keyEvidence: string[]; extra?: Record<string, string> };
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
  dialogue: {
    npc: string;
    name: string;
    choices: { index: number; label: string; asked: boolean; isNew: boolean; nav: boolean; exit: boolean }[];
  } | null;
  archive: EvidenceCard[]; // 기록철 (공동)
  testimonies: ViewTestimony[];
  danger: ViewDanger | null;
  report: ViewReport | null;
  result: ViewResult | null;
  timers: { id: string; label: string; deadline: number }[];
}

export interface ActionResult {
  ok: boolean;
  error?: ActionError;
  view: PlayerView;
}
