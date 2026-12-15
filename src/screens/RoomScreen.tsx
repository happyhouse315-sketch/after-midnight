import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { EpisodeMeta } from '@shared/episode';
import type { RoomPlayer } from '@shared/player';
import { backend } from '../net';
import { useRoom } from '../state/useRoom';
import { NightScene } from '../fx/NightScene';
import { PixelCharacter } from '../pixel/PixelCharacter';
import { Modal, Panel, PixelButton, SoundToggle, Toast } from '../ui/components';
import { CharacterEditor } from './CharacterEditor';
import { t } from '../i18n/ko';

/** 초대 링크 (HashRouter 기준 — GitHub Pages 에서도 새로고침/공유 가능) */
export function inviteUrl(code: string) {
  return `${location.origin}${import.meta.env.BASE_URL}#/room/${code}`;
}

export function RoomScreen() {
  const { code = '' } = useParams();
  const nav = useNavigate();
  const r = useRoom(code.toUpperCase());
  const { room, me, partner, isHost } = r;
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [episode, setEpisode] = useState<EpisodeMeta | null>(null);

  useEffect(() => {
    if (!room) return;
    backend.listEpisodes().then((list) => setEpisode(list.find((e) => e.id === room.episodeId) ?? null)).catch(() => undefined);
  }, [room?.episodeId]); // eslint-disable-line react-hooks/exhaustive-deps

  // 게임이 시작되면 두 사람 모두 게임 화면으로
  useEffect(() => {
    if (room?.status === 'playing' || room?.status === 'finished') nav(`/game/${room.code}`, { replace: true });
  }, [room?.status, room?.code, nav]);

  const seats = useMemo(() => {
    const bySeat = (s: 'p1' | 'p2') => room?.players.find((p) => p.seat === s) ?? null;
    return [bySeat('p1'), bySeat('p2')];
  }, [room]);

  const copy = async () => {
    const url = inviteUrl(room!.code);
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ title: 'AFTER MIDNIGHT', text: `수사에 합류해 줘. 코드: ${room!.code}`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* 사용자가 공유 취소 */
    }
  };

  const leave = async () => {
    await r.leave();
    nav('/');
  };

  if (!room) {
    return (
      <div className="screen center">
        <NightScene dim={0.6} lightning={false} />
        {r.error ? (
          <Panel title="접속 실패" className="narrow">
            <p>{r.error}</p>
            <PixelButton onClick={() => nav('/')}>처음으로</PixelButton>
          </Panel>
        ) : (
          <p className="loading">{t.connecting}</p>
        )}
      </div>
    );
  }

  const bothReady = room.players.length === 2 && room.players.every((p) => p.ready);

  return (
    <div className="screen room-screen">
      <NightScene dim={0.55} />
      <div className="topbar">
        <button className="px-link" onClick={leave}>← {t.leave}</button>
        <span className="topbar__title">{t.lobby}</span>
        {backend.kind === 'local' && <span className="badge">LOCAL</span>}
        <SoundToggle />
      </div>

      {(r.status === 'reconnecting' || r.status === 'offline') && <div className="conn-banner">{t.reconnecting}</div>}

      <main className="room-main">
        <Panel className="case-file">
          <span className="case-file__stamp">CASE FILE</span>
          <h2>{episode?.title ?? room.episodeId}</h2>
          {episode?.subtitle && <p className="dim">{episode.subtitle}</p>}
          {episode && <p className="case-file__syn">{episode.synopsis}</p>}

          <div className="invite">
            <span className="field-label">{t.inviteCode}</span>
            <strong className="invite__code" aria-label={`초대 코드 ${room.code.split('').join(' ')}`}>{room.code}</strong>
            <PixelButton variant="ghost" onClick={copy}>{copied ? `✔ ${t.copied}` : `🔗 ${t.copyLink}`}</PixelButton>
          </div>
        </Panel>

        <div className="seats">
          {seats.map((p, i) => (
            <SeatCard key={i} player={p} seatLabel={i === 0 ? 'DETECTIVE 01' : 'DETECTIVE 02'} isMe={p?.userId === me?.userId} isHost={p?.userId === room.hostId} />
          ))}
        </div>

        <div className="room-actions">
          {me && (
            <>
              <PixelButton variant="ghost" disabled={me.ready || r.busy} onClick={() => setEditing(true)}>✎ {t.editCharacter}</PixelButton>
              <PixelButton variant={me.ready ? 'ghost' : 'primary'} disabled={r.busy} sound="confirm" onClick={() => r.setReady(!me.ready)}>
                {me.ready ? t.unsetReady : `✔ ${t.setReady}`}
              </PixelButton>
            </>
          )}
          {isHost && (
            <PixelButton variant="danger" sound="confirm" disabled={!bothReady || r.busy || !partner?.online} onClick={r.start}>
              ▶ {t.start}
            </PixelButton>
          )}
        </div>
        <p className="hint center-text">
          {!partner ? t.waitingPartner : isHost ? (bothReady ? '' : t.startHintHost) : t.startHintGuest}
        </p>
      </main>

      <Toast message={r.error} kind="error" />

      <Modal open={editing} onClose={() => setEditing(false)} title={t.editor.title}>
        {me && (
          <CharacterEditor
            initial={{ name: me.name, appearance: me.appearance }}
            onCancel={() => setEditing(false)}
            onSave={async (p) => {
              await r.updateProfile(p);
              setEditing(false);
            }}
          />
        )}
      </Modal>
    </div>
  );
}

function SeatCard({ player, seatLabel, isMe, isHost }: { player: RoomPlayer | null; seatLabel: string; isMe: boolean; isHost: boolean }) {
  if (!player) {
    return (
      <div className="seat seat--empty">
        <span className="seat__label">{seatLabel}</span>
        <div className="seat__stage"><div className="silhouette" aria-hidden>?</div></div>
        <span className="seat__name dim">{t.emptySeat}</span>
        <span className="seat__status dim">{t.waitingPartner}</span>
      </div>
    );
  }
  return (
    <div className={`seat ${player.ready ? 'seat--ready' : ''} ${!player.online ? 'seat--offline' : ''} ${isMe ? 'seat--me' : ''}`}>
      <span className="seat__label">
        {seatLabel}
        {isHost && <span className="tag tag--gold">{t.host}</span>}
        {isMe && <span className="tag">{t.you}</span>}
      </span>
      <div className="seat__stage">
        <PixelCharacter appearance={player.appearance} scale={7} dim={!player.online} title={player.name} />
      </div>
      <span className="seat__name">
        <i className={`dot ${player.online ? 'dot--on' : ''}`} aria-hidden /> {player.name}
      </span>
      <span className="seat__status">{!player.online ? t.offline : player.ready ? `✔ ${t.ready}` : t.notReady}</span>
    </div>
  );
}
