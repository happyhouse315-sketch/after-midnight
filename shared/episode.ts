/**
 * AFTER MIDNIGHT — 에피소드(시나리오) 데이터 규격 v1
 *
 * 이 파일은 "엔진이 이해하는 시나리오의 모양"을 정의합니다.
 * - 클라이언트(브라우저), 서버(Supabase Edge Function), 검증 스크립트가 함께 사용합니다.
 * - 실제 사건 내용은 scenarios/<id>/episode.json 에만 존재합니다. 엔진 코드에 사건 내용을 하드코딩하지 않습니다.
 * - JSON Schema(schema/episode.schema.json)와 내용이 같도록 유지하세요.
 *
 * 자세한 설명: docs/SCENARIO_SPEC.md
 */

export const SPEC_VERSION = 1 as const;

/* ───────────── 공통 ───────────── */

/** 플레이어 좌석. p1 = 방장, p2 = 참가자 */
export type Seat = 'p1' | 'p2';

/** 효과의 대상. actor = 행동한 사람, partner = 상대방, both = 두 사람 모두(공동 정보) */
export type Target = 'actor' | 'partner' | 'both' | Seat;

/** 텍스트. 문자열 하나 또는 좌석별로 다른 텍스트(개별 정보) */
export type Text = string | { both?: string; p1?: string; p2?: string };

/* ───────────── 조건식 ───────────── */

export type Condition =
  | { all: Condition[] }
  | { any: Condition[] }
  | { not: Condition }
  | { flag: string; eq?: string | number | boolean } // eq 생략 시 truthy 검사
  | { counter: string; gte?: number; lte?: number; eq?: number }
  | { hasEvidence: string; holder?: 'any' | 'shared' | Seat } // 기본 any
  | { visited: string; by?: 'any' | 'both' | Seat }
  | { talked: string; by?: 'any' | 'both' | Seat }
  | { contradicted: string } // 진술 id
  | { eventFired: string }
  | { together: true } // 두 사람이 같은 장소에 있음
  | { at: string; who?: 'actor' | 'partner' | 'both' } // 장소 id
  | { phase: GamePhase }
  | { timerExpired: string } // 시작된 타이머의 시간이 다 됨
  | { timerRunning: string }
  | { seat: Seat }; // 행동하는 사람이 이 좌석일 때 (좌석별 역할 분담)

export type GamePhase = 'investigation' | 'report' | 'ending';

/* ───────────── 효과 ───────────── */

export type Effect =
  | { type: 'giveEvidence'; evidence: string; to?: Target } // 기본 actor
  | { type: 'shareEvidence'; evidence: string } // 개별 → 공동 이동
  | { type: 'removeEvidence'; evidence: string }
  | { type: 'setFlag'; flag: string; value?: string | number | boolean }
  | { type: 'addCounter'; counter: string; amount?: number }
  | { type: 'unlockLocation'; location: string }
  | { type: 'lockLocation'; location: string }
  | { type: 'moveNpc'; npc: string; to: string | null } // null = 실종/퇴장
  | { type: 'unlockTestimony'; testimony: string }
  | { type: 'playScene'; scene: string; to?: Target }
  | { type: 'message'; text: Text; to?: Target; style?: 'normal' | 'whisper' | 'system' | 'scare' }
  | { type: 'fireEvent'; event: string }
  | { type: 'environment'; fx: EnvironmentFx; location?: string; duration?: number } // duration: 초
  | { type: 'movePlayer'; who: Target; to: string }
  | { type: 'danger'; danger: string; who: Target } // 동료 구조 이벤트 시작
  | { type: 'setPhase'; phase: GamePhase }
  | { type: 'startTimer'; timer: string; seconds: number; label?: string } // 화면에 카운트다운 표시(label 있을 때)
  | { type: 'clearTimer'; timer: string }
  | { type: 'resolveDanger'; success: boolean }; // 진행 중인 구조 이벤트를 강제로 끝냄 (NPC 가 대신 구조 등)

export type EnvironmentFx = 'blackout' | 'flicker' | 'rain' | 'thunder' | 'heavyRain' | 'silence' | 'heartbeat' | 'snow' | 'heavySnow';

/* ───────────── 메타 (공개 정보) ───────────── */

export interface EpisodeMeta {
  id: string; // 영문 소문자/숫자/하이픈. 폴더 이름과 같아야 함
  title: string;
  subtitle?: string;
  synopsis: string; // 로비에 노출되는 소개글. 스포일러 금지
  estimatedMinutes: [number, number];
  difficulty: 1 | 2 | 3 | 4 | 5;
  tags?: string[];
  contentWarnings?: string[];
  cover?: string; // 이미지 경로(선택)
  order?: number; // 목록 순서 (작을수록 위)
  badge?: string; // 목록 배지 (예: 본편, 튜토리얼)
  author?: string;
  version: number; // 수정할 때마다 올림 → 진행 중인 세이브와 호환성 판단
}

/* ───────────── 본문 ───────────── */

export interface Episode {
  specVersion: typeof SPEC_VERSION;
  meta: EpisodeMeta;
  setup: Setup;
  locations: Location[];
  evidence: Evidence[];
  combinations?: Combination[];
  npcs: Npc[];
  scenes?: Record<string, Scene>;
  events?: GameEvent[];
  dangers?: Danger[];
  report: ReportForm;
  solution: Solution; // 🔒 서버 전용
  endings: Ending[];
}

export interface Setup {
  startLocation: string;
  openingScene?: string;
  initialFlags?: Record<string, string | number | boolean>;
  initialEvidence?: { both?: string[]; p1?: string[]; p2?: string[] };
  /** 좌석별 개별 브리핑 — 서로 다른 정보를 쥐고 시작하게 하면 대화가 생깁니다 */
  briefing?: { both?: string; p1?: string; p2?: string };
}

export interface Location {
  id: string;
  name: string;
  description: Text;
  /** 배경 타일셋/이미지 키. 엔진의 에셋 레지스트리에서 찾음 */
  background: string;
  ambience?: EnvironmentFx[];
  exits: string[]; // 연결된 장소 id
  locked?: boolean; // 처음에 잠김. unlockLocation 효과나 unlockWhen 으로 해금
  hidden?: boolean; // 잠겨 있는 동안 출구 목록·지도에 아예 표시하지 않음 (숨겨진 방)
  unlockWhen?: Condition;
  dark?: boolean; // 손전등 등 조건 없이는 오브젝트 일부가 보이지 않음
  objects: GameObject[];
}

export interface GameObject {
  id: string;
  name: string;
  sprite: string;
  /** 장소 화면 위 좌표 (0~100, 퍼센트) */
  pos: [number, number];
  visibleWhen?: Condition;
  interactions: Interaction[];
}

export interface Interaction {
  id: string;
  label: string; // "조사하기", "서랍을 연다" 등
  requires?: Condition;
  /** solo: 혼자 가능 / together: 두 사람이 같은 장소에 있어야 함 */
  mode?: 'solo' | 'together';
  once?: boolean; // 한 번만 실행(두 사람 합산)
  text: Text;
  effects?: Effect[];
  /** 조건 불충족 시 보여줄 힌트 */
  lockedText?: Text;
}

export interface Evidence {
  id: string;
  name: string;
  icon: string;
  category: 'item' | 'document' | 'photo' | 'testimony' | 'record' | 'other';
  description: string;
  /** 자세히 보기에서 추가로 보이는 텍스트 */
  details?: string;
  /**
   * 증거 이미지 키 — scenarios/<에피소드>/images/<키>.(png|jpg|jpeg|webp) 파일.
   * 키만 카드에 실리고, 그림은 이 증거를 가진 플레이어만 따로 받아 갑니다.
   * 파일이 없으면 글 설명만 보입니다(파일을 넣고 다시 업로드하면 바로 적용).
   */
  image?: string;
}

export interface Combination {
  id: string;
  inputs: [string, string] | string[]; // 2개 이상, 순서 무관
  /** 조합을 시도할 수 있는 공간: shared = 공동 수사 보드에 있어야 함 */
  where?: 'shared' | 'any';
  text: Text;
  effects: Effect[];
}

export interface Npc {
  id: string;
  name: string;
  sprite: string;
  portrait?: string;
  profile: string; // 수사 보드 인물 카드에 보이는 공개 정보
  location: string | null; // 시작 위치. null = 처음엔 등장하지 않음
  suspect?: boolean;
  dialogue: Dialogue;
  testimonies?: Testimony[];
  presentReactions?: PresentReaction[];
  /** 반응이 정의되지 않은 증거를 제시했을 때 */
  defaultPresentText?: string;
}

export interface Dialogue {
  start: string;
  nodes: Record<string, DialogueNode>;
}

export interface DialogueNode {
  speaker?: string; // 생략 시 NPC 이름
  text: Text;
  /** 사건 진행에 따라 바뀌는 대사. 조건이 맞는 첫 번째가 쓰이고, 바뀐 대사는 플레이어당 한 번만 출력 */
  variants?: { when: Condition; text: Text }[];
  /** 질문 목록 노드인지 직접 지정 (생략 시 엔진이 구조로 자동 판별) */
  hub?: boolean;
  effects?: Effect[];
  choices?: DialogueChoice[];
  next?: string; // 선택지 없이 이어지는 노드
}

export interface DialogueChoice {
  label: string;
  next: string | null; // null = 대화 종료
  requires?: Condition;
  effects?: Effect[];
}

/** 진술 — 수사 보드에 기록되고, 증거로 모순을 찌를 수 있음 */
export interface Testimony {
  id: string;
  statement: string;
  /** 생략 시 대화 노드 등에서 unlockTestimony 로 해금 */
  availableWhen?: Condition;
  /** 이 중 하나를 제시하면 모순 성립. 빈 배열 = 사실인 진술(함정용) */
  contradictedBy: string[];
  onContradict?: { text: Text; effects?: Effect[] };
  onWrong?: { text: Text; effects?: Effect[] };
}

export interface PresentReaction {
  evidence: string;
  requires?: Condition;
  text: Text;
  effects?: Effect[];
}

export interface Scene {
  lines: { speaker?: string; text: Text; fx?: EnvironmentFx }[];
  effects?: Effect[];
}

/** 돌발 이벤트 — 정전, 실종, 추가 피해자 등 */
export interface GameEvent {
  id: string;
  trigger:
    | { type: 'condition' } // 상태가 바뀔 때마다 when 검사
    | { type: 'actions'; count: number } // 누적 행동 수
    | { type: 'enter'; location: string }
    | { type: 'timer'; seconds: number }; // 조사 단계 시작 후 경과(서버 시간)
  when?: Condition;
  once?: boolean; // 기본 true
  effects: Effect[];
}

/** 협력 구조 이벤트 — 한 명이 위험에 빠지고 다른 한 명이 구해야 함 */
export interface Danger {
  id: string;
  title: string;
  victimText: string; // 위험에 빠진 사람에게
  rescuerText: string; // 구하러 가야 하는 사람에게
  timeLimit: number; // 초
  /** 구조 방법: 특정 장소로 가서 특정 상호작용 / 특정 증거 사용 */
  rescue: { location: string; label: string; requires?: Condition };
  /** 위험에 빠진 쪽도 할 수 있는 행동(시간 벌기 등) */
  victimActions?: { label: string; text: string; addSeconds?: number; effects?: Effect[] }[];
  onSuccess: Effect[];
  onFail: Effect[];
}

/* ───────────── 최종 보고서 ───────────── */

export interface ReportForm {
  culprit: { prompt: string; options: string[] }; // NPC id 목록
  motive: { prompt: string; options: ReportOption[] };
  truth: { prompt: string; options: ReportOption[] };
  keyEvidence: { prompt: string; pick: number }; // 공동 보드의 증거 중 n개 선택
  /** 추가 문항 (선택). 동기·전말 뒤, 결정적 증거 앞에 순서대로 나옵니다 */
  extra?: ReportQuestion[];
}

export interface ReportQuestion {
  id: string; // culprit/motive/truth/keyEvidence 와 겹치면 안 됨
  prompt: string;
  options: ReportOption[];
}

export interface ReportOption {
  id: string;
  text: string;
}

/** 🔒 정답 — 서버에서만 읽음. 클라이언트로 절대 전송하지 않음 */
export interface Solution {
  culprit: string;
  motive: string;
  truth: string;
  keyEvidence: string[]; // 이 중 몇 개를 맞혔는지로 채점
  /** 추가 문항 정답 { 문항 id: 보기 id } */
  extra?: Record<string, string>;
  /** 기본 40/20/20/20, 추가 문항은 각 10. 합계로 나눠 100점 만점으로 환산 */
  weights?: { culprit?: number; motive?: number; truth?: number; keyEvidence?: number; extra?: Record<string, number> };
}

export interface Ending {
  id: string;
  title: string;
  /** 높은 것부터 검사해 처음 만족하는 엔딩 선택 */
  priority: number;
  when: EndingCondition;
  scene: string;
  /** 본 장면 뒤에 조건이 맞는 장면을 순서대로 이어 붙임 (플레이어가 밝혀낸 내용에 따라 마무리 문장 분기) */
  epilogue?: { when: EndingCondition; scene: string }[];
}

export type EndingCondition =
  | Condition
  | { score: { gte?: number; lte?: number } } // 0~100
  | { culpritCorrect: boolean }
  | { correct: string; eq?: boolean } // 보고서 문항(culprit/motive/truth/추가 문항 id)을 맞혔는지
  | { all: EndingCondition[] }
  | { any: EndingCondition[] };

/* ───────────── 공개/비공개 분리 ───────────── */

/** 로비에서 클라이언트가 받는 정보 — 사건 내용은 하나도 들어있지 않음 */
export type PublicEpisodeMeta = EpisodeMeta;

export function toPublicMeta(ep: Episode): PublicEpisodeMeta {
  return { ...ep.meta };
}
