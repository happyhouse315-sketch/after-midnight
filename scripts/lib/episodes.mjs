// 에피소드 로딩·검증 공용 모듈 (validate / catalog / sync 스크립트에서 사용)
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SCENARIO_DIR = join(ROOT, 'scenarios');
const schema = JSON.parse(readFileSync(join(ROOT, 'schema', 'episode.schema.json'), 'utf8'));
const ajv = new Ajv2020({ allErrors: true, strict: false });
const validateSchema = ajv.compile(schema);

/** scenarios/<폴더>/episode.json 을 모두 읽음 */
export function loadEpisodes() {
  if (!existsSync(SCENARIO_DIR)) return [];
  return readdirSync(SCENARIO_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('_'))
    .map((d) => {
      const file = join(SCENARIO_DIR, d.name, 'episode.json');
      if (!existsSync(file)) return { folder: d.name, file, error: 'episode.json 이 없습니다.' };
      try {
        return { folder: d.name, file, data: JSON.parse(readFileSync(file, 'utf8')) };
      } catch (e) {
        return { folder: d.name, file, error: `JSON 문법 오류: ${e.message}` };
      }
    });
}

/** 스키마 + 참조 무결성 검사. { errors: string[], warnings: string[] } */
export function checkEpisode(folder, ep) {
  const errors = [];
  const warnings = [];

  if (!validateSchema(ep)) {
    for (const e of validateSchema.errors ?? []) {
      // oneOf 분기 실패 메시지는 너무 많으므로 핵심만
      if (e.keyword === 'oneOf' || e.keyword === 'anyOf' || e.keyword === 'const') continue;
      errors.push(`[스키마] ${e.instancePath || '/'} ${e.message}${e.params?.additionalProperty ? ` (${e.params.additionalProperty})` : ''}`);
    }
    if (errors.length === 0) errors.push('[스키마] 형식이 맞지 않는 항목이 있습니다. (조건식/효과의 키 이름을 확인하세요)');
    return { errors, warnings };
  }

  if (ep.meta.id !== folder) errors.push(`meta.id("${ep.meta.id}")가 폴더 이름("${folder}")과 다릅니다.`);

  // ── id 수집 & 중복 검사
  const ids = {
    location: new Set(), object: new Set(), interaction: new Set(), evidence: new Set(),
    npc: new Set(), testimony: new Set(), event: new Set(), danger: new Set(), combination: new Set(),
    scene: new Set(Object.keys(ep.scenes ?? {})), ending: new Set(),
  };
  const add = (kind, id, where) => {
    if (ids[kind].has(id)) errors.push(`중복 ${kind} id "${id}" (${where})`);
    ids[kind].add(id);
  };
  for (const l of ep.locations) {
    add('location', l.id, 'locations');
    for (const o of l.objects) {
      add('object', o.id, l.id);
      for (const i of o.interactions) add('interaction', i.id, `${l.id}/${o.id}`);
    }
  }
  ep.evidence.forEach((e) => add('evidence', e.id, 'evidence'));
  ep.npcs.forEach((n) => {
    add('npc', n.id, 'npcs');
    (n.testimonies ?? []).forEach((t) => add('testimony', t.id, n.id));
  });
  (ep.events ?? []).forEach((e) => add('event', e.id, 'events'));
  (ep.dangers ?? []).forEach((d) => add('danger', d.id, 'dangers'));
  (ep.combinations ?? []).forEach((c) => add('combination', c.id, 'combinations'));
  ep.endings.forEach((e) => add('ending', e.id, 'endings'));

  // ── 참조 검사 (트리 전체를 돌며 조건식·효과의 참조를 확인)
  const need = (kind, id, path) => {
    if (id === null || id === undefined) return;
    if (!ids[kind].has(id)) errors.push(`${path}: 존재하지 않는 ${kind} "${id}"`);
  };
  const timersStarted = new Set();
  const timersUsed = [];
  const obtainable = new Set([...(ep.setup.initialEvidence?.both ?? []), ...(ep.setup.initialEvidence?.p1 ?? []), ...(ep.setup.initialEvidence?.p2 ?? [])]);
  const unlockable = new Set();

  const walk = (node, path) => {
    if (Array.isArray(node)) return node.forEach((n, i) => walk(n, `${path}[${i}]`));
    if (!node || typeof node !== 'object') return;

    // 효과
    if (typeof node.type === 'string' && path.match(/effects|onSuccess|onFail/)) {
      switch (node.type) {
        case 'giveEvidence': need('evidence', node.evidence, path); obtainable.add(node.evidence); break;
        case 'shareEvidence': case 'removeEvidence': need('evidence', node.evidence, path); break;
        case 'unlockLocation': need('location', node.location, path); unlockable.add(node.location); break;
        case 'lockLocation': need('location', node.location, path); break;
        case 'moveNpc': need('npc', node.npc, path); need('location', node.to, path); break;
        case 'unlockTestimony': need('testimony', node.testimony, path); break;
        case 'playScene': need('scene', node.scene, path); break;
        case 'fireEvent': need('event', node.event, path); break;
        case 'environment': need('location', node.location, path); break;
        case 'movePlayer': need('location', node.to, path); break;
        case 'danger': need('danger', node.danger, path); break;
        case 'startTimer': timersStarted.add(node.timer); break;
        case 'clearTimer': timersUsed.push([node.timer, path]); break;
      }
    }
    // 조건식
    if ('hasEvidence' in node) need('evidence', node.hasEvidence, path);
    if ('visited' in node) need('location', node.visited, path);
    if ('at' in node) need('location', node.at, path);
    if ('talked' in node) need('npc', node.talked, path);
    if ('contradicted' in node) need('testimony', node.contradicted, path);
    if ('eventFired' in node) need('event', node.eventFired, path);
    if ('timerExpired' in node) timersUsed.push([node.timerExpired, path]);
    if ('timerRunning' in node) timersUsed.push([node.timerRunning, path]);

    for (const [k, v] of Object.entries(node)) walk(v, `${path}.${k}`);
  };
  walk(ep, 'episode');

  need('location', ep.setup.startLocation, 'setup.startLocation');
  if (ep.setup.openingScene) need('scene', ep.setup.openingScene, 'setup.openingScene');
  for (const id of [...(ep.setup.initialEvidence?.both ?? []), ...(ep.setup.initialEvidence?.p1 ?? []), ...(ep.setup.initialEvidence?.p2 ?? [])]) need('evidence', id, 'setup.initialEvidence');
  for (const l of ep.locations) for (const x of l.exits) need('location', x, `locations.${l.id}.exits`);
  for (const n of ep.npcs) {
    need('location', n.location, `npcs.${n.id}.location`);
    const nodes = n.dialogue.nodes;
    if (!nodes[n.dialogue.start]) errors.push(`npcs.${n.id}.dialogue.start: 없는 노드 "${n.dialogue.start}"`);
    for (const [nid, nd] of Object.entries(nodes)) {
      if (nd.next && !nodes[nd.next]) errors.push(`npcs.${n.id}.${nid}.next: 없는 노드 "${nd.next}"`);
      for (const c of nd.choices ?? []) if (c.next && !nodes[c.next]) errors.push(`npcs.${n.id}.${nid} 선택지: 없는 노드 "${c.next}"`);
    }
    for (const t of n.testimonies ?? []) {
      t.contradictedBy.forEach((e) => need('evidence', e, `testimony ${t.id}`));
      if (t.contradictedBy.length && !t.onContradict) errors.push(`testimony ${t.id}: contradictedBy 가 있으면 onContradict 가 필요합니다.`);
    }
    for (const r of n.presentReactions ?? []) need('evidence', r.evidence, `npcs.${n.id}.presentReactions`);
  }
  for (const c of ep.combinations ?? []) c.inputs.forEach((e) => need('evidence', e, `combinations.${c.id}`));
  for (const d of ep.dangers ?? []) need('location', d.rescue.location, `dangers.${d.id}.rescue`);
  for (const e of ep.events ?? []) if (e.trigger.type === 'enter') need('location', e.trigger.location, `events.${e.id}`);
  for (const e of ep.endings) need('scene', e.scene, `endings.${e.id}`);

  // 보고서/정답
  ep.report.culprit.options.forEach((id) => need('npc', id, 'report.culprit.options'));
  const s = ep.solution;
  if (!ep.report.culprit.options.includes(s.culprit)) errors.push(`solution.culprit "${s.culprit}" 이 보고서 선택지에 없습니다.`);
  if (!ep.report.motive.options.some((o) => o.id === s.motive)) errors.push(`solution.motive "${s.motive}" 이 선택지에 없습니다.`);
  if (!ep.report.truth.options.some((o) => o.id === s.truth)) errors.push(`solution.truth "${s.truth}" 이 선택지에 없습니다.`);
  s.keyEvidence.forEach((e) => need('evidence', e, 'solution.keyEvidence'));
  const extraIds = new Set();
  for (const q of ep.report.extra ?? []) {
    if (['culprit', 'motive', 'truth', 'keyEvidence'].includes(q.id) || extraIds.has(q.id)) errors.push(`report.extra: 문항 id "${q.id}" 가 겹칩니다.`);
    extraIds.add(q.id);
    if (!q.options.some((o) => o.id === s.extra?.[q.id])) errors.push(`solution.extra.${q.id} 이 보고서 선택지에 없습니다.`);
  }
  for (const k of Object.keys(s.extra ?? {})) if (!extraIds.has(k)) errors.push(`solution.extra.${k}: 보고서에 없는 문항입니다.`);
  const answerIds = new Set(['culprit', 'motive', 'truth', ...extraIds]);
  const walkEnding = (c, path) => {
    if (!c || typeof c !== 'object') return;
    if ('correct' in c && !answerIds.has(c.correct)) errors.push(`${path}: 보고서에 없는 문항 "${c.correct}"`);
    for (const x of c.all ?? []) walkEnding(x, path);
    for (const x of c.any ?? []) walkEnding(x, path);
  };
  for (const e of ep.endings) {
    walkEnding(e.when, `endings.${e.id}`);
    for (const x of e.epilogue ?? []) { need('scene', x.scene, `endings.${e.id}.epilogue`); walkEnding(x.when, `endings.${e.id}.epilogue`); }
  }
  for (const e of ep.evidence) if (e.image && !findImage(folder, e.image)) warnings.push(`증거 "${e.id}" 의 이미지 파일(images/${e.image}.png 등)이 아직 없습니다. 글 설명만 보입니다.`);

  for (const [t, path] of timersUsed) if (!timersStarted.has(t)) errors.push(`${path}: 시작되지 않는 타이머 "${t}"`);

  // ── 경고 (플레이 불가능하지는 않지만 의심스러운 것)
  for (const e of ep.evidence) if (!obtainable.has(e.id)) warnings.push(`증거 "${e.id}" 를 얻는 방법이 없습니다.`);
  for (const k of s.keyEvidence) if (!obtainable.has(k)) errors.push(`결정적 증거 "${k}" 를 게임 안에서 얻을 수 없습니다.`);
  for (const l of ep.locations) if (l.locked && !l.unlockWhen && !unlockable.has(l.id)) warnings.push(`잠긴 장소 "${l.id}" 를 여는 방법이 없습니다.`);
  const reach = new Set([ep.setup.startLocation]);
  const q = [ep.setup.startLocation];
  const byId = Object.fromEntries(ep.locations.map((l) => [l.id, l]));
  while (q.length) for (const x of byId[q.shift()]?.exits ?? []) if (!reach.has(x)) { reach.add(x); q.push(x); }
  for (const l of ep.locations) if (!reach.has(l.id)) warnings.push(`장소 "${l.id}" 는 시작 지점에서 이어지는 길이 없습니다.`);
  const minEnding = [...ep.endings].sort((a, b) => a.priority - b.priority)[0];
  if (minEnding && JSON.stringify(minEnding.when) !== '{"score":{"gte":0}}') warnings.push(`가장 낮은 우선순위 엔딩("${minEnding.id}")을 { "score": { "gte": 0 } } 으로 두면 어떤 경우에도 엔딩이 정해집니다.`);

  return { errors, warnings };
}

/** 증거 이미지 — scenarios/<폴더>/images/<키>.(png|jpg|jpeg|webp) */
export const IMAGE_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
export function findImage(folder, key) {
  for (const ext of Object.keys(IMAGE_TYPES)) {
    const f = join(SCENARIO_DIR, folder, 'images', `${key}.${ext}`);
    if (existsSync(f)) return { file: f, mime: IMAGE_TYPES[ext] };
  }
  return null;
}

/** 공개 메타 — 클라이언트로 보내도 안전한 정보만 */
export function publicMeta(ep) {
  return { ...ep.meta };
}
