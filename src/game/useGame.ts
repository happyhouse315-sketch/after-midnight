import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameAction, LogEntry, PlayerView } from '@shared/engine/types';
import { backend, type ChatMessage, toGameError } from '../net';
import { useRoom } from '../state/useRoom';
import { ambience } from '../fx/ambience';

/** 대화창에 띄울 기록 종류 (나머지는 기록 탭 + 토스트) */
const DIALOG_KINDS = new Set<LogEntry['kind']>(['narration', 'scene', 'scare', 'evidence']);
const SYNC_EVERY_MS = 30_000; // 시간 경과형 이벤트 확인용

/** 클릭 즉시 보여줄 대기 문구 (서버 응답 전) */
const PENDING_LABEL: Partial<Record<GameAction['type'], string>> = {
  move: '이동하는 중',
  interact: '살펴보는 중',
  talk: '말을 거는 중',
  choose: '대답을 기다리는 중',
  present: '증거를 내미는 중',
  combine: '증거를 맞춰 보는 중',
  share: '보드에 올리는 중',
  rescue: '달려가는 중',
  stall: '버티는 중',
  openReport: '보고서를 펼치는 중',
  closeReport: '수사로 돌아가는 중',
  sign: '서명하는 중',
};
export type Pending = { type: GameAction['type']; label: string; to?: string } | null;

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
  const [pending, setPending] = useState<Pending>(null);
  const busyRef = useRef(false); // 같은 프레임의 연속 클릭도 막음
  // 보고서 편집은 연달아 눌러도 잃지 않도록 항목별 "마지막 값"만 대기열에 보관
  const queueRef = useRef(new Map<string, GameAction>());
  const actRef = useRef<(a: GameAction) => Promise<void>>(async () => undefined);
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
    if (!r || r.status === 'lobby') return;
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
      setChat((c) => {
        if (c.some((x) => x.id === m.id)) return c;
        // 내가 먼저 띄워 둔 같은 메시지가 있으면 확인된 메시지로 교체
        const i = c.findIndex((x) => x.pending && x.userId === m.userId && x.body === m.body);
        if (i >= 0) return [...c.slice(0, i), m, ...c.slice(i + 1)];
        return [...c, m].slice(-150);
      });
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
      if (!r) return;
      if (busyRef.current) {
        if (a.type === 'reportEdit') queueRef.current.set(`edit:${a.field}`, a);
        else if (a.type === 'reportEvidence') queueRef.current.set('evidence', a);
        return;
      }
      busyRef.current = true;
      setBusy(true);
      // 클릭 즉시 반응: 대기 문구 표시 (응답이 오면 바로 교체)
      const label = PENDING_LABEL[a.type];
      if (label) setPending({ type: a.type, label, ...(a.type === 'move' ? { to: a.to } : {}) });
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
        busyRef.current = false;
        setBusy(false);
        setPending(null);
        const next = queueRef.current.values().next();
        if (!next.done) {
          queueRef.current.delete([...queueRef.current.keys()][0]);
          void actRef.current(next.value);
        }
      }
    },
    [r, accept],
  );
  actRef.current = act;

  const send = useCallback(
    async (body: string) => {
      const text = body.trim();
      if (!r || !text) return;
      // 보내는 즉시 내 화면에 표시 (서버 확인 후 실제 메시지로 교체)
      const temp: ChatMessage = { id: -Date.now(), userId: backend.userId(), body: text, at: new Date().toISOString(), pending: true };
      setChat((c) => [...c, temp].slice(-150));
      try {
        await backend.sendChat(r.id, text);
      } catch (e) {
        setChat((c) => c.filter((x) => x.id !== temp.id));
        setError(toGameError(e).message);
      }
    },
    [r],
  );

  return {
    ...room,
    view,
    busy,
    pending,
    act,
    dialog: queue[0] ?? null,
    nextDialog: () => setQueue((q) => q.slice(1)),
    /** 이미 본 조사 결과를 서버 요청 없이 즉시 다시 보여줌 */
    replay: (text: string, speaker?: string) =>
      setQueue((q) => [...q, { id: -Date.now(), at: Date.now(), to: 'both', kind: 'narration', text, ...(speaker ? { speaker } : {}) }]),
    notice,
    gameError: error ?? room.error,
    chat,
    send,
    unreadChat,
    clearUnread: () => setUnreadChat(0),
  };
}
