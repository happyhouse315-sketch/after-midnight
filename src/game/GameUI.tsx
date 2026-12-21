/** 3·4단계 UI 조각: 증거 선택기, 위험(구조) 배너, 최종 보고서, 결과 화면 */
import { useEffect, useState } from 'react';
import type { EvidenceCard, PlayerView, ViewDanger, ViewTestimony } from '@shared/engine/types';
import { Modal, PixelButton } from '../ui/components';
import { PixelCharacter } from '../pixel/PixelCharacter';
import { evidenceIcon, npcLook } from './art/sprites';
import { backend } from '../net';

/* ── 증거 선택기 (제시용) ── */
export function EvidencePicker({
  open, title, hint, view, onPick, onClose,
}: { open: boolean; title: string; hint?: string; view: PlayerView; onPick: (id: string) => void; onClose: () => void }) {
  const all: EvidenceCard[] = [...view.board, ...view.notebook, ...view.archive];
  return (
    <Modal open={open} onClose={onClose} title={title}>
      {hint && <p className="picker__hint">{hint}</p>}
      {all.length === 0 ? (
        <p className="hint">가진 증거가 없습니다.</p>
      ) : (
        <ul className="evidence-grid">
          {all.map((e) => (
            <li key={e.id}>
              <button className={`evidence ${e.shared ? 'evidence--shared' : ''}`} onClick={() => onPick(e.id)}>
                <span className="evidence__icon" aria-hidden>{evidenceIcon(e.icon, e.category)}</span>
                <span className="evidence__name">{e.name}</span>
                <span className="evidence__where">{e.archived ? '기록철' : e.shared ? '보드' : '수첩'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

/* ── 진술 목록 (보드 탭 하단) ── */
export function TestimonyList({ items }: { items: ViewTestimony[] }) {
  if (!items.length) return null;
  return (
    <section className="testimonies">
      <h3 className="section-title">🗒 진술 기록</h3>
      <ul>
        {items.map((t) => (
          <li key={t.id} className={t.contradicted ? 'testimony testimony--broken' : 'testimony'}>
            <b>{t.npcName}</b> "{t.statement}"{t.contradicted && <span className="tag tag--red">모순</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ── 위험 배너: 남은 시간 + 역할별 행동 ── */
export function DangerBanner({
  danger, serverTime, busy, onRescue, onStall, onExpire,
}: { danger: ViewDanger; serverTime: number; busy: boolean; onRescue: () => void; onStall: (i: number) => void; onExpire: () => void }) {
  const [skew] = useState(() => Date.now() - serverTime);
  const [left, setLeft] = useState(0);
  useEffect(() => {
    const tick = () => setLeft(Math.max(0, Math.ceil((danger.deadline + skew - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 250);
    // 시간이 다 되면 서버에 판정 요청
    const exp = setTimeout(onExpire, Math.max(0, danger.deadline + skew - Date.now()) + 600);
    return () => {
      clearInterval(t);
      clearTimeout(exp);
    };
  }, [danger.deadline, skew]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`danger danger--${danger.role}`} role="alert">
      <div className="danger__head">
        <b>⚠ {danger.title}</b>
        <span className="danger__timer" aria-label={`남은 시간 ${left}초`}>{left}s</span>
      </div>
      <p>{danger.text}</p>
      {danger.role === 'rescuer' &&
        (danger.canRescue ? (
          <PixelButton variant="danger" sound="confirm" disabled={busy} onClick={onRescue}>🫱 {danger.rescueLabel}</PixelButton>
        ) : (
          <p className="danger__goal">→ <b>{danger.rescueLocationName}</b>(으)로 가야 한다!</p>
        ))}
      {danger.role === 'victim' && (
        <div className="danger__acts">
          {danger.stalls.map((s) => (
            <PixelButton key={s.index} variant="ghost" disabled={s.used || busy} onClick={() => onStall(s.index)}>
              {s.label}{s.used && ' ✓'}
            </PixelButton>
          ))}
          <span className="hint">파트너가 구하러 오길 기다리세요. 채팅으로 위치를 알려주세요!</span>
        </div>
      )}
    </div>
  );
}

/* ── 최종 보고서 (두 사람이 같은 양식을 함께 편집) ── */
export function ReportForm({
  view, busy, act,
}: { view: PlayerView; busy: boolean; act: (a: import('@shared/engine/types').GameAction) => void }) {
  const r = view.report!;
  // 클릭 즉시 선택 표시 → 서버가 확정한 초안이 오면 그 값으로 교체
  const [opt, setOpt] = useState<Partial<typeof r.draft>>({});
  const serverDraft = JSON.stringify(r.draft);
  useEffect(() => setOpt({}), [serverDraft]);
  const d = { ...r.draft, ...opt };
  const signedMe = r.signed.includes(view.me.seat);
  const signedPartner = r.signed.includes(view.partner.seat);
  const extraQs = r.extra ?? [];
  const dx = { ...(r.draft.extra ?? {}), ...(opt.extra ?? {}) };
  const complete = !!(d.culprit && d.motive && d.truth && d.keyEvidence.length) && extraQs.every((q) => dx[q.id]);
  const toggleKey = (id: string) => {
    const has = d.keyEvidence.includes(id);
    const next = has ? d.keyEvidence.filter((x) => x !== id) : [...d.keyEvidence, id].slice(-r.keyEvidence.pick);
    setOpt((o) => ({ ...o, keyEvidence: next }));
    act({ type: 'reportEvidence', evidence: next });
  };

  return (
    <div className="report">
      <header className="report__head">
        <h2>📝 최종 수사 보고서</h2>
        <p className="hint">두 사람이 같은 양식을 함께 고칩니다. 내용이 바뀌면 서명이 초기화됩니다. 채팅으로 의견을 맞춰 보세요.</p>
      </header>

      <fieldset className="report__q">
        <legend>1. {r.culprit.prompt}</legend>
        <div className="suspects">
          {r.culprit.options.map((o) => (
            <button key={o.id} className={`suspect ${d.culprit === o.id ? 'on' : ''}`} aria-pressed={d.culprit === o.id} onClick={() => { setOpt((x) => ({ ...x, culprit: o.id })); act({ type: 'reportEdit', field: 'culprit', value: o.id }); }}>
              <PixelCharacter appearance={npcLook(o.sprite)} scale={3} idle={false} />
              <span>{o.name}</span>
            </button>
          ))}
        </div>
      </fieldset>

      {(['motive', 'truth'] as const).map((field, i) => (
        <fieldset key={field} className="report__q">
          <legend>{i + 2}. {r[field].prompt}</legend>
          {r[field].options.map((o) => (
            <label key={o.id} className={`radio ${d[field] === o.id ? 'on' : ''}`}>
              <input type="radio" name={field} checked={d[field] === o.id} onChange={() => { setOpt((x) => ({ ...x, [field]: o.id })); act({ type: 'reportEdit', field, value: o.id }); }} />
              {o.text}
            </label>
          ))}
        </fieldset>
      ))}

      {extraQs.map((q, i) => (
        <fieldset key={q.id} className="report__q">
          <legend>{i + 4}. {q.prompt}</legend>
          {q.options.map((o) => (
            <label key={o.id} className={`radio ${dx[q.id] === o.id ? 'on' : ''}`}>
              <input type="radio" name={`x-${q.id}`} checked={dx[q.id] === o.id} onChange={() => { setOpt((x) => ({ ...x, extra: { ...(x.extra ?? {}), [q.id]: o.id } })); act({ type: 'reportEdit', field: q.id, value: o.id }); }} />
              {o.text}
            </label>
          ))}
        </fieldset>
      ))}

      <fieldset className="report__q">
        <legend>{extraQs.length + 4}. {r.keyEvidence.prompt} <span className="dim">({d.keyEvidence.length}/{r.keyEvidence.pick} · 공동 보드·기록철의 증거)</span></legend>
        {view.board.length + view.archive.length === 0 && <p className="hint">공동 보드에 증거가 없습니다.</p>}
        <div className="chips">
          {[...view.board, ...view.archive].map((e) => (
            <button key={e.id} className={`chip ${d.keyEvidence.includes(e.id) ? 'on' : ''}`} aria-pressed={d.keyEvidence.includes(e.id)} onClick={() => toggleKey(e.id)}>
              {evidenceIcon(e.icon, e.category)} {e.name}
            </button>
          ))}
        </div>
      </fieldset>

      <footer className="report__sign">
        <div className="signs">
          <span className={signedMe ? 'sign on' : 'sign'}>{view.me.name} {signedMe ? '✍️ 서명함' : '— 미서명'}</span>
          <span className={signedPartner ? 'sign on' : 'sign'}>{view.partner.name} {signedPartner ? '✍️ 서명함' : '— 미서명'}</span>
        </div>
        <div className="report__btns">
          <PixelButton variant="ghost" disabled={busy} onClick={() => act({ type: 'closeReport' })}>← 수사로 돌아가기</PixelButton>
          <PixelButton variant={signedMe ? 'ghost' : 'danger'} sound="confirm" disabled={busy || (!signedMe && !complete)} onClick={() => act({ type: 'sign', value: !signedMe })}>
            {signedMe ? '서명 취소' : '✍️ 서명하기'}
          </PixelButton>
        </div>
        {!complete && <p className="hint">모든 항목을 채워야 서명할 수 있습니다.</p>}
      </footer>
    </div>
  );
}

/* ── 결과 화면 ── */
export function ResultCard({ view, onHome }: { view: PlayerView; onHome: () => void }) {
  const r = view.result!;
  const d = view.report?.draft;
  const optText = (field: 'motive' | 'truth', id?: string) => view.report?.[field].options.find((o) => o.id === id)?.text ?? '—';
  const culpritName = view.report?.culprit.options.find((o) => o.id === d?.culprit)?.name ?? '—';
  const rows: [string, boolean, string, string][] = [
    ['범인', r.culprit, culpritName, r.reveal.culprit],
    ['동기', r.motive, optText('motive', d?.motive), r.reveal.motive],
    ['전말', r.truth, optText('truth', d?.truth), r.reveal.truth],
    ...(view.report?.extra ?? []).map((q): [string, boolean, string, string] => [
      q.prompt,
      !!r.extra?.[q.id],
      q.options.find((o) => o.id === d?.extra?.[q.id])?.text ?? '—',
      r.reveal.extra?.[q.id] ?? '',
    ]),
  ];
  return (
    <div className="result">
      <span className="result__stamp">CASE CLOSED</span>
      <h2 className="result__title">{r.title}</h2>
      <div className="score" aria-label={`추리 정확도 ${r.score}점`}>
        <div className="score__bar"><i style={{ width: `${r.score}%` }} /></div>
        <b>{r.score}점</b>
      </div>
      <table className="result__table">
        <thead><tr><th /><th>우리의 보고</th><th>진실</th></tr></thead>
        <tbody>
          {rows.map(([k, ok, ours, truth]) => (
            <tr key={k}>
              <th>{ok ? '✅' : '❌'} {k}</th>
              <td>{ours}</td>
              <td>{truth}</td>
            </tr>
          ))}
          <tr>
            <th>{r.keyHit >= r.keyTotal ? '✅' : '❌'} 결정적 증거</th>
            <td>{r.keyHit}/{r.keyTotal} 적중</td>
            <td>{r.reveal.keyEvidence.join(', ')}</td>
          </tr>
        </tbody>
      </table>
      <PixelButton sound="confirm" onClick={onHome}>처음으로</PixelButton>
    </div>
  );
}

/* ── 진행 중인 제한 시간 (예: 행방불명, 철거 임박) ── */
export function TimerChips({ timers, serverTime, onExpire }: { timers: PlayerView['timers']; serverTime: number; onExpire: () => void }) {
  const [skew] = useState(() => Date.now() - serverTime);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!timers.length) return;
    const t = setInterval(() => tick((n) => n + 1), 500);
    const first = Math.min(...timers.map((x) => x.deadline));
    const exp = setTimeout(onExpire, Math.max(0, first + skew - Date.now()) + 700);
    return () => {
      clearInterval(t);
      clearTimeout(exp);
    };
  }, [timers.map((x) => x.id + x.deadline).join()]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!timers.length) return null;
  return (
    <div className="timers" role="status">
      {timers.map((t) => {
        const left = Math.max(0, Math.ceil((t.deadline + skew - Date.now()) / 1000));
        return (
          <span key={t.id} className="timer-chip">
            ⏳ {t.label} <b>{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</b>
          </span>
        );
      })}
    </div>
  );
}


/* ── 증거 이미지 (가진 증거만 서버에서 따로 받아 옴) ── */
const imageCache = new Map<string, string | null>();
export function EvidenceImage({ room, card }: { room: import('@shared/player').RoomSnapshot | null; card: import('@shared/engine/types').EvidenceCard }) {
  const key = `${room?.id}:${card.id}`;
  const [src, setSrc] = useState<string | null | undefined>(imageCache.get(key));
  const [zoom, setZoom] = useState(false);
  useEffect(() => {
    if (!card.image || !room || imageCache.has(key)) return;
    let alive = true;
    void backend.evidenceImage(room, card.id).then((url) => {
      imageCache.set(key, url);
      if (alive) setSrc(url);
    });
    return () => { alive = false; };
  }, [key, card.image, card.id, room]);
  if (!card.image) return null;
  if (src === undefined) return <div className="evidence-image evidence-image--loading" aria-busy="true">이미지를 불러오는 중…</div>;
  if (src === null) return null; // 이미지 미준비 → 글 설명만
  return (
    <>
      <button className="evidence-image" onClick={() => setZoom(true)} aria-label={`${card.name} 크게 보기`}>
        <img src={src} alt={card.name} draggable={false} />
      </button>
      {zoom && (
        <div className="evidence-zoom" role="dialog" aria-label={card.name} onClick={() => setZoom(false)}>
          <img src={src} alt={card.name} draggable={false} />
        </div>
      )}
    </>
  );
}
