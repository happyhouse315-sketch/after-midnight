import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { EvidenceCard, PlayerView, ViewObject } from '@shared/engine/types';
import { useGame } from './useGame';
import { SceneView } from './SceneView';
import { DialogBox } from './DialogBox';
import { portraitFor } from './portraits';
import { ChatPanel, EvidenceList, LogPanel, MapPanel } from './Panels';
import { DangerBanner, EvidenceImage, EvidencePicker, ReportForm, ResultCard, TestimonyList, TimerChips } from './GameUI';
import { evidenceIcon } from './art/sprites';
import { Modal, PixelButton, SoundToggle, Toast } from '../ui/components';
import { NightScene } from '../fx/NightScene';
import { backend } from '../net';

type Tab = 'log' | 'notebook' | 'board' | 'map' | 'chat';
type Npc = PlayerView['location']['npcs'][number];
/** 증거 제시 대상: NPC 에게 그냥 보여주기 / 특정 진술 반박 */
type PresentTarget = { npc: Npc; testimony?: { id: string; statement: string } };

/**
 * 게임 화면
 *  [장소 화면(대화창·선택지·위험 배너) + 출구]  |  [기록·수첩·보드·지도 탭]
 *  보고서 단계: 장소 화면 자리에 보고서 양식     |  [채팅]
 *  엔딩: 엔딩 장면 → 결과 카드
 */
export function GameScreen() {
  const { code = '' } = useParams();
  const nav = useNavigate();
  const g = useGame(code.toUpperCase());
  const { view, room, me, partner } = g;
  const [tab, setTab] = useState<Tab>('log');
  const [picked, setPicked] = useState<ViewObject | null>(null);
  const [npc, setNpc] = useState<Npc | null>(null);
  const [rebut, setRebut] = useState<Npc | null>(null); // 진술 고르는 중
  const [present, setPresent] = useState<PresentTarget | null>(null); // 증거 고르는 중
  const [evidence, setEvidence] = useState<EvidenceCard | null>(null);
  const [combineSel, setCombineSel] = useState<string[] | null>(null); // null = 조합 모드 꺼짐
  const [confirmReport, setConfirmReport] = useState(false);
  const [scare, setScare] = useState(false);

  useEffect(() => {
    setPicked(null);
    setNpc(null);
  }, [view?.location.id]);

  useEffect(() => {
    if (g.dialog?.kind !== 'scare') return;
    setScare(true);
    const t = setTimeout(() => setScare(false), 700);
    return () => clearTimeout(t);
  }, [g.dialog?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!view || !room || !me) {
    return (
      <div className="screen center">
        <NightScene dim={0.7} lightning={false} />
        {g.gameError ? (
          <div className="px-panel narrow">
            <p className="error-text">{g.gameError}</p>
            <PixelButton onClick={() => nav('/')}>처음으로</PixelButton>
          </div>
        ) : (
          <p className="loading">사건 현장으로 이동 중…</p>
        )}
      </div>
    );
  }

  const phase = view.phase;
  const npcTestimonies = (n: Npc) => view.testimonies.filter((t) => t.npc === n.id && !t.contradicted);
  const openTab = (t: Tab) => {
    setTab(t);
    if (t === 'chat') g.clearUnread();
  };
  const tabs: { id: Tab; label: string; badge?: number; mobileOnly?: boolean }[] = [
    { id: 'log', label: '기록' },
    { id: 'notebook', label: '수첩', badge: view.notebook.length },
    { id: 'board', label: '보드', badge: view.board.length },
    { id: 'map', label: '지도' },
    { id: 'chat', label: '채팅', badge: g.unreadChat, mobileOnly: true },
  ];
  const toggleSel = (e: EvidenceCard) =>
    combineSel && setCombineSel(combineSel.includes(e.id) ? combineSel.filter((x) => x !== e.id) : [...combineSel, e.id].slice(-5));

  /** 장면 하단 오버레이: 대화창 > 대화 선택지 > 조사 선택지 > NPC 메뉴 */
  const overlay = () => {
    if (g.dialog) {
      const portrait = g.dialog.kind === 'scare' ? undefined : portraitFor(g.dialog.speaker, [me, partner]);
      return <DialogBox entry={g.dialog} onNext={g.nextDialog} remaining={0} portrait={portrait} />;
    }
    if (g.pending && g.pending.type !== 'move') {
      return (
        <div className="dialog dialog--pending" role="status" aria-live="polite">
          <p className="dialog__text">{g.pending.label}<span className="dots" aria-hidden /></p>
        </div>
      );
    }
    if (phase !== 'investigation') return null;
    if (view.dialogue?.choices.length) {
      return (
        <div className="choice" role="dialog" aria-label={`${view.dialogue.name} 심문`}>
          <span className="dialog__speaker">{view.dialogue.name}</span>
          <div className="choice__list">
            {view.dialogue.choices
              .filter((c) => !c.exit) // "됐습니다" 류는 아래 "대화를 끝낸다"로 통합
              .map((c) => (
                <button
                  key={c.index}
                  className={`choice__item ${c.asked ? 'choice__item--asked' : ''}`}
                  disabled={g.busy}
                  title={c.asked ? '이미 들은 답변입니다. 다시 들을 수 있습니다.' : undefined}
                  onClick={() => g.act({ type: 'choose', index: c.index })}
                >
                  ▸ {c.label}
                  {c.isNew && <span className="tag tag--new">NEW</span>}
                  {c.asked && <span className="check" aria-label="확인함">✓</span>}
                </button>
              ))}
            <button className="choice__item dim" disabled={g.busy} onClick={() => g.act({ type: 'leaveTalk' })}>▸ 대화를 끝낸다</button>
          </div>
        </div>
      );
    }
    if (picked) {
      return (
        <div className="choice" role="dialog" aria-label={picked.name}>
          <span className="dialog__speaker">{picked.name}</span>
          <div className="choice__list">
            {picked.interactions.map((i) => {
              const investigate = () => {
                setPicked(null);
                void g.act({ type: 'interact', object: picked.id, interaction: i.id });
              };
              // 이미 본 결과: 서버에 다시 묻지 않고 기록을 바로 보여줌
              const reread = () => {
                setPicked(null);
                g.replay(i.record ?? '', `${picked.name} · 조사 기록`);
              };
              return (
                <div key={i.id} className="choice__row">
                  <button
                    className={`choice__item ${i.status === 'seen' ? 'choice__item--asked' : ''}`}
                    disabled={g.busy && i.status !== 'seen'}
                    onClick={i.status === 'seen' ? reread : investigate}
                    title={i.status === 'seen' ? '조사한 내용을 다시 봅니다' : undefined}
                  >
                    ▸ {i.label}
                    {i.together && <span className="tag" title="두 사람이 같은 장소에 있어야 합니다">함께</span>}
                    {i.status === 'seen' && <span className="check" aria-label="조사 완료">✓</span>}
                    {i.status === 'retry' && <span className="tag tag--gold">재조사 가능</span>}
                    {i.status === 'locked' && <span className="tag" title="조건이 아직 충족되지 않았습니다">🔒</span>}
                    {i.status === 'new' && i.done && <span className="dim"> (완료)</span>}
                  </button>
                  {i.status === 'seen' && !i.done && (
                    <button className="choice__sub" disabled={g.busy} onClick={investigate}>다시 조사</button>
                  )}
                </div>
              );
            })}
            <button className="choice__item dim" onClick={() => setPicked(null)}>▸ 그만둔다</button>
          </div>
        </div>
      );
    }
    if (rebut) {
      return (
        <div className="choice" role="dialog" aria-label="반박할 진술 선택">
          <span className="dialog__speaker">어느 진술을 반박할까?</span>
          <div className="choice__list">
            {npcTestimonies(rebut).map((t) => (
              <button key={t.id} className="choice__item" onClick={() => { setPresent({ npc: rebut, testimony: { id: t.id, statement: t.statement } }); setRebut(null); }}>▸ "{t.statement}"</button>
            ))}
            <button className="choice__item dim" onClick={() => setRebut(null)}>▸ 취소</button>
          </div>
        </div>
      );
    }
    if (npc) {
      const ts = npcTestimonies(npc);
      return (
        <div className="choice" role="dialog" aria-label={npc.name}>
          <span className="dialog__speaker">{npc.name}</span>
          <p className="dialog__text dim small-text">{npc.profile}</p>
          <div className="choice__list">
            <button className="choice__item" disabled={g.busy} onClick={() => { setNpc(null); void g.act({ type: 'talk', npc: npc.id }); }}>▸ 심문한다</button>
            <button className="choice__item" onClick={() => { setPresent({ npc }); setNpc(null); }}>▸ 증거를 보여준다</button>
            {ts.length > 0 && (
              <button className="choice__item choice__item--hot" onClick={() => { setRebut(npc); setNpc(null); }}>▸ 진술을 반박한다 ⚡</button>
            )}
            <button className="choice__item dim" onClick={() => setNpc(null)}>▸ 돌아선다</button>
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <div className={`screen game ${scare ? 'game--scare' : ''} ${view.danger ? 'game--danger' : ''} ${g.pending?.type === 'move' ? 'game--moving' : ''}`}>
      {g.busy && <div className="actbar" aria-hidden />}
      <header className="game__top">
        <button className="px-link" onClick={() => nav('/')} aria-label="나가기 (자리는 유지됩니다)">← 나가기</button>
        <span className="game__where">
          <i className={`dot ${partner?.online ? 'dot--on' : ''}`} aria-hidden />
          {view.partner.name}: {view.partner.together ? '같은 장소' : view.partner.locationName}
          {!partner?.online && <span className="tag tag--red">연결 끊김</span>}
        </span>
        {phase === 'investigation' && (
          <PixelButton variant="ghost" className="report-btn" disabled={g.busy || !!view.danger} onClick={() => setConfirmReport(true)}>📝 최종 보고서</PixelButton>
        )}
        {backend.kind === 'local' && <span className="badge">LOCAL</span>}
        <SoundToggle />
      </header>
      {(g.status === 'reconnecting' || g.status === 'offline') && <div className="conn-banner">연결이 불안정합니다. 다시 연결하는 중…</div>}

      <div className="game__body">
        <main className="game__main">
          {phase === 'report' && view.report ? (
            <ReportForm view={view} busy={g.busy} act={g.act} />
          ) : phase === 'ending' && view.result && !g.dialog ? (
            <ResultCard view={view} onHome={() => nav('/')} />
          ) : (
            <>
              <SceneView
                view={view}
                me={me.appearance}
                partner={partner?.appearance}
                onObject={(o) => { if (phase !== 'investigation') return; setNpc(null); setRebut(null); setPicked(o); }}
                onNpc={(n) => { if (phase !== 'investigation') return; setPicked(null); setRebut(null); setNpc(n); }}
              >
                <TimerChips timers={view.timers ?? []} serverTime={view.serverTime} onExpire={() => g.act({ type: 'sync' })} />
                {view.danger && !g.dialog && (
                  <DangerBanner
                    danger={view.danger}
                    serverTime={view.serverTime}
                    busy={g.busy}
                    onRescue={() => g.act({ type: 'rescue' })}
                    onStall={(index) => g.act({ type: 'stall', index })}
                    onExpire={() => g.act({ type: 'sync' })}
                  />
                )}
                {overlay()}
              </SceneView>
              {phase === 'investigation' && (
                <>
                  <p className="game__desc">{view.location.description}</p>
                  <nav className="exits" aria-label="이동">
                    {view.location.exits.map((x) => (
                      <PixelButton
                        key={x.id}
                        variant="ghost"
                        className={g.pending?.to === x.id ? 'is-pending' : ''}
                        disabled={!x.accessible || g.busy || view.danger?.role === 'victim'}
                        onClick={() => g.act({ type: 'move', to: x.id })}
                      >
                        {x.accessible ? '🚪' : '🔒'} {x.name}{g.pending?.to === x.id && <span className="dots" aria-label="이동하는 중" />}
                      </PixelButton>
                    ))}
                  </nav>
                </>
              )}
            </>
          )}
        </main>

        <aside className="game__side">
          <div className="tabs" role="tablist">
            {tabs.map((t) => (
              <button key={t.id} role="tab" aria-selected={tab === t.id} className={`tab ${tab === t.id ? 'on' : ''} ${t.mobileOnly ? 'tab--mobile' : ''}`} onClick={() => openTab(t.id)}>
                {t.label}
                {!!t.badge && <span className="tab__badge">{t.badge}</span>}
              </button>
            ))}
          </div>
          <div className={`tabpanel ${tab === 'chat' ? 'tabpanel--chat' : ''}`}>
            {tab === 'log' && <LogPanel view={view} />}
            {(tab === 'notebook' || tab === 'board') && (
              <>
                {phase === 'investigation' && (
                  <div className="combine-bar">
                    {combineSel ? (
                      <>
                        <span className="hint">조합할 증거를 2개 이상 고르세요 ({combineSel.length})</span>
                        <button className="px-link small" disabled={combineSel.length < 2 || g.busy} onClick={() => { void g.act({ type: 'combine', evidence: combineSel }); setCombineSel(null); }}>🔗 조합하기</button>
                        <button className="px-link small" onClick={() => setCombineSel(null)}>취소</button>
                      </>
                    ) : (
                      <button className="px-link small" onClick={() => setCombineSel([])}>🔗 증거 조합</button>
                    )}
                  </div>
                )}
                <EvidenceList
                  items={tab === 'notebook' ? view.notebook : view.board}
                  empty={tab === 'notebook' ? '개인 수첩이 비어 있습니다. 혼자 찾은 증거는 여기에 쌓이고, 상대는 볼 수 없습니다.' : '공동 수사 보드가 비어 있습니다.'}
                  selected={combineSel ?? undefined}
                  onOpen={(e) => (combineSel ? toggleSel(e) : setEvidence(e))}
                />
                {tab === 'board' && <TestimonyList items={view.testimonies} />}
                {tab === 'board' && view.archive.length > 0 && (
                  <details className="archive">
                    <summary>🗄 기록철 ({view.archive.length})</summary>
                    <p className="hint pad-x">조합에 다 쓴 증거입니다. 언제든 다시 보고, 제시·보고서에도 쓸 수 있습니다.</p>
                    <EvidenceList
                      items={view.archive}
                      empty=""
                      selected={combineSel ?? undefined}
                      onOpen={(e) => (combineSel ? toggleSel(e) : setEvidence(e))}
                    />
                  </details>
                )}
              </>
            )}
            {tab === 'map' && <MapPanel view={view} busy={g.busy || phase !== 'investigation' || view.danger?.role === 'victim'} onMove={(id) => g.act({ type: 'move', to: id })} />}
            {tab === 'chat' && <ChatPanel messages={g.chat} players={room.players} onSend={g.send} />}
          </div>
          <div className="side-chat">
            <h3 className="side-chat__title">채팅</h3>
            <ChatPanel messages={g.chat} players={room.players} onSend={g.send} />
          </div>
        </aside>
      </div>

      <Toast message={g.gameError} kind="error" />
      {!g.gameError && <Toast message={g.notice} />}

      <EvidencePicker
        open={!!present}
        view={view}
        title={present?.testimony ? '어떤 증거로 반박할까?' : `${present?.npc.name}에게 보여줄 증거`}
        hint={present?.testimony ? `"${present.testimony.statement}"` : undefined}
        onClose={() => setPresent(null)}
        onPick={(id) => {
          const p = present!;
          setPresent(null);
          void g.act({ type: 'present', npc: p.npc.id, evidence: id, ...(p.testimony ? { testimony: p.testimony.id } : {}) });
        }}
      />

      <Modal open={confirmReport} onClose={() => setConfirmReport(false)} title="최종 보고서 작성">
        <div className="evidence-detail">
          <p>보고서를 펼치면 <b>두 사람 모두 수사가 잠시 멈추고</b> 보고서 화면으로 바뀝니다.</p>
          <p className="hint">작성 중에도 "수사로 돌아가기"로 언제든 돌아올 수 있습니다. 두 사람이 모두 서명하면 제출되고 엔딩이 결정됩니다.</p>
          <PixelButton sound="confirm" onClick={() => { setConfirmReport(false); void g.act({ type: 'openReport' }); }}>📝 보고서 펼치기</PixelButton>
        </div>
      </Modal>

      <Modal open={!!evidence} onClose={() => setEvidence(null)} title={evidence?.name ?? ''}>
        {evidence && (
          <div className="evidence-detail">
            <EvidenceImage room={g.room} card={evidence} />
            <span className="evidence-detail__icon" aria-hidden>{evidenceIcon(evidence.icon, evidence.category)}</span>
            <p>{evidence.description}</p>
            {evidence.details && <p className="dim">{evidence.details}</p>}
            <p className="hint">
              {evidence.archived
                ? '🗄 기록철에 보관된 증거입니다. 두 사람 모두 볼 수 있습니다.'
                : evidence.shared
                  ? '📌 공동 수사 보드에 있습니다. 두 사람 모두 볼 수 있습니다.'
                  : '🔒 내 수첩에만 있습니다. 파트너는 아직 모릅니다.'}
            </p>
            {!evidence.shared && phase === 'investigation' && (
              <PixelButton sound="confirm" disabled={g.busy} onClick={async () => { await g.act({ type: 'share', evidence: evidence.id }); setEvidence(null); setTab('board'); }}>
                📌 공동 보드에 공유
              </PixelButton>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
