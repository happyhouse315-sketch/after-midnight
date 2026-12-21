/**
 * 장소 배경 레지스트리 — 160×90 저해상도로 그려서 확대합니다.
 * 시나리오 JSON 의 location.background 키로 찾고, 없으면 기본 배경을 씁니다.
 * 새 배경 추가: 아래 BACKGROUNDS 에 함수 하나만 등록하면 됩니다.
 */
export const BW = 160;
export const BH = 90;
export const FLOOR_Y = 64; // 바닥 시작선

export interface Background {
  draw(ctx: CanvasRenderingContext2D): void;
  /** 비·눈이 보이는 창문 영역 */
  window?: { x: number; y: number; w: number; h: number };
  /** 야외: 눈이 화면 전체에 내림 */
  outdoor?: boolean;
}

type Ctx = CanvasRenderingContext2D;
const rect = (c: Ctx, color: string, x: number, y: number, w: number, h: number) => {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
};
function rng(seed: number) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function wallAndFloor(c: Ctx, wallA: string, wallB: string, floorA: string, floorB: string) {
  rect(c, wallA, 0, 0, BW, FLOOR_Y);
  for (let x = 0; x < BW; x += 8) rect(c, wallB, x, 0, 4, FLOOR_Y);
  rect(c, '#0b0a0f', 0, FLOOR_Y - 2, BW, 2);
  for (let y = FLOOR_Y; y < BH; y += 4) rect(c, (y / 4) % 2 ? floorA : floorB, 0, y, BW, 4);
}

function nightWindow(c: Ctx, w: { x: number; y: number; w: number; h: number }) {
  const r = rng(11);
  for (let y = 0; y < w.h; y++) rect(c, y < w.h * 0.5 ? '#0b1022' : '#0f1531', w.x, w.y + y, w.w, 1);
  let bx = w.x;
  while (bx < w.x + w.w) {
    const bw = 4 + Math.floor(r() * 8);
    const bh = 6 + Math.floor(r() * (w.h - 8));
    rect(c, '#070a16', bx, w.y + w.h - bh, bw, bh);
    for (let i = 0; i < 3; i++) if (r() > 0.4) rect(c, '#c9a55a', bx + 1 + Math.floor(r() * (bw - 2)), w.y + w.h - bh + 2 + Math.floor(r() * (bh - 3)), 1, 1);
    bx += bw;
  }
  rect(c, '#2a2630', w.x - 2, w.y - 2, w.w + 4, 2);
  rect(c, '#2a2630', w.x - 2, w.y + w.h, w.w + 4, 3);
  rect(c, '#2a2630', w.x - 2, w.y, 2, w.h);
  rect(c, '#2a2630', w.x + w.w, w.y, 2, w.h);
  rect(c, '#2a2630', w.x + w.w / 2 - 1, w.y, 2, w.h);
}

const OFFICE_WIN = { x: 58, y: 8, w: 48, h: 30 };
const ARCHIVE_WIN = { x: 70, y: 4, w: 20, h: 6 };

export const BACKGROUNDS: Record<string, Background> = {
  police_office: {
    window: OFFICE_WIN,
    draw(c) {
      wallAndFloor(c, '#15141b', '#121118', '#1a1820', '#16141b');
      nightWindow(c, OFFICE_WIN);
      // 코르크 보드
      rect(c, '#4a3726', 116, 12, 30, 22);
      rect(c, '#d7d3c8', 119, 15, 6, 7);
      rect(c, '#d7d3c8', 134, 17, 7, 6);
      rect(c, '#d7d3c8', 126, 25, 6, 6);
      for (let i = 0; i < 12; i++) rect(c, '#c43c3c', 124 + i, 19 + (i >> 2), 1, 1);
      // 캐비닛
      rect(c, '#23252c', 8, 30, 20, 34);
      for (let y = 33; y < 62; y += 10) rect(c, '#30333c', 10, y, 16, 8);
      for (let y = 37; y < 62; y += 10) rect(c, '#6b6f7a', 16, y, 4, 1);
      // 시계
      rect(c, '#2f2d36', 38, 10, 9, 9);
      rect(c, '#bdb8aa', 39, 11, 7, 7);
      rect(c, '#111', 42, 12, 1, 3);
      rect(c, '#111', 42, 14, 2, 1);
      // 천장 등
      rect(c, '#2f2d36', 82, 0, 1, 3);
      rect(c, '#2f2d36', 74, 3, 17, 2);
      rect(c, '#e8d9a0', 76, 5, 13, 1);
    },
  },

  hallway: {
    draw(c) {
      rect(c, '#0d0d13', 0, 0, BW, BH);
      // 원근 복도: 벽(좌우), 천장, 바닥
      for (let y = 0; y < BH; y++) {
        const t = Math.abs(y - 42) / 48;
        const half = 14 + t * 66;
        const left = 80 - half;
        const right = 80 + half;
        if (y < 42) {
          rect(c, '#16151c', 0, y, left, 1);
          rect(c, '#16151c', right, y, BW - right, 1);
          rect(c, y % 6 === 0 ? '#1b1a22' : '#111017', left, y, right - left, 1);
        } else {
          rect(c, '#18171e', 0, y, left, 1);
          rect(c, '#18171e', right, y, BW - right, 1);
          for (let x = Math.floor(left); x < right; x += 1) {
            const k = Math.floor((x - 80) / (half / 5)) + Math.floor(y / 4);
            rect(c, k % 2 ? '#1f1d26' : '#191820', x, y, 1, 1);
          }
        }
      }
      // 끝 문
      rect(c, '#2a2430', 72, 26, 16, 22);
      rect(c, '#3a3240', 73, 27, 14, 21);
      rect(c, '#8a8a92', 84, 37, 1, 2);
      // 비상구 표시
      rect(c, '#0f3a1f', 74, 20, 12, 4);
      rect(c, '#4bd37b', 75, 21, 10, 2);
      // 옆문들
      rect(c, '#2a2430', 30, 22, 10, 30);
      rect(c, '#2a2430', 120, 22, 10, 30);
      rect(c, '#151319', 31, 23, 8, 29);
      rect(c, '#151319', 121, 23, 8, 29);
      // 계단 표시
      rect(c, '#bdb8aa', 140, 30, 10, 6);
      rect(c, '#2a2430', 141, 31, 8, 4);
      rect(c, '#bdb8aa', 143, 32, 1, 2);
      rect(c, '#bdb8aa', 144, 33, 3, 1);
      // 천장 등
      for (const x of [50, 80, 110]) rect(c, '#d8cfa0', x - 4, 8, 8, 1);
    },
  },

  archive: {
    window: ARCHIVE_WIN,
    draw(c) {
      wallAndFloor(c, '#121216', '#101014', '#1c1c20', '#18181c');
      nightWindow(c, ARCHIVE_WIN);
      const r = rng(5);
      const shelf = (x: number) => {
        rect(c, '#2b211a', x, 14, 26, 50);
        for (let y = 16; y < 62; y += 9) {
          rect(c, '#1a130e', x + 2, y, 22, 7);
          let bx = x + 2;
          while (bx < x + 23) {
            const w = 1 + Math.floor(r() * 3);
            const empty = r() > 0.85;
            if (!empty) rect(c, ['#5b2631', '#25304b', '#4e5337', '#6a5a3a', '#3b3e47'][Math.floor(r() * 5)], bx, y + 1 + Math.floor(r() * 2), w, 6);
            bx += w;
          }
          rect(c, '#3b2d22', x + 1, y + 7, 24, 2);
        }
      };
      shelf(4);
      shelf(34);
      shelf(100);
      shelf(130);
      // 백열등
      rect(c, '#2f2d36', 80, 0, 1, 12);
      rect(c, '#e8c070', 79, 12, 3, 3);
    },
  },

  default: {
    draw(c) {
      wallAndFloor(c, '#141318', '#111015', '#1a1920', '#16151b');
      rect(c, '#2a2430', 70, 26, 20, 38);
      rect(c, '#1a1620', 72, 28, 16, 36);
      rect(c, '#8a8a92', 85, 46, 2, 2);
    },
  },
};


/* ───────── EP.01 백야정신병원 ───────── */

/** 병원 벽: 위는 칠, 아래는 타일 */
function hospitalWall(c: Ctx, top: string, tileA: string, tileB: string) {
  rect(c, top, 0, 0, BW, FLOOR_Y);
  for (let y = 34; y < FLOOR_Y; y += 4) for (let x = (y / 4) % 2 ? 0 : 4; x < BW; x += 8) { rect(c, tileA, x, y, 7, 3); rect(c, tileB, x, y + 3, 8, 1); }
  rect(c, '#2b302c', 0, 33, BW, 1);
  rect(c, '#0b0a0f', 0, FLOOR_Y - 2, BW, 2);
  for (let y = FLOOR_Y; y < BH; y += 4) for (let x = (y / 4) % 2 ? 0 : 6; x < BW; x += 12) rect(c, (x + y) % 3 ? '#1b1d1c' : '#171918', x, y, 11, 3);
}
function stain(c: Ctx, x: number, y: number, w: number, h: number, seed: number) {
  const r = rng(seed);
  for (let i = 0; i < w * h / 3; i++) rect(c, 'rgba(40,30,20,0.35)', x + Math.floor(r() * w), y + Math.floor(r() * h), 1, 1 + Math.floor(r() * 3));
}
function ceilingLamp(c: Ctx, x: number) {
  rect(c, '#2f2d36', x, 0, 1, 4);
  rect(c, '#2f2d36', x - 6, 4, 13, 2);
  rect(c, '#cfe0c0', x - 5, 6, 11, 1);
}
function doorAt(c: Ctx, x: number, y: number, label?: string) {
  rect(c, '#1c1a20', x - 1, y - 1, 16, 32);
  rect(c, '#3a4440', x, y, 14, 30);
  rect(c, '#2c3431', x + 2, y + 3, 10, 8);
  rect(c, '#0e1411', x + 3, y + 4, 8, 6);
  rect(c, '#a8a290', x + 11, y + 16, 2, 2);
  if (label) for (let i = 0; i < label.length; i++) rect(c, '#bdb8aa', x + 3 + i * 3, y - 5, 2, 3);
}
function bed(c: Ctx, x: number, y: number, w = 26) {
  rect(c, '#3a3d45', x, y, w, 2);
  rect(c, '#8a8f9a', x, y + 2, w, 5);
  rect(c, '#b9b3a3', x + 1, y - 2, 7, 3);
  rect(c, '#2a2c33', x, y + 7, 2, 6);
  rect(c, '#2a2c33', x + w - 2, y + 7, 2, 6);
  rect(c, '#5a3d2b', x + w - 6, y + 3, 4, 1);
}

Object.assign(BACKGROUNDS, {
  hospital_lobby: {
    window: { x: 8, y: 14, w: 28, h: 46 },
    draw(c: Ctx) {
      hospitalWall(c, '#1a201d', '#26302b', '#1d2521');
      nightWindow(c, { x: 8, y: 14, w: 28, h: 46 });
      // 깨진 유리
      rect(c, '#9fb3c8', 14, 20, 1, 5); rect(c, '#9fb3c8', 15, 25, 1, 4); rect(c, '#9fb3c8', 24, 40, 3, 1);
      // 병원 현판
      rect(c, '#2b2622', 58, 6, 44, 9); rect(c, '#6a5a3a', 59, 7, 42, 7);
      for (let i = 0; i < 6; i++) rect(c, '#1a1410', 62 + i * 6, 9, 4, 3);
      // 접수대
      rect(c, '#2b1f18', 108, 46, 46, 18); rect(c, '#3b2d22', 106, 44, 50, 3); rect(c, '#1a130e', 112, 50, 38, 10);
      // 대기 의자
      for (let x = 46; x < 96; x += 10) { rect(c, '#25304b', x, 52, 8, 4); rect(c, '#171e31', x + 1, 56, 1, 8); rect(c, '#171e31', x + 6, 56, 1, 8); }
      stain(c, 60, 20, 30, 10, 3);
      ceilingLamp(c, 80); ceilingLamp(c, 130);
    },
  },
  duty_room: {
    window: { x: 112, y: 8, w: 22, h: 12 },
    draw(c: Ctx) {
      hospitalWall(c, '#1d1c1a', '#2a2a26', '#21211e');
      nightWindow(c, { x: 112, y: 8, w: 22, h: 12 });
      // 간이침대
      rect(c, '#3a3d45', 40, 62, 50, 3); rect(c, '#5e6270', 40, 58, 50, 4); rect(c, '#2a2c33', 42, 65, 2, 8); rect(c, '#2a2c33', 86, 65, 2, 8);
      // 책상 + 모니터
      rect(c, '#2b1f18', 16, 52, 30, 4); rect(c, '#1d1410', 18, 56, 3, 12); rect(c, '#1d1410', 40, 56, 3, 12);
      rect(c, '#2a2a30', 22, 40, 14, 12); rect(c, '#0f1a14', 24, 42, 10, 8); rect(c, '#2a3a30', 25, 43, 3, 1);
      // 달력
      rect(c, '#d8d2c0', 60, 14, 14, 16); rect(c, '#8f2a2a', 60, 14, 14, 3);
      for (let i = 0; i < 12; i++) rect(c, '#8a8478', 62 + (i % 4) * 3, 19 + Math.floor(i / 4) * 3, 2, 2);
      rect(c, '#8f2a2a', 68, 25, 3, 3);
      // 부서진 문 (왼쪽)
      rect(c, '#151319', 2, 20, 12, 44); rect(c, '#3a3240', 4, 22, 10, 40);
      ceilingLamp(c, 70);
    },
  },
  admin_office: {
    draw(c: Ctx) {
      hospitalWall(c, '#1b1d22', '#262a31', '#1e2128');
      // 캐비닛 줄
      for (let x = 96; x < 156; x += 16) { rect(c, '#2b2e36', x, 26, 14, 38); for (let y = 29; y < 62; y += 9) { rect(c, '#3a3e48', x + 1, y, 12, 7); rect(c, '#7a7e88', x + 6, y + 3, 3, 1); } }
      rect(c, '#3a3e48', 112, 52, 12, 4); // 열린 서랍
      // 흩어진 서류
      const r = rng(9);
      for (let i = 0; i < 40; i++) rect(c, r() > 0.5 ? '#c9c3b0' : '#a8a290', Math.floor(r() * 150), 66 + Math.floor(r() * 20), 3, 2);
      // 정돈된 책상
      rect(c, '#2b1f18', 20, 54, 40, 4); rect(c, '#1d1410', 22, 58, 3, 10); rect(c, '#1d1410', 55, 58, 3, 10);
      // 벽 도면
      rect(c, '#c9c3b0', 66, 12, 26, 18); for (let i = 0; i < 6; i++) rect(c, '#46628a', 68 + i * 4, 15, 3, 12); rect(c, '#46628a', 68, 22, 22, 1);
      ceilingLamp(c, 50);
    },
  },
  hospital_yard: {
    draw(c: Ctx) {
      const r = rng(21);
      for (let y = 0; y < 50; y++) rect(c, y < 25 ? '#080b18' : '#0c1124', 0, y, BW, 1);
      // 병원 건물 실루엣
      rect(c, '#0a0b10', 10, 12, 100, 42); rect(c, '#0a0b10', 40, 6, 40, 8);
      for (let fy = 16; fy < 50; fy += 9) for (let fx = 16; fx < 106; fx += 10) rect(c, r() > 0.93 ? '#3a4a3a' : '#121520', fx, fy, 6, 5);
      // 컨테이너 (멀리 오른쪽, 불빛)
      rect(c, '#2a2418', 122, 34, 32, 18); rect(c, '#e8c070', 128, 39, 6, 4); rect(c, '#6a5a3a', 122, 34, 32, 2);
      // 침수된 땅 (반사)
      for (let y = 54; y < BH; y++) rect(c, y % 3 ? '#0c1222' : '#111a30', 0, y, BW, 1);
      for (let i = 0; i < 18; i++) rect(c, '#2a3a5a', Math.floor(r() * BW), 56 + Math.floor(r() * 32), 4 + Math.floor(r() * 6), 1);
      // 정문 차단기 & 철조망
      rect(c, '#3a3d45', 40, 46, 4, 12); rect(c, '#c9a55a', 44, 47, 30, 2); for (let x = 46; x < 74; x += 6) rect(c, '#8f2a2a', x, 47, 3, 2);
      for (let x = 112; x < BW; x += 4) rect(c, '#2a2c33', x, 40, 1, 18);
      rect(c, '#2a2c33', 112, 41, 48, 1); rect(c, '#2a2c33', 112, 47, 48, 1);
    },
    window: { x: 0, y: 0, w: 160, h: 54 },
  },
  site_container: {
    window: { x: 118, y: 14, w: 20, h: 12 },
    draw(c: Ctx) {
      rect(c, '#2a2418', 0, 0, BW, FLOOR_Y);
      for (let x = 0; x < BW; x += 4) rect(c, '#221d13', x, 0, 2, FLOOR_Y);
      rect(c, '#0b0a0f', 0, FLOOR_Y - 2, BW, 2);
      for (let y = FLOOR_Y; y < BH; y += 4) rect(c, y % 8 ? '#1a1712' : '#16130f', 0, y, BW, 4);
      nightWindow(c, { x: 118, y: 14, w: 20, h: 12 });
      // 안전모 걸이
      for (let x = 20; x < 60; x += 12) { rect(c, '#c9a020', x, 16, 8, 4); rect(c, '#8a6a10', x, 20, 9, 1); }
      // 일정표
      rect(c, '#d8d2c0', 70, 10, 30, 20); for (let i = 0; i < 5; i++) rect(c, '#46628a', 72, 13 + i * 3, 20 - i * 2, 1); rect(c, '#8f2a2a', 94, 13, 4, 4);
      // 난로 불빛
      rect(c, '#3a2a1a', 6, 50, 10, 14); rect(c, '#e8803a', 8, 56, 6, 3);
      ceilingLamp(c, 80);
    },
  },
  boiler_room: {
    draw(c: Ctx) {
      rect(c, '#111214', 0, 0, BW, BH);
      for (let y = FLOOR_Y; y < BH; y += 4) rect(c, y % 8 ? '#161719' : '#131416', 0, y, BW, 4);
      // 배관
      rect(c, '#3a2a1e', 0, 8, BW, 4); rect(c, '#4a3626', 0, 9, BW, 1);
      rect(c, '#2e2a26', 0, 18, BW, 3); rect(c, '#3a2a1e', 120, 8, 4, 56);
      // 보일러 탱크
      rect(c, '#2a2c30', 84, 24, 30, 40); rect(c, '#3a3d45', 86, 26, 26, 2); rect(c, '#8f2a2a', 96, 40, 6, 4);
      // 물웅덩이
      rect(c, '#1a2232', 30, 74, 30, 3); rect(c, '#24304a', 36, 75, 12, 1);
      // 창고 문
      rect(c, '#1c1a20', 104, 40, 18, 26);
      rect(c, '#e8c070', 60, 0, 1, 6); rect(c, '#e8c070', 59, 6, 3, 2);
    },
  },
  hospital_ward: {
    draw(c: Ctx) {
      BACKGROUNDS.hallway.draw(c);
      c.fillStyle = 'rgba(40,70,50,0.18)'; c.fillRect(0, 0, BW, BH);
      // 병실 번호
      rect(c, '#bdb8aa', 32, 17, 6, 2); rect(c, '#bdb8aa', 122, 17, 6, 2);
    },
  },
  director_office: {
    window: { x: 64, y: 8, w: 32, h: 22 },
    draw(c: Ctx) {
      rect(c, '#1f1610', 0, 0, BW, FLOOR_Y);
      for (let x = 0; x < BW; x += 10) rect(c, '#2a1d14', x, 0, 1, FLOOR_Y);
      rect(c, '#0b0a0f', 0, FLOOR_Y - 2, BW, 2);
      for (let y = FLOOR_Y; y < BH; y += 4) rect(c, '#3a1c1c', 0, y, BW, 3);
      nightWindow(c, { x: 64, y: 8, w: 32, h: 22 });
      // 책장
      rect(c, '#2b1f18', 116, 10, 34, 54);
      const r = rng(4);
      for (let y = 13; y < 60; y += 10) { let x = 118; while (x < 147) { const w = 2 + Math.floor(r() * 3); rect(c, ['#5b2631', '#25304b', '#4e5337', '#6a5a3a'][Math.floor(r() * 4)], x, y, w, 7); x += w + 1; } }
      // 큰 책상 + 의자
      rect(c, '#3b2416', 50, 50, 60, 6); rect(c, '#2a170e', 54, 56, 52, 10);
      rect(c, '#1a1410', 72, 36, 16, 14); rect(c, '#2a1d14', 74, 38, 12, 10);
      // 액자
      rect(c, '#6a5a3a', 18, 12, 22, 26); rect(c, '#2a2c33', 20, 14, 18, 22); rect(c, '#bdb8aa', 26, 18, 6, 7); rect(c, '#3a3d45', 25, 25, 8, 9);
    },
  },
  nurse_station: {
    draw(c: Ctx) {
      hospitalWall(c, '#1c2020', '#283030', '#1f2626');
      // 카운터
      rect(c, '#2a2c33', 10, 48, 140, 16); rect(c, '#3a3d45', 8, 46, 144, 3);
      // 약품장 (깨진 유리)
      rect(c, '#2b2e36', 40, 10, 34, 34); for (let y = 13; y < 42; y += 9) rect(c, '#405060', 42, y, 30, 7);
      rect(c, '#9fb3c8', 50, 16, 1, 4); rect(c, '#9fb3c8', 51, 20, 2, 1);
      for (let i = 0; i < 8; i++) rect(c, i % 2 ? '#e8e0c8' : '#8f2a2a', 44 + i * 3, 33, 2, 4);
      // 차트 선반
      rect(c, '#2b1f18', 8, 14, 24, 30); for (let y = 16; y < 42; y += 6) rect(c, '#c9c3b0', 10, y, 20, 4);
      // 인터폰
      rect(c, '#3a3d45', 120, 22, 12, 16); rect(c, '#1a1a1e', 122, 25, 8, 6); rect(c, '#ff3030', 125, 34, 2, 2);
      ceilingLamp(c, 90);
    },
  },
  stair_landing: {
    window: { x: 120, y: 10, w: 16, h: 20 },
    draw(c: Ctx) {
      rect(c, '#14161a', 0, 0, BW, BH);
      nightWindow(c, { x: 120, y: 10, w: 16, h: 20 });
      // 계단 (대각선)
      for (let i = 0; i < 12; i++) { rect(c, '#24262c', 10 + i * 8, 80 - i * 6, 12, 6); rect(c, '#30333a', 10 + i * 8, 80 - i * 6, 12, 1); }
      // 초록 난간
      for (let i = 0; i < 12; i++) rect(c, '#2f5a3a', 14 + i * 8, 66 - i * 6, 9, 2);
      for (let i = 0; i < 12; i += 2) rect(c, '#2f5a3a', 16 + i * 8, 68 - i * 6, 1, 12);
      // 계단참 바닥
      rect(c, '#1c1e22', 0, 82, BW, 8);
      rect(c, '#4a3a26', 46, 62, 2, 2); // 페인트 벗겨진 모서리
      rect(c, '#8f9a8a', 30, 8, 10, 4); rect(c, '#1a1c1a', 31, 9, 8, 2); // "3F" 표지판
    },
  },
  hospital_ward3: {
    draw(c: Ctx) {
      hospitalWall(c, '#191c1a', '#232a26', '#1b211e');
      ['301', '302', '303', '304', '305', '306'].forEach((n, i) => doorAt(c, 4 + i * 21, 30, n));
      // 306 옆 '벽': 주변과 다른 벽돌
      for (let y = 26; y < FLOOR_Y; y += 4) for (let x = (y / 4) % 2 ? 132 : 136; x < 158; x += 8) rect(c, '#3a2e28', x, y, 7, 3);
      rect(c, '#bdb8aa', 128, 40, 3, 4); rect(c, '#ff3030', 129, 41, 1, 1); // 호출 버튼
      stain(c, 130, 30, 28, 30, 7);
      ceilingLamp(c, 40);
    },
  },
  room307: {
    draw(c: Ctx) {
      rect(c, '#0c0c0e', 0, 0, BW, BH);
      for (let y = 56; y < BH; y += 4) rect(c, y % 8 ? '#121214' : '#0f0f11', 0, y, BW, 4);
      stain(c, 0, 0, BW, 56, 13);
      // 일곱 개의 침대 (원근)
      for (let i = 0; i < 4; i++) bed(c, 6 + i * 38, 44, 30);
      for (let i = 0; i < 3; i++) bed(c, 24 + i * 40, 30, 22);
      // 무너진 벽 틈의 빛
      c.fillStyle = 'rgba(200,210,190,0.08)';
      c.beginPath(); c.moveTo(150, 0); c.lineTo(160, 0); c.lineTo(110, 90); c.lineTo(80, 90); c.closePath(); c.fill();
      for (let i = 0; i < 7; i++) rect(c, '#bdb8aa', 10 + (i % 4) * 38 + (i > 3 ? 18 : 0), i > 3 ? 27 : 41, 3, 2);
    },
  },
} as Record<string, Background>);


// ───────────── 산장 설원장 (EP.02) — 흐린 겨울 아침, 통나무 벽 ─────────────
function logWall(c: Ctx, a = '#3a2a1e', b = '#2e2118') {
  for (let y = 0; y < FLOOR_Y; y += 5) { rect(c, a, 0, y, BW, 4); rect(c, b, 0, y + 4, BW, 1); }
  const r = rng(31);
  for (let i = 0; i < 30; i++) rect(c, b, Math.floor(r() * BW), Math.floor(r() * 12) * 5 + 2, 1, 1);
  rect(c, '#0b0a0f', 0, FLOOR_Y - 2, BW, 2);
}
function plankFloor(c: Ctx, a = '#4a3524', b = '#3e2c1e') {
  for (let y = FLOOR_Y; y < BH; y += 3) rect(c, (y / 3) % 2 ? a : b, 0, y, BW, 3);
  for (let x = 6; x < BW; x += 22) rect(c, '#2a1d14', x, FLOOR_Y, 1, BH - FLOOR_Y);
}
function snowWindow(c: Ctx, w: { x: number; y: number; w: number; h: number }) {
  for (let y = 0; y < w.h; y++) rect(c, y < w.h * 0.6 ? '#8a94a2' : '#b9c3cf', w.x, w.y + y, w.w, 1);
  const r = rng(w.x + w.y);
  for (let x = w.x; x < w.x + w.w; x += 5) {
    const h = 4 + Math.floor(r() * (w.h * 0.5));
    for (let k = 0; k < h; k++) rect(c, '#3c4a44', x + Math.floor((h - k) / 4), w.y + w.h - 3 - k, Math.max(1, Math.floor(k / 2)), 1);
  }
  rect(c, '#e6ecf2', w.x, w.y + w.h - 3, w.w, 3);
  rect(c, '#2a1d14', w.x - 2, w.y - 2, w.w + 4, 2); rect(c, '#2a1d14', w.x - 2, w.y + w.h, w.w + 4, 3);
  rect(c, '#2a1d14', w.x - 2, w.y, 2, w.h); rect(c, '#2a1d14', w.x + w.w, w.y, 2, w.h);
  rect(c, '#2a1d14', w.x + Math.floor(w.w / 2) - 1, w.y, 2, w.h);
  rect(c, '#e6ecf2', w.x - 1, w.y + w.h, w.w + 2, 1); // 창턱의 눈
}
function lamp(c: Ctx, x: number) {
  rect(c, '#2a1d14', x, 0, 1, 6); rect(c, '#6a4a2a', x - 3, 6, 7, 3); rect(c, '#f0c878', x - 1, 9, 3, 1);
  c.fillStyle = 'rgba(240,200,120,0.07)'; c.beginPath(); c.moveTo(x - 2, 10); c.lineTo(x + 3, 10); c.lineTo(x + 18, FLOOR_Y); c.lineTo(x - 17, FLOOR_Y); c.closePath(); c.fill();
}
function snowGround(c: Ctx, top: number, seed: number) {
  for (let y = top; y < BH; y++) rect(c, y % 5 ? '#dfe6ee' : '#d2dae4', 0, y, BW, 1);
  const r = rng(seed);
  for (let i = 0; i < 26; i++) rect(c, '#bcc6d2', Math.floor(r() * BW), top + 2 + Math.floor(r() * (BH - top - 3)), 3 + Math.floor(r() * 6), 1);
}
function greySky(c: Ctx, h: number) {
  for (let y = 0; y < h; y++) rect(c, y < h / 2 ? '#6e7886' : '#87919e', 0, y, BW, 1);
}
function pines(c: Ctx, base: number, seed: number, color = '#2e3c38') {
  const r = rng(seed);
  for (let x = -4; x < BW; x += 7 + Math.floor(r() * 6)) {
    const h = 10 + Math.floor(r() * 18);
    for (let k = 0; k < h; k++) rect(c, color, x + Math.floor((h - k) / 3), base - k, Math.max(1, Math.floor((2 * k) / 3)), 1);
    rect(c, '#e6ecf2', x + Math.floor(h / 3) - 1, base - h + 2, 2, 1);
  }
}
function roomBase(c: Ctx, win: { x: number; y: number; w: number; h: number }, tint: string) {
  logWall(c); plankFloor(c); snowWindow(c, win);
  bed(c, 100, 50, 40);
  rect(c, tint, 102, 52, 36, 2);
  rect(c, '#2b1f18', 10, 40, 22, 24); rect(c, '#3b2d22', 8, 38, 26, 3); // 서랍장
  lamp(c, 60);
}

const DINING_WIN = { x: 12, y: 10, w: 30, h: 26 };
const KITCHEN_WIN = { x: 116, y: 10, w: 24, h: 18 };
const LOBBY_WIN = { x: 6, y: 12, w: 18, h: 30 };
const LOUNGE_WIN = { x: 110, y: 8, w: 40, h: 28 };
const ANNEX_WIN = { x: 100, y: 10, w: 30, h: 22 };
const BOOT_WIN = { x: 70, y: 8, w: 14, h: 12 };
const HALL_WIN = { x: 146, y: 12, w: 10, h: 20 };
const ROOM_WIN = { x: 66, y: 10, w: 24, h: 20 };
const OFFICE2_WIN = { x: 100, y: 10, w: 20, h: 16 };

Object.assign(BACKGROUNDS, {
  lodge_dining: {
    window: DINING_WIN,
    draw(c: Ctx) {
      logWall(c); plankFloor(c); snowWindow(c, DINING_WIN);
      // 크리스마스 장식 줄
      for (let x = 50; x < 156; x += 4) rect(c, (x / 4) % 3 === 0 ? '#a8322e' : (x / 4) % 3 === 1 ? '#3e6a3a' : '#e8c070', x, 6 + Math.round(Math.sin(x / 9) * 2), 2, 2);
      // 긴 식탁 (원근)
      rect(c, '#5a3d2b', 44, 52, 110, 5); rect(c, '#3b281c', 46, 57, 106, 3);
      for (let i = 0; i < 6; i++) { rect(c, '#2b1f18', 50 + i * 18, 44, 8, 8); rect(c, '#1d1410', 51 + i * 18, 45, 6, 6); } // 의자 등받이
      for (let i = 0; i < 6; i++) rect(c, '#f2ecd6', 52 + i * 18, 51, 5, 1);
      // 작은 트리
      rect(c, '#2e4a32', 146, 30, 1, 1); for (let k = 0; k < 16; k++) rect(c, '#2e4a32', 146 - Math.floor(k / 2), 30 + k, k, 1);
      rect(c, '#3b281c', 145, 46, 3, 4); rect(c, '#e8c070', 146, 29, 1, 1);
      lamp(c, 80); lamp(c, 120);
    },
  },
  lodge_kitchen: {
    window: KITCHEN_WIN,
    draw(c: Ctx) {
      logWall(c, '#3e2e22', '#30231a'); for (let y = FLOOR_Y; y < BH; y += 4) for (let x = (y / 4) % 2 ? 0 : 4; x < BW; x += 8) rect(c, '#36302a', x, y, 4, 4);
      snowWindow(c, KITCHEN_WIN);
      // 화덕
      rect(c, '#2a2a30', 8, 30, 30, 34); rect(c, '#1a1a1e', 12, 44, 22, 14); rect(c, '#e8803a', 16, 52, 14, 3); rect(c, '#3a3a40', 18, 0, 8, 30);
      // 조리대 + 도마
      rect(c, '#5a3d2b', 44, 46, 64, 4); rect(c, '#3b281c', 46, 50, 60, 14);
      rect(c, '#a8865a', 70, 43, 18, 3); rect(c, '#f2ecd6', 74, 41, 8, 2);
      // 냉장고
      rect(c, '#b8bcc4', 132, 28, 20, 36); rect(c, '#9aa0aa', 132, 44, 20, 1); rect(c, '#5a5e66', 148, 34, 1, 6);
      // 매달린 냄비
      for (let i = 0; i < 4; i++) { rect(c, '#2a1d14', 50 + i * 12, 4, 1, 10); rect(c, '#6a6e76', 47 + i * 12, 14, 7, 5); }
    },
  },
  lodge_lobby: {
    window: LOBBY_WIN,
    draw(c: Ctx) {
      logWall(c); plankFloor(c); snowWindow(c, LOBBY_WIN);
      // 사진 액자들
      for (let i = 0; i < 5; i++) { rect(c, '#6a5a3a', 30 + i * 12, 14 + (i % 2) * 4, 10, 12); rect(c, '#2a2c33', 31 + i * 12, 15 + (i % 2) * 4, 8, 10); rect(c, '#8a8f9a', 33 + i * 12, 18 + (i % 2) * 4, 4, 5); }
      // 프런트
      rect(c, '#5a3d2b', 96, 44, 54, 4); rect(c, '#3b281c', 98, 48, 50, 16); rect(c, '#e8c070', 110, 42, 2, 2);
      // 열쇠 보드
      rect(c, '#3b281c', 120, 14, 30, 18); for (let i = 0; i < 12; i++) rect(c, '#c9a55a', 123 + (i % 6) * 4, 17 + Math.floor(i / 6) * 7, 1, 3);
      // 사슴뿔 장식
      rect(c, '#bfae8a', 88, 8, 1, 6); rect(c, '#bfae8a', 86, 8, 2, 1); rect(c, '#bfae8a', 92, 8, 1, 6); rect(c, '#bfae8a', 93, 8, 2, 1); rect(c, '#5a3d2b', 88, 13, 5, 3);
      lamp(c, 70);
    },
  },
  lodge_lounge: {
    window: LOUNGE_WIN,
    draw(c: Ctx) {
      logWall(c); plankFloor(c, '#3a2a20', '#33251c'); snowWindow(c, LOUNGE_WIN);
      // 벽난로 (돌)
      for (let y = 16; y < FLOOR_Y; y += 4) for (let x = (y / 4) % 2 ? 34 : 38; x < 78; x += 8) rect(c, '#4a4a52', x, y, 7, 3);
      rect(c, '#111014', 46, 40, 24, 24); rect(c, '#8a3a1e', 52, 58, 12, 2); rect(c, '#e8803a', 56, 57, 3, 1);
      rect(c, '#3b281c', 32, 14, 48, 3);
      // 러그 + 소파
      rect(c, '#6b2430', 20, 72, 80, 10); rect(c, '#8a3a40', 24, 74, 72, 6);
      rect(c, '#4a3a2e', 86, 56, 40, 8); rect(c, '#5a4a3a', 86, 50, 40, 6); rect(c, '#a8a290', 100, 54, 12, 2);
    },
  },
  lodge_annex: {
    window: ANNEX_WIN,
    draw(c: Ctx) {
      logWall(c, '#43301f', '#362719'); plankFloor(c); snowWindow(c, ANNEX_WIN);
      // 술자리 탁자
      rect(c, '#5a3d2b', 30, 54, 50, 4); rect(c, '#3b281c', 34, 58, 3, 10); rect(c, '#3b281c', 73, 58, 3, 10);
      rect(c, '#2a2a30', 40, 46, 3, 8); rect(c, '#c9a55a', 41, 47, 1, 6); // 술병
      for (let i = 0; i < 3; i++) rect(c, '#a9b6c4', 50 + i * 8, 50, 3, 4);
      // 침상 두 개
      bed(c, 6, 56, 20); bed(c, 132, 56, 24);
      lamp(c, 55);
    },
  },
  lodge_bootroom: {
    window: BOOT_WIN,
    draw(c: Ctx) {
      logWall(c, '#35281e', '#2a2018'); for (let y = FLOOR_Y; y < BH; y += 4) rect(c, (y / 4) % 2 ? '#2e2a26' : '#26231f', 0, y, BW, 4);
      snowWindow(c, BOOT_WIN);
      // 옷걸이
      rect(c, '#2a1d14', 10, 14, 50, 2); for (let i = 0; i < 4; i++) { rect(c, '#2a1d14', 14 + i * 12, 16, 1, 3); rect(c, ['#4a4a52', '#3e5a3a', '#25304b', '#5a3d2b'][i], 11 + i * 12, 19, 8, 18); }
      // 물웅덩이
      rect(c, '#5a6676', 20, 80, 40, 2); rect(c, '#7a8696', 28, 80, 12, 1);
      // 뒷문
      rect(c, '#2b1f18', 132, 18, 22, 46); rect(c, '#3b2d22', 134, 20, 18, 42); rect(c, '#c9a55a', 136, 42, 2, 2);
      rect(c, '#dfe6ee', 132, 62, 22, 2); // 문틈으로 들어온 눈
    },
  },
  snow_gazebo: {
    outdoor: true,
    draw(c: Ctx) {
      greySky(c, 50);
      // 먼 산
      for (let x = 0; x < BW; x++) { const h = 10 + Math.round(Math.sin(x / 13) * 5 + Math.sin(x / 5) * 2); rect(c, '#9aa4b2', x, 44 - h, 1, h); }
      pines(c, 50, 7, '#3a4844');
      snowGround(c, 50, 3);
      // 정자 (붉은 기둥, 눈 쌓인 지붕)
      rect(c, '#e6ecf2', 44, 18, 72, 4); rect(c, '#5a3d2b', 48, 22, 64, 4); rect(c, '#e6ecf2', 52, 14, 56, 4);
      for (const x of [52, 72, 88, 106]) rect(c, '#a8322e', x, 26, 3, 34);
      rect(c, '#a8322e', 50, 46, 62, 2); rect(c, '#7a2420', 50, 48, 62, 1); // 난간
      rect(c, '#bcc6d2', 48, 60, 66, 2);
      // 계곡 쪽 낭떠러지 (오른쪽)
      rect(c, '#9aa4b2', 140, 54, 20, 36); rect(c, '#5a6676', 144, 54, 1, 36);
    },
  },
  snow_cliff: {
    outdoor: true,
    draw(c: Ctx) {
      greySky(c, 40);
      for (let x = 0; x < BW; x++) { const h = 14 + Math.round(Math.sin(x / 11) * 6); rect(c, '#9aa4b2', x, 40 - h, 1, h); }
      pines(c, 40, 19, '#4a5854');
      // 비탈 (아래로 꺼지는 계곡)
      for (let y = 40; y < BH; y++) { const edge = 20 + Math.floor((y - 40) * 1.6); rect(c, '#dfe6ee', 0, y, Math.min(BW, edge + 40), 1); rect(c, '#7a8696', Math.min(BW, edge + 40), y, BW, 1); }
      for (let y = 46; y < BH; y += 3) rect(c, '#5a6676', 60 + Math.floor((y - 40) * 1.6), y, 30, 1);
      // 낡은 난간
      for (let x = 14; x < 70; x += 12) rect(c, '#5a3d2b', x, 40, 2, 14);
      rect(c, '#5a3d2b', 12, 42, 60, 2); rect(c, '#3b281c', 72, 46, 10, 2); // 끊긴 끝
    },
  },
  lodge_hall2: {
    window: HALL_WIN,
    draw(c: Ctx) {
      logWall(c); plankFloor(c); snowWindow(c, HALL_WIN);
      [8, 50, 96].forEach((x) => { rect(c, '#2b1f18', x, 22, 22, 42); rect(c, '#4a3524', x + 2, 24, 18, 40); rect(c, '#c9a55a', x + 16, 44, 2, 2); rect(c, '#d8d2c0', x + 7, 28, 8, 3); });
      rect(c, '#6b2430', 0, 76, BW, 6); // 복도 러너
      lamp(c, 40); lamp(c, 86); lamp(c, 130);
    },
  },
  lodge_room_ms: { window: ROOM_WIN, draw(c: Ctx) { roomBase(c, ROOM_WIN, '#d8d2c0'); rect(c, '#2a2a30', 40, 52, 22, 12); } },
  lodge_room_sh: { window: ROOM_WIN, draw(c: Ctx) { roomBase(c, ROOM_WIN, '#3e5a3a'); rect(c, '#2a2a30', 110, 46, 4, 4); rect(c, '#2a2a30', 120, 47, 6, 3); for (let i = 0; i < 5; i++) rect(c, '#d8d2c0', 38 + i * 5, 16 + (i % 2) * 3, 4, 5); } },
  lodge_room_jw: {
    window: ROOM_WIN,
    draw(c: Ctx) {
      roomBase(c, ROOM_WIN, '#2b2b30');
      rect(c, '#5a3d2b', 36, 48, 24, 3); rect(c, '#3b281c', 38, 51, 2, 13); rect(c, '#3b281c', 56, 51, 2, 13); // 작은 책상
      rect(c, '#2b2b30', 46, 44, 4, 4); rect(c, '#8a8f9a', 47, 45, 2, 1); // 폴더폰
      rect(c, '#f2ecd6', 40, 46, 4, 2);
    },
  },
  lodge_office: {
    window: OFFICE2_WIN,
    draw(c: Ctx) {
      logWall(c, '#34271d', '#2a1f17'); plankFloor(c); snowWindow(c, OFFICE2_WIN);
      for (let i = 0; i < 6; i++) rect(c, i % 2 ? '#a8865a' : '#8a6a44', 8 + (i % 3) * 14, 50 - Math.floor(i / 3) * 10, 12, 10); // 상자 더미
      rect(c, '#5a3d2b', 56, 50, 40, 4); rect(c, '#3b281c', 58, 54, 36, 10); rect(c, '#d8d2c0', 64, 47, 12, 3);
      rect(c, '#2b1f18', 130, 16, 26, 48); rect(c, '#3b2d22', 132, 18, 22, 44); rect(c, '#2b1f18', 142, 18, 1, 44); // 장롱
      lamp(c, 76);
    },
  },
  lodge_garage: {
    draw(c: Ctx) {
      rect(c, '#1c1d21', 0, 0, BW, FLOOR_Y); for (let x = 0; x < BW; x += 6) rect(c, '#222328', x, 0, 3, FLOOR_Y);
      rect(c, '#0b0a0f', 0, FLOOR_Y - 2, BW, 2);
      for (let y = FLOOR_Y; y < BH; y += 4) rect(c, (y / 4) % 2 ? '#2a2a2e' : '#25252a', 0, y, BW, 4);
      rect(c, '#3a3a40', 6, 4, 148, 6); for (let x = 10; x < 150; x += 10) rect(c, '#2a2a30', x, 5, 6, 4); // 셔터
      // 공구 벽
      rect(c, '#3b281c', 8, 20, 36, 24); for (let i = 0; i < 6; i++) rect(c, '#8a8f9a', 11 + i * 5, 24, 2, 10 + (i % 3) * 3);
      rect(c, '#3a2a1a', 20, 70, 22, 6); rect(c, '#1a2232', 96, 82, 30, 2); // 기름 얼룩
      lamp(c, 90);
    },
  },
} as Record<string, Background>);

export function getBackground(key: string): Background {
  return BACKGROUNDS[key] ?? BACKGROUNDS.default;
}
