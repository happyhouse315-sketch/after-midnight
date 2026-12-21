# 시나리오 JSON 규격 v1

새 에피소드는 **폴더 하나 + JSON 파일 하나**로 등록합니다. 엔진 코드는 건드리지 않습니다.

```
scenarios/
└─ ep01-파일명/              ← 폴더 이름 = meta.id (영문 소문자·숫자·하이픈)
   └─ episode.json
```

1. `ep00-tutorial/episode.json`을 복사해서 시작하세요. (모든 기능이 한 번씩 들어 있는 예시입니다.)
2. `npm run validate`를 실행하면 형식 오류, 없는 id 참조, 얻을 수 없는 증거, 갈 수 없는 장소를 알려줍니다.
3. **공개해도 되는 시나리오(튜토리얼)**는 main 브랜치에 push하면 GitHub Actions가 검증한 뒤 Supabase에 업로드합니다.
4. **🔒 본편처럼 정답을 숨겨야 하는 시나리오**는 저장소에 올리지 마세요(`.gitignore`가 막아 둠). 내 컴퓨터에서 `npm run sync:episodes`(또는 `EP01_업로드.bat`)로 Supabase에 직접 올립니다. 앱을 다시 배포하지 않아도 로비에 바로 나타납니다.

VS Code에서는 파일 첫 줄의 `"$schema"` 덕분에 자동완성과 오류 표시가 됩니다.

---

## 1. 전체 구조

| 키 | 필수 | 내용 | 클라이언트 노출 |
|---|---|---|---|
| `specVersion` | ✔ | 항상 `1` | — |
| `meta` | ✔ | 제목, 소개, 예상 시간, 난이도, `version` | 로비에서 공개 |
| `setup` | ✔ | 시작 장소, 오프닝, 초기 증거, **좌석별 브리핑** | 자기 몫만 |
| `locations` | ✔ | 장소 → 오브젝트 → 상호작용 | 방문·해금된 곳만 |
| `evidence` | ✔ | 증거 정의 | 획득한 것만 |
| `combinations` | | 증거 조합 규칙 | ✘ (결과만) |
| `npcs` | ✔ | 인물, 대화 트리, 진술, 증거 제시 반응 | 만난 인물·들은 진술만 |
| `scenes` | | 컷신 대사 | 재생될 때만 |
| `events` | | 돌발 이벤트 (정전·실종·추가 피해자) | ✘ |
| `dangers` | | 동료 구조 이벤트 | 발생 시 각자 몫 |
| `report` | ✔ | 최종 보고서 문항과 선택지 | 보고서 단계에서 |
| `solution` | ✔ | 🔒 **정답** | **절대 전송 안 함** |
| `endings` | ✔ | 엔딩 조건과 장면 | 결과 장면만 |

> 클라이언트가 받는 정보는 서버가 플레이어 상태에 따라 잘라서 보냅니다. 그래서 개발자 도구를 열어도 아직 찾지 못한 증거나 정답은 보이지 않습니다. (2단계 Edge Function에서 처리)

---

## 2. 공동 정보와 개별 정보

두 사람이 **서로 다른 것을 알게 해야 대화가 생깁니다.** 텍스트가 들어가는 모든 자리에 좌석별 텍스트를 쓸 수 있습니다.

```json
"text": "두 사람 모두에게 같은 문장"
"text": { "p1": "방장에게만 보이는 문장", "p2": "참가자에게만 보이는 문장" }
"text": { "both": "공통 문장", "p1": "방장에게 추가로 보이는 문장" }
```

증거를 줄 때 받는 사람을 고릅니다 (`to`).

| 값 | 의미 |
|---|---|
| `actor` (기본) | 행동한 사람의 개인 수첩 |
| `partner` | 상대방의 개인 수첩 |
| `both` | **공동 수사 보드** (두 사람 모두 봄) |
| `p1` / `p2` | 특정 좌석 |

개인 수첩의 증거는 플레이어가 직접 "보드에 공유"해야 상대가 볼 수 있습니다. 조합(`combinations`)에서 `"where": "shared"`로 두면 두 증거가 모두 공동 보드에 올라와야 조합할 수 있어서 공유를 자연스럽게 유도합니다.

---

## 3. 조건식 (Condition)

`requires`, `visibleWhen`, `unlockWhen`, `when`, `availableWhen`에 씁니다.

| 조건 | 예시 | 참이 되는 경우 |
|---|---|---|
| 모두 | `{ "all": [A, B] }` | A 그리고 B |
| 하나라도 | `{ "any": [A, B] }` | A 또는 B |
| 부정 | `{ "not": A }` | A가 아님 |
| 플래그 | `{ "flag": "power", "eq": false }` | `eq` 생략 시 참 값인지 검사 |
| 카운터 | `{ "counter": "lies", "gte": 2 }` | `gte`·`lte`·`eq` |
| 증거 보유 | `{ "hasEvidence": "ev_key", "holder": "shared" }` | `holder`: any(기본)·shared·p1·p2 |
| 방문 | `{ "visited": "archive", "by": "both" }` | `by`: any(기본)·both·p1·p2 |
| 대화함 | `{ "talked": "npc_guard" }` | |
| 모순 지적 | `{ "contradicted": "t_alibi" }` | |
| 이벤트 발생 | `{ "eventFired": "evt_blackout" }` | |
| 함께 있음 | `{ "together": true }` | 두 사람이 같은 장소 |
| 위치 | `{ "at": "office", "who": "both" }` | `who`: actor(기본)·both |
| 단계 | `{ "phase": "investigation" }` | |
| 타이머 | `{ "timerExpired": "kang" }` / `{ "timerRunning": "kang" }` | `startTimer`로 시작한 타이머 |
| 상대 위치 | `{ "at": "yard", "who": "partner" }` | `who`: actor(기본)·partner·both |
| 좌석 | `{ "seat": "p1" }` | 지금 행동하는 사람이 p1(한도윤)/p2(서지헌)일 때. 한 사람만 찾을 수 있는 단서에 `requires`로 사용 |

---

## 4. 효과 (Effect)

`effects` 배열에 순서대로 실행됩니다.

| type | 필드 | 설명 |
|---|---|---|
| `giveEvidence` | `evidence`, `to?` | 증거 지급 |
| `shareEvidence` | `evidence` | 개인 → 공동 보드 |
| `removeEvidence` | `evidence` | 회수 |
| `setFlag` | `flag`, `value?` | 기본값 `true` |
| `addCounter` | `counter`, `amount?` | 기본 +1 |
| `unlockLocation` / `lockLocation` | `location` | 이동 가능한 장소 변경 |
| `moveNpc` | `npc`, `to` | `to: null` = **실종** |
| `unlockTestimony` | `testimony` | 수사 보드에 진술 기록 |
| `playScene` | `scene`, `to?` | 컷신 재생 |
| `message` | `text`, `to?`, `style?` | `style`: normal·whisper·system·scare |
| `fireEvent` | `event` | 돌발 이벤트 즉시 발생 |
| `environment` | `fx`, `location?`, `duration?` | blackout·flicker·rain·thunder·heavyRain·silence·heartbeat |
| `movePlayer` | `who`, `to` | 강제 이동 (납치 연출 등) |
| `danger` | `danger`, `who` | 구조 이벤트 시작 |
| `setPhase` | `phase` | report로 바꾸면 보고서 단계 |
| `startTimer` | `timer`, `seconds`, `label?` | 제한 시간 시작. `label`이 있으면 화면에 카운트다운 |
| `clearTimer` | `timer` | 타이머 해제 (예: 구출 성공) |
| `resolveDanger` | `success` | 진행 중인 구조 이벤트를 강제로 끝냄 (NPC가 대신 구해줄 때) |

---

## 5. 장소와 오브젝트

```json
{
  "id": "archive", "name": "지하 기록보관실",
  "description": "서가 사이로 곰팡내가 난다.",
  "background": "archive",            // 배경 에셋 키
  "ambience": ["silence"],
  "exits": ["hallway"],
  "locked": true,                     // unlockLocation 효과나 unlockWhen 으로 해금
  "objects": [{
    "id": "obj_shelf", "name": "빈 선반", "sprite": "shelf",
    "pos": [50, 55],                  // 화면 좌표 % (가로, 세로)
    "interactions": [{
      "id": "int_shelf", "label": "함께 선반을 옮긴다",
      "mode": "together",             // 두 사람이 같은 장소에 있어야 가능 → 공동 탐색
      "once": true,
      "lockedText": "혼자서는 꿈쩍도 하지 않는다.",
      "text": "선반 뒤에서 젖은 걸레가 나왔다.",
      "effects": [{ "type": "giveEvidence", "evidence": "ev_mop", "to": "both" }]
    }]
  }]
}
```

### 그림 키 (background / sprite)

엔진은 키 이름으로 도트 그림을 찾고, **없는 키는 기본 그림으로 대체**하므로 JSON이 깨지지는 않습니다.

| 종류 | 지금 있는 키 | 추가하는 곳 |
|---|---|---|
| 배경 `background` | `police_office`, `hallway`, `archive`, 병원(EP.01), 산장 `lodge_*`·`snow_gazebo`·`snow_cliff` | `src/game/art/backgrounds.ts` |
| 오브젝트 `sprite` | `desk`, `footprints`, `shelf`, `box`, `phone`, `door` | `src/game/art/sprites.ts` |
| NPC `sprite` | `guard`, `cleaner`, `doctor` (그 외 키는 이름으로 외형 자동 생성) | `src/game/art/sprites.ts` |
| 증거 `icon` | `notebook`, `key`, `footprint`, `mop`, `flask`, `photo`, `letter`, `knife`, `phone`, `watch`, `blood`, `pill`, `ring`, `cctv`, `map`, `ticket` | `src/game/art/sprites.ts` |

새 시나리오에 필요한 배경·소품 목록을 주면 도트 그림을 추가해 드립니다.

### 날씨 효과

`environment` 효과의 `fx`에 `snow`(눈), `heavySnow`(폭설)를 쓸 수 있습니다. 장소 `ambience`에 `snow`를 넣으면 그 장소에서만 창밖에 눈이 내립니다. 배경에 `outdoor: true`가 있으면 화면 전체에 내립니다.

### 증거 이미지 (선택)

증거에 `"image": "ep02-note"`처럼 키를 적고, 같은 이름의 그림 파일을 `scenarios/<에피소드>/images/ep02-note.png`(또는 jpg·jpeg·webp)에 두면 증거 창에 그림이 뜹니다.

- 그림은 **공개 사이트에 들어가지 않습니다.** 업로드 도구가 Supabase에 올리고, 서버는 **그 증거 카드를 가진 사람에게만** 그림을 내려줍니다.
- 파일이 없으면 글 설명만 보입니다. 그림을 바꾸려면 파일만 교체하고 업로드 도구를 다시 실행하세요.
- 키 이름은 플레이어 화면 데이터에 보이므로 **내용을 암시하지 않는 이름**(예: `ep02-photo`)을 쓰세요. 한 장 1.5MB 이하를 권장합니다.

### 개별 탐색과 공동 탐색의 표시 방식

- **혼자 조사**(`mode` 생략): 결과 텍스트와 증거는 조사한 사람만 받고, 상대에게는 "○○ 수사관이 △△을(를) 조사했다"는 알림만 갑니다.
- **함께 조사**(`"mode": "together"`): 두 사람이 같은 장소에 있어야 하고, 결과는 두 사람 모두에게 갑니다. 선택지에 `함께` 표시가 붙습니다.

### 추리 보드 자동 정리 (엔진 자동)
조합에 성공하면, 재료 증거 중 **앞으로 쓰일 곳이 없는 것**을 공동 보드에서 기록철로 옮깁니다. "쓰일 곳"은 아직 하지 않은 조합, 아직 무너뜨리지 않은 진술, 효과가 있는 증거 제시 반응, 대화 선택지·대사 조건, 아직 쓰지 않은 조사 조건, 잠긴 장소의 해금 조건, 아직 일어나지 않은 이벤트, 구조 조건, 엔딩 조건입니다. 아직 해금되지 않은 것도 모두 포함합니다. 진술을 무너뜨리는 등 나중에 필요가 사라지면 그때 보관됩니다. 보관된 증거는 삭제되지 않으며 기록철에서 다시 보고, 제시·조합·최종 보고서에 그대로 쓸 수 있습니다.

### 조사 기록 (엔진 자동)
오브젝트마다 플레이어별로 조사 결과를 기록합니다. 이미 본 결과는 서버 요청 없이 다시 볼 수 있고, 같은 조사를 반복하면 긴 묘사 대신 짧은 안내가 나옵니다(효과는 그대로 적용). 조건이 부족해 막혔던 조사는 조건이 충족되면 "재조사 가능"으로 표시됩니다.

### 숨겨진 방
장소에 `"locked": true, "hidden": true`를 주면 열리기 전까지 **출구 목록과 지도에 아예 나타나지 않습니다.** (EP.01의 307호)

### 목록 순서와 배지
`meta.order`(작을수록 위)와 `meta.badge`(예: `본편`, `튜토리얼`)로 사건 목록을 정리합니다.

## 6. NPC 심문

- **`dialogue`**: `start` 노드부터 시작하는 대화 트리입니다. 선택지의 `next: null`은 대화 종료입니다.
- **반복 방지 (엔진 자동):** 시작 노드처럼 여러 곳에서 되돌아오는 노드는 '질문 목록(허브)'으로 자동 판별됩니다. 허브의 대사는 플레이어당 처음 한 번만 나오고, 이후엔 질문 목록만 보입니다. 답변 노드의 선택지가 "다른 것을 묻는다/됐습니다"뿐이면 답변 직후 질문 목록으로 바로 돌아갑니다. 자동 판별이 맞지 않으면 노드에 `"hub": true/false`로 직접 지정하세요.
- **이미 한 질문**에는 ✓, **새로 해금된 질문**에는 NEW가 붙습니다. 이미 한 질문을 다시 고르면 답변을 다시 볼 수 있습니다. 기록은 플레이어별로 저장되고 새 게임에서 초기화됩니다.
- **`variants`**: 사건 진행에 따라 대사를 바꿀 수 있습니다. 조건이 맞는 첫 번째가 쓰이고, 바뀐 대사도 플레이어당 한 번만 출력됩니다.
  ```json
  "g1": { "text": "무슨 일이십니까.", "variants": [{ "when": { "flag": "power", "eq": false }, "text": "정전이라니… 괜찮으십니까?" }], "choices": [...] }
  ```
- **`testimonies`**: 진술이 해금되면 수사 보드에 기록됩니다. 플레이어가 진술을 고르고 증거를 제시해서 `contradictedBy`에 있는 증거면 **모순 성립**(`onContradict`), 아니면 `onWrong`이 실행됩니다. `contradictedBy: []`는 사실인 진술(함정)입니다.
- **`presentReactions`**: 진술과 상관없이 증거를 보여줬을 때의 반응입니다. 정의되지 않은 증거에는 `defaultPresentText`가 나옵니다.

## 7. 돌발 이벤트와 구조

```json
"events": [{
  "id": "evt_blackout",
  "trigger": { "type": "actions", "count": 20 },   // condition | actions | enter | timer
  "when": { "flag": "power" },
  "effects": [
    { "type": "environment", "fx": "blackout", "duration": 8 },
    { "type": "moveNpc", "npc": "npc_cleaner", "to": null },
    { "type": "danger", "danger": "dng_stairs", "who": "actor" }
  ]
}]
```

`dangers`는 한 명이 위험에 빠지고(`victimText`), 다른 한 명이 제한 시간 안에 `rescue.location`에 가서 `rescue.label` 행동을 해야 하는 협력 이벤트입니다. 위험에 빠진 사람도 `victimActions`로 시간을 벌 수 있습니다. 성공/실패 효과는 엔딩 조건에 쓸 수 있습니다. (예: `partner_injured` 플래그)

## 8. 최종 보고서와 엔딩

- 두 사람이 **각자 답을 고른 뒤 합의해서 하나의 보고서를 제출**합니다. (3~4단계 UI)
- 점수 = 범인 40 + 동기 20 + 전말 20 + 결정적 증거 20 (기본, `solution.weights`로 조절)
- 엔딩은 `priority`가 높은 것부터 검사해 처음 맞는 것을 고릅니다. 엔딩 조건에는 일반 조건식 외에 `score`, `culpritCorrect`도 쓸 수 있습니다.
- **가장 낮은 엔딩은 `{ "score": { "gte": 0 } }`으로 두세요.** 어떤 경우에도 엔딩이 정해집니다.
- **추가 문항** `report.extra`: `[{ "id": "q_place", "prompt": "…", "options": [{ "id": "…", "text": "…" }] }]`. 정답은 `solution.extra: { "q_place": "p_gazebo" }`, 배점은 `solution.weights.extra: { "q_place": 5 }`(기본 10). 모든 문항에 답해야 서명할 수 있습니다.
- **문항별 정답 조건** (엔딩·에필로그 전용): `{ "correct": "q_place" }`, 틀렸을 때는 `{ "correct": "q_place", "eq": false }`. `culprit`·`motive`·`truth`도 쓸 수 있습니다.
- **에필로그** `epilogue: [{ "when": 조건, "scene": "장면" }]`: 엔딩 장면 뒤에, 조건이 맞는 장면을 적힌 순서대로 모두 이어서 보여 줍니다. 한 엔딩 안에서 결말을 갈래로 나눌 때 씁니다.

```json
"endings": [
  { "id": "true", "priority": 30, "when": { "all": [{ "score": { "gte": 80 } }, { "flag": "confession" }] }, "scene": "end_true" },
  { "id": "partial", "priority": 20, "when": { "culpritCorrect": true }, "scene": "end_partial" },
  { "id": "bad", "priority": 0, "when": { "score": { "gte": 0 } }, "scene": "end_bad" }
]
```

---

## 9. 작성 팁

- **id 접두사**: `ev_` 증거, `npc_` 인물, `t_` 진술, `evt_` 이벤트, `dng_` 위험, `obj_` 오브젝트, `int_` 상호작용
- **결정적 증거는 꼭 얻을 수 있게** 하세요. 검증기가 오류로 잡습니다.
- 사건을 수정하면 `meta.version`을 올리세요. 진행 중인 세이브와 버전이 다르면 경고합니다.
- `meta.synopsis`에는 스포일러를 넣지 마세요. 로비에 그대로 노출됩니다.
