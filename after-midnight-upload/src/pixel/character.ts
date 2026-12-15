import type { Accessory, Appearance, CoatStyle, HairStyle } from '@shared/player';
import { COAT_COLORS, FIXED, HAIR_COLORS, SKIN, TIE_COLORS } from './palette';

/**
 * 16×24 도트 캐릭터를 "레이어 격자"로 합성합니다.
 * 각 글자는 팔레트 키, '.' 은 아래 레이어 유지(베이스에서는 투명).
 *  O 윤곽 · S/s 피부 · E 눈 · b 눈썹 · H/h 머리 · C/c 코트 · W 셔츠 · T 넥타이 · P 바지 · B 신발
 *  L 벨트 · G 안경 · g 안경 반사 · K/k 목도리 · F/f 모자
 */
export const W = 16;
export const H = 24;

const BASE = [
  '................',
  '................',
  '....OOOOOOOO....',
  '...OSSSSSSSSO...',
  '...OSSSSSSSSO...',
  '...OSbbSSbbSO...',
  '...OSSESSESSO...',
  '...OSSSSSSSSO...',
  '...OSSSssSSSO...',
  '....OSSSSSSO....',
  '.....OssssO.....',
  '..OCCCWTTWCCCO..',
  '.OCCCCWTTWCCCCO.',
  '.OCCCCCTTCCCCCO.',
  '.OCcCCCCCCCCcCO.',
  '.OCcCCCCCCCCcCO.',
  '.OCcCCCCCCCCcCO.',
  '.OScCCCCCCCCcSO.',
  '.OSOCCCCCCCCOSO.',
  '...OCCCCCCCCO...',
  '....OPPOOPPO....',
  '....OPPOOPPO....',
  '....OPPOOPPO....',
  '...OBBBOOBBBO...',
];

/** 행 번호 → 덮어쓸 문자열 */
type Overlay = Record<number, string>;

const HAIR: Record<HairStyle, Overlay> = {
  // 단정한 짧은 머리
  short: {
    1: '.....OOOOOO.....',
    2: '...OOHHHHHHOO...',
    3: '...OHHHHHHHHO...',
    4: '...OHHHHHHhHO...',
    5: '...OH......HO...',
  },
  // 옆으로 넘긴 앞머리
  swept: {
    1: '....OOOOOOO.....',
    2: '...OHHHHHHHHO...',
    3: '..OHHHHHHHHHHO..',
    4: '..OHHHHHHHhhHO..',
    5: '..OHHHH....HHO..',
    6: '...OH......HO...',
  },
  // 올백
  slick: {
    1: '.....OOOOOO.....',
    2: '...OOHHHHHHOO...',
    3: '...OhHHHHHHhO...',
    4: '...Oh......hO...',
  },
  // 목덜미를 덮는 울프컷
  long: {
    1: '....OO.OOOO.....',
    2: '...OHHOHHHHOO...',
    3: '..OHHHHHHHHHHO..',
    4: '..OHHHHHHhHHHO..',
    5: '..OHH......HHO..',
    6: '..OH........HO..',
    7: '..Oh........hO..',
    8: '...O........O...',
  },
};

const COAT: Record<CoatStyle, Overlay> = {
  // 벨트 달린 트렌치코트
  trench: { 16: '.OCcLLLLLLLLcCO.' },
  // 무릎까지 오는 롱코트
  long: { 20: '...OCcCOOCcCO...', 21: '....OCCOOCCO....' },
  // 짧은 재킷 (바지가 더 보임)
  jacket: { 18: '.OSOCCWWWWCCOSO.', 19: '...OPPPPPPPPO...' },
};

const ACCESSORY: Record<Accessory, Overlay> = {
  none: {},
  glasses: { 6: '....GgGGGgG.....' },
  scarf: { 10: '....OKKKKKKO....', 11: '..OCKKKKKKKKCO..', 12: '.OCCCCKkCCCCCCO.', 13: '.OCCCCKkCCCCCCO.' },
  hat: {
    0: '.....OOOOOO.....',
    1: '....OFFFFFFO....',
    2: '...OFFFFFFFFO...',
    3: '..OffffffffffO..',
    4: '.OOOOOOOOOOOOOO.',
  },
};

function colorMap(a: Appearance): Record<string, string> {
  const skin = SKIN[a.skin] ?? SKIN[0];
  const hair = HAIR_COLORS[a.hairColor] ?? HAIR_COLORS[0];
  const coat = COAT_COLORS[a.coatColor] ?? COAT_COLORS[0];
  const tie = TIE_COLORS[a.tieColor] ?? TIE_COLORS[0];
  return {
    O: FIXED.outline, E: FIXED.eye,
    S: skin.base, s: skin.shade, b: hair.shade,
    H: hair.base, h: hair.shade,
    C: coat.base, c: coat.shade,
    W: FIXED.shirt, T: tie.base,
    P: FIXED.pants, B: FIXED.shoes,
    L: FIXED.outline,
    G: FIXED.glasses, g: FIXED.glint,
    K: tie.base, k: tie.shade,
    F: coat.shade, f: FIXED.outline,
  };
}

/** 외형 → 24행 문자열 격자 */
export function composeGrid(a: Appearance): string[] {
  const rows = BASE.map((r) => r.split(''));
  const apply = (ov: Overlay) => {
    for (const [i, line] of Object.entries(ov)) {
      if (import.meta.env.DEV && line.length !== W) console.warn(`sprite row ${i} length ${line.length}`, line);
      line.split('').forEach((ch, x) => {
        if (ch !== '.') rows[Number(i)][x] = ch;
      });
    }
  };
  apply(COAT[a.coat] ?? {});
  apply(HAIR[a.hair] ?? {});
  apply(ACCESSORY[a.accessory] ?? {});
  return rows.map((r) => r.join(''));
}

/** 캔버스에 그리기 (scale 배율의 정수 픽셀) */
export function drawCharacter(ctx: CanvasRenderingContext2D, a: Appearance, scale: number, ox = 0, oy = 0) {
  const map = colorMap(a);
  composeGrid(a).forEach((row, y) => {
    for (let x = 0; x < W; x++) {
      const c = map[row[x]];
      if (!c) continue;
      ctx.fillStyle = c;
      ctx.fillRect(ox + x * scale, oy + y * scale, scale, scale);
    }
  });
}

/** 기본 주인공 2인 */
export const DEFAULT_DETECTIVES: { name: string; appearance: Appearance; blurb: string }[] = [
  {
    name: '한도윤',
    blurb: '현장파 강력계 형사. 말보다 발이 먼저 나간다.',
    appearance: { hair: 'short', hairColor: 0, skin: 1, coat: 'trench', coatColor: 0, tieColor: 0, accessory: 'none' },
  },
  {
    name: '서지헌',
    blurb: '프로파일러 출신. 기록 속 어긋남을 놓치지 않는다.',
    appearance: { hair: 'swept', hairColor: 2, skin: 0, coat: 'long', coatColor: 1, tieColor: 1, accessory: 'glasses' },
  },
];

export const HAIR_OPTIONS: { id: HairStyle; label: string }[] = [
  { id: 'short', label: '단정한 숏컷' },
  { id: 'swept', label: '넘긴 앞머리' },
  { id: 'slick', label: '올백' },
  { id: 'long', label: '울프컷' },
];
export const COAT_OPTIONS: { id: CoatStyle; label: string }[] = [
  { id: 'trench', label: '트렌치코트' },
  { id: 'long', label: '롱코트' },
  { id: 'jacket', label: '재킷' },
];
export const ACCESSORY_OPTIONS: { id: Accessory; label: string }[] = [
  { id: 'none', label: '없음' },
  { id: 'glasses', label: '안경' },
  { id: 'scarf', label: '목도리' },
  { id: 'hat', label: '중절모' },
];
