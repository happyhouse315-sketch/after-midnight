/**
 * game-action 핵심 로직 (DB 접근은 GameDb 인터페이스로 분리 → Node 에서도 테스트 가능)
 * 흐름: 권한 확인 → 상태 읽기(없으면 생성) → 엔진 실행 → rev 검사하며 저장 → 두 사람의 뷰 갱신
 * ../_shared 는 배포 직전 shared/ 를 복사해서 만들어집니다 (npm run functions:prepare)
 */
import type { Episode, Seat } from '../_shared/episode.ts';
import { applyAction, buildView, createInitialState } from '../_shared/engine/index.ts';
import type { GameAction, GameState, PlayerView } from '../_shared/engine/index.ts';

export interface RoomInfo {
  status: string;
  episodeId: string;
  players: { userId: string; seat: Seat; name: string }[];
}

export interface GameDb {
  getRoom(roomId: string): Promise<RoomInfo | null>;
  getEpisode(id: string): Promise<Episode | null>;
  getState(roomId: string): Promise<{ state: GameState; rev: number } | null>;
  /** 이미 있으면 false */
  insertState(roomId: string, state: GameState): Promise<boolean>;
  /** rev 가 prevRev 일 때만 갱신. 성공하면 true */
  updateState(roomId: string, state: GameState, prevRev: number): Promise<boolean>;
  saveViews(roomId: string, views: { userId: string; view: PlayerView }[], rev: number): Promise<void>;
  /** 엔딩 도달 시 방 상태를 finished 로 */
  finishRoom(roomId: string): Promise<void>;
}

export interface Reply {
  status: number;
  body: { ok: boolean; error?: string; view?: PlayerView };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ID = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 64;
const INDEX = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 50;
const IDS = (v: unknown, min: number, max: number): v is string[] => Array.isArray(v) && v.length >= min && v.length <= max && v.every(ID);

/** 클라이언트가 보낸 값을 믿지 않고 모양을 검사 */
export function parseAction(raw: unknown): GameAction | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;
  switch (a.type) {
    case 'sync':
      return { type: 'sync' };
    case 'move':
      return ID(a.to) ? { type: 'move', to: a.to } : null;
    case 'interact':
      return ID(a.object) && ID(a.interaction) ? { type: 'interact', object: a.object, interaction: a.interaction } : null;
    case 'share':
      return ID(a.evidence) ? { type: 'share', evidence: a.evidence } : null;
    case 'talk':
      return ID(a.npc) ? { type: 'talk', npc: a.npc } : null;
    case 'choose':
    case 'stall':
      return INDEX(a.index) ? { type: a.type, index: a.index } : null;
    case 'leaveTalk':
    case 'rescue':
    case 'openReport':
    case 'closeReport':
      return { type: a.type };
    case 'present':
      return ID(a.npc) && ID(a.evidence) && (a.testimony === undefined || ID(a.testimony))
        ? { type: 'present', npc: a.npc, evidence: a.evidence, ...(a.testimony ? { testimony: a.testimony as string } : {}) }
        : null;
    case 'combine':
      return IDS(a.evidence, 2, 5) ? { type: 'combine', evidence: a.evidence } : null;
    case 'reportEdit':
      return (a.field === 'culprit' || a.field === 'motive' || a.field === 'truth') && ID(a.value)
        ? { type: 'reportEdit', field: a.field, value: a.value }
        : null;
    case 'reportEvidence':
      return IDS(a.evidence, 0, 5) ? { type: 'reportEvidence', evidence: a.evidence } : null;
    case 'sign':
      return typeof a.value === 'boolean' ? { type: 'sign', value: a.value } : null;
    default:
      return null;
  }
}

const fail = (error: string, status = 200): Reply => ({ status, body: { ok: false, error } });

export async function handleAction(db: GameDb, userId: string, body: unknown, now: number): Promise<Reply> {
  const b = (body ?? {}) as { roomId?: unknown; action?: unknown };
  if (typeof b.roomId !== 'string' || !UUID.test(b.roomId)) return fail('BAD_REQUEST', 400);
  const action = parseAction(b.action);
  if (!action) return fail('BAD_ACTION', 400);

  const room = await db.getRoom(b.roomId);
  if (!room) return fail('ROOM_NOT_FOUND');
  const me = room.players.find((p) => p.userId === userId);
  if (!me) return fail('NOT_MEMBER', 403);
  // 엔딩 후(finished)에는 결과 화면을 다시 볼 수 있도록 sync 만 허용
  if (room.status !== 'playing' && !(room.status === 'finished' && action.type === 'sync')) return fail('NOT_PLAYING');
  if (room.players.length !== 2) return fail('NEED_TWO_PLAYERS');

  const ep = await db.getEpisode(room.episodeId);
  if (!ep) return fail('EPISODE_NOT_FOUND');

  for (let attempt = 0; attempt < 5; attempt++) {
    let row = await db.getState(b.roomId);
    if (!row) {
      const seat = (s: Seat) => room.players.find((p) => p.seat === s)!;
      const init = createInitialState(ep, { p1: seat('p1'), p2: seat('p2') }, now);
      if (!(await db.insertState(b.roomId, init))) continue; // 상대가 먼저 만듦 → 다시 읽기
      row = { state: init, rev: 0 };
      await saveViews(db, b.roomId, ep, init, 0, now);
    }

    const { state, error } = applyAction(ep, row.state, me.seat, action, now);
    if (error) return { status: 200, body: { ok: false, error, view: buildView(ep, row.state, me.seat, now) } };

    if (state !== row.state && JSON.stringify(state) !== JSON.stringify(row.state)) {
      if (!(await db.updateState(b.roomId, state, row.rev))) continue; // 동시에 행동 → 다시 시도
      await saveViews(db, b.roomId, ep, state, row.rev + 1, now);
      if (state.phase === 'ending' && row.state.phase !== 'ending') await db.finishRoom(b.roomId);
    }
    return { status: 200, body: { ok: true, view: buildView(ep, state, me.seat, now) } };
  }
  return fail('CONFLICT', 409);
}

async function saveViews(db: GameDb, roomId: string, ep: Episode, s: GameState, rev: number, now: number) {
  await db.saveViews(
    roomId,
    (['p1', 'p2'] as Seat[]).map((seat) => ({ userId: s.players[seat].userId, view: buildView(ep, s, seat, now) })),
    rev,
  );
}
