import { useEffect, useRef, useState } from 'react';
import type { EvidenceCard, PlayerView } from '@shared/engine/types';
import type { RoomPlayer } from '@shared/player';
import { backend, CHAT_MAX, type ChatMessage } from '../net';
import { evidenceIcon } from './art/sprites';

/* ── 수사 기록 ── */
/** 나만 받은 '내용' (상대의 이동·조사 알림 같은 시스템 메시지는 제외) */
const isPrivate = (e: PlayerView['log'][number]) => e.to !== 'both' && e.kind !== 'system' && e.kind !== 'move' && e.kind !== 'share';

export function LogPanel({ view }: { view: PlayerView }) {
  const end = useRef<HTMLLIElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [view.log.length]);
  return (
    <ol className="log">
      {view.log.map((e) => (
        <li key={e.id} className={`log__item log__item--${e.kind} ${isPrivate(e) ? 'log__item--private' : ''}`}>
          {isPrivate(e) && <span className="tag" title="나만 아는 정보">개인</span>}
          {e.speaker && <b>{e.speaker} </b>}
          {e.text}
        </li>
      ))}
      <li ref={end} aria-hidden />
    </ol>
  );
}

/* ── 증거 목록 (수첩/보드 공용) ── */
export function EvidenceList({ items, empty, onOpen, selected }: { items: EvidenceCard[]; empty: string; onOpen: (e: EvidenceCard) => void; selected?: string[] }) {
  if (!items.length) return <p className="hint pad">{empty}</p>;
  return (
    <ul className="evidence-grid">
      {items.map((e) => (
        <li key={e.id}>
          <button
            className={`evidence ${e.shared ? 'evidence--shared' : ''} ${selected?.includes(e.id) ? 'evidence--selected' : ''}`}
            aria-pressed={selected ? selected.includes(e.id) : undefined}
            onClick={() => onOpen(e)}
          >
            <span className="evidence__icon" aria-hidden>{evidenceIcon(e.icon, e.category)}</span>
            <span className="evidence__name">{e.name}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/* ── 지도: 아는 장소 + 두 사람 위치 ── */
export function MapPanel({ view, onMove, busy }: { view: PlayerView; onMove: (id: string) => void; busy: boolean }) {
  const exits = new Set(view.location.exits.filter((x) => x.accessible).map((x) => x.id));
  return (
    <ul className="map">
      {view.map.map((l) => {
        const meHere = l.here.includes(view.me.seat);
        const partnerHere = l.here.includes(view.partner.seat);
        return (
          <li key={l.id} className={`map__room ${meHere ? 'map__room--here' : ''} ${!l.accessible ? 'map__room--locked' : ''}`}>
            <span className="map__name">
              {!l.accessible && '🔒 '}
              {l.name}
              {!l.visited && <span className="dim"> (미조사)</span>}
            </span>
            <span className="map__who">
              {meHere && <i className="pin pin--me" title={view.me.name}>나</i>}
              {partnerHere && <i className="pin pin--partner" title={view.partner.name}>{view.partner.name.slice(0, 1)}</i>}
            </span>
            {exits.has(l.id) && (
              <button className="px-link small" disabled={busy} onClick={() => onMove(l.id)}>이동 →</button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/* ── 채팅 ── */
export function ChatPanel({ messages, players, onSend }: { messages: ChatMessage[]; players: RoomPlayer[]; onSend: (b: string) => void }) {
  const [text, setText] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const uid = backend.userId();
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages.length]);
  const nameOf = (id: string) => players.find((p) => p.userId === id)?.name ?? '???';

  return (
    <div className="chat">
      <div className="chat__list" ref={list} aria-live="polite">
        {messages.length === 0 && <p className="hint pad">파트너와 단서를 나눠 보세요. 개인 정보는 말해주지 않으면 상대가 모릅니다.</p>}
        {messages.map((m) => (
          <p key={m.id} className={`chat__msg ${m.userId === uid ? 'chat__msg--me' : ''} ${m.pending ? 'chat__msg--pending' : ''}`}>
            <b>{nameOf(m.userId)}</b> {m.body}
          </p>
        ))}
      </div>
      <form
        className="chat__form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          onSend(text);
          setText('');
        }}
      >
        <input
          className="px-input"
          value={text}
          maxLength={CHAT_MAX}
          placeholder="메시지 입력…"
          aria-label="채팅 메시지"
          onChange={(e) => setText(e.target.value)}
        />
        <button className="px-btn px-btn--ghost chat__send" type="submit" aria-label="보내기">↵</button>
      </form>
    </div>
  );
}
