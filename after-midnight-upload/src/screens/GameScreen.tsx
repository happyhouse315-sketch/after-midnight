import { useNavigate, useParams } from 'react-router-dom';
import { useRoom } from '../state/useRoom';
import { NightScene } from '../fx/NightScene';
import { PixelCharacter } from '../pixel/PixelCharacter';
import { Panel, PixelButton } from '../ui/components';
import { t } from '../i18n/ko';

/**
 * 1단계: 게임 시작 확인용 자리표시 화면.
 * 2단계에서 장소 화면 · 채팅 · 증거 인벤토리 · 수사 보드로 교체됩니다.
 * 이 화면으로 바로 들어와도(새로고침/재접속) 방 멤버면 그대로 복귀합니다.
 */
export function GameScreen() {
  const { code = '' } = useParams();
  const nav = useNavigate();
  const { room, me, partner, error } = useRoom(code.toUpperCase());

  return (
    <div className="screen center">
      <NightScene dim={0.75} />
      <Panel title={t.game.started} className="narrow">
        {error && <p className="error-text">{error}</p>}
        {room && (
          <>
            <div className="duo-row">
              {[me, partner].map((p) =>
                p ? (
                  <figure key={p.userId}>
                    <PixelCharacter appearance={p.appearance} scale={6} dim={!p.online} />
                    <figcaption>{p.name}</figcaption>
                  </figure>
                ) : null,
              )}
            </div>
            <p className="dim">{t.game.stub}</p>
          </>
        )}
        <PixelButton variant="ghost" onClick={() => nav('/')}>{t.game.back}</PixelButton>
      </Panel>
    </div>
  );
}
