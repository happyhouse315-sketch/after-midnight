/**
 * 오브젝트·NPC 도트 레지스트리.
 * 시나리오의 object.sprite / npc.sprite 키로 찾고, 없으면 기본 모양을 씁니다.
 * 격자 문자 → PALETTE 색. '.' 은 투명.
 */
import type { Appearance } from '@shared/player';

const PALETTE: Record<string, string> = {
  O: '#0a0a0f', D: '#5a3d2b', d: '#3b281c', Y: '#d8d2c0', y: '#a8a290', M: '#8a8f9a',
  F: '#2a3a5e', f: '#1a2440', R: '#6b2430', B: '#25304b', G: '#3e5a3a', W: '#f2ecd6', g: '#c9a55a',
  K: '#2b2b30', k: '#4a4a52',
};

export const OBJECT_SPRITES: Record<string, string[]> = {
  desk: [
    '................', '................', '................', '................', '................',
    '......YYYY......', '.....YyYYYY.MM..', '.OOOOOOOOOOOOOO.', '.ODDDDDDDDDDDDO.', '.OddddddddddddO.',
    '.OdO......OdddO.', '.OdO......OdMdO.', '.OdO......OdddO.', '.OdO......OdMdO.', '.OdO......OdddO.', '.OOO......OOOOO.',
  ],
  footprints: [
    '................', '................', '................', '................', '................',
    '................', '................', '................', '..FF............', '..Ff.....FF.....',
    '........Ff......', '....FF..........', '....Ff......FF..', '...........Ff...', '................', '................',
  ],
  shelf: [
    'OOOOOOOOOOOOOOOO', 'OdRRBdGGdRBBdddO', 'OdRRBdGGdRBBdddO', 'OOOOOOOOOOOOOOOO', 'Od............dO',
    'Od............dO', 'OOOOOOOOOOOOOOOO', 'OdBBdRRRdddGGdBO', 'OdBBdRRRdddGGdBO', 'OOOOOOOOOOOOOOOO',
    'Od............dO', 'Od.......YY...dO', 'OOOOOOOOOOOOOOOO', 'Od............dO', 'Od............dO', 'OO............OO',
  ],
  box: [
    '................', '................', '................', '................', '................', '................',
    '..OOOOOOOOOOOO..', '..ODDDDDDDDDDO..', '..OdddYYYddddO..', '..ODDDDDDDDDDO..', '..OddddddddddO..',
    '..ODDDDDDDDDDO..', '..OddddddddddO..', '..ODDDDDDDDDDO..', '..OOOOOOOOOOOO..', '................',
  ],
  phone: [
    '................', '................', '................', '................', '................', '................',
    '................', '....OOOOOOOO....', '...OKKKKKKKKO...', '...OKkOOOOkKO...', '..OKKOWWWWOKKO..',
    '..OKKOWOOWOKKO..', '..OKKKOOOOKKKO..', '..OKKKKKKKKKKO..', '..OOOOOOOOOOOO..', '................',
  ],
  door: [
    '..OOOOOOOOOOOO..', '..OddddddddddO..', '..OdDDDDDDDDdO..', '..OdD......DdO..', '..OdD......DdO..',
    '..OdDDDDDDDDdO..', '..OddddddddddO..', '..OdDDDDDDDDdO..', '..OdD......DdO..', '..OdD.....MDdO..',
    '..OdD......DdO..', '..OdDDDDDDDDdO..', '..OddddddddddO..', '..OdDDDDDDDDdO..', '..OddddddddddO..', '..OOOOOOOOOOOO..',
  ],
  paper: [
    '................', '................', '................', '................', '................', '................',
    '................', '.....OOOOOO.....', '.....OYYYYO.....', '.....OYyyYO.....', '.....OYYYYO.....',
    '.....OYyyYO.....', '.....OYYYYO.....', '.....OYyYYO.....', '.....OOOOOO.....', '................',
  ],
  notebook: [
    '................', '................', '................', '................', '................', '................',
    '....OOOOOOOO....', '....ORRRRRRO....', '....ORYYYYRO....', '....ORRRRRRO....', '....ORRRRRRO....',
    '....ORRRRRRO....', '....ORRRRRRO....', '....OOOOOOOO....', '................', '................',
  ],
  body: [
    '................', '................', '................', '................', '................', '................',
    '................', '................', '................', '................', '..yyY...........',
    '.yYYYWWWWWWWW...', 'OyYYWWWWWWWWWWO.', 'OWWWWWWWWWWWWWWO', '.OOOOOOOOOOOOOO.', '................',
  ],
  cabinet: [
    '..OOOOOOOOOOOO..', '..OkkkkkkkkkkO..', '..OkKKKKKKKKkO..', '..OkKKKMMKKKkO..', '..OkkkkkkkkkkO..',
    '..OkKKKKKKKKkO..', '..OkKKKMMKKKkO..', '..OkkkkkkkkkkO..', '..OkKKKKKKKKkO..', '..OkKKKMMKKKkO..',
    '..OkkkkkkkkkkO..', '..OkKKKKKKKKkO..', '..OkKKKMMKKKkO..', '..OkkkkkkkkkkO..', '..OkkkkkkkkkkO..', '..OOOOOOOOOOOO..',
  ],
  safe: [
    '................', '................', '................', '................', '................',
    '..OOOOOOOOOO....', '..OkkkkkkkkO.O..', '..Ok......kOMO..', '..Ok......kO.O..', '..Ok......kOMO..',
    '..Ok......kO.O..', '..OkkkkkkkkOMO..', '..OOOOOOOOOOOO..', '..O..........O..', '................', '................',
  ],
  breaker: [
    '................', '................', '................', '....OOOOOOOO....', '....OkkkkkkO....',
    '....OkOOOOkO....', '....OkOMMOkO....', '....OkOMMOkO....', '....OkOggOkO....', '....OkOOOOkO....',
    '....OkkkkkkO....', '....OOOOOOOO....', '................', '................', '................', '................',
  ],
  bag: [
    '................', '................', '................', '................', '................', '................',
    '......OOOO......', '.....OF..FO.....', '....OOOOOOOO....', '....OFFFFFFO....', '....OFffffFO....',
    '....OFFFFFFO....', '....OFFFFFFO....', '....OOOOOOOO....', '................', '................',
  ],
  stain: [
    '................', '................', '................', '................', '................', '................',
    '................', '........R.......', '.......RRR......', '......RRRRR.....', '.......RRRR.....',
    '........RR......', '................', '................', '................', '................',
  ],
  bed: [
    '................', '................', '................', '................', '................', '................',
    '................', '.yyy............', '.yYYOOOOOOOOOOO.', 'OOOOkkkkkkkkkkkO', 'OMMMMMMMMMMMMMMO',
    'OMMMMMMMMMMMMMMO', 'OOOOOOOOOOOOOOOO', '.O............O.', '.O............O.', '.O............O.',
  ],
  brick: [
    'OOOOOOOOOOOOOOOO', 'ORRRRRROdRRRRRRO', 'OOOOOOOOOOOOOOOO', 'ORRRdRRRRRRORRRO', 'OOOOOOOOOOOOOOOO',
    'ORRRRRROdRRRRRRO', 'OOOOOOOOOOOOOOOO', 'ORRRdRRRRRRORRRO', 'OOOOOOOOOOOOOOOO', 'ORRRRRROdRRRRRRO',
    'OOOOOOOOOOOOOOOO', 'ORRRdRRRRRRORRRO', 'OOOOOOOOOOOOOOOO', 'ORRRRRROdRRRRRRO', 'OOOOOOOOOOOOOOOO', 'ORRRdRRRRRRORRRO',
  ],
  hammer: [
    '................', '................', '................', '................', '................',
    '..OOOOO.........', '..OKKKO.........', '..OKkKOOOOOOOOO.', '..OKkKODDDDDDDO.', '..OKkKOOOOOOOOO.',
    '..OKKKO.........', '..OOOOO.........', '................', '................', '................', '................',
  ],
  // 모르는 키: 반짝이는 단서 표시
  default: [
    '................', '................', '................', '................', '................', '................',
    '.......g........', '.......g........', '.....gggWg......', '.......g........', '.......g........',
    '................', '...yy......yy...', '..yYYy....yYYy..', '...yy......yy...', '................',
  ],
};

export function drawObject(ctx: CanvasRenderingContext2D, key: string, scale: number) {
  const grid = OBJECT_SPRITES[key] ?? OBJECT_SPRITES.default;
  grid.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const c = PALETTE[row[x]];
      if (!c) continue;
      ctx.fillStyle = c;
      ctx.fillRect(x * scale, y * scale, scale, scale);
    }
  });
}

/** NPC 외형 — 캐릭터 합성기를 재사용 */
export const NPC_LOOKS: Record<string, Appearance> = {
  guard: { hair: 'slick', hairColor: 3, skin: 1, coat: 'jacket', coatColor: 2, tieColor: 3, accessory: 'hat' },
  cleaner: { hair: 'long', hairColor: 1, skin: 2, coat: 'jacket', coatColor: 3, tieColor: 2, accessory: 'none' },
  doctor: { hair: 'short', hairColor: 4, skin: 0, coat: 'long', coatColor: 5, tieColor: 1, accessory: 'glasses' },
  // EP.01
  choi: { hair: 'slick', hairColor: 0, skin: 2, coat: 'jacket', coatColor: 3, tieColor: 4, accessory: 'none' },
  kang: { hair: 'slick', hairColor: 4, skin: 0, coat: 'long', coatColor: 5, tieColor: 0, accessory: 'glasses' },
  yoon: { hair: 'long', hairColor: 0, skin: 0, coat: 'long', coatColor: 2, tieColor: 3, accessory: 'scarf' },
  lee: { hair: 'swept', hairColor: 1, skin: 1, coat: 'jacket', coatColor: 2, tieColor: 1, accessory: 'none' },
};

export function npcLook(key: string): Appearance {
  if (NPC_LOOKS[key]) return NPC_LOOKS[key];
  // 등록 안 된 NPC: 키 문자열로 외형을 고정 생성 (매번 같은 모습)
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const pick = <T,>(arr: T[]) => arr[(h = (h * 1103515245 + 12345) >>> 0) % arr.length];
  return {
    hair: pick(['short', 'swept', 'slick', 'long'] as const),
    hairColor: pick([0, 1, 2, 3, 4, 5]),
    skin: pick([0, 1, 2, 3]),
    coat: pick(['trench', 'long', 'jacket'] as const),
    coatColor: pick([0, 1, 2, 3, 4, 5]),
    tieColor: pick([0, 1, 2, 3, 4]),
    accessory: pick(['none', 'none', 'glasses', 'hat'] as const),
  };
}

/** 증거 아이콘 (이모지 → 세피아 필터로 톤 맞춤) */
const ICONS: Record<string, string> = {
  notebook: '📓', key: '🗝️', footprint: '👣', mop: '🧹', flask: '🧪', photo: '📷', letter: '✉️', knife: '🔪',
  phone: '📱', watch: '⌚', blood: '🩸', pill: '💊', ring: '💍', cctv: '📹', map: '🗺️', ticket: '🎫',
};
const CATEGORY_ICON: Record<string, string> = { item: '📦', document: '📄', photo: '📷', testimony: '💬', record: '🗂️', other: '❔' };
export const evidenceIcon = (icon: string, category: string) => ICONS[icon] ?? CATEGORY_ICON[category] ?? '❔';
