# AFTER MIDNIGHT

두 수사관이 온라인으로 함께 사건을 푸는 **2인 협력 픽셀 호러 추리 웹게임**입니다.

- 쯔꾸르 호러 감성의 도트 그래픽, 빗소리·번개·깜빡이는 형광등
- 방 생성 → 초대 링크 → 캐릭터 꾸미기 → 준비 완료 → 수사 개시
- 시나리오는 `scenarios/`에 JSON 파일을 추가하면 등록됩니다 → [시나리오 규격](docs/SCENARIO_SPEC.md)
- 정답과 미발견 증거는 서버에만 있습니다 → [아키텍처](docs/ARCHITECTURE.md)

현재 **1단계**(메인, 대기실, 2인 접속, 캐릭터 선택)까지 구현되어 있습니다.

---

## 1. 바로 실행해 보기 (서버 없이)

```bash
npm install
npm run dev
```

브라우저에서 `http://localhost:5173`을 열고 **새 수사 시작**을 누르세요. 주소창의 초대 링크를 **같은 브라우저의 새 탭**에 붙여넣으면 두 번째 수사관으로 들어갑니다. (로컬 모드는 개발용이며, 다른 기기와는 연결되지 않습니다.)

## 2. 온라인 플레이 설정 (Supabase)

1. [supabase.com](https://supabase.com)에서 무료 프로젝트를 만듭니다.
2. **Authentication → Sign In / Providers → Anonymous sign-ins**를 켭니다.
3. **SQL Editor**에 `supabase/migrations/0001_lobby.sql` 내용을 붙여넣고 실행합니다.
4. `.env.example`을 `.env`로 복사하고 값을 채웁니다.
   ```
   VITE_BACKEND=supabase
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=...
   SUPABASE_SERVICE_ROLE_KEY=...   # 에피소드 업로드용, 절대 공개 금지
   ```
5. 에피소드를 업로드합니다.
   ```bash
   node --env-file=.env scripts/sync-episodes.mjs
   ```
6. `npm run dev`로 실행합니다. 같은 컴퓨터에서 2인 테스트를 하려면 **일반 창 + 시크릿 창**을 쓰세요. (같은 브라우저 창끼리는 로그인이 공유됩니다.)

## 3. GitHub 배포

1. 이 폴더를 GitHub 저장소로 push합니다.
2. **Settings → Pages → Source**를 `GitHub Actions`로 바꿉니다.
3. **Settings → Secrets and variables → Actions**에 4개를 등록합니다.

   | 이름 | 용도 |
   |---|---|
   | `VITE_SUPABASE_URL` | 앱 빌드 |
   | `VITE_SUPABASE_ANON_KEY` | 앱 빌드 (공개 키) |
   | `SUPABASE_URL` | 에피소드 업로드 |
   | `SUPABASE_SERVICE_ROLE_KEY` | 에피소드 업로드 (비밀 키) |

4. 이후 main에 push하면 다음이 자동으로 실행됩니다.
   - `deploy.yml`: 앱 빌드 → `https://<계정>.github.io/<저장소>/`
   - `episodes.yml`: `scenarios/`가 바뀌면 검증 → Supabase 업로드 (앱 재배포 불필요)

## 4. 명령어

| 명령 | 설명 |
|---|---|
| `npm run dev` | 개발 서버 |
| `npm run validate` | 시나리오 검증 (오류·경고 출력) |
| `npm run build` | 검증 + 타입 검사 + 빌드 |
| `npm run sync:episodes` | 시나리오를 Supabase에 업로드 |

## 라이선스 참고

- 폰트: [갈무리(Galmuri)](https://github.com/quiple/galmuri) — SIL Open Font License 1.1
