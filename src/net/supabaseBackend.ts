import { createClient, FunctionRegion, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import { recordAction } from './perf';

/**
 * game-action 실행 리전 = DB 리전과 같게 (기본 eu-west-1).
 * DB 를 다른 리전으로 옮기면 VITE_FUNCTION_REGION 만 바꾸면 됩니다.
 * (supabase-js 가 x-region 헤더 + forceFunctionRegion 쿼리를 함께 붙임 → 함수 CORS 에서 x-region 허용 필요)
 */
const FUNCTION_REGION = ((import.meta.env.VITE_FUNCTION_REGION as string | undefined) ?? 'eu-west-1') as FunctionRegion;
import type { EpisodeMeta } from '@shared/episode';
import type { PlayerProfile, RoomSnapshot } from '@shared/player';
import type { ActionResult, GameAction, PlayerView } from '@shared/engine/types';
import { type Backend, type ChatMessage, type ConnectionStatus, GameError, toGameError } from './backend';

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

  /* ───────── 2단계: 게임 ───────── */

  async gameAction(room: RoomSnapshot, action: GameAction): Promise<ActionResult> {
    const t0 = performance.now();
    const { data, error, response } = await this.db.functions.invoke('game-action', {
      body: { roomId: room.id, action },
      region: FUNCTION_REGION,
    });
    recordAction(action.type, performance.now() - t0, response ?? (error as { context?: Response })?.context, !error);
    if (error) {
      // 함수가 4xx/5xx 를 돌려준 경우 본문에서 오류 코드를 꺼냄
      const ctx = (error as { context?: Response }).context;
      let code = 'SERVER_ERROR';
      if (ctx && typeof ctx.json === 'function') {
        if (ctx.status === 404) code = 'FUNCTION_MISSING';
        else code = (await ctx.json().catch(() => null))?.error ?? code;
      } else if (/Failed to send|fetch/i.test(error.message)) code = 'FUNCTION_MISSING';
      throw new GameError(code);
    }
    const r = data as { ok: boolean; error?: string; view?: PlayerView };
    if (!r.view) throw new GameError(r.error ?? 'SERVER_ERROR');
    return { ok: r.ok, error: r.error as ActionResult['error'], view: r.view };
  }

  async getView(room: RoomSnapshot): Promise<PlayerView> {
    const { data } = await this.db.from('player_views').select('view').eq('room_id', room.id).eq('user_id', this.uid).maybeSingle();
    if (data?.view) return data.view as PlayerView;
    return (await this.gameAction(room, { type: 'sync' })).view;
  }

  subscribeGame(room: RoomSnapshot, onView: (v: PlayerView) => void) {
    const refetch = async () => {
      const { data } = await this.db.from('player_views').select('view').eq('room_id', room.id).eq('user_id', this.uid).maybeSingle();
      if (data?.view) onView(data.view as PlayerView);
    };
    // RLS 때문에 내 행의 변경만 도착합니다
    let subscribedOnce = false;
    const ch = this.db
      .channel(`game:${room.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'player_views', filter: `room_id=eq.${room.id}` }, (p) => {
        const v = (p.new as { view?: PlayerView; user_id?: string })?.view;
        if (v && (p.new as { user_id?: string }).user_id === this.uid) onView(v);
        else void refetch();
      })
      .subscribe((status) => {
        // 처음 구독은 getView 가 이미 읽었으므로 생략, 재연결 때만 놓친 변경 반영
        if (status === 'SUBSCRIBED') {
          if (subscribedOnce) void refetch();
          subscribedOnce = true;
        }
      });
    return () => void this.db.removeChannel(ch);
  }

  async evidenceImage(room: RoomSnapshot, evidenceId: string): Promise<string | null> {
    try {
      return (await this.rpc<string | null>('get_evidence_image', { p_room: room.id, p_evidence: evidenceId })) ?? null;
    } catch {
      return null; // 0004 미적용·권한 없음 → 글 설명만
    }
  }

  async loadChat(roomId: string): Promise<ChatMessage[]> {
    const { data, error } = await this.db
      .from('chat_messages')
      .select('id, user_id, body, created_at')
      .eq('room_id', roomId)
      .order('id', { ascending: false })
      .limit(100);
    if (error) throw toGameError(error);
    return (data ?? []).reverse().map((m) => ({ id: m.id, userId: m.user_id, body: m.body, at: m.created_at }));
  }

  async sendChat(roomId: string, body: string) {
    const { error } = await this.db.from('chat_messages').insert({ room_id: roomId, body });
    if (error) throw toGameError(error);
  }

  subscribeChat(roomId: string, onMessage: (m: ChatMessage) => void) {
    const ch = this.db
      .channel(`chat:${roomId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages', filter: `room_id=eq.${roomId}` }, (p) => {
        const m = p.new as { id: number; user_id: string; body: string; created_at: string };
        onMessage({ id: m.id, userId: m.user_id, body: m.body, at: m.created_at });
      })
      .subscribe();
    return () => void this.db.removeChannel(ch);
  }
}
