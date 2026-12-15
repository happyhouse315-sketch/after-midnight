import type { EpisodeMeta } from '@shared/episode';
import type { PlayerProfile, RoomPlayer, RoomSnapshot } from '@shared/player';
import { sanitizeName } from '@shared/player';
import catalog from '../generated/episode-catalog.json';
import { type Backend, type ConnectionStatus, GameError } from './backend';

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
}
