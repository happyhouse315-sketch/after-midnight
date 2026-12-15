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
├─ shared/                 # 클라이언트·서버 공용 (엔진 규격)
│  ├─ episode.ts           #   시나리오 타입 정의 = 데이터 규격
│  └─ player.ts            #   방·플레이어·외형 타입
├─ schema/
│  └─ episode.schema.json  # JSON Schema (에디터 자동완성 + 검증)
├─ scenarios/              # 🎬 시나리오 데이터 — 엔진과 완전히 분리
│  └─ ep00-tutorial/episode.json
├─ scripts/
│  ├─ validate-episodes.mjs  # 스키마 + 참조 무결성 검사
│  ├─ build-catalog.mjs      # 공개 메타만 추출 (로컬 모드용)
│  └─ sync-episodes.mjs      # Supabase 업로드 (service role)
├─ supabase/
│  └─ migrations/0001_lobby.sql   # 테이블·RLS·RPC
├─ src/
│  ├─ net/                 # 백엔드 추상화
│  │  ├─ backend.ts        #   인터페이스 + 오류 코드
│  │  ├─ supabaseBackend.ts
│  │  └─ localBackend.ts   #   서버 없이 탭 2개로 테스트
│  ├─ pixel/               # 도트 캐릭터 합성기·팔레트
│  ├─ fx/                  # 환경 연출 (NightScene, ambience)
│  ├─ ui/                  # 재사용 UI (PixelButton, Panel, Modal…)
│  ├─ state/               # useRoom 훅, 프로필 저장
│  ├─ screens/             # Title / Room / CharacterEditor / Game
│  └─ i18n/ko.ts           # UI 문자열 (기본 한국어)
└─ .github/workflows/      # deploy.yml, episodes.yml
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
| **1 ✅** | 메인 화면, 대기실, 2인 접속, 캐릭터 선택 | 이번 결과물 |
| 2 | 장소 이동, 조사, 채팅, 증거 수집·공유 | `0002_game_state.sql`, `supabase/functions/game-action`, `shared/engine/`(조건식·효과 실행기), 장소 화면, 수첩, 공동 보드 |
| 3 | NPC 심문, 증거 조합, 분기·돌발 이벤트, 구조 | 대화 UI, 진술 모순 지적, 이벤트 스케줄러 |
| 4 | 최종 보고서, 엔딩, 재접속 강화, 테스트 | 합의 제출 UI, 채점, 엔딩 컷신, 엔진 단위 테스트 |
