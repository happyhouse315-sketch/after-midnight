import { useEffect, useState } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { backend, toGameError } from './net';
import { TitleScreen } from './screens/TitleScreen';
import { RoomScreen } from './screens/RoomScreen';
import { GameScreen } from './screens/GameScreen';
import { t } from './i18n/ko';

/** 익명 로그인이 끝난 뒤에 화면을 보여줌 */
export function App() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    backend.init().then(() => setReady(true)).catch((e) => setError(toGameError(e).message));
  }, []);

  if (error) return <div className="screen center"><p className="error-text">{error}</p></div>;
  if (!ready) return <div className="screen center"><p className="loading">{t.connecting}</p></div>;

  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<TitleScreen />} />
        <Route path="/room/:code" element={<RoomScreen />} />
        <Route path="/game/:code" element={<GameScreen />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  );
}
