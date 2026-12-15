import { useEffect, useRef } from 'react';
import { ambience } from './ambience';

/**
 * 저해상도(192×108) 캔버스에 그린 도트 배경 + 비 + 번개 + 형광등 깜빡임.
 * CSS 로 확대(image-rendering: pixelated)해서 32비트풍 픽셀감을 유지합니다.
 * 고정 레이어는 한 번만 그리고, 매 프레임에는 비와 조명만 다시 그립니다.
 */
const VW = 192;
const VH = 108;

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// 창문 영역
const WIN = { x: 52, y: 12, w: 88, h: 52 };

function drawStatic(ctx: CanvasRenderingContext2D) {
  const r = rng(7);
  // 벽
  ctx.fillStyle = '#14131a';
  ctx.fillRect(0, 0, VW, VH);
  for (let x = 0; x < VW; x += 6) {
    ctx.fillStyle = x % 12 === 0 ? '#17161e' : '#121118';
    ctx.fillRect(x, 0, 3, 78);
  }
  // 걸레받이 & 바닥
  ctx.fillStyle = '#0d0c11';
  ctx.fillRect(0, 76, VW, 3);
  for (let y = 79; y < VH; y += 4) {
    ctx.fillStyle = y % 8 === 3 ? '#1a1820' : '#16141b';
    ctx.fillRect(0, y, VW, 4);
  }
  // 밤하늘 (디더링)
  for (let y = 0; y < WIN.h; y++) {
    for (let x = 0; x < WIN.w; x++) {
      const t = y / WIN.h;
      const dither = (x + y) % 2 === 0 ? 0.04 : 0;
      ctx.fillStyle = t + dither < 0.5 ? '#0b1022' : t + dither < 0.8 ? '#0e1430' : '#121a3a';
      ctx.fillRect(WIN.x + x, WIN.y + y, 1, 1);
    }
  }
  // 도시 실루엣
  let bx = WIN.x;
  while (bx < WIN.x + WIN.w) {
    const bw = 6 + Math.floor(r() * 12);
    const bh = 10 + Math.floor(r() * 28);
    const top = WIN.y + WIN.h - bh;
    ctx.fillStyle = r() > 0.5 ? '#070a16' : '#090c1b';
    ctx.fillRect(bx, top, bw, bh);
    for (let wy = top + 2; wy < WIN.y + WIN.h - 2; wy += 3)
      for (let wx = bx + 1; wx < bx + bw - 1; wx += 2)
        if (r() > 0.86) {
          ctx.fillStyle = r() > 0.3 ? '#c9a55a' : '#7f9bb8';
          ctx.fillRect(wx, wy, 1, 1);
        }
    bx += bw;
  }
  // 창틀
  ctx.fillStyle = '#2a2630';
  ctx.fillRect(WIN.x - 3, WIN.y - 3, WIN.w + 6, 3);
  ctx.fillRect(WIN.x - 3, WIN.y + WIN.h, WIN.w + 6, 4);
  ctx.fillRect(WIN.x - 3, WIN.y, 3, WIN.h);
  ctx.fillRect(WIN.x + WIN.w, WIN.y, 3, WIN.h);
  ctx.fillRect(WIN.x + WIN.w / 2 - 1, WIN.y, 2, WIN.h);
  ctx.fillRect(WIN.x, WIN.y + 24, WIN.w, 2);
  ctx.fillStyle = '#3a3542';
  ctx.fillRect(WIN.x - 4, WIN.y + WIN.h + 3, WIN.w + 8, 1);
  // 블라인드 줄 (왼쪽 위)
  ctx.fillStyle = '#1d1b24';
  for (let y = WIN.y; y < WIN.y + 14; y += 2) ctx.fillRect(WIN.x, y, WIN.w / 2 - 1, 1);
  // 책상
  ctx.fillStyle = '#2b1f18';
  ctx.fillRect(8, 82, 70, 6);
  ctx.fillStyle = '#1d1410';
  ctx.fillRect(10, 88, 4, 18);
  ctx.fillRect(72, 88, 4, 18);
  ctx.fillRect(40, 88, 34, 12);
  // 서류 더미 & 머그
  ctx.fillStyle = '#b9b3a3';
  ctx.fillRect(18, 79, 14, 3);
  ctx.fillStyle = '#8d8778';
  ctx.fillRect(19, 78, 12, 1);
  ctx.fillStyle = '#5b2631';
  ctx.fillRect(60, 78, 4, 4);
  // 서류 캐비닛
  ctx.fillStyle = '#23252c';
  ctx.fillRect(154, 54, 24, 52);
  ctx.fillStyle = '#30333c';
  for (let y = 58; y < 104; y += 12) ctx.fillRect(156, y, 20, 10);
  ctx.fillStyle = '#6b6f7a';
  for (let y = 62; y < 104; y += 12) ctx.fillRect(164, y, 4, 1);
  // 코르크 보드 + 붉은 실
  ctx.fillStyle = '#4a3726';
  ctx.fillRect(150, 16, 32, 24);
  ctx.fillStyle = '#d7d3c8';
  ctx.fillRect(153, 19, 6, 7);
  ctx.fillRect(170, 21, 7, 6);
  ctx.fillRect(160, 30, 6, 7);
  ctx.fillStyle = '#c43c3c';
  for (let i = 0; i < 12; i++) ctx.fillRect(158 + i, 23 + Math.floor(i / 4), 1, 1);
  for (let i = 0; i < 8; i++) ctx.fillRect(163 + i % 2, 26 + i, 1, 1);
  // 천장 등 (갓)
  ctx.fillStyle = '#2f2d36';
  ctx.fillRect(24, 0, 1, 8);
  ctx.fillRect(18, 8, 13, 3);
}

interface Props {
  dim?: number; // 0~1, 화면 어둡게
  lightning?: boolean;
  className?: string;
}

export function NightScene({ dim = 0, lightning = true, className = '' }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    const bg = document.createElement('canvas');
    bg.width = VW;
    bg.height = VH;
    drawStatic(bg.getContext('2d')!);

    const drops = Array.from({ length: 70 }, () => ({ x: Math.random() * WIN.w, y: Math.random() * WIN.h, v: 1.6 + Math.random() * 1.4 }));
    const beads = Array.from({ length: 14 }, () => ({ x: Math.random() * WIN.w, y: Math.random() * WIN.h, v: Math.random() * 0.15 }));
    let flash = 0;
    let nextBolt = performance.now() + 4000 + Math.random() * 6000;
    let lampOn = true;
    let raf = 0;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const frame = (now: number) => {
      ctx.drawImage(bg, 0, 0);

      // 번개
      if (lightning && now > nextBolt) {
        flash = 1;
        nextBolt = now + 7000 + Math.random() * 12000;
        ambience.thunder(0.6 + Math.random() * 0.4);
      }
      if (flash > 0) {
        ctx.fillStyle = `rgba(200,210,255,${flash * 0.55})`;
        ctx.fillRect(WIN.x, WIN.y, WIN.w, WIN.h);
        ctx.fillStyle = `rgba(160,170,220,${flash * 0.12})`;
        ctx.fillRect(0, 0, VW, VH);
        flash = flash > 0.5 && Math.random() > 0.7 ? 0.9 : flash - 0.06;
      }

      // 비 (창문 안쪽만)
      ctx.fillStyle = '#5a6a92';
      for (const d of drops) {
        if (!reduce) {
          d.y += d.v;
          d.x -= d.v * 0.25;
        }
        if (d.y > WIN.h) {
          d.y = -3;
          d.x = Math.random() * (WIN.w + 10);
        }
        if (d.x >= 0 && d.x < WIN.w) ctx.fillRect(WIN.x + Math.floor(d.x), WIN.y + Math.floor(d.y), 1, 2);
      }
      // 유리창 물방울
      ctx.fillStyle = '#8796bf';
      for (const b of beads) {
        if (!reduce) b.y += b.v;
        if (b.y > WIN.h - 1) b.y = 0;
        ctx.fillRect(WIN.x + Math.floor(b.x), WIN.y + Math.floor(b.y), 1, 1);
      }
      // 창틀 다시 덮기(빗줄기 위)
      ctx.fillStyle = '#2a2630';
      ctx.fillRect(WIN.x + WIN.w / 2 - 1, WIN.y, 2, WIN.h);
      ctx.fillRect(WIN.x, WIN.y + 24, WIN.w, 2);

      // 깜빡이는 천장 등
      if (!reduce && Math.random() < 0.012) lampOn = !lampOn;
      if (!lampOn && Math.random() < 0.15) lampOn = true;
      ambience.setHum(lampOn);
      if (lampOn) {
        ctx.fillStyle = '#e8d9a0';
        ctx.fillRect(20, 11, 9, 1);
        const g = ctx.createRadialGradient(24, 14, 2, 24, 40, 70);
        g.addColorStop(0, 'rgba(232,217,160,0.22)');
        g.addColorStop(1, 'rgba(232,217,160,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, VW, VH);
      }

      // 비네팅 + 어둡게
      const v = ctx.createRadialGradient(VW / 2, VH / 2, 30, VW / 2, VH / 2, 120);
      v.addColorStop(0, 'rgba(0,0,0,0)');
      v.addColorStop(1, `rgba(0,0,0,${0.55 + dim * 0.3})`);
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, VW, VH);
      if (dim) {
        ctx.fillStyle = `rgba(4,4,8,${dim * 0.5})`;
        ctx.fillRect(0, 0, VW, VH);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ambience.setHum(false);
    };
  }, [dim, lightning]);

  return <canvas ref={ref} width={VW} height={VH} className={`night-scene ${className}`} aria-hidden />;
}
