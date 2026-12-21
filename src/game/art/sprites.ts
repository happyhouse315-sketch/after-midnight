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
  S: '#e6ecf2', s: '#a9b6c4', P: '#a8322e', C: '#d9a982',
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
  // ── 산장 (EP.02)
  table: [
    '................', '................', '................', '................', '................',
    '................', '..W.W.W.W.W.....', '.YYYYYYYYYYYYYY.', 'OOOOOOOOOOOOOOOO', 'ODDDDDDDDDDDDDDO',
    'OddddddddddddddO', '.OdO........OdO.', '.OdO........OdO.', '.OdO........OdO.', '.OdO........OdO.',
    '.OOO........OOO.',
  ],
  plate: [
    '................', '................', '................', '................', '................',
    '................', '................', '................', '......OOOO......', '.....OggggO.....',
    '.....OgYYgO.....', '.....OggggO.....', '....OOOOOOOO....', '...OWWWWWWWWO...', '....OOOOOOOO....',
    '................',
  ],
  clock: [
    '................', '.....OOOOOO.....', '....OYYYYYYO....', '...OYYYOYYYYO...', '...OYYYOYYYYO...',
    '...OYYYOOOYYO...', '...OYYYYYYYYO...', '....OYYYYYYO....', '.....OOOOOO.....', '.......Od.......',
    '.......Od.......', '......OggO......', '......OggO......', '.......OO.......', '................',
    '................',
  ],
  bin: [
    '................', '................', '................', '................', '................',
    '.....Y..Y.......', '....YyYYyY......', '..OOOOOOOOOO....', '..OMMMMMMMMO....', '...OkMkMkMO.....',
    '...OkMkMkMO.....', '...OkMkMkMO.....', '...OkMkMkMO.....', '...OkMkMkMO.....', '...OOOOOOOO.....',
    '................',
  ],
  keys: [
    'OOOOOOOOOOOOOOOO', 'ODDDDDDDDDDDDDDO', 'OD.g..g..g..g.DO', 'OD.g..g..g..g.DO', 'OD.gg.gg.gg.gg.D',
    'OD............DO', 'OD.g..g..g..KKDO', 'OD.g..g..g..KKDO', 'OD.gg.gg.gg.KKDO', 'OD............DO',
    'ODDDDDDDDDDDDDDO', 'OOOOOOOOOOOOOOOO', '................', '................', '................',
    '................',
  ],
  fireplace: [
    'OOOOOOOOOOOOOOOO', 'OkKkKkKkKkKkKkKO', 'OKkKkKkKkKkKkKkO', 'OOOOOOOOOOOOOOOO', '.OkKO......OKkO.',
    '.OKkO......OkKO.', '.OkKO......OKkO.', '.OKkO......OkKO.', '.OkKO......OKkO.', '.OKkO..R...OkKO.',
    '.OkKO.RgR..OKkO.', '.OKkO.RgRR.OkKO.', '.OkKOdDdDdDOKkO.', '.OKkOOOOOOOOkKO.', 'OOOOOOOOOOOOOOOO',
    '................',
  ],
  laptop: [
    '................', '................', '................', '................', '................',
    '................', '....OOOOOOOO....', '....OFfFfFFO....', '....OfFFfFfO....', '....OFfFFfFO....',
    '....OOOOOOOO....', '...OMMMMMMMMO...', '..OMkMkMkMkMMO..', '.OOOOOOOOOOOOOO.', '................',
    '................',
  ],
  frame: [
    '................', '.OOOOOOOOOOOOOO.', '.OggggggggggggO.', '.OgOOOOOOOOOOgO.', '.OgOyyyyyyyyOgO.',
    '.OgOyyyOOyyyOgO.', '.OgOyyOOOOyyOgO.', '.OgOyyyOOyyyOgO.', '.OgOyyOOOOyyOgO.', '.OgOyOOOOOOyOgO.',
    '.OgOOOOOOOOOOgO.', '.OggggggggggggO.', '.OOOOOOOOOOOOOO.', '................', '................',
    '................',
  ],
  glasses: [
    '................', '................', '................', '................', '................',
    '................', '................', '................', '..O.....O...O...', '..O.....O...O...',
    '.OWO...OgO.OWO..', '.OWO...OgO.OWO..', '.OOO...OOO.OOO..', 'OOOOOOOOOOOOOOOO', 'ODDDDDDDDDDDDDDO',
    '.Od..........dO.',
  ],
  window: [
    'OOOOOOOOOOOOOOOO', 'OsssssssOsssssss', 'OsSssSssOssSsssO', 'OssSsssSOsssSssO', 'OsssssssOsssssSO',
    'OSssssSsOsSsssss', 'OOOOOOOOOOOOOOOO', 'OsssSsssOssssSss', 'OssssssSOsSsssss', 'OsSssssssOsssSss',
    'OSSSSSSSOSSSSSSO', 'OOOOOOOOOOOOOOOO', '.DDDDDDDDDDDDDD.', '................', '................',
    '................',
  ],
  shoes: [
    '................', '................', '................', '................', '................',
    '................', '................', '................', '..OOOO....OOOO..', '.OKKKKO..OKKKKO.',
    '.OKkKKO..OKkKKO.', 'OKKKKKO.OKKKKKO.', 'OKKKKKOOOKKKKKO.', 'OOOOOPO.OOOOOOO.', '................',
    'DDDDDDDDDDDDDDDD',
  ],
  scarf: [
    '................', 'DDDDDDDDDDDDDDDD', '.....OMO........', '....OMRMO.......', '....OMMMO.......',
    '....OMRMO.......', '....OMMMO.......', '....OMRMO.......', '....OMMMO.......', '....OMRMO.......',
    '....OMMMO.......', '....OMRMO.......', '....O.M.O.......', '.....M.M........', '................',
    '................',
  ],
  boots: [
    'OOOOOOOOOOOOOOOO', 'ODDDDDDDDDDDDDDO', 'O..OO..OO..OO..O', 'O..OO..OO..OO..O', 'O..OOO.OOO.OOO.O',
    'OOOOOOOOOOOOOOOO', 'O..............O', 'O.OOO......Mk..O', 'O.OKO.....Mk...O', 'O.OKO....Mk....O',
    'O.OKOO.........O', 'O.OOOO.........O', 'OOOOOOOOOOOOOOOO', '................', '................',
    '................',
  ],
  post: [
    '.......OO.......', '......OPPO......', '......OPPO......', 'OOOOOOOPPOOOOOOO', 'PPPPPPOPPOPPPPPP',
    'OOOOOOOPPOOOOOOO', '......OPPO......', '......OPYO......', '......OYPO......', '......OPPO......',
    '......OPPO......', '......OPPO......', '......OPPO......', '....SSOPPOSS....', '..SSSSPSSPSSSS..',
    'SSSSSSSSSSSSSSSS',
  ],
  nail: [
    '................', '................', '................', '................', 'PPPPPPPPPPPPPPPP',
    'OOOOOOOOOOOOOOOO', '.......M........', '.......Mk.......', '.......kM.......', '.......M........',
    '.......M........', '.......R........', '........M.......', '.......R........', '................',
    '................',
  ],
  drag: [
    '................', '................', '................', '................', '................',
    '................', '................', '................', '................', '.s.s.s.s........',
    '.sssssssssss....', '..sssssssssssss.', '...ssssssssssss.', '....sssssssss...', '................',
    '................',
  ],
  person: [
    '................', '................', '................', '................', '................',
    '................', '................', '................', 'SSSSSSSSSSSSSSSS', 'SSSSSSSSSSSSSSSS',
    '...OO...........', '..OCCO..........', '..OCCO..........', '...OO...........', '..ssss..........',
    '.ssssss.........',
  ],
  camera: [
    '................', '................', '................', '................', '................',
    '.....OOO........', '..OOOOOOOOOOOO..', '..OKKKKKKKKKKO..', '..OKKOOOOKKWKO..', '..OKOkMMkOKKKO..',
    '..OKOMOOMOKKKO..', '..OKOkMMkOKKKO..', '..OKKOOOOKKKKO..', '..OOOOOOOOOOOO..', '................',
    '................',
  ],
  car: [
    '................', '................', '................', '................', '................',
    '....OOOOOOOO....', '...OBBBBBBBBO...', '..OBFfFFFFfFBO..', '.OBBBBBBBBBBBBO.', 'OBBBBBBBBBBBBBBO',
    'OYBBBBBBBBBBBBYO', 'OMMMMMMMMMMMMMMO', 'OOOOOOOOOOOOOOOO', '.OKKO......OKKO.', '..OO........OO..',
    '................',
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
  // EP.02
  jaewon: { hair: 'slick', hairColor: 0, skin: 0, coat: 'long', coatColor: 1, tieColor: 4, accessory: 'none' },
  sihwan: { hair: 'swept', hairColor: 5, skin: 1, coat: 'jacket', coatColor: 3, tieColor: 2, accessory: 'none' },
  yerin: { hair: 'long', hairColor: 2, skin: 0, coat: 'jacket', coatColor: 4, tieColor: 0, accessory: 'hat' },
  suyeon: { hair: 'long', hairColor: 1, skin: 1, coat: 'long', coatColor: 0, tieColor: 1, accessory: 'glasses' },
  myeongsuk: { hair: 'short', hairColor: 4, skin: 2, coat: 'jacket', coatColor: 2, tieColor: 3, accessory: 'scarf' },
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
