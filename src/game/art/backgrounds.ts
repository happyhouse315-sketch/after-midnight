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
  /** 비가 보이는 창문 영역 */
  window?: { x: number; y: number; w: number; h: number };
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

export function getBackground(key: string): Background {
  return BACKGROUNDS[key] ?? BACKGROUNDS.default;
}
