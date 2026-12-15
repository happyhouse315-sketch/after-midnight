import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameAction, LogEntry, PlayerView } from '@shared/engine/types';
import { backend, type ChatMessage, toGameError } from '../net';
import { useRoom } from '../state/useRoom';
import { ambience } from '../fx/ambience';

/** 대화창에 띄울 기록 종류 (나머지는 기록 탭 + 토스트) */
const DIALOG_KINDS = new Set<LogEntry['kind']>(['narration', 'scene', 'scare', 'evidence']);
const SYNC_EVERY_MS = 30_000; // 시간 경과형 이벤트 확인용

/**
 * 게임 화면 상태 훅
 * - 내 뷰(서버가 잘라준 정보)를 실시간으로 받음 → 상대의 이동·공유가 바로 반영
 * - 새로 생긴 기록 중 대화창용은 큐에 넣고, 시스템 알림은 토스트로
 * - 이미 본 기록 위치를 기기에 저장 → 재접속 시 오프닝을 다시 보지 않음
 */
export function useGame(code: string) {
  const room = useRoom(code);
  const r = room.room;
  const [view, setView] = useState<PlayerView | null>(null);
  const [queue, setQueue] = useState<LogEntry[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [unreadChat, setUnreadChat] = useState(0);
  const seenRef = useRef<number | null>(null);
  const timeRef = useRef(0);

  const seenKey = r ? `am-seen:${r.id}:${backend.userId()}` : '';

  const accept = useCallback(
    (v: PlayerView) => {
      if (v.serverTime < timeRef.current) return; // 늦게 도착한 옛 뷰 무시
      timeRef.current = v.serverTime;
      setView(v);
      if (seenRef.current === null) seenRef.current = Number(localStorage.getItem(seenKey) ?? 0);
      const fresh = v.log.filter((e) => e.id > (seenRef.current ?? 0));
      if (!fresh.length) return;
      seenRef.current = fresh.at(-1)!.id;
      localStorage.setItem(seenKey, String(seenRef.current));
      const dialog = fresh.filter((e) => DIALOG_KINDS.has(e.kind));
      if (dialog.length) setQueue((q) => [...q, ...dialog]);
      const sys = fresh.filter((e) => !DIALOG_KINDS.has(e.kind));
      if (sys.length) {
        setNotice(sys.at(-1)!.text);
        ambience.blip('select');
      }
      if (fresh.some((e) => e.kind === 'scare')) ambience.thunder(1);
      if (fresh.some((e) => e.kind === 'evidence')) ambience.blip('join');
    },
    [seenKey],
  );

  // 뷰 구독
  useEffect(() => {
    if (!r || r.status !== 'playing') return;
    let alive = true;
    backend
      .getView(r)
      .then((v) => alive && accept(v))
      .catch((e) => alive && setError(toGameError(e).message));
    const off = backend.subscribeGame(r, accept);
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible') backend.gameAction(r, { type: 'sync' }).then((x) => accept(x.view)).catch(() => undefined);
    }, SYNC_EVERY_MS);
    return () => {
      alive = false;
      off();
      clearInterval(t);
    };
  }, [r?.id, r?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  // 채팅
  useEffect(() => {
    if (!r) return;
    backend.loadChat(r.id).then(setChat).catch(() => undefined);
    return backend.subscribeChat(r.id, (m) => {
      setChat((c) => (c.some((x) => x.id === m.id) ? c : [...c, m].slice(-150)));
      if (m.userId !== backend.userId()) {
        setUnreadChat((n) => n + 1);
        ambience.blip('select');
      }
    });
  }, [r?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // 알림 자동 닫힘
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 3500);
    return () => clearTimeout(t);
  }, [error]);

  const act = useCallback(
    async (a: GameAction) => {
      if (!r || busy) return;
      setBusy(true);
      try {
        const res = await backend.gameAction(r, a);
        accept(res.view);
        if (!res.ok && res.error) {
          ambience.blip('error');
          setError(toGameError(res.error).message);
        }
      } catch (e) {
        ambience.blip('error');
        setError(toGameError(e).message);
      } finally {
        setBusy(false);
      }
    },
    [r, busy, accept],
  );

  const send = useCallback(
    async (body: string) => {
      if (!r || !body.trim()) return;
      try {
        await backend.sendChat(r.id, body.trim());
      } catch (e) {
        setError(toGameError(e).message);
      }
    },
    [r],
  );

  return {
    ...room,
    view,
    busy,
    act,
    dialog: queue[0] ?? null,
    nextDialog: () => setQueue((q) => q.slice(1)),
    notice,
    gameError: error ?? room.error,
    chat,
    send,
    unreadChat,
    clearUnread: () => setUnreadChat(0),
  };
}
