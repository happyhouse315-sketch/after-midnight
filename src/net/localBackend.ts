import type { EpisodeMeta } from '@shared/episode';
import type { PlayerProfile, RoomPlayer, RoomSnapshot } from '@shared/player';
import { sanitizeName } from '@shared/player';
import catalog from '../generated/episode-catalog.json';
import type { Episode, Seat } from '@shared/episode';
import { applyAction, buildView, createInitialState } from '@shared/engine/index';
import type { ActionResult, GameAction, GameState } from '@shared/engine/types';
import { type Backend, type ChatMessage, type ConnectionStatus, GameError } from './backend';

/**
 * 🔒 로컬 모드에서만 시나리오 원본을 번들에 넣습니다.
 * 온라인 빌드(VITE_BACKEND=supabase)에서는 이 조건이 거짓으로 고정되어 파일 자체가 빠집니다.
 */
const SCENARIOS: Record<string, () => Promise<unknown>> =
  import.meta.env.DEV || import.meta.env.VITE_BACKEND === 'local'
    ? import.meta.glob('../../scenarios/*/episode.json', { import: 'default' })
    : {};

/**
 * 🔒 로컬 모드 전용: 증거 이미지는 번들에 넣지 않고, 내 컴퓨터의 개발 서버가
 * scenarios/<에피소드>/images/ 에서 바로 읽어 줍니다 (vite.config.ts 의 scenarioImages 플러그인).
 * 온라인 빌드에는 그림 파일이 전혀 들어가지 않습니다.
 */
const LOCAL_IMAGES = import.meta.env.DEV || import.meta.env.VITE_BACKEND === 'local';

async function loadEpisode(id: string): Promise<Episode> {
  const key = Object.keys(SCENARIOS).find((k) => k.includes(`/${id}/`));
  if (!key) throw new GameError('EPISODE_NOT_FOUND');
  return (await SCENARIOS[key]()) as Episode;
}
const gameKey = (roomId: string) => `am-local-game:${roomId}`;
const chatKey = (roomId: string) => `am-local-chat:${roomId}`;

/**
 * 서버 없이 같은 브라우저의 탭 2개로 멀티플레이를 흉내내는 개발용 백엔드.
 * - 저장소: localStorage (탭끼리 공유) / 통지: BroadcastChannel
 * - 탭마다 sessionStorage 에 userId → 새로고침해도 같은 플레이어(재접속 테스트 가능)
 * - Supabase SQL(0001_lobby.sql)과 같은 규칙·오류 코드를 따릅니다.
 */
const ROOMS_KEY = 'am-local-rooms';
const HEARTBEAT_MS = 1500;
const OFFLINE_AFTER_MS = 4500;

type StoredPlayer = Omit<RoomPlayer, 'online'>;
type StoredRoom = Omit<RoomSnapshot, 'players'> & { players: StoredPlayer[]; updatedAt: number };

const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('am-local') : null;

function readRooms(): Record<string, StoredRoom> {
  try {
    return JSON.parse(localStorage.getItem(ROOMS_KEY) ?? '{}');
  } catch {
    return {};
  }
}
function writeRooms(rooms: Record<string, StoredRoom>) {
  localStorage.setItem(ROOMS_KEY, JSON.stringify(rooms));
  bc?.postMessage({ t: 'rooms' });
  window.dispatchEvent(new Event('am-local-change'));
}
const hbKey = (roomId: string, uid: string) => `am-local-hb:${roomId}:${uid}`;

function makeCode() {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => a[Math.floor(Math.random() * a.length)]).join('');
}

export class LocalBackend implements Backend {
  readonly kind = 'local' as const;
  private uid = '';

  async init() {
    let id = sessionStorage.getItem('am-local-uid');
    if (!id) {
      id = crypto.randomUUID();
      sessionStorage.setItem('am-local-uid', id);
    }
    this.uid = id;
    return id;
  }

  userId() {
    return this.uid;
  }

  async listEpisodes() {
    return catalog as EpisodeMeta[];
  }

  private snapshot(r: StoredRoom): RoomSnapshot {
    const now = Date.now();
    return {
      id: r.id, code: r.code, hostId: r.hostId, episodeId: r.episodeId, status: r.status,
      players: r.players.map((p) => ({
        ...p,
        online: p.userId === this.uid || now - Number(localStorage.getItem(hbKey(r.id, p.userId)) ?? 0) < OFFLINE_AFTER_MS,
      })),
    };
  }

  private checkProfile(me: PlayerProfile) {
    const name = sanitizeName(me.name);
    if (!name) throw new GameError('INVALID_NAME');
    return { name, appearance: me.appearance };
  }

  private findByCode(code: string) {
    const rooms = readRooms();
    const r = Object.values(rooms).find((x) => x.code === code.trim().toUpperCase());
    return { rooms, r };
  }

  async createRoom(episodeId: string, me: PlayerProfile) {
    const p = this.checkProfile(me);
    if (!(catalog as EpisodeMeta[]).some((e) => e.id === episodeId)) throw new GameError('EPISODE_NOT_FOUND');
    const rooms = readRooms();
    for (const [k, v] of Object.entries(rooms)) if (v.hostId === this.uid && v.status === 'lobby') delete rooms[k];
    const room: StoredRoom = {
      id: crypto.randomUUID(), code: makeCode(), hostId: this.uid, episodeId, status: 'lobby', updatedAt: Date.now(),
      players: [{ userId: this.uid, seat: 'p1', ready: false, ...p }],
    };
    rooms[room.id] = room;
    writeRooms(rooms);
    return this.snapshot(room);
  }

  async joinRoom(code: string, me: PlayerProfile) {
    const { rooms, r } = this.findByCode(code);
    if (!r) throw new GameError('ROOM_NOT_FOUND');
    if (r.players.some((p) => p.userId === this.uid)) return this.snapshot(r);
    if (r.status !== 'lobby') throw new GameError('ROOM_IN_PROGRESS');
    const p = this.checkProfile(me);
    const seat = (['p1', 'p2'] as const).find((s) => !r.players.some((x) => x.seat === s));
    if (!seat) throw new GameError('ROOM_FULL');
    r.players.push({ userId: this.uid, seat, ready: false, ...p });
    r.players.sort((a, b) => a.seat.localeCompare(b.seat));
    r.updatedAt = Date.now();
    rooms[r.id] = r;
    writeRooms(rooms);
    return this.snapshot(r);
  }

  async getRoom(code: string) {
    const { r } = this.findByCode(code);
    if (!r || !r.players.some((p) => p.userId === this.uid)) throw new GameError('ROOM_NOT_FOUND');
    return this.snapshot(r);
  }

  async updateMe(roomId: string, me: PlayerProfile, ready: boolean) {
    const p = this.checkProfile(me);
    const rooms = readRooms();
    const r = rooms[roomId];
    const mine = r?.players.find((x) => x.userId === this.uid);
    if (!r || r.status !== 'lobby' || !mine) throw new GameError('NOT_IN_LOBBY');
    Object.assign(mine, p, { ready });
    writeRooms(rooms);
  }

  async startGame(roomId: string) {
    const rooms = readRooms();
    const r = rooms[roomId];
    if (!r || r.hostId !== this.uid || r.status !== 'lobby') throw new GameError('NOT_HOST');
    if (r.players.length < 2) throw new GameError('NEED_TWO_PLAYERS');
    if (!r.players.every((p) => p.ready)) throw new GameError('NOT_READY');
    r.status = 'playing';
    writeRooms(rooms);
  }

  async leaveRoom(roomId: string) {
    const rooms = readRooms();
    const r = rooms[roomId];
    if (!r || r.status !== 'lobby') return;
    r.players = r.players.filter((p) => p.userId !== this.uid);
    localStorage.removeItem(hbKey(roomId, this.uid));
    if (r.players.length === 0) delete rooms[roomId];
    else if (r.hostId === this.uid) {
      r.hostId = r.players[0].userId;
      r.players[0].seat = 'p1';
      r.players[0].ready = false;
    }
    writeRooms(rooms);
  }

  subscribeRoom(room: RoomSnapshot, onChange: (r: RoomSnapshot) => void, onStatus?: (s: ConnectionStatus) => void) {
    let last = '';
    const push = () => {
      const r = readRooms()[room.id];
      if (!r) return;
      const snap = this.snapshot(r);
      const key = JSON.stringify(snap);
      if (key !== last) {
        last = key;
        onChange(snap);
      }
    };
    const beat = () => {
      localStorage.setItem(hbKey(room.id, this.uid), String(Date.now()));
      push(); // 상대의 하트비트 만료(오프라인) 감지
    };
    const onMsg = () => push();
    bc?.addEventListener('message', onMsg);
    window.addEventListener('am-local-change', onMsg);
    window.addEventListener('storage', onMsg);
    const t = window.setInterval(beat, HEARTBEAT_MS);
    beat();
    onStatus?.('online');
    return () => {
      clearInterval(t);
      bc?.removeEventListener('message', onMsg);
      window.removeEventListener('am-local-change', onMsg);
      window.removeEventListener('storage', onMsg);
    };
  }

  /* ───────── 2단계: 게임 (같은 엔진을 이 탭에서 실행) ───────── */

  private seatOf(room: RoomSnapshot): Seat {
    const me = room.players.find((p) => p.userId === this.uid);
    if (!me) throw new GameError('NOT_MEMBER');
    return me.seat;
  }

  private async loadState(room: RoomSnapshot, ep: Episode): Promise<GameState> {
    const raw = localStorage.getItem(gameKey(room.id));
    if (raw) return JSON.parse(raw) as GameState;
    const seat = (s: Seat) => room.players.find((p) => p.seat === s)!;
    const init = createInitialState(ep, { p1: seat('p1'), p2: seat('p2') }, Date.now());
    localStorage.setItem(gameKey(room.id), JSON.stringify(init));
    return init;
  }

  async gameAction(room: RoomSnapshot, action: GameAction): Promise<ActionResult> {
    // 개발용: VITE_LOCAL_LATENCY_MS=800 처럼 주면 느린 서버를 흉내 냄 (대기 화면 확인용)
    const lag = Number(import.meta.env.VITE_LOCAL_LATENCY_MS ?? 0);
    if (lag > 0) await new Promise((res) => setTimeout(res, lag));
    const seat = this.seatOf(room);
    const ep = await loadEpisode(room.episodeId);
    const prev = await this.loadState(room, ep);
    const now = Date.now();
    const { state, error } = applyAction(ep, prev, seat, action, now);
    if (!error && state !== prev) {
      localStorage.setItem(gameKey(room.id), JSON.stringify(state));
      if (state.phase === 'ending' && prev.phase !== 'ending') {
        const rooms = readRooms();
        if (rooms[room.id]) {
          rooms[room.id].status = 'finished';
          writeRooms(rooms);
        }
      }
      bc?.postMessage({ t: 'game', room: room.id });
      window.dispatchEvent(new Event('am-local-change'));
    }
    return { ok: !error, error, view: buildView(ep, error ? prev : state, seat, now) };
  }

  async getView(room: RoomSnapshot) {
    const ep = await loadEpisode(room.episodeId);
    return buildView(ep, await this.loadState(room, ep), this.seatOf(room), Date.now());
  }

  subscribeGame(room: RoomSnapshot, onView: (v: import('@shared/engine/types').PlayerView) => void) {
    let last = '';
    const push = async () => {
      const raw = localStorage.getItem(gameKey(room.id));
      if (!raw || raw === last) return;
      last = raw;
      onView(await this.getView(room));
    };
    const h = () => void push();
    bc?.addEventListener('message', h);
    window.addEventListener('am-local-change', h);
    window.addEventListener('storage', h);
    void push();
    return () => {
      bc?.removeEventListener('message', h);
      window.removeEventListener('am-local-change', h);
      window.removeEventListener('storage', h);
    };
  }

  async evidenceImage(room: RoomSnapshot, evidenceId: string): Promise<string | null> {
    const view = await this.getView(room);
    const card = [...view.notebook, ...view.board, ...view.archive].find((c) => c.id === evidenceId);
    if (!card?.image) return null;
    if (!LOCAL_IMAGES) return null;
    const url = `${import.meta.env.BASE_URL}__scenario-images/${encodeURIComponent(room.episodeId)}/${encodeURIComponent(card.image)}`;
    try {
      const res = await fetch(url);
      if (!res.ok) return null; // 파일이 아직 없으면 글 설명만
      return URL.createObjectURL(await res.blob());
    } catch {
      return null;
    }
  }

  async loadChat(roomId: string): Promise<ChatMessage[]> {
    try {
      return JSON.parse(localStorage.getItem(chatKey(roomId)) ?? '[]');
    } catch {
      return [];
    }
  }

  async sendChat(roomId: string, body: string) {
    const list = await this.loadChat(roomId);
    const m: ChatMessage = { id: (list.at(-1)?.id ?? 0) + 1, userId: this.uid, body: body.trim().slice(0, 300), at: new Date().toISOString() };
    if (!m.body) return;
    localStorage.setItem(chatKey(roomId), JSON.stringify([...list, m].slice(-100)));
    bc?.postMessage({ t: 'chat', room: roomId, m });
    window.dispatchEvent(new CustomEvent('am-local-chat', { detail: { room: roomId, m } }));
  }

  subscribeChat(roomId: string, onMessage: (m: ChatMessage) => void) {
    const fromBc = (e: MessageEvent) => e.data?.t === 'chat' && e.data.room === roomId && onMessage(e.data.m);
    const fromSelf = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (d.room === roomId) onMessage(d.m);
    };
    bc?.addEventListener('message', fromBc);
    window.addEventListener('am-local-chat', fromSelf);
    return () => {
      bc?.removeEventListener('message', fromBc);
      window.removeEventListener('am-local-chat', fromSelf);
    };
  }
}
