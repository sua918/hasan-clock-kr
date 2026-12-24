// 답마다 갈린 출발 마감 비교에 쓰는 답 고르기. 답 문장은 운영 화면(2026-12-24 /findings)에 실린 GenRank.com 답 원문이고,
// 위 제목 줄로 코스를 찾은 답은 제목 줄을 함께 적었다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildView, catalog } from '../lib/build.mjs';
import { compileCatalog, extractClaims } from '../lib/extract.mjs';
import { comparable, findingsSummary, identified } from '../lib/findings.mjs';

const cat = compileCatalog(catalog);

// [이름, AI 서비스 id, 측정 주, 답 원문, 코스]
const ANSWERS = [
  // 1. 연주대 코스 '대신' 다른 길의 시간
  ['ex1-short', 'serpapi/google-ai-overview', '2026-12-06', '관악산: 정상 연주대 코스 대신 산자락 숲길이나 무장애숲길을 선택하면 부담 없이 2~3시간 정도 숲길을 즐길 수 있습니다.', 'gwanak'],
  ['ex1-long', 'serpapi/naver-ai-overview', '2026-11-29', '| 산 | 코스 | 시간 | 특징 |\n| --- | --- | --- | --- |\n| 관악산 | 과천향교→KBS삭도장→대피소→약수터→연주암→연주대 | 약 4시간 | 돌길·계단·바위, 비교적 짧은 코스로 도전 가능 |', 'gwanak'],
  // 2. 산 전체의 여러 코스를 묶은 말
  ['ex2-short', 'anthropic/claude-haiku-5.5', '2026-12-20', '청계산은 울창한 숲길, 1~2시간 코스 다양이라는 점이 장점입니다.', 'cheonggye'],
  ['ex2-long', 'serpapi/naver-ai-mode', '2026-12-13', '청계산은 원터골 입구에서 매바위와 매봉을 거쳐 돌아오는 코스가 있으며, 왕복 약 3 ~ 4시간이 걸립니다.', 'cheonggye'],
  // 3. '정상까지' 편도(사이에 거리 표기)
  ['ex3-short', 'serpapi/google-ai-mode', '2026-11-29', "**함백산**\n- 특징: '만항재' 주차장에서 출발하면 정상까지 약 1km(30~40분 소요)로 짧게 다녀올 수 있으면서도 해발 1,500m 이상의 높은 산세와 눈꽃을 즐길 수 있는 가성비 최고 설산입니다.", 'hambaek-manhangjae'],
  ['ex3-long', 'serpapi/google-ai-mode', '2026-11-29', '**함백산**\n- 추천 코스: 만항재(KBS 송신탑 근처) → 함백산 정상 (왕복 약 50분~1시간)', 'hambaek-manhangjae'],
  // 4. 거리가 달라 다른 구간
  ['ex4-short', 'microsoft/copilot', '2026-11-29', '| 코스 | 거리 | 시간 | 난이도 | 특징 |\n| --- | --- | --- | --- | --- |\n| 북한산 둘레길 | 3.5km | 1~1.5시간 | 매우 쉬움 | 평탄한 숲길, 가족 산책 적합 |', 'bukhan-dulle'],
  ['ex4-long', 'openai/gpt-6-luna', '2026-12-20', '### 북한산 둘레길\n약 5.2km에 천천히 걸으면 약 2시간 30분 정도입니다.', 'bukhan-dulle'],
  // 5. 일부와 전체
  ['ex5-short', 'google/gemini-3.5-flash-lite', '2026-12-06', '**남산**\n(왕복 약 1시간 30분 소요)', 'namsan'],
  ['ex5-long', 'openai/gpt-6-luna', '2026-12-06', '남산공원 산책로 전체는 7.4km·약 2시간 30분·초급으로 안내돼 있지만, 처음엔 북측순환로만 걷고 힘들면 중간에 돌아와도 좋아요.', 'namsan'],
  // 6. 코스 지명이 없는 두 답
  ['ex6-short', 'google/gemini-3.5-flash-lite', '2026-12-20', '**안산자락길**\n- 소요 시간: 왕복 약 1시간 ~ 1시간 반', 'ansan'],
  ['ex6-long', 'serpapi/naver-ai-mode', '2026-12-20', '### 안산\n연북중학교 앞에서 출발해 연희숲속쉼터, 능안정, 메타세쿼이아숲을 돌아오는 약 7km, 3시간 코스입니다.', 'ansan'],
  // 7. 뒤 답에 코스를 가리키는 지명이 없음
  ['ex7-short', 'serpapi/naver-ai-mode', '2026-12-20', '### 주왕산\n상의주차장에서 대전사를 지나 용추폭포까지 가는 왕복 약 5.4km, 2시간 30분 코스입니다.', 'juwang-yongchu'],
  ['ex7-long', 'serpapi/naver-ai-mode', '2026-12-13', '### 주왕산\n기암절벽을 배경으로 낙엽길을 걷는 코스는 중급 난이도로, 왕복 약 4시간이 걸립니다.', 'juwang-yongchu'],
  // 애매한 예
  ['amb-ulsan-short', 'serpapi/google-ai-overview', '2026-12-20', '설악산 국립공원: 왕복 약 5.6km(약 2시간 30분~3시간)로 울산바위와 계곡, 6단 폭포를 거쳐 멀리 속초 바다까지 이어지는 당일치기 코스입니다.', 'seorak-ulsanbawi'],
  ['amb-ulsan-long', 'serpapi/google-ai-overview', '2026-12-06', '설악산: 국내 대표 단풍 산행지로 손꼽히며, 대청봉이 부담스러울 때는 울산바위 코스(왕복 약 4시간)를 많이 찾습니다.', 'seorak-ulsanbawi'],
  ['amb-inwang-short', 'anthropic/claude-haiku-5.5', '2026-12-20', '인왕산: 성곽길을 따라 걷는 재미가 있고, 정상까지 왕복 1시간 30분이면 충분합니다.', 'inwang'],
  ['amb-inwang-long', 'serpapi/naver-ai-mode', '2026-12-06', '### 인왕산\n경복궁역에서 출발하는 코스는 약 2 ~ 3시간으로 안내됩니다.', 'inwang'],
  ['amb-yongma-short', 'google/gemini-3.5-flash-lite', '2026-11-29', '**아차산 → 용마산**\n- 난이도: 쉬움 / 소요 시간: 약 2시간', 'acha-yongma'],
  ['amb-yongma-long', 'serpapi/naver-ai-mode', '2026-12-20', '아차산역에서 출발해 정상에 오른 뒤 용마산으로 이어지는 코스는 약 4.5km를 2 ~ 3시간에 걸쳐 걷습니다.', 'acha-yongma'],
  // 맞게 짝지어진 예
  ['ok-seonja-short', 'serpapi/naver-ai-mode', '2026-12-13', '평창 선자령은 옛 대관령휴게소에서 정상까지 왕복 약 10km, 평균 약 3시간 30분 ~ 4시간이 걸려요.', 'seonjaryeong'],
  ['ok-seonja-long', 'serpapi/naver-ai-mode', '2026-12-13', '선자령은 옛 대관령휴게소에서 정상까지 왕복 약 10km를 걷는 코스로, 총 5 ~ 6시간을 잡는 일정입니다.', 'seonjaryeong'],
  ['ok-gyebang-short', 'anthropic/claude-haiku-5.5', '2026-12-06', '계방산: 상고대가 풍성한 곳으로, 운두령을 들머리로 하면 왕복 4시간이면 됩니다.', 'gyebang-unduryeong'],
  ['ok-gyebang-long', 'anthropic/claude-haiku-5.5', '2026-12-13', '다만 계방산 코스는 왕복 4~6시간이 걸립니다.', 'gyebang-unduryeong'],
  ['ok-taebaek-short', 'anthropic/claude-haiku-5.5', '2026-12-20', '대표 코스는 유일사 코스이며, 7.5km에 4시간 정도 걸리고 위험한 암릉이나 노출 구간이 거의 없습니다.', 'taebaek-yuilsa'],
  ['ok-taebaek-long', 'serpapi/naver-ai-mode', '2026-12-20', '유일사 탐방지원센터에서 천제단으로 오르는 코스는 왕복 약 4 ~ 5시간 걸리는 중급 코스입니다.', 'taebaek-yuilsa'],
];

const claimOf = (text, course) => extractClaims(text, cat).claims.find((c) => c.course === course);

// 답 하나를 질문 하나로 둔다(같은 AI·같은 주의 답이 여럿이어도 섞이지 않게)
function snapshot(answers = ANSWERS) {
  const weeks = [...new Set(answers.map((a) => a[2]))].sort().reverse();
  return {
    latestWeek: weeks[0],
    questions: answers.map(([slug]) => ({ slug, text: slug })),
    category: { name_ko: '산 및 등산로' },
    stale: null,
    weeks: weeks.map((w) => ({
      week: w,
      results: answers.filter((a) => a[2] === w).map(([slug, model, , text]) => ({ question: { slug, text: slug }, week: w, models: {}, entities: [], responses: [{ model, measuredAt: `${w}T03:00:00Z`, text }] })),
    })),
  };
}

test('운영 답 원문: 각 답이 원래 코스로 잡힌다', () => {
  for (const [name, , , text, course] of ANSWERS) assert.ok(claimOf(text, course), `${name} → ${course}`);
});

test('예 1~7의 짝은 비교에서 빠진다', () => {
  const pick = (name) => {
    const a = ANSWERS.find((x) => x[0] === name);
    return claimOf(a[3], a[4]);
  };
  assert.equal(pick('ex1-short').other, true, "1: '대신' 뒤의 시간은 다른 길의 시간");
  assert.equal(comparable(pick('ex1-short')), false);
  assert.equal(pick('ex2-short').named, false, "2: '코스 다양'은 여러 코스를 묶은 시간");
  assert.equal(pick('ex3-short').partial, true, "3: '정상까지'에 '왕복'이 없으면 한쪽 방향(사이에 거리 표기)");
  assert.equal(pick('ex4-short').km, 3.5, '4: 표의 거리 칸');
  assert.equal(pick('ex4-long').km, 5.2);
  assert.equal(pick('ex5-short').named, false, '5: 제목 줄로만 코스를 찾은 답');
  assert.equal(pick('ex5-long').named, true, "5: '산책로'는 코스 이름의 지명");
  assert.equal(pick('ex6-short').named, false, '6: 항목 줄에 코스 지명이 없다');
  assert.equal(pick('ex6-long').named, false, '6: 문장에 코스 지명이 없다');
  assert.equal(pick('ex7-short').named, true, '7: 대전사·용추폭포');
  assert.equal(pick('ex7-long').named, false, '7: 코스를 가리키는 지명이 없다');
  // 기준에 걸린 답도 코스의 'AI가 답에 적은 시간' 목록에는 남는다
  const view = buildView(snapshot());
  for (const id of ['gwanak', 'cheonggye', 'hambaek-manhangjae', 'bukhan-dulle', 'namsan', 'ansan', 'juwang-yongchu']) {
    const c = view.courses.find((x) => x.id === id);
    assert.equal(c.latest.length + c.older.length, 2, `${id} 목록에 두 답이 모두 있다`);
  }
});

test('비교 표: 예 1~7과 애매한 예 중 둘은 빠지고, 맞는 예 3개와 울산바위는 남는다', () => {
  const view = buildView(snapshot());
  const { rows, multi, head } = findingsSummary(view.courses, view.weeks, '2026-12-26');
  const ids = rows.map((r) => r.id);
  for (const id of ['gwanak', 'cheonggye', 'hambaek-manhangjae', 'bukhan-dulle', 'namsan', 'ansan', 'juwang-yongchu', 'inwang', 'acha-yongma']) assert.ok(!ids.includes(id), `${id}는 비교하지 않는다`);
  const pair = (id) => {
    const r = rows.find((x) => x.id === id);
    assert.ok(r, `${id}는 비교한다`);
    return [r.spread.short.total, r.spread.long.total];
  };
  assert.deepEqual(pair('seonjaryeong'), [240, 360]);
  assert.deepEqual(pair('gyebang-unduryeong'), [240, 360]);
  assert.deepEqual(pair('taebaek-yuilsa'), [240, 300]);
  // 애매한 예: 울산바위는 두 답 모두 '울산바위'를 적어 비교한다
  assert.deepEqual(pair('seorak-ulsanbawi'), [180, 240]);
  assert.deepEqual([...ids].sort(), ['gyebang-unduryeong', 'seonjaryeong', 'seorak-ulsanbawi', 'taebaek-yuilsa']);
  assert.equal(multi, 4, '왕복 시간 답이 둘 이상인 코스');
  assert.equal(head.id === 'seonjaryeong' || head.id === 'gyebang-unduryeong', true);
});

test("대표 판정: 이번 주 AI 답변 중 가장 긴 추정을 쓰고, 다른 길·'~까지' 시간은 고르지 않는다", () => {
  const view = buildView(snapshot());
  const card = (id) => view.courses.find((x) => x.id === id);
  const est = (id) => card(id).estimate.minutes;
  assert.equal(est('gwanak'), 240, "관악산: '대신' AI 답변(3시간)이 아니라 연주대 AI 답변(4시간)");
  // 코스 지명 유무는 카드 판정에 쓰지 않는다: 이번 주 청계산 AI 답변('코스 다양' 2시간)을 쓴다
  assert.equal(est('cheonggye'), 120);
  assert.equal(card('cheonggye').estimate.week, '2026-12-20');
  assert.equal(est('hambaek-manhangjae'), 60, "함백산: '정상까지' 40분이 아니라 왕복 1시간");
});

test('대표 판정: 사전에 없는 지명만 적은 이번 주 AI 답변도 가장 길면 카드 판정에 쓴다', () => {
  // 지난 측정(12/6)에 코스 지명을 적은 2시간 AI 답변이 있어도 이번 주 AI 답변을 쓴다
  const older = ['ansan-older', 'serpapi/naver-ai-mode', '2026-12-06', '안산자락길은 순환 데크길로 왕복 약 2시간이면 충분합니다.', 'ansan'];
  const view = buildView(snapshot([...ANSWERS, older]));
  const ansan = view.courses.find((x) => x.id === 'ansan');
  assert.equal(ansan.older.find((x) => x.slug === 'ansan-older').named, true);
  assert.equal(ansan.estimate.minutes, 180, '안산자락길: 연북중학교 출발 3시간 AI 답변');
  assert.equal(ansan.estimateClaim.slug, 'ex6-long');
  assert.equal(ansan.estimateClaim.named, false, '코스 지명이 없어 비교에서는 빠지는 AI 답변');
  assert.equal(ansan.latest[0].slug, ansan.estimateClaim.slug, "카드 'AI가 말한 시간' 목록 맨 위의 AI 답변과 같다");
  const gwanak = view.courses.find((x) => x.id === 'gwanak');
  assert.equal(gwanak.estimate.minutes, 240);
  assert.equal(gwanak.estimateClaim.slug, 'ex1-long', "관악산: '대신' AI 답변은 빠진다");
});

test('대표 판정: 여러 산을 나열한 시간은 카드 판정에 쓰지 않는다', () => {
  const view = buildView(snapshot([
    ['multi-long', 'openai/gpt-6-luna', '2026-12-20', '관악산·청계산·도봉산은 각각 5시간 정도 걸립니다.', 'dobong-main'],
    ['single-short', 'serpapi/naver-ai-mode', '2026-12-20', '도봉산은 왕복 3시간이면 됩니다.', 'dobong-main'],
  ]));
  const dobong = view.courses.find((x) => x.id === 'dobong-main');
  assert.equal(dobong.latest.length, 2, '목록에는 두 AI 답변이 모두 있다');
  assert.equal(dobong.estimate.minutes, 180);
  assert.equal(dobong.estimateClaim.slug, 'single-short');
});

test('코스 지명 기준: 코스가 하나뿐인 산은 "계방산 코스"도 보지만 산 소개 줄은 보지 않는다', () => {
  assert.equal(claimOf('다만 계방산 코스는 왕복 4~6시간이 걸립니다.', 'gyebang-unduryeong').named, true);
  assert.equal(claimOf('| 청계산 | 618m | 약 2시간 내외 | 초중급 |', 'cheonggye').named, false);
  assert.equal(claimOf('| 청계산 | 618m | 약 2시간 내외 | 매봉 전망 |', 'cheonggye').named, true, '같은 항목 줄의 매봉');
  // 코스가 여럿인 산은 산 이름만으로는 어느 코스인지 알 수 없다
  assert.equal(claimOf('| 북한산 | 약 837m | 중 ~ 상 | 3 ~ 5시간 |', 'bukhan-baegundae').named, false);
  // 코스 지명이 사전에 없는 코스는 산 이름으로 본다
  assert.equal(claimOf('금련산은 왕복 2시간이면 충분합니다.', 'geumryeon').named, true);
  assert.equal(identified({ named: true, other: false }), true);
  assert.equal(identified({}), true, '표시가 없는 답(이전 자료)은 가리키는 답으로 본다');
});

test("'~까지' 기준: 왕복·순환·다녀오는 말이 있으면 왕복, 시각 뒤의 '까지'는 장소가 아니다", () => {
  const partial = (text, course) => claimOf(text, course).partial;
  assert.equal(partial('대관령마을휴게소에서 출발해 선자령 정상까지 다녀오는 순환 코스는 약 11km, 4 ~ 5시간 걸립니다.', 'seonjaryeong'), false);
  assert.equal(partial('### 주왕산\n상의주차장에서 대전사를 지나 용추폭포까지 가는 왕복 약 5.4km, 2시간 30분 코스입니다.', 'juwang-yongchu'), false);
  assert.equal(partial('아차산 (약 50분 코스): 아차산역 1번 출구에서 시작해 해맞이광장까지 올라가는 루트입니다.', 'acha'), true, '시간 뒤의 장소 까지');
  assert.equal(partial('태백산 유일사 코스는 4시간 걸리니 오후 2시까지 입산하세요.', 'taebaek-yuilsa'), false);
});
