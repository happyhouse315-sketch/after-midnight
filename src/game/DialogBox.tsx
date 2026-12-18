import { useEffect, useState } from 'react';
import type { LogEntry } from '@shared/engine/types';

const SPEED_MS = 28;

/** 쯔꾸르풍 대화창 — 한 글자씩 출력, 클릭/엔터/스페이스로 넘김 */
export function DialogBox({ entry, onNext, remaining, portrait }: { entry: LogEntry; onNext: () => void; remaining: number; portrait?: string }) {
  const [shown, setShown] = useState(0);
  const done = shown >= entry.text.length;

  useEffect(() => {
    setShown(0);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return setShown(entry.text.length);
    const t = setInterval(() => setShown((n) => (n >= entry.text.length ? n : n + 1)), SPEED_MS);
    return () => clearInterval(t);
  }, [entry.id, entry.text]);

  const advance = () => (done ? onNext() : setShown(entry.text.length));

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.key === 'Enter' || e.key === ' ') && !(e.target as HTMLElement).closest('input, textarea')) {
        e.preventDefault();
        advance();
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  const speaker = entry.speaker ?? (entry.kind === 'evidence' ? '증거' : undefined);

  return (
    <div className={`dialog dialog--${entry.kind}${portrait ? ' dialog--portrait' : ''}`} role="dialog" aria-live="polite" onClick={advance}>
      {portrait && <img className="dialog__portrait" src={portrait} alt="" aria-hidden draggable={false} />}
      {speaker && <span className="dialog__speaker">{speaker}</span>}
      <p className="dialog__text">{entry.text.slice(0, shown)}</p>
      {done && <span className="dialog__next" aria-label="다음">{remaining > 0 ? `▼ ${remaining}` : '▼'}</span>}
    </div>
  );
}
