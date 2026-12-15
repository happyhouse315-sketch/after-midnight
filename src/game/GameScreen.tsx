import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { EvidenceCard, PlayerView, ViewObject } from '@shared/engine/types';
import { useGame } from './useGame';
import { SceneView } from './SceneView';
import { DialogBox } from './DialogBox';
import { ChatPanel, EvidenceList, LogPanel, MapPanel } from './Panels';
import { evidenceIcon } from './art/sprites';
import { Modal, PixelButton, SoundToggle, Toast } from '../ui/components';
import { NightScene } from '../fx/NightScene';
import { backend } from '../net';

type Tab = 'log' | 'notebook' | 'board' | 'map' | 'chat';
type Npc = PlayerView['location']['npcs'][number];

/**
 * 2단계 게임 화면
 *  [장소 화면 + 대화창 + 출구]  |  [기록·수첩·보드·지도 탭]
 *                              |  [채팅]
 * 모바일: 장소 화면 아래에 탭(채팅 포함)
 */
export function GameScreen() {
  const { code = '' } = useParams();
  const nav = useNavigate();
  const g = useGame(code.toUpperCase());
  const { view, room, me, partner } = g;
  const [tab, setTab] = useState<Tab>('log');
  const [picked, setPicked] = useState<ViewObject | null>(null);
  const [npc, setNpc] = useState<Npc | null>(null);
  const [evidence, setEvidence] = useState<EvidenceCard | null>(null);
  const [scare, setScare] = useState(false);

  // 장소가 바뀌면 선택 해제
  useEffect(() => {
    setPicked(null);
    setNpc(null);
  }, [view?.location.id]);

  // 깜짝 연출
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

  return (
    <div className={`screen game ${scare ? 'game--scare' : ''}`}>
      <header className="game__top">
        <button className="px-link" onClick={() => nav('/')} aria-label="나가기 (자리는 유지됩니다)">← 나가기</button>
        <span className="game__where">
          <i className={`dot ${partner?.online ? 'dot--on' : ''}`} aria-hidden />
          {view.partner.name}: {view.partner.together ? '같은 장소' : view.partner.locationName}
          {!partner?.online && <span className="tag tag--red">연결 끊김</span>}
        </span>
        {backend.kind === 'local' && <span className="badge">LOCAL</span>}
        <SoundToggle />
      </header>
      {(g.status === 'reconnecting' || g.status === 'offline') && <div className="conn-banner">연결이 불안정합니다. 다시 연결하는 중…</div>}

      <div className="game__body">
        <main className="game__main">
          <SceneView
            view={view}
            me={me.appearance}
            partner={partner?.appearance}
            onObject={(o) => {
              setNpc(null);
              setPicked(o);
            }}
            onNpc={(n) => {
              setPicked(null);
              setNpc(n);
            }}
          >
            {g.dialog ? (
              <DialogBox entry={g.dialog} onNext={g.nextDialog} remaining={0} />
            ) : picked ? (
              <div className="choice" role="dialog" aria-label={picked.name}>
                <span className="dialog__speaker">{picked.name}</span>
                <div className="choice__list">
                  {picked.interactions.map((i) => (
                    <button
                      key={i.id}
                      className="choice__item"
                      disabled={g.busy}
                      onClick={() => {
                        setPicked(null);
                        void g.act({ type: 'interact', object: picked.id, interaction: i.id });
                      }}
                    >
                      ▸ {i.label}
                      {i.together && <span className="tag" title="두 사람이 같은 장소에 있어야 합니다">함께</span>}
                      {i.done && <span className="dim"> (완료)</span>}
                    </button>
                  ))}
                  <button className="choice__item dim" onClick={() => setPicked(null)}>▸ 그만둔다</button>
                </div>
              </div>
            ) : npc ? (
              <div className="choice" role="dialog" aria-label={npc.name}>
                <span className="dialog__speaker">{npc.name}</span>
                <p className="dialog__text">{npc.profile}</p>
                <div className="choice__list">
                  <button className="choice__item" disabled title="3단계에서 구현">▸ 심문한다 <span className="dim">(3단계 예정)</span></button>
                  <button className="choice__item dim" onClick={() => setNpc(null)}>▸ 돌아선다</button>
                </div>
              </div>
            ) : null}
          </SceneView>

          <p className="game__desc">{view.location.description}</p>
          <nav className="exits" aria-label="이동">
            {view.location.exits.map((x) => (
              <PixelButton key={x.id} variant="ghost" disabled={!x.accessible || g.busy} onClick={() => g.act({ type: 'move', to: x.id })}>
                {x.accessible ? '🚪' : '🔒'} {x.name}
              </PixelButton>
            ))}
          </nav>
        </main>

        <aside className="game__side">
          <div className="tabs" role="tablist">
            {tabs.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                className={`tab ${tab === t.id ? 'on' : ''} ${t.mobileOnly ? 'tab--mobile' : ''}`}
                onClick={() => openTab(t.id)}
              >
                {t.label}
                {!!t.badge && <span className="tab__badge">{t.badge}</span>}
              </button>
            ))}
          </div>
          <div className={`tabpanel ${tab === 'chat' ? 'tabpanel--chat' : ''}`}>
            {tab === 'log' && <LogPanel view={view} />}
            {tab === 'notebook' && <EvidenceList items={view.notebook} empty="개인 수첩이 비어 있습니다. 혼자 찾은 증거는 여기에 쌓이고, 상대는 볼 수 없습니다." onOpen={setEvidence} />}
            {tab === 'board' && <EvidenceList items={view.board} empty="공동 수사 보드가 비어 있습니다." onOpen={setEvidence} />}
            {tab === 'map' && <MapPanel view={view} busy={g.busy} onMove={(id) => g.act({ type: 'move', to: id })} />}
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

      <Modal open={!!evidence} onClose={() => setEvidence(null)} title={evidence?.name ?? ''}>
        {evidence && (
          <div className="evidence-detail">
            <span className="evidence-detail__icon" aria-hidden>{evidenceIcon(evidence.icon, evidence.category)}</span>
            <p>{evidence.description}</p>
            {evidence.details && <p className="dim">{evidence.details}</p>}
            <p className="hint">{evidence.shared ? '📌 공동 수사 보드에 있습니다. 두 사람 모두 볼 수 있습니다.' : '🔒 내 수첩에만 있습니다. 파트너는 아직 모릅니다.'}</p>
            {!evidence.shared && (
              <PixelButton
                sound="confirm"
                disabled={g.busy}
                onClick={async () => {
                  await g.act({ type: 'share', evidence: evidence.id });
                  setEvidence(null);
                  setTab('board');
                }}
              >
                📌 공동 보드에 공유
              </PixelButton>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
