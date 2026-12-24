// SSR 화면·메타·오류 화면·키 비노출. 테스트용 mock GenRank API를 띄우고 앱 서버를 별도 프로세스로 실행한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { startApp, startMock } from './helpers.mjs';

const KEY = `test-${randomBytes(12).toString('hex')}`;
const meta = (html, attr, name) => html.match(new RegExp(`<meta ${attr}="${name}" content="([^"]*)"`))?.[1];

test('정상 응답: 첫 화면·코스·검색 노출 파일', async (t) => {
  const mock = await startMock('ok');
  const app = await startApp({ GENRANK_API_BASE: mock.url, GENRANK_API_KEY: KEY });
  t.after(async () => {
    await app.stop();
    await mock.close();
  });
  const bodies = [];
  const get = async (p) => {
    const r = await app.get(p);
    bodies.push([p, r.body.toString('latin1'), r.body.toString('utf8')]);
    return r;
  };

  await t.test('첫 화면 SSR: 메타와 첫 HTML 글', async () => {
    const r = await get('/');
    assert.equal(r.status, 200);
    const html = r.body.toString('utf8');
    assert.match(html, /<title>하산 시계[^<]*<\/title>/);
    assert.ok(meta(html, 'name', 'description')?.includes('일몰'), 'description');
    assert.match(meta(html, 'property', 'og:image') || '', /^http:\/\/127\.0\.0\.1:\d+\/og\/home\.png/);
    assert.match(html, /<link rel="canonical" href="http:\/\/127\.0\.0\.1:\d+\/"/);
    assert.match(html, /늦어도 몇 시에 출발해야 하는지 알려 줍니다/);
    assert.match(html, /출처: <a href="https:\/\/www\.genrank\.com[^"]*">GenRank\.com<\/a>/);
    // 판정과 계산식이 자바스크립트 없이 HTML에 들어 있다
    assert.match(html, /해 있는 동안 불가/);
    assert.match(html, /늦어도 <b[^>]*>\d\d:\d\d<\/b> 출발|늦어도 \d\d:\d\d 출발/);
    assert.match(html, /일몰 \d\d:\d\d − 5시간\(/);
    // AI 답 인용과 GenRank 원본 링크, 측정 주
    assert.match(html, /태백산 유일사 코스는 왕복 5시간 정도 잡으세요/);
    assert.match(html, /https:\/\/www\.genrank\.com\/ko-kr\/q\/mountain-trails-beginners-ko/);
    assert.match(html, /12\/20 주 측정/);
  });

  await t.test('사실 숫자는 API 응답에서 계산한다', async () => {
    const html = bodies.find(([p]) => p === '/')[2];
    const nums = [...html.matchAll(/<span class="n"[^>]*>(\d+)<small>\/(\d+)<\/small>/g)].map((m) => `${m[1]}/${m[2]}`);
    // 사실 목록: 입산 마감 시각 1/4, 일몰 언급 1/4, 해 있는 동안 불가 코스 1/2, 답에 따라 출발 마감이 1시간 이상 갈리는 코스 1/1
    assert.deepEqual(nums, ['1/4', '1/4', '1/2', '1/1']);
    // 첫 화면 위쪽 발견: 유일사를 ChatGPT는 4시간, Claude는 5시간으로 답함 → 짧은 답대로 나서면 해 지고 1시간 뒤 하산
    assert.match(html, /<section class="topfact" aria-labelledby="find-h" data-find><span class="n">1<small>시간<\/small><\/span><span class="t"><b id="find-h">AI가 짧게 말한 시간대로 나서면 해 지고 더 걷는 시간<\/b>/);
    assert.match(html, /<a href="#c-taebaek-yuilsa">태백산 유일사 → 천제단<\/a> · 짧게 말한 AI 답변 <a href="https:\/\/www\.genrank\.com\/ko-kr\/q\/mountains-hiking-ko">ChatGPT 12\/20 답변\(4시간\)<\/a> · 길게 말한 AI 답변 <a href="https:\/\/www\.genrank\.com\/ko-kr\/q\/mountain-trails-beginners-ko">Claude 12\/20 답변\(5시간\)<\/a>/);
    assert.match(html, /AI가 왕복 시간을 두 번 이상 말한 코스 1곳 중 1곳은 어느 AI 답변을 믿느냐에 따라 출발 마감이 1시간 이상 달라집니다 · <a class="go" href="\/findings">/);
    // 다시 올 이유: 답이 바뀐 코스와 다음 측정일
    assert.match(html, /<p class="changes"><b>12월 20일 측정에서 AI가 말한 시간이 지난주와 달라진 코스 없음<\/b> · 다음 측정 12월 27일\(일\)<\/p>/);
    // 코스 카드: 답에 따라 갈리는 출발 마감
    const card = html.slice(html.indexOf('id="c-taebaek-yuilsa"'));
    assert.match(card, /<p class="gapline" data-g><b>AI 답변에 따라 출발 마감 \d\d:\d\d~\d\d:\d\d<\/b> · ChatGPT 12\/20 답변\(4시간\)대로 \d\d:\d\d에 나서면 Claude 12\/20 답변\(5시간\) 기준 해 지고 <b class="late">1시간<\/b> 뒤 하산<\/p>/);
    assert.match(html, /<h1 class="lede"><span class="who">겨울 주말 아침, 집을 나서기 전에 여는 시계\.<\/span> AI가 말한 산행 시간과 오늘 일몰을 맞춰, 늦어도 몇 시에 출발해야 하는지 알려 줍니다\.<\/h1>/);
  });

  await t.test('코스·산·질문·카테고리 주소', async () => {
    const course = await get('/course/taebaek-yuilsa?date=2026-12-26');
    assert.equal(course.status, 200);
    const html = course.body.toString('utf8');
    assert.match(html, /<title>[^<]*태백산[^<]*유일사[^<]*<\/title>/);
    assert.match(meta(html, 'property', 'og:image') || '', /\/og\/course\/taebaek-yuilsa\.png/);
    assert.match(html, /12월 26일/);
    for (const p of ['/mountain/' + encodeURIComponent('태백산'), '/question/mountains-hiking-ko', '/category/places-travel-mountains', '/findings']) {
      assert.equal((await get(p)).status, 200, p);
    }
    assert.equal((await get('/course/nope')).status, 404);
    assert.equal((await get('/nope')).status, 404);
  });

  await t.test('sitemap.xml·robots.txt·OG 이미지·캘린더', async () => {
    const sm = await get('/sitemap.xml');
    assert.equal(sm.status, 200);
    assert.match(sm.body.toString(), /<loc>http:\/\/127\.0\.0\.1:\d+\/course\/taebaek-yuilsa<\/loc>/);
    assert.match(sm.body.toString(), /\/question\/mountains-hiking-ko<\/loc>/);
    const robots = (await get('/robots.txt')).body.toString();
    assert.match(robots, /Allow: \//);
    assert.match(robots, /Sitemap: http:\/\/127\.0\.0\.1:\d+\/sitemap\.xml/);
    const og = await get('/og/course/seorak-gongryong.png');
    assert.equal(og.headers.get('content-type'), 'image/png');
    assert.deepEqual([...og.body.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
    const ics = await get('/calendar/taebaek-yuilsa.ics?date=2026-12-26');
    assert.match(ics.headers.get('content-type'), /text\/calendar/);
    assert.match(ics.body.toString(), /BEGIN:VEVENT/);
    for (const p of ['/static/app.js', '/static/plan.mjs', '/static/sun.mjs', '/static/findings.mjs']) assert.equal((await get(p)).status, 200, p);
    assert.match(sm.body.toString(), /<loc>http:\/\/127\.0\.0\.1:\d+\/findings<\/loc>/);
    for (const p of ['/og/findings.png?date=2026-12-26', '/og/question/mountains-hiking-ko.png']) {
      const img = await get(p);
      assert.equal(img.headers.get('content-type'), 'image/png', p);
      assert.deepEqual([...img.body.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47], p);
    }
  });

  await t.test('키는 서버에서만 쓰고 응답에는 싣지 않는다', () => {
    assert.ok(mock.auth.has(`Bearer ${KEY}`), 'GenRank API 호출에 키를 썼다');
    for (const [p, latin, utf] of bodies) assert.ok(!latin.includes(KEY) && !utf.includes(KEY), `${p} 응답에 키가 있습니다`);
    assert.ok(!app.log().includes(KEY), '서버 로그에 키가 있습니다');
  });

  await t.test('받은 응답은 저장해 다시 부르지 않는다', async () => {
    const before = mock.hits.length;
    await get('/');
    await get('/course/taebaek-yuilsa');
    assert.equal(mock.hits.length, before);
  });
});

async function failing(mode, env = {}) {
  const mock = await startMock(mode);
  const app = await startApp({ GENRANK_API_BASE: mock.url, GENRANK_API_KEY: KEY, ...env });
  try {
    const r = await app.get('/');
    return { status: r.status, headers: r.headers, html: r.body.toString('utf8'), log: app.log() };
  } finally {
    await app.stop();
    await mock.close();
  }
}

test('느린 응답: 504와 다시 시도 안내', async () => {
  const r = await failing('slow', { GENRANK_TIMEOUT_MS: '300' });
  assert.equal(r.status, 504);
  assert.match(r.html, /GenRank\.com AI 답변을 아직 받지 못했습니다/);
  assert.match(r.html, /0\.3초 안에 응답하지 않았습니다/);
  assert.ok(!r.html.includes(KEY));
});

test('한도 초과: 429와 retry-after', async () => {
  const r = await failing('rate');
  assert.equal(r.status, 429);
  assert.equal(r.headers.get('retry-after'), '42');
  assert.match(r.html, /GenRank API 호출 한도에 걸렸습니다/);
  assert.match(r.html, /RATE_LIMITED/);
});

test('API 오류: 502', async () => {
  const r = await failing('error');
  assert.equal(r.status, 502);
  assert.match(r.html, /HTTP 500 INTERNAL/);
  assert.ok(!r.html.includes(KEY));
});

test('빈 결과: 완료된 측정 주가 없을 때 안내', async () => {
  const r = await failing('empty');
  assert.equal(r.status, 404);
  assert.match(r.html, /GenRank\.com에서 등산 AI 답변을 찾지 못했습니다/);
});

test('키가 없으면 503과 설정 안내', async () => {
  const r = await failing('ok', { GENRANK_API_KEY: '' });
  assert.equal(r.status, 503);
  assert.match(r.html, /GENRANK_API_KEY/);
});

test('API가 멈추면 저장해 둔 측정으로 보여 주고 그 사실을 알린다', async (t) => {
  const mock = await startMock('ok');
  const app = await startApp({ GENRANK_API_BASE: mock.url, GENRANK_API_KEY: KEY, RUNS_CHECK_MS: '0', SUNDAY_RUNS_CHECK_MS: '0' });
  t.after(async () => {
    await app.stop();
    await mock.close();
  });
  assert.equal((await app.get('/')).status, 200);
  mock.mode = 'error';
  const r = await app.get('/');
  assert.equal(r.status, 200);
  assert.match(r.body.toString('utf8'), /<p class="stale">[^<]*HTTP 500[^<]*저장해 둔 12월 20일 측정으로 보여 줍니다/);
});

test('개별 페이지마다 다른 title·description·og:image·canonical(PUBLIC_BASE_URL 기준)', async (t) => {
  const BASE = 'https://hasan.example';
  const mock = await startMock('ok');
  const app = await startApp({ GENRANK_API_BASE: mock.url, GENRANK_API_KEY: KEY, PUBLIC_BASE_URL: `${BASE}/` });
  t.after(async () => {
    await app.stop();
    await mock.close();
  });
  const pages = ['/', '/course/taebaek-yuilsa', '/course/seorak-gongryong', `/mountain/${encodeURIComponent('태백산')}`, '/question/mountains-hiking-ko', '/question/mountain-trails-beginners-ko', '/category/places-travel-mountains', '/findings'];
  const seen = { title: new Set(), description: new Set(), canonical: new Set(), image: new Set() };
  for (const p of pages) {
    const r = await app.get(p);
    assert.equal(r.status, 200, p);
    const html = r.body.toString('utf8');
    const title = html.match(/<title>([^<]+)<\/title>/)?.[1];
    const description = meta(html, 'name', 'description');
    const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
    const image = meta(html, 'property', 'og:image');
    assert.ok(title && description, `${p} 제목·설명`);
    assert.equal(canonical, `${BASE}${p}`, `${p} canonical`);
    assert.equal(meta(html, 'property', 'og:url'), canonical, `${p} og:url`);
    assert.match(image || '', /^https:\/\/hasan\.example\/og\/(home|findings|course\/[a-z-]+|question\/[a-z0-9-]+)\.png$/, `${p} og:image`);
    assert.equal(meta(html, 'property', 'og:title'), title);
    seen.title.add(title);
    seen.description.add(description);
    seen.canonical.add(canonical);
    seen.image.add(image);
  }
  for (const [k, set] of Object.entries(seen)) assert.equal(set.size, k === 'image' ? pages.length - 2 : pages.length, `${k}가 페이지마다 다르다`);
  const course = (await app.get('/course/seorak-gongryong')).body.toString('utf8');
  assert.match(meta(course, 'property', 'og:image'), /\/og\/course\/seorak-gongryong\.png$/);
  assert.match((await app.get('/sitemap.xml')).body.toString(), /<loc>https:\/\/hasan\.example\/course\/taebaek-yuilsa<\/loc>/);
  assert.match((await app.get('/robots.txt')).body.toString(), /Sitemap: https:\/\/hasan\.example\/sitemap\.xml/);
});

test('카드 모양은 판정에 따라 다르다: 불가·빠듯함은 펼친 카드, 여유는 접힌 한 줄', async (t) => {
  const mock = await startMock('ok');
  const app = await startApp({ GENRANK_API_BASE: mock.url, GENRANK_API_KEY: KEY });
  t.after(async () => {
    await app.stop();
    await mock.close();
  });
  const html = (await app.get('/?date=2026-12-26')).body.toString('utf8');
  const cards = [...html.matchAll(/<article class="course k-(no|tight|ok)" id="c-([a-z-]+)"[^>]*><details( open)?>/g)].map((m) => `${m[2]}:${m[1]}${m[3] ? ':open' : ''}`);
  assert.deepEqual(cards, ['seorak-gongryong:no:open', 'taebaek-yuilsa:ok']);
  // 데스크톱 왼쪽 칸의 여유 있는 코스 목록이 첫 HTML에 글로 들어 있다
  assert.match(html, /<section class="oklist"[^>]*><div data-oklist><h2 id="ok-h">12월 26일\(토\) 여유 있는 코스 1곳<\/h2><ol><li><a href="#c-taebaek-yuilsa" data-open-card>태백산 유일사 → 천제단<\/a><span>늦어도 <b>\d\d:\d\d<\/b> 출발<\/span><\/li><\/ol>/);
  // 접힌 줄에도 판정·인용·GenRank 링크가 첫 HTML에 있다
  const ok = html.slice(html.indexOf('id="c-taebaek-yuilsa"'));
  assert.match(ok, /늦어도 <b>\d\d:\d\d<\/b> 출발/);
  assert.match(ok, /https:\/\/www\.genrank\.com\/ko-kr\/q\/mountain-trails-beginners-ko/);
});

test('발견 페이지: 답마다 갈린 코스 표, 근거 인용, GenRank 링크, 측정 주', async (t) => {
  const mock = await startMock('ok');
  const app = await startApp({ GENRANK_API_BASE: mock.url, GENRANK_API_KEY: KEY });
  t.after(async () => {
    await app.stop();
    await mock.close();
  });
  const r = await app.get('/findings?date=2026-12-26');
  assert.equal(r.status, 200);
  const html = r.body.toString('utf8');
  assert.match(html, /<title>AI 답변에 따라 출발 마감이 1시간 이상 달라지는 코스 1곳 · 태백산 유일사 → 천제단 1시간 · 하산 시계<\/title>/);
  assert.match(meta(html, 'name', 'description'), /AI가 왕복 시간을 두 번 이상 말한 코스 1곳 중 1곳은 어느 AI 답변을 믿느냐에 따라 12월 26일\(토\) 출발 마감이 1시간 이상 달라집니다/);
  assert.match(meta(html, 'property', 'og:image'), /\/og\/findings\.png\?date=2026-12-26$/);
  assert.match(html, /<h1>같은 코스, AI 답변에 따라 갈리는 출발 마감<\/h1>/);
  // 근거: 두 답의 원문 인용, GenRank.com 질문 페이지, 측정 주
  assert.match(html, /태백산 유일사 코스는 왕복 약 4시간 걸립니다/);
  assert.match(html, /태백산 유일사 코스는 왕복 5시간 정도 잡으세요/);
  assert.match(html, /<table class="find">.*태백산 유일사 → 천제단.*ChatGPT 12\/20 답변\(4시간\).*Claude 12\/20 답변\(5시간\).*해 지고 1시간 뒤 하산/s);
  assert.match(html, /12\/20 주 측정/);
  assert.match(html, /id="changes">12월 20일 측정에서 AI가 말한 시간이 지난주와 달라진 코스 0곳 · 다음 측정 12월 27일\(일\)/);
  // 스크립트가 없는 페이지라 거리 정렬 버튼을 싣지 않는다
  assert.ok(!html.includes('data-locate'), '발견 페이지에 가까운 순 버튼이 없다');
  // 코스 카드가 없는 페이지라 사실 목록의 코스 링크는 코스 페이지로 보내고, 자기 자신 링크는 싣지 않는다
  assert.ok(!html.includes('href="#c-'), '발견 페이지에 카드 앵커 링크가 없다');
  assert.ok(!html.includes('전체 표 →'), '발견 페이지에 자기 자신 링크가 없다');
  // 스크립트 없이 달력으로 고른 날짜(선택된 칩 없음)에서 걸음만 바꿔 보내도 그 날짜를 유지한다
  const kept = (await app.get('/findings?from=2026-12-27&date-pick=2026-12-27&pace=slower')).body.toString('utf8');
  assert.match(kept, /출발 마감은 12월 27일\(일\)\(/);
  // 걸음을 바꿔도 위쪽 숫자와 사실 목록 숫자가 같다
  const slow = (await app.get('/?date=2026-12-26&pace=slower')).body.toString('utf8');
  const top = slow.match(/AI가 왕복 시간을 두 번 이상 말한 코스 (\d+)곳 중 (\d+)곳/);
  const fact = slow.match(/data-fact-split>(\d+)<small>\/(\d+)<\/small>/);
  assert.deepEqual([fact[2], fact[1]], [top[1], top[2]]);
});
