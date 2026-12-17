# 아키텍처

## 기술 선택

| 영역 | 선택 | 이유 |
|---|---|---|
| 프론트엔드 | React 18 + TypeScript + Vite | 컴포넌트 재사용, 정적 빌드 → GitHub Pages 무료 호스팅 |
| 그래픽 | Canvas 2D 도트 합성 (이미지 파일 없이 격자 데이터로 그림) | 외형 변경이 데이터 조합만으로 가능, 용량 작음 |
| 사운드 | WebAudio 합성 (빗소리·천둥·형광등) | 오디오 파일 0개 |
| 서버 | Supabase (Postgres + Realtime + Anonymous Auth + Edge Functions) | 무료 요금제로 소규모 운영 가능 |
| 배포 | GitHub Actions → GitHub Pages / Supabase | push 하면 자동 배포 |

## 폴더 구조

```
after-midnight/
├─ shared/                 # 클라이언트·서버 공용
│  ├─ episode.ts           #   시나리오 타입 정의 = 데이터 규격
│  ├─ player.ts            #   방·플레이어·외형 타입
│  └─ engine/              #   🎮 게임 엔진 (순수 함수: 조건식·효과·행동·이벤트·뷰)
├─ tests/                  # 엔진·서버 로직 테스트 (npm test)
├─ schema/
│  └─ episode.schema.json  # JSON Schema (에디터 자동완성 + 검증)
├─ scenarios/              # 🎬 시나리오 데이터 — 엔진과 완전히 분리
│  └─ ep00-tutorial/episode.json
├─ scripts/
│  ├─ validate-episodes.mjs  # 스키마 + 참조 무결성 검사
│  ├─ build-catalog.mjs      # 공개 메타만 추출 (로컬 모드용)
│  └─ sync-episodes.mjs      # Supabase 업로드 (service role)
├─ supabase/
│  ├─ migrations/0001_lobby.sql   # 방·대기실
│  ├─ migrations/0002_game.sql    # 게임 상태·플레이어별 뷰·채팅
│  └─ functions/game-action/      # 행동 판정 서버 (Edge Function)
├─ src/
│  ├─ net/                 # 백엔드 추상화
│  │  ├─ backend.ts        #   인터페이스 + 오류 코드
│  │  ├─ supabaseBackend.ts
│  │  └─ localBackend.ts   #   서버 없이 탭 2개로 테스트
│  ├─ pixel/               # 도트 캐릭터 합성기·팔레트
│  ├─ fx/                  # 환경 연출 (NightScene, ambience)
│  ├─ ui/                  # 재사용 UI (PixelButton, Panel, Modal…)
│  ├─ state/               # useRoom 훅, 프로필 저장
│  ├─ screens/             # Title / Room / CharacterEditor
│  ├─ game/                # 게임 화면: 장소 장면, 대화창, 수첩·보드·지도·채팅
│  │  └─ art/              #   배경·오브젝트·NPC 도트 레지스트리
│  └─ i18n/ko.ts           # UI 문자열 (기본 한국어)
└─ .github/workflows/      # deploy.yml(사이트), episodes.yml(시나리오), functions.yml(서버)
```

## 정답 숨김 원칙 (서버 권한 모델)

```
 [브라우저 A] ──행동 요청──▶ [Edge Function: game-action] ──읽기──▶ episodes.data (🔒 정답 포함)
      ▲                              │ 규칙 판정·상태 갱신
      │                              ▼
      └──자기 몫 뷰만 수신── game_states (공동) / player_states (개인, RLS: 본인만)
```

- `episodes.data`에는 RLS 정책이 없어서 브라우저가 읽을 수 없습니다. (SQL 테스트로 확인)
- 브라우저는 "조사하기", "증거 제시" 같은 **행동만** 보내고, 결과 판정은 서버가 합니다.
- 서버는 플레이어별 **뷰**(본 장소, 가진 증거, 들은 진술)만 만들어 보냅니다. 미발견 증거·조합 규칙·정답은 네트워크에 나타나지 않습니다.
- 방/플레이어 테이블도 클라이언트 쓰기 권한이 없습니다. 모든 변경은 검증된 RPC로만 합니다.

## 2단계 데이터 흐름

1. 플레이어가 "조사하기"를 누르면 `{ type: 'interact', object, interaction }`만 서버로 보냅니다.
2. `game-action` 함수가 엔진으로 판정하고 `game_states`에 저장합니다. 동시에 두 사람이 행동하면 `rev` 번호로 충돌을 감지해서 다시 시도합니다.
3. 두 사람 각자의 뷰를 `player_views`에 씁니다. Realtime으로 **자기 행만** 전달되므로, 상대가 이동하거나 증거를 공유하면 바로 화면에 반영됩니다.
4. 시간 경과형 이벤트(`timer`)는 서버 시계가 없으므로, 화면이 열려 있는 동안 30초마다 보내는 `sync`로 확인합니다.

**로컬 테스트 모드**는 같은 엔진을 브라우저에서 실행합니다. 이때만 시나리오 원본이 번들에 들어가고, 온라인 빌드(`VITE_BACKEND=supabase`)에서는 빌드 단계에서 빠집니다. (빌드 결과에 정답 문자열이 0건인 것을 확인함)

## 응답 속도 설계 (0003_perf.sql)

- **리전 고정:** 클라이언트가 `game-action`을 DB와 같은 리전(기본 `eu-west-1`)으로 호출합니다. 함수↔DB 왕복이 같은 리전 안에서 끝납니다.
- **왕복 최소화:** 행동 1회 = `load_game` 1회(방·플레이어·상태·에피소드 버전) + `save_game` 1회(rev 검사·상태·두 뷰·방 상태를 한 트랜잭션). 인증 확인은 조회와 동시에 진행하고, 저장 전에 반드시 기다립니다. 에피소드 본문은 버전이 같으면 함수 메모리 캐시를 씁니다.
- **경합:** `save_game`은 rev가 맞을 때만 저장하고, 뷰는 더 새 rev로만 덮어씁니다.
- **체감 속도:** 클릭 즉시 대기 문구·눌린 출구·진행 막대를 보여주고, 채팅과 보고서 선택은 먼저 화면에 반영한 뒤 서버 확인으로 교체합니다. 판정 결과(증거, 대사)는 서버 응답으로만 표시합니다 (정답 보안 유지).
- **측정:** 응답에 `Server-Timing`·`x-sb-edge-region` 헤더가 붙고, 브라우저 콘솔 `amPerf()`로 요약을 볼 수 있습니다.

## 접속·재접속

- **익명 로그인**: 회원가입 없이 기기마다 고유 ID를 받습니다. 세션이 저장되므로 새로고침·탭 종료 후에도 같은 플레이어로 돌아옵니다.
- **Presence**: 상대가 접속 중인지 실시간 표시하고, 끊기면 "재접속 대기"로 바뀝니다. 게임 중에는 자리가 유지됩니다.
- **재동기화**: 채널이 다시 연결되면 전체 상태를 다시 받아서 끊긴 동안 놓친 변경을 반영합니다.

## 무료 요금제 고려

| 항목 | 설계 |
|---|---|
| Realtime 메시지 | 방 단위 채널 1개, 변경 시에만 전송 (폴링 없음) |
| DB 용량 | 사용자당 대기 방 1개 제한, 24시간 지난 방 정리(pg_cron 예시 포함) |
| Edge Function 호출 | 행동 1번 = 호출 1번. 채팅은 Realtime broadcast로 함수 호출 없이 처리 |
| 대역폭 | 폰트 3종만 포함, 이미지·오디오 파일 없음 (빌드 1.4MB) |

> 무료 프로젝트는 일정 기간 활동이 없으면 일시정지될 수 있습니다. 정식 운영 전에 Supabase 요금 정책을 확인하세요.

## 단계별 로드맵

| 단계 | 내용 | 추가될 것 |
|---|---|---|
| **1 ✅** | 메인 화면, 대기실, 2인 접속, 캐릭터 선택 | `0001_lobby.sql`, 로비 화면 |
| **2 ✅** | 장소 이동, 조사, 채팅, 증거 수집·공유 | `0002_game.sql`, `supabase/functions/game-action`, `shared/engine/`, `src/game/` |
| 3 | NPC 심문, 증거 조합, 분기·돌발 이벤트, 구조 | 대화 UI, 진술 모순 지적, 이벤트 스케줄러 |
| 4 | 최종 보고서, 엔딩, 재접속 강화, 테스트 | 합의 제출 UI, 채점, 엔딩 컷신, 엔진 단위 테스트 |
