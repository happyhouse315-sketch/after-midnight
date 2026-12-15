import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import type { EpisodeMeta } from '@shared/episode';
import type { PlayerProfile, RoomSnapshot } from '@shared/player';
import { type Backend, type ConnectionStatus, toGameError } from './backend';

type RawRoom = Omit<RoomSnapshot, 'players'> & { players: Omit<RoomSnapshot['players'][number], 'online'>[] };

export class SupabaseBackend implements Backend {
  readonly kind = 'supabase' as const;
  private db: SupabaseClient;
  private uid = '';

  constructor(url: string, anonKey: string) {
    this.db = createClient(url, anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'am-auth' },
      realtime: { params: { eventsPerSecond: 10 } },
    });
  }

  async init() {
    const { data } = await this.db.auth.getSession();
    if (data.session) {
      this.uid = data.session.user.id;
      return this.uid;
    }
    // 대시보드 > Authentication > Providers > Anonymous sign-ins 활성화 필요
    const { data: signIn, error } = await this.db.auth.signInAnonymously();
    if (error || !signIn.user) throw toGameError(error ?? 'NOT_AUTHENTICATED');
    this.uid = signIn.user.id;
    return this.uid;
  }

  userId() {
    return this.uid;
  }

  private async rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
    const { data, error } = await this.db.rpc(fn, args);
    if (error) throw toGameError(error);
    return data as T;
  }

  async listEpisodes() {
    return this.rpc<EpisodeMeta[]>('list_episodes');
  }

  private withOnline(raw: RawRoom, online: Set<string>): RoomSnapshot {
    return { ...raw, players: raw.players.map((p) => ({ ...p, online: online.has(p.userId) })) };
  }

  async createRoom(episodeId: string, me: PlayerProfile) {
    const raw = await this.rpc<RawRoom>('create_room', { p_episode: episodeId, p_name: me.name, p_appearance: me.appearance });
    return this.withOnline(raw, new Set([this.uid]));
  }

  async joinRoom(code: string, me: PlayerProfile) {
    const raw = await this.rpc<RawRoom>('join_room', { p_code: code, p_name: me.name, p_appearance: me.appearance });
    return this.withOnline(raw, new Set([this.uid]));
  }

  async getRoom(code: string) {
    const raw = await this.rpc<RawRoom>('get_room', { p_code: code });
    return this.withOnline(raw, new Set([this.uid]));
  }

  async updateMe(roomId: string, me: PlayerProfile, ready: boolean) {
    await this.rpc('update_me', { p_room: roomId, p_name: me.name, p_appearance: me.appearance, p_ready: ready });
  }

  async startGame(roomId: string) {
    await this.rpc('start_game', { p_room: roomId });
  }

  async leaveRoom(roomId: string) {
    await this.rpc('leave_room', { p_room: roomId });
  }

  subscribeRoom(room: RoomSnapshot, onChange: (r: RoomSnapshot) => void, onStatus?: (s: ConnectionStatus) => void) {
    let latest: RawRoom = room;
    let online = new Set<string>([this.uid]);
    let disposed = false;
    const emit = () => !disposed && onChange(this.withOnline(latest, online));

    // DB 변경 이벤트가 오면 전체 스냅샷을 다시 받음(작은 방이라 단순·확실한 방식이 유리)
    let refetchTimer: number | undefined;
    const refetch = () => {
      clearTimeout(refetchTimer);
      refetchTimer = window.setTimeout(async () => {
        try {
          latest = await this.rpc<RawRoom>('get_room', { p_code: room.code });
          emit();
        } catch {
          /* 방이 삭제되었거나 강퇴 — 상위에서 처리 */
        }
      }, 80);
    };

    onStatus?.('connecting');
    const ch: RealtimeChannel = this.db
      .channel(`room:${room.id}`, { config: { presence: { key: this.uid } } })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_players', filter: `room_id=eq.${room.id}` }, refetch)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms', filter: `id=eq.${room.id}` }, refetch)
      .on('presence', { event: 'sync' }, () => {
        online = new Set(Object.keys(ch.presenceState()));
        emit();
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          onStatus?.('online');
          await ch.track({ at: Date.now() });
          refetch(); // 끊겼던 동안 놓친 변경 반영
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') onStatus?.('reconnecting');
        else if (status === 'CLOSED' && !disposed) onStatus?.('offline');
      });

    return () => {
      disposed = true;
      clearTimeout(refetchTimer);
      void this.db.removeChannel(ch);
    };
  }
}
