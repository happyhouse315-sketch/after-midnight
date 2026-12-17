/**
 * game-action 핵심 로직 (DB 접근은 GameDb 인터페이스로 분리 → Node 에서도 테스트 가능)
 *
 * 왕복 최소화 흐름 (0003_perf.sql 필요)
 *   ① 인증 확인 ─┐ 동시에 시작
 *   ② load_game ─┘ (방·플레이어·상태·에피소드 버전을 한 번에)
 *   ③ 에피소드 본문: 같은 버전이면 함수 메모리 캐시 사용 (왕복 0회)
 *   ④ 엔진 실행 (메모리)
 *   ⑤ save_game: rev 검사 + 상태 + 두 사람 뷰 + 방 상태를 한 트랜잭션으로
 *   rev 가 어긋나면(동시 행동) ②부터 다시 → 기존과 같은 충돌 방지
 *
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

export interface LoadedGame {
  room: RoomInfo;
  episodeVersion: number | null; // null = 비공개/삭제된 에피소드
  state: GameState | null; // null = 아직 시작 전
  rev: number;
}

export interface GameDb {
  /** 방 + 플레이어 + 게임 상태 (1회 왕복). 방이 없으면 null */
  load(roomId: string): Promise<LoadedGame | null>;
  /** 에피소드 본문. 같은 버전이면 캐시 */
  getEpisode(id: string, version: number): Promise<Episode | null>;
  /**
   * 상태 + 두 사람 뷰를 원자적으로 저장 (1회 왕복).
   * prevRev = -1 이면 최초 생성. rev 가 어긋나거나 이미 생성돼 있으면 false
   */
  save(roomId: string, prevRev: number, state: GameState, views: { userId: string; view: PlayerView }[], finish: boolean): Promise<boolean>;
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

/** 측정용: 단계별 소요 시간(ms). index.ts 가 Server-Timing 헤더로 내보냄 */
export type Timings = Record<string, number>;

/**
 * @param userId 인증 결과. Promise 를 넘기면 DB 조회와 "동시에" 진행되고,
 *               저장·판정 전에 반드시 기다립니다 (보안은 그대로, 대기 시간만 겹침)
 */
export async function handleAction(
  db: GameDb,
  userId: string | null | Promise<string | null>,
  body: unknown,
  now: number,
  timings: Timings = {},
): Promise<Reply> {
  const t0 = Date.now();
  const mark = (k: string, since: number) => (timings[k] = (timings[k] ?? 0) + (Date.now() - since));

  const b = (body ?? {}) as { roomId?: unknown; action?: unknown };
  if (typeof b.roomId !== 'string' || !UUID.test(b.roomId)) return fail('BAD_REQUEST', 400);
  const action = parseAction(b.action);
  if (!action) return fail('BAD_ACTION', 400);
  const roomId = b.roomId;

  // ①② 인증과 첫 조회를 동시에
  const tl = Date.now();
  const loadP = db.load(roomId).finally(() => mark('load', tl));
  loadP.catch(() => undefined); // 인증 실패로 먼저 반환해도 처리되지 않은 거부가 남지 않게
  const ta = Date.now();
  const uid = await userId;
  mark('auth', ta);
  if (!uid) return fail('NOT_AUTHENTICATED', 401);

  let loaded = await loadP;
  if (!loaded) return fail('ROOM_NOT_FOUND');
  const me = loaded.room.players.find((p) => p.userId === uid);
  if (!me) return fail('NOT_MEMBER', 403);
  if (loaded.room.status !== 'playing' && !(loaded.room.status === 'finished' && action.type === 'sync')) return fail('NOT_PLAYING');
  if (loaded.room.players.length !== 2) return fail('NEED_TWO_PLAYERS');
  if (loaded.episodeVersion === null) return fail('EPISODE_NOT_FOUND');

  const te = Date.now();
  const ep = await db.getEpisode(loaded.room.episodeId, loaded.episodeVersion);
  mark('episode', te);
  if (!ep) return fail('EPISODE_NOT_FOUND');

  const views = (s: GameState) =>
    (['p1', 'p2'] as Seat[]).map((seat) => ({ userId: s.players[seat].userId, view: buildView(ep, s, seat, now) }));

  for (let attempt = 0; attempt < 5; attempt++) {
    if (attempt > 0) {
      const tr = Date.now();
      loaded = await db.load(roomId);
      mark('reload', tr);
      if (!loaded) return fail('ROOM_NOT_FOUND');
    }
    let state = loaded.state;
    let rev = loaded.rev;

    if (!state) {
      const seat = (s: Seat) => loaded!.room.players.find((p) => p.seat === s)!;
      const init = createInitialState(ep, { p1: seat('p1'), p2: seat('p2') }, now);
      const ts = Date.now();
      const created = await db.save(roomId, -1, init, views(init), false);
      mark('save', ts);
      if (!created) continue; // 상대가 먼저 만듦 → 다시 읽기
      state = init;
      rev = 0;
    }

    const r = applyAction(ep, state, me.seat, action, now);
    if (r.error) {
      timings.total = Date.now() - t0;
      return { status: 200, body: { ok: false, error: r.error, view: buildView(ep, state, me.seat, now) } };
    }

    if (r.state !== state && JSON.stringify(r.state) !== JSON.stringify(state)) {
      const finish = r.state.phase === 'ending' && state.phase !== 'ending';
      const ts = Date.now();
      const saved = await db.save(roomId, rev, r.state, views(r.state), finish);
      mark('save', ts);
      if (!saved) continue; // 동시에 행동 → 최신 상태로 다시 시도
    }
    timings.total = Date.now() - t0;
    return { status: 200, body: { ok: true, view: buildView(ep, r.state, me.seat, now) } };
  }
  return fail('CONFLICT', 409);
}
