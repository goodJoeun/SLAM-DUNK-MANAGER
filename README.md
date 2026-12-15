# SLAM-DUNK-MANAGER
유명 만화 '슬램덩크'를 배경으로 하는 농구팀 운영 시뮬레이션 게임

## 실행

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # 프로덕션 빌드
npm run typecheck
```

## Google과 네이버 검색 등록

Vercel의 기본 운영 도메인(`*.vercel.app`)을 그대로 쓸 수 있습니다. 빌드할 때 [Vercel 시스템 환경 변수](https://vercel.com/docs/environment-variables/system-environment-variables)인 `VERCEL_PROJECT_PRODUCTION_URL`로 대표 주소를 정합니다. 이 값이 있고 `VERCEL_ENV=production`인 경우에만 색인을 허용합니다. 운영 페이지에 `noindex`가 보인다면 시스템 환경 변수가 빌드에 제공되는지 확인하세요.

1. [Google Search Console](https://search.google.com/search-console/)에서 **URL 접두어** 속성으로, [네이버 서치어드바이저](https://searchadvisor.naver.com/)에서는 **웹마스터 도구**에서 같은 운영 주소를 등록합니다. 두 곳 모두 `https://`로 시작하는 전체 주소를 사용합니다.
2. 각 서비스에서 HTML 태그로 소유 확인을 선택합니다. Google의 기본 확인 태그는 운영 홈페이지에 포함되므로 별도 설정이 필요 없습니다. Google 소유자를 추가하거나 네이버를 등록할 때는 발급된 태그의 `content` 값만 Vercel 프로젝트의 **Production** 환경 변수에 저장합니다. Google은 `GOOGLE_SITE_VERIFICATION`, 네이버는 `NAVER_SITE_VERIFICATION`입니다.
3. 운영 배포 후 홈의 페이지 소스에서 확인 태그와 대표 주소(`canonical`)를 확인하고 두 서비스에서 소유 확인을 마칩니다. 확인 태그는 이후에도 유지합니다.
4. 운영 주소 뒤에 `/sitemap.xml`을 붙여 열어 보고, [Google 사이트맵](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap?hl=ko)과 [네이버 요청 → 사이트맵 제출](https://searchadvisor.naver.com/guide/request-feed)에 등록합니다. 사이트맵에는 홈(`/`)과 게임 소개(`/about`)를 담습니다.

## 구조

- `src/app/` — Next.js(App Router) 진입점과 전역 스타일
- `src/components/` — React 화면
  - `Game.tsx`, `GameLoader.tsx` — 게임 진입점 (화면 고르기, 브라우저에서만 그리기)
  - `screens/` — 화면별 컴포넌트 (`HomeView`, `MatchView`, `SquadView` …)
  - `layout/` — 화면 틀 (`Shell`: 머리띠·메뉴, `TouchTips`: 터치 설명)
  - `court/` — 코트 그림 (`FullCourt`·`choreo`: 경기 중 풀코트 연출, `Court`: 전술 화면 하프 코트)
  - `shared/` — 여러 화면이 함께 쓰는 부품 (`ui.tsx`, `Portrait.tsx`)
- `src/state/` — 화면 상태와 입력. `useGame.ts`가 상태·세이브를 맡고, `live.ts`는 직접 지휘하는 경기의 진행, `inbox.ts`는 받은 소식을 만든다
- `src/game/` — 게임 로직(TypeScript). React나 브라우저에 의존하지 않는다
  - `types.ts`, `rng.ts` — 공용 타입과 시드 난수
  - `match/` — 경기 한 판: 엔진, 이어 하기용 조작 기록, 경기 후 총평, 코트 좌표
  - `team/` — 학교·선수: 훈련·성장, 성격·사기, 선수 생성, 이름, 데이터 명세로 팀 만들기
  - `career/` — 5년 캠페인 진행과 대회 형식 (원작 3학년이 1학년인 해에 시작해 원작 1학년이 졸업하면 끝난다)
  - `coach/` — 코치의 전술 조언과 상대 분석 보고서
  - `data/` — 원작 학교·선수 데이터, 초상화 연결 목록
- `scripts/` — 엔진만 돌려 보는 Node 스크립트
  - `sim/` — 경기·캠페인 시뮬레이션 (`npm run sim`, `npm run game`)
  - `check/` — 엔진·데이터·재생이 탈 없이 도는지 확인
  - `balance/` — 전술·집중 마크·신입생 규칙 등 밸런스 측정
  - `assets/` — 초상화 연결 (`npm run portraits`)
