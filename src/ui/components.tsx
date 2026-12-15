import { type ButtonHTMLAttributes, type ReactNode, useEffect, useState } from 'react';
import { ambience } from '../fx/ambience';
import { t } from '../i18n/ko';

/* ── 재사용 UI 컴포넌트 (도트 테두리 스타일) ── */

type Variant = 'primary' | 'ghost' | 'danger';

export function PixelButton({
  variant = 'primary', children, onClick, sound = 'select', className = '', ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; sound?: 'select' | 'confirm' | null }) {
  return (
    <button
      {...rest}
      className={`px-btn px-btn--${variant} ${className}`}
      onClick={(e) => {
        ambience.unlock();
        if (sound) ambience.blip(sound);
        onClick?.(e);
      }}
    >
      {children}
    </button>
  );
}

export function Panel({ title, children, className = '' }: { title?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`px-panel ${className}`}>
      {title && <h2 className="px-panel__title">{title}</h2>}
      {children}
    </section>
  );
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="px-modal" role="dialog" aria-modal aria-label={title} onClick={onClose}>
      <div className="px-modal__box" onClick={(e) => e.stopPropagation()}>
        <div className="px-modal__head">
          <h2>{title}</h2>
          <button className="px-x" aria-label="닫기" onClick={onClose}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** 소리 켜기/끄기 */
export function SoundToggle() {
  const [muted, setMuted] = useState(ambience.muted);
  useEffect(() => ambience.subscribe(setMuted), []);
  return (
    <button
      className="px-icon-btn"
      aria-label={muted ? t.sound.off : t.sound.on}
      title={muted ? t.sound.off : t.sound.on}
      onClick={() => {
        ambience.unlock();
        ambience.toggleMute();
      }}
    >
      {muted ? '🔇' : '🔊'}
    </button>
  );
}

/** 화면 상단 알림 */
export function Toast({ message, kind = 'info' }: { message: string | null; kind?: 'info' | 'error' }) {
  if (!message) return null;
  return <div className={`px-toast px-toast--${kind}`} role="status">{message}</div>;
}

export function Swatches({ colors, value, onChange, label }: { colors: { name: string; base: string }[]; value: number; onChange: (i: number) => void; label: string }) {
  return (
    <div className="swatches" role="radiogroup" aria-label={label}>
      {colors.map((c, i) => (
        <button
          key={c.name}
          role="radio"
          aria-checked={value === i}
          aria-label={c.name}
          title={c.name}
          className={`swatch ${value === i ? 'on' : ''}`}
          style={{ background: c.base }}
          onClick={() => {
            ambience.blip('select');
            onChange(i);
          }}
        />
      ))}
    </div>
  );
}

export function Segmented<T extends string>({ options, value, onChange, label }: { options: { id: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.id}
          role="radio"
          aria-checked={value === o.id}
          className={value === o.id ? 'on' : ''}
          onClick={() => {
            ambience.blip('select');
            onChange(o.id);
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
