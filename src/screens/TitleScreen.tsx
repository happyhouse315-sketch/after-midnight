import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { EpisodeMeta } from '@shared/episode';
import { backend, toGameError } from '../net';
import { NightScene } from '../fx/NightScene';
import { ambience } from '../fx/ambience';
import { Modal, PixelButton, SoundToggle, Toast } from '../ui/components';
import { profileFor } from '../state/profile';
import { PixelCharacter } from '../pixel/PixelCharacter';
import { DEFAULT_DETECTIVES } from '../pixel/character';
import { t } from '../i18n/ko';

export function TitleScreen() {
  const nav = useNavigate();
  const [episodes, setEpisodes] = useState<EpisodeMeta[]>([]);
  const [picking, setPicking] = useState(false);
  const [joining, setJoining] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    backend
      .listEpisodes()
      .then((list) => setEpisodes([...list].sort((a, b) => (a.order ?? 50) - (b.order ?? 50) || a.id.localeCompare(b.id))))
      .catch((e) => setError(toGameError(e).message));
  }, []);

  const create = async (ep: EpisodeMeta) => {
    setBusy(true);
    try {
      const room = await backend.createRoom(ep.id, profileFor('p1'));
      ambience.blip('confirm');
      nav(`/room/${room.code}`);
    } catch (e) {
      ambience.blip('error');
      setError(toGameError(e).message);
    } finally {
      setBusy(false);
    }
  };

  const join = () => {
    const c = code.trim().toUpperCase();
    if (c.length !== 6) return setError('초대 코드는 6자리입니다.');
    nav(`/room/${c}`);
  };

  return (
    <div className="screen title-screen" onPointerDown={() => ambience.unlock()}>
      <NightScene />
      <div className="topbar">
        {backend.kind === 'local' && <span className="badge">LOCAL</span>}
        <SoundToggle />
      </div>

      <main className="title-main">
        <div className="title-duo" aria-hidden>
          <PixelCharacter appearance={DEFAULT_DETECTIVES[0].appearance} scale={5} />
          <PixelCharacter appearance={DEFAULT_DETECTIVES[1].appearance} scale={5} flip />
        </div>
        <h1 className="logo" data-text={t.title}>{t.title}</h1>
        <p className="tagline">{t.tagline}</p>

        <div className="title-menu">
          <PixelButton sound="confirm" onClick={() => setPicking(true)} disabled={busy}>▶ {t.newCase}</PixelButton>
          <PixelButton variant="ghost" onClick={() => setJoining(true)}>{t.joinCase}</PixelButton>
        </div>
        {backend.kind === 'local' && <p className="hint">{t.localMode}</p>}
      </main>

      <Toast message={error} kind="error" />

      <Modal open={picking} onClose={() => setPicking(false)} title={t.chooseEpisode}>
        <ul className="episode-list">
          {episodes.map((ep) => (
            <li key={ep.id}>
              <button className="episode-card" onClick={() => create(ep)} disabled={busy}>
                <span className="episode-card__title">
                  {ep.badge && <span className={`ep-badge ${ep.badge === '튜토리얼' ? 'ep-badge--dim' : ''}`}>{ep.badge}</span>}
                  {ep.title}
                </span>
                {ep.subtitle && <span className="episode-card__sub">{ep.subtitle}</span>}
                <span className="episode-card__syn">{ep.synopsis}</span>
                <span className="episode-card__meta">
                  ⏱ {t.minutes(...ep.estimatedMinutes)} · {t.difficulty} {'★'.repeat(ep.difficulty)}{'☆'.repeat(5 - ep.difficulty)}
                  {ep.contentWarnings?.length ? ` · ⚠ ${ep.contentWarnings.join(', ')}` : ''}
                </span>
              </button>
            </li>
          ))}
          {episodes.length === 0 && <li className="hint">등록된 에피소드가 없습니다.</li>}
        </ul>
      </Modal>

      <Modal open={joining} onClose={() => setJoining(false)} title={t.joinCase}>
        <form
          className="join-form"
          onSubmit={(e) => {
            e.preventDefault();
            join();
          }}
        >
          <input
            className="px-input code-input"
            value={code}
            maxLength={6}
            autoFocus
            autoCapitalize="characters"
            autoComplete="off"
            placeholder={t.codePlaceholder}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
          />
          <PixelButton type="submit" sound="confirm">{t.join}</PixelButton>
        </form>
      </Modal>
    </div>
  );
}
