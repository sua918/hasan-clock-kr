<div align="center">

# 하산 시계

**AI가 말한 산행 시간과 오늘 일몰을 맞춰, 늦어도 몇 시에 출발해야 하는지 알려 줍니다.**

[🌐 바로 써보기](https://hasan-clock.vercel.app) · [🚀 빠른 시작](#-빠른-시작) · [🔌 API 경로](#-api-경로) · [🧭 사용법](#-사용법) · [📄 출처](#-라이선스와-출처)

[![Live](https://img.shields.io/badge/live-hasan--clock.vercel.app-2ea44f?logo=vercel&logoColor=white)](https://hasan-clock.vercel.app)
![License](https://img.shields.io/badge/license-MIT-blue)
![Node.js](https://img.shields.io/badge/Node.js-24.x-339933?logo=nodedotjs&logoColor=white)
![npm dependencies](https://img.shields.io/badge/npm%20dependencies-0-2ea44f)
![Data](https://img.shields.io/badge/data-GenRank.com%20API-1d2127)

<img src="docs/assets/screenshot-mobile.png" alt="휴대폰 첫 화면: 쓰는 순간을 말하는 한 줄, 한 줄 설명, 입산 마감 시각을 적은 AI 답 0/30, 날짜 칩, 설악산 공룡능선 '해 있는 동안 불가' 판정과 계산식" width="300">

</div>

## 💡 소개

겨울 주말 아침, AI에게 물어본 산행 코스를 들고 집을 나서기 전에 여는 출발 마감 시계입니다. 등산객이 출발 직전에 "이 코스를 지금 출발해도 해 지기 전에 내려올 수 있나"를 한 화면에서 확인합니다.

GenRank.com은 매주 AI 서비스 6곳에 "등산하기 가장 좋은 산은?" 같은 질문을 하고 답 원문을 공개합니다. 답에는 "공룡능선 16시간 이상", "성판악 8~9시간" 같은 산행 시간이 나옵니다. 하산 시계는 이 시간을 들머리의 그날 일몰과 국립공원 입산 마감에 맞춰 **늦어도 몇 시에 출발해야 해 지기 전에 내려오는지** 계산합니다.

첫 화면은 입력 없이 이번 주 AI 답에 나온 코스 카드와, 같은 답 묶음에서 세어 낸 사실(입산 마감 시각을 적은 답 수, 일몰을 말한 답 수, 해 있는 동안 끝낼 수 없는 코스 수, 같은 코스에서 AI끼리 갈린 시간)을 보여 줍니다.

## 🚀 빠른 시작

> [!NOTE]
> Node.js 24가 필요하고, 설치할 npm 의존성은 없습니다.

```bash
cp .env.example .env      # GENRANK_API_KEY 값을 채웁니다
npm start                 # http://localhost:3030
npm test                  # 가짜 GenRank API로 자동 확인(키 없이 실행)
```

`.env`는 `.gitignore` 대상입니다. Upstash Redis 환경 변수가 없으면 받은 응답을 `.cache/kv`에 저장해 다시 씁니다.

## 🔌 API 경로

서버가 부르는 GenRank.com API(`https://www.genrank.com/api/v2`, 모두 `language=ko`)입니다. 키는 서버에서만 `Authorization: Bearer`로 보냅니다.

| 경로 | 쓰는 곳 | 호출 주기 |
| --- | --- | --- |
| `GET /runs?weeks=4` | 마지막으로 측정이 끝난 주 확인 | 15분에 한 번(일요일 60분) |
| `GET /categories/places-travel-mountains/questions?limit=50` | ‘산 및 등산로’ 질문 목록 | 측정 주마다 한 번 |
| `GET /questions/results?slugs=…` | 최신 주의 질문별 AI 답 원문 | 측정 주마다 한 번 |
| `GET /questions/{slug}/results?week=…` | 지난 3주 답(측정 추이) | 주·질문마다 한 번 |

이 서비스의 주소는 아래와 같고, 모든 화면은 서버에서 HTML로 그립니다. `?date=YYYY-MM-DD`와 `?pace=ai|slow|slower`를 붙일 수 있습니다.

| 주소 | 내용 |
| --- | --- |
| `/` | 이번 주 코스 카드, 출발 마감 판정, AI 답에서 찾은 사실 |
| `/course/{코스}` | 코스 하나와 7일 출발 마감표. 예: `/course/taebaek-yuilsa` |
| `/mountain/{산}` | 산 하나의 코스들. 예: `/mountain/설악산` |
| `/question/{질문 slug}` | 질문 하나의 AI 답과 거기서 뽑은 시간. 예: `/question/mountains-hiking-ko` |
| `/category/places-travel-mountains` | 질문 목록과 답에 나온 산 |
| `/calendar/{코스}.ics` | 출발 마감 일정(30분 전 알림) |
| `/og/home.png`, `/og/course/{코스}.png` | 공유 그림 |
| `/sitemap.xml`, `/robots.txt` | 검색 노출 |

## ✨ 주요 기능

- **출발 마감 판정** — `출발 마감 = min(일몰 − 소요 시간, 공식 입산 마감)`. 해 있는 시간보다 긴 코스는 "해 있는 동안 불가"와 모자란 시간을 보여 줍니다.
- **답 원문 인용** — 카드마다 AI별 소요 시간, 120자 안의 원문 인용, GenRank.com 질문 페이지 링크, 측정 주를 붙입니다.
- **입산 통제 시각** — 국립공원공단 입산시간지정제 표의 시각과 출처 링크를 코스마다 보여 줍니다. 동절기 달은 공원마다 다르게 적용합니다(북한산 12~2월, 대부분 11~3월).
- **다시 계산** — 날짜, 걸음(AI 추정 그대로 / 25% 더 / 50% 더), 내 위치(가까운 순 정렬)를 바꾸면 브라우저에서 바로 다시 계산합니다. 위치는 서버로 보내지 않습니다.
- **알림과 공유** — 출발 마감 30분 전 브라우저 알림, `.ics` 캘린더 파일, 공유 버튼.
- **API 장애 대응** — 느린 응답(504), 한도 초과(429와 `retry-after`), API 오류(502), 빈 결과를 각각 안내하고, 저장해 둔 측정이 있으면 그 측정으로 보여 주며 그 사실을 화면에 적습니다.

## 🧭 사용법

1. 첫 화면을 열면 오늘(오후 2시 뒤에는 내일) 날짜로 이번 주 코스가 나옵니다. "해 있는 동안 불가"와 출발할 수 있는 시간이 2시간 미만인 코스는 펼친 큰 카드로, 여유 있는 코스는 "늦어도 ○○:○○ 출발" 한 줄 목록으로 보여 주고, 줄을 누르면 계산식과 AI 답 인용이 펼쳐집니다. 데스크톱에서는 왼쪽 칸에 여유 있는 코스 목록이 함께 나오고, 코스 이름을 누르면 오른쪽 카드가 펼쳐집니다.
2. 날짜 칩(오늘·내일·이번 주말)이나 달력, 걸음을 바꾸면 판정, 계산식, 일조 막대, 카드 모양, 탭 제목이 함께 바뀝니다.
3. 카드의 "출발 마감 알림"이나 "캘린더"로 마감 30분 전에 알림을 받습니다. "7일 마감표"는 코스 페이지로 이동합니다.

<img src="docs/assets/screenshot-desktop.png" alt="데스크톱 첫 화면: 왼쪽에 설명·날짜·사실·여유 있는 코스 목록, 오른쪽에 판정 카드" width="720">

## 🔍 데이터 처리

- **시간 추출** — 정규식과 코스 사전만으로 뽑습니다(실행 중 LLM 호출 0회). 정규식으로 `2시간 30분`, `4~5시간`, `16시간 이상`, `편도 4시간` 같은 표현을 찾고, 같은 문장 → 같은 줄 → 위 제목 줄 순서로 가장 가까운 산·코스 이름을 [코스 사전](catalog/courses.json)에서 찾아 붙입니다. 교통 시간, 구간 시간("정상까지 30분 더"), 사전에 없는 산 이름이 더 가까운 문장은 버립니다.
- **소요 시간** — 이번 주 답 중 가장 긴 추정을 씁니다. 편도는 두 배로 계산합니다.
- **코스 사전** — 산 26곳, 코스 34개. 들머리 좌표와 입산 통제 시각은 공식 페이지에서 확인한 값만 넣었고(2026-12-23 확인, 통제 시각이 있는 코스 14개), 확인하지 못한 값은 비워 두었습니다. 통제 시각이 없는 코스는 일몰 기준으로 계산합니다.
- **사실 숫자** — 첫 화면의 숫자는 모두 그 주 API 응답을 세어 계산합니다. 근거가 된 답은 "근거 보기"에서 원문으로 확인할 수 있습니다.

## 🧱 구조

```mermaid
flowchart LR
  user([브라우저]) --> fn[server.mjs / api/index.mjs]
  fn --> kv[(Upstash Redis 또는 .cache/kv)]
  fn --> gr[GenRank.com API]
  fn --> lib[extract · sun · plan · render]
  user -. 날짜·걸음·위치 변경 .-> plan[lib/plan.mjs 브라우저 공용]
```

| 경로 | 역할 |
| --- | --- |
| `server.mjs` | 주소 처리, 오류 화면, sitemap·robots·og·ics |
| `api/index.mjs`, `vercel.json` | Vercel 함수 진입점 |
| `lib/genrank.mjs` | API 호출, 분당 호출 상한, 응답 저장·재사용 |
| `lib/extract.mjs` | 답 원문에서 코스별 소요 시간, 일몰·입산 언급 찾기 |
| `lib/sun.mjs`, `lib/plan.mjs` | 일출·일몰 계산, 출발 마감 판정(서버·브라우저 공용) |
| `lib/build.mjs`, `lib/render.mjs`, `lib/og.mjs`, `lib/ics.mjs` | 화면 데이터, HTML, 공유 그림, 캘린더 |
| `catalog/courses.json` | 산·코스 사전과 공식 출처 |
| `public/app.js` | 다시 계산, 위치, 알림, 공유 |
| `test/` | `node:test` 자동 확인 |

## 📦 설정과 배포

Vercel에 그대로 올릴 수 있습니다(빌드 명령 없음, Node.js 24.x). 값은 Vercel Environment Variables에 넣습니다.

| 이름 | 기본값 | 설명 |
| --- | --- | --- |
| `GENRANK_API_KEY` | 필수 | GenRank.com API 키 |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | 없음 | Upstash Redis REST. `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`도 읽습니다. 없으면 파일(Vercel은 임시 폴더)에 저장합니다. |
| `PUBLIC_BASE_URL` | 요청의 Host | canonical, og:image, sitemap에 쓰는 공개 주소 |
| `GENRANK_TIMEOUT_MS` | `8000` | API 응답 대기 시간 |
| `API_PER_MINUTE`, `SUNDAY_API_PER_MINUTE` | `25`, `8` | 인스턴스 하나의 분당 호출 상한(평일, 일요일 KST) |
| `RUNS_CHECK_MS`, `SUNDAY_RUNS_CHECK_MS` | 15분, 60분 | `/runs` 확인 간격 |
| `HISTORY_WEEKS` | `3` | 함께 보여 줄 지난 측정 주 수(0~8) |
| `PORT`, `DATA_DIR` | `3030`, `./.cache` | 로컬 포트, 파일 저장 위치 |

## 🧰 기술 스택

![Node.js](https://img.shields.io/badge/Node.js%20http-339933?logo=nodedotjs&logoColor=white)
![Vercel Functions](https://img.shields.io/badge/Vercel%20Functions-000000?logo=vercel&logoColor=white)
![Upstash Redis](https://img.shields.io/badge/Upstash%20Redis-00E9A3?logo=upstash&logoColor=white)

npm 의존성 없이 Node 내장 모듈(`http`, `zlib`, `node:test`)만 씁니다. 공유 그림(PNG)도 내장 `zlib`으로 직접 만듭니다.

## 📄 라이선스와 출처

- 라이선스: MIT
- **GenRank.com** — AI 답 원문, AI 서비스 이름, 측정 주는 [GenRank.com](https://www.genrank.com) API로 받은 값입니다. 화면과 공유 그림에 "출처: GenRank.com"을 표시하고, 인용마다 그 답이 있는 GenRank.com 질문 페이지로 연결합니다. 답 원문의 권리는 각 AI 제공자에게 있습니다. 데이터는 [GenRank.com 이용약관](https://www.genrank.com/ko-kr/terms#data-license)의 데이터 이용 조건에 따라 쓰고, 측정 주를 함께 표시합니다.
- **국립공원공단** — 입산 통제 시각: [입산시간지정제](https://www.knps.or.kr/portal/main/contents.do?menuNo=8000198). 한라산 탐방로 거리·시간: [한라산국립공원 탐방로 안내](https://www.jeju.go.kr/hallasan/info/info/info.htm). 2026-12-23에 확인했습니다.
- **천문 계산** — 일출·일몰은 미국 해양대기청(NOAA) Global Monitoring Laboratory [Solar Calculator의 계산식](https://gml.noaa.gov/grad/solcalc/calcdetails.html)(Jean Meeus, *Astronomical Algorithms* 기반)을 JavaScript로 옮겨 계산합니다. NOAA 자료는 미국 연방 정부 저작물로 공개되어 있습니다. 들머리 좌표, 해발 0 m, 대기 굴절 0.833° 기준이며, 서울 기준 한국천문연구원 발표 시각과 2분 안에서 맞습니다(테스트 포함).
- **글꼴** — Noto Serif KR(Google Fonts, SIL Open Font License 1.1).

## 🤖 사용한 AI 도구

- **Claude Code(Claude Opus 5.5)** — 코드, 코스 사전 정리, 테스트, README 작성. 코스 사전의 입산 시각과 좌표는 공식 페이지를 열어 확인한 값으로 넣었습니다.
- 화면의 AI 답은 GenRank.com이 측정한 답 원문이고, 시간 추출과 판정은 정규식·코스 사전·천문 계산으로 합니다.
