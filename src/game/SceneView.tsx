import { useEffect, useRef, useState } from 'react';
import type { PlayerView, ViewObject } from '@shared/engine/types';
import type { Appearance } from '@shared/player';
import { BH, BW, getBackground } from './art/backgrounds';
import { drawObject, npcLook } from './art/sprites';
import { PixelCharacter } from '../pixel/PixelCharacter';
import { ambience } from '../fx/ambience';

interface Props {
  view: PlayerView;
  me: Appearance;
  partner?: Appearance;
  onObject: (o: ViewObject) => void;
  onNpc: (npc: PlayerView['location']['npcs'][number]) => void;
  children?: React.ReactNode; // 대화창·선택지 등 오버레이
}

/**
 * 장소 화면 (쯔꾸르풍). 160×90 배경 위에 오브젝트·인물을 퍼센트 좌표로 배치.
 * 크기는 컨테이너 너비 기준(cqw)이라 PC·모바일에서 픽셀 비율이 유지됩니다.
 */
export function SceneView({ view, me, partner, onObject, onNpc, children }: Props) {
  const loc = view.location;
  const bgRef = useRef<HTMLCanvasElement>(null);
  const fxRef = useRef<HTMLCanvasElement>(null);
  const snowRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(Date.now());
  const skew = useRef(Date.now() - view.serverTime); // 서버-기기 시계 차이 보정

  const blackoutUntil = view.env.filter((e) => e.fx === 'blackout').reduce((m, e) => Math.max(m, e.until === 0 ? Infinity : e.until), 0);
  const blackout = blackoutUntil > now - skew.current;
  const flicker = loc.ambience.includes('flicker') || view.env.some((e) => e.fx === 'flicker');
  const rainy = loc.ambience.includes('rain') || loc.ambience.includes('heavyRain');
  const envSnow = view.env.filter((e) => e.fx === 'snow' || e.fx === 'heavySnow');
  const snow: 0 | 1 | 2 =
    loc.ambience.includes('heavySnow') || envSnow.some((e) => e.fx === 'heavySnow') ? 2
    : loc.ambience.includes('snow') || envSnow.length ? 1 : 0;
  const dark = loc.dark || blackout;

  useEffect(() => {
    skew.current = Date.now() - view.serverTime;
  }, [view.serverTime]);

  // 정전 종료 시각에 맞춰 다시 그리기
  useEffect(() => {
    if (!blackout || blackoutUntil === Infinity) return;
    const t = setTimeout(() => setNow(Date.now()), Math.max(0, blackoutUntil + skew.current - Date.now()) + 50);
    return () => clearTimeout(t);
  }, [blackout, blackoutUntil]);

  // 환경음
  useEffect(() => {
    const a = loc.ambience;
    // 눈 오는 밤은 빗소리 대신 낮은 바람 소리 정도만
    ambience.setRain(a.includes('heavyRain') ? 0.4 : a.includes('rain') ? 0.22 : a.includes('silence') ? 0.03 : snow === 2 ? 0.08 : snow ? 0.04 : 0.1);
    ambience.setHum(flicker && !blackout);
  }, [loc.id, flicker, blackout, snow]); // eslint-disable-line react-hooks/exhaustive-deps

  // 배경 (장소가 바뀔 때만)
  useEffect(() => {
    const c = bgRef.current?.getContext('2d');
    if (c) getBackground(loc.background).draw(c);
  }, [loc.background]);

  // 눈 (야외는 화면 전체, 실내는 창문 안)
  useEffect(() => {
    const c = snowRef.current?.getContext('2d');
    if (!c) return;
    c.clearRect(0, 0, BW, BH);
    const bg = getBackground(loc.background);
    const area = bg.outdoor ? { x: 0, y: 0, w: BW, h: BH } : bg.window;
    if (!snow || !area) return;
    const n = Math.ceil((area.w * area.h) / (snow === 2 ? 45 : 110));
    const flakes = Array.from({ length: n }, () => ({ x: Math.random() * area.w, y: Math.random() * area.h, v: 0.12 + Math.random() * (snow === 2 ? 0.35 : 0.2), p: Math.random() * 6.28, big: Math.random() < 0.15 }));
    let raf = 0;
    const loop = () => {
      c.clearRect(0, 0, BW, BH);
      for (const f of flakes) {
        f.y += f.v;
        f.p += 0.03;
        const x = f.x + Math.sin(f.p) * 1.2 - (snow === 2 ? f.y * 0.15 : 0);
        if (f.y > area.h) { f.y = 0; f.x = Math.random() * area.w; }
        const px = Math.floor(((x % area.w) + area.w) % area.w);
        c.fillStyle = f.big ? '#e8eef8' : '#b8c4d8';
        c.fillRect(area.x + px, area.y + Math.floor(f.y), f.big ? 2 : 1, f.big ? 2 : 1);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [loc.background, snow]);

  // 비·번개 (창문이 있는 배경만)
  useEffect(() => {
    const c = fxRef.current?.getContext('2d');
    const win = getBackground(loc.background).window;
    if (!c) return;
    c.clearRect(0, 0, BW, BH);
    if (!win || !rainy) return;
    const drops = Array.from({ length: Math.ceil(win.w * win.h / 30) }, () => ({ x: Math.random() * win.w, y: Math.random() * win.h, v: 0.8 + Math.random() }));
    let flash = 0;
    let raf = 0;
    let next = performance.now() + 5000 + Math.random() * 8000;
    const loop = (t: number) => {
      c.clearRect(0, 0, BW, BH);
      if (t > next) {
        flash = 1;
        next = t + 9000 + Math.random() * 12000;
        ambience.thunder(0.5);
      }
      if (flash > 0) {
        c.fillStyle = `rgba(200,210,255,${flash * 0.6})`;
        c.fillRect(win.x, win.y, win.w, win.h);
        flash -= 0.05;
      }
      c.fillStyle = '#5a6a92';
      for (const d of drops) {
        d.y += d.v;
        d.x -= d.v * 0.2;
        if (d.y > win.h) {
          d.y = 0;
          d.x = Math.random() * (win.w + 6);
        }
        if (d.x > 0 && d.x < win.w) c.fillRect(win.x + Math.floor(d.x), win.y + Math.floor(d.y), 1, 1);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [loc.background, rainy]);

  // 어두운 곳: 포인터/터치 위치에 손전등
  const moveLight = (e: React.PointerEvent) => {
    const el = sceneRef.current;
    if (!el || !dark) return;
    const b = el.getBoundingClientRect();
    el.style.setProperty('--lx', `${((e.clientX - b.left) / b.width) * 100}%`);
    el.style.setProperty('--ly', `${((e.clientY - b.top) / b.height) * 100}%`);
  };

  return (
    <div
      ref={sceneRef}
      className={`scene ${flicker && !blackout ? 'scene--flicker' : ''} ${blackout ? 'scene--blackout' : ''}`}
      onPointerMove={moveLight}
      onPointerDown={moveLight}
    >
      <canvas ref={bgRef} width={BW} height={BH} className="scene__layer" aria-hidden />
      <canvas ref={fxRef} width={BW} height={BH} className="scene__layer" aria-hidden />
      <canvas ref={snowRef} width={BW} height={BH} className="scene__layer" aria-hidden />

      {loc.objects.map((o) => (
        <button
          key={o.id}
          className={`hotspot ${o.state === 'seen' || o.done ? 'hotspot--done' : ''} ${o.state === 'retry' ? 'hotspot--retry' : ''}`}
          style={{ left: `${o.pos[0]}%`, top: `${o.pos[1]}%` }}
          onClick={() => onObject(o)}
          aria-label={`${o.name} 조사`}
        >
          <ObjectSprite sprite={o.sprite} />
          <span className="hotspot__label">{o.name}</span>
          {o.state === 'retry' ? (
            <i className="retry-mark" aria-label="재조사 가능">!</i>
          ) : o.state === 'seen' || o.done ? (
            <i className="seen-mark" aria-label="조사 완료">✓</i>
          ) : (
            <i className="glint" aria-hidden />
          )}
        </button>
      ))}

      {loc.npcs.map((n, i) => (
        <button key={n.id} className="actor actor--npc" style={{ left: `${10 + i * 13}%` }} onClick={() => onNpc(n)} aria-label={`${n.name}`}>
          <PixelCharacter appearance={npcLook(n.sprite)} scale={4} />
          <span className="actor__name">{n.name}</span>
        </button>
      ))}

      <div className="actor actor--me" style={{ right: view.partner.together ? '20%' : '12%' }}>
        <PixelCharacter appearance={me} scale={4} flip />
        <span className="actor__name actor__name--me">{view.me.name}</span>
      </div>
      {view.partner.together && partner && (
        <div className="actor" style={{ right: '7%' }}>
          <PixelCharacter appearance={partner} scale={4} flip />
          <span className="actor__name">{view.partner.name}</span>
        </div>
      )}

      {dark && <div className="flashlight" aria-hidden />}
      <div className="scene__plate">
        <strong>{loc.name}</strong>
        {blackout && <span className="tag tag--red">정전</span>}
      </div>
      {children}
    </div>
  );
}

function ObjectSprite({ sprite }: { sprite: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current?.getContext('2d');
    if (!c) return;
    c.clearRect(0, 0, 64, 64);
    drawObject(c, sprite, 4);
  }, [sprite]);
  return <canvas ref={ref} width={64} height={64} className="hotspot__sprite" aria-hidden />;
}
