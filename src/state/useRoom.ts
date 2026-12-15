import { useCallback, useEffect, useRef, useState } from 'react';
import type { PlayerProfile, RoomSnapshot } from '@shared/player';
import { backend, type ConnectionStatus, toGameError } from '../net';
import { profileFor, saveProfile } from './profile';
import { ambience } from '../fx/ambience';

/**
 * 방 하나의 실시간 상태를 관리하는 훅.
 * - 처음 들어오면 참가(join), 이미 멤버면 재접속(join 이 멤버 확인 후 그대로 반환)
 * - 구독으로 상대방의 입장/준비/온라인 상태를 실시간 반영
 * - 브라우저 오프라인/온라인 전환 시 자동 재동기화
 */
export function useRoom(code: string) {
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const prevCount = useRef(0);
  const uid = backend.userId();

  useEffect(() => {
    let unsub: (() => void) | undefined;
    let cancelled = false;
    (async () => {
      try {
        // 이미 멤버인지 먼저 확인 → 아니면 참가
        let snap: RoomSnapshot;
        try {
          snap = await backend.getRoom(code);
        } catch {
          snap = await backend.joinRoom(code, profileFor('p2'));
        }
        if (cancelled) return;
        setRoom(snap);
        prevCount.current = snap.players.length;
        unsub = backend.subscribeRoom(snap, (r) => {
          if (r.players.length > prevCount.current) ambience.blip('join');
          prevCount.current = r.players.length;
          setRoom(r);
        }, setStatus);
      } catch (e) {
        if (!cancelled) setError(toGameError(e).message);
      }
    })();

    const onOffline = () => setStatus('offline');
    const onOnline = () => setStatus('reconnecting');
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      cancelled = true;
      unsub?.();
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [code]);

  const me = room?.players.find((p) => p.userId === uid) ?? null;
  const partner = room?.players.find((p) => p.userId !== uid) ?? null;
  const isHost = room?.hostId === uid;

  const run = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      ambience.blip('error');
      setError(toGameError(e).message);
    } finally {
      setBusy(false);
    }
  }, []);

  const updateProfile = useCallback(
    (p: PlayerProfile) =>
      run(async () => {
        if (!room) return;
        saveProfile(p);
        // 캐릭터를 바꾸면 준비 상태는 해제
        await backend.updateMe(room.id, p, false);
      }),
    [room, run],
  );

  const setReady = useCallback(
    (ready: boolean) =>
      run(async () => {
        if (!room || !me) return;
        await backend.updateMe(room.id, { name: me.name, appearance: me.appearance }, ready);
      }),
    [room, me, run],
  );

  const start = useCallback(() => run(async () => { if (room) await backend.startGame(room.id); }), [room, run]);
  const leave = useCallback(async () => {
    if (room) await backend.leaveRoom(room.id).catch(() => undefined);
  }, [room]);

  return { room, me, partner, isHost, status, error, busy, setError, updateProfile, setReady, start, leave };
}
