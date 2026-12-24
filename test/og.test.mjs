// 공유 미리보기: og:image 그림 안의 날짜·출발 마감이 og:title, 본문, 공유 문장과 같은지, 그림·og:url 주소에 날짜·걸음이 붙는지 확인한다.
// AI 서비스 이름 바로 뒤에 조사가 붙은 문장이 없는지도 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { MODEL_NAMES } from '../lib/build.mjs';
import { FONT, OG_TEXT, TEXT_MAX_W, fitText, renderOgPng, renderOgText, textWidth } from '../lib/og.mjs';
import { dateKo, planCourse, shareText } from '../lib/plan.mjs';
import { startApp, startMock } from './helpers.mjs';

const BASE = 'https://hasan.example';
const meta = (html, attr, name) => html.match(new RegExp(`<meta ${attr}="${name}" content="([^"]*)"`))?.[1]?.replace(/&amp;/g, '&');
const canonicalOf = (html) => html.match(/<link rel="canonical" href="([^"]+)"/)?.[1]?.replace(/&amp;/g, '&');
const titleOf = (html) => html.match(/<title>([^<]+)<\/title>/)?.[1];
const dataOf = (html) => JSON.parse(html.match(/<script type="application\/json" id="hc-data">([\s\S]*?)<\/script>/)[1]);

// lib/og.mjs가 만든 PNG(필터 0, RGB 8비트)를 픽셀로 푼다
function decodePng(buf) {
  let off = 8;
  let width = 0;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') width = data.readUInt32BE(0);
    if (type === 'IDAT') idat.push(data);
    off += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * 3 + 1;
  return (x, y) => {
    assert.equal(raw[y * stride], 0, '필터 0 줄');
    const i = y * stride + 1 + x * 3;
    return [raw[i], raw[i + 1], raw[i + 2]];
  };
}

// 5×7 픽셀 글꼴로 그린 글자를 읽는다. 바탕색이 아닌 칸을 켜진 칸으로 본다.
const GLYPH = new Map(Object.entries(FONT).map(([ch, bits]) => [bits, ch]));
function readText(px, { x, y, s }, n) {
  const paper = px(0, 629).join();
  let out = '';
  for (let k = 0; k < n; k++) {
    let bits = '';
    for (let i = 0; i < 35; i++) bits += px(x + k * 6 * s + (i % 5) * s + Math.floor(s / 2), y + Math.floor(i / 5) * s + Math.floor(s / 2)).join() === paper ? '0' : '1';
    out += GLYPH.get(bits) ?? '?';
  }
  return out;
}

async function setup(t) {
  const mock = await startMock('ok');
  const app = await startApp({ GENRANK_API_BASE: mock.url, GENRANK_API_KEY: 'og-test', PUBLIC_BASE_URL: BASE });
  t.after(async () => {
    await app.stop();
    await mock.close();
  });
  return app;
}

test('og:image 그림의 날짜·출발 마감이 og:title·본문·공유 문장과 같다', async (t) => {
  const app = await setup(t);
  // NOW_ISO 2026-12-24T01:00Z = 한국 시간 10시라 기본 날짜는 2026-12-24
  const cases = [
    { q: '', date: '2026-12-24', pace: 'ai', share: '' },
    // 명시된 날짜가 오늘(기본 날짜)과 같아도 붙인다(이슈 #10)
    { q: '?date=2026-12-24', date: '2026-12-24', pace: 'ai', share: '?date=2026-12-24' },
    { q: '?date=2026-12-24&pace=ai', date: '2026-12-24', pace: 'ai', share: '?date=2026-12-24' },
    { q: '?date=2026-12-26&pace=slow', date: '2026-12-26', pace: 'slow', share: '?date=2026-12-26&pace=slow' },
    { q: '?date=2026-12-27&pace=slower', date: '2026-12-27', pace: 'slower', share: '?date=2026-12-27&pace=slower' },
    { q: '?pace=slow', date: '2026-12-24', pace: 'slow', share: '?pace=slow' },
    { q: '?date=2027-01-03', date: '2027-01-03', pace: 'ai', share: '?date=2027-01-03' },
    { q: '?date=2026-02-30&pace=fast', date: '2026-12-24', pace: 'ai', share: '' },
  ];
  for (const c of cases) {
    const path = `/course/taebaek-yuilsa${c.q}`;
    const html = (await app.get(path)).body.toString('utf8');
    const data = dataOf(html);
    assert.deepEqual([data.date, data.pace], [c.date, c.pace], path);
    const canonical = canonicalOf(html);
    assert.equal(canonical, `${BASE}/course/taebaek-yuilsa`, `${path} canonical은 파라미터 없이`);
    assert.equal(meta(html, 'property', 'og:url'), `${canonical}${c.share}`, `${path} og:url`);
    const image = meta(html, 'property', 'og:image');
    assert.equal(image, `${BASE}/og/course/taebaek-yuilsa.png${c.share}`, `${path} og:image`);

    const px = decodePng((await app.get(image.slice(BASE.length))).body);
    assert.equal(readText(px, OG_TEXT.date, 10), c.date, `${path} 그림 날짜`);
    const clock = readText(px, OG_TEXT.deadline, 5);
    assert.match(clock, /^\d\d:\d\d$/, `${path} 그림 출발 마감`);
    const verdict = `늦어도 ${clock} 출발`;

    assert.equal(meta(html, 'property', 'og:title'), titleOf(html));
    assert.ok(titleOf(html).includes(`${dateKo(c.date)} ${verdict}`), `${path} og:title: ${titleOf(html)}`);
    assert.ok(meta(html, 'property', 'og:description').includes(`${dateKo(c.date)} 일출`) && meta(html, 'property', 'og:description').includes(verdict), `${path} og:description`);
    assert.match(html, new RegExp(`<p class="verdict ok" data-v>늦어도 <b>${clock}</b> 출발</p>`), `${path} 카드 판정`);
    assert.match(html, new RegExp(`<tr><td>${dateKo(c.date).replace(/[()]/g, '\\$&')}</td><td>\\d\\d:\\d\\d</td><td>\\d\\d:\\d\\d</td><td>${clock}</td></tr>`), `${path} 7일 마감표 첫 줄`);
    // 아래 줄: 해 있는 시간(카드의 일출·일몰과 같음)과 출처가 겹치지 않고 각각 읽힌다
    const sun = html.match(/일출 <b>(\d\d:\d\d)<\/b> · 일몰 <b>(\d\d:\d\d)<\/b>/);
    const daylight = `DAYLIGHT ${sun[1]}-${sun[2]}`;
    assert.equal(readText(px, OG_TEXT.daylight, daylight.length), daylight, `${path} 그림 해 있는 시간`);
    const s = OG_TEXT.daylight.s;
    const srcX = 1200 - 70 - (19 * 6 * s - s);
    assert.equal(readText(px, { ...OG_TEXT.daylight, x: srcX }, 19), 'SOURCE: GENRANK.COM', `${path} 그림 출처`);
    assert.ok(OG_TEXT.daylight.x + daylight.length * 6 * s + 6 * s <= srcX, `${path} 해 있는 시간과 출처 사이 간격`);
    // 공유 버튼 문장: 브라우저(public/app.js)가 hc-data와 같은 계산으로 만든다
    const course = data.courses[0];
    const text = shareText(course.name, data.date, planCourse(course, course.estimate, data.date, data.pace));
    assert.ok(text.startsWith(`${course.name} ${dateKo(c.date)} ${verdict} (일몰 `), `${path} 공유 문장: ${text}`);
  }
});

test('해 있는 동안 불가 코스는 그림과 제목 모두 불가로 나온다', async (t) => {
  const app = await setup(t);
  const html = (await app.get('/course/seorak-gongryong?date=2026-12-26&pace=slow')).body.toString('utf8');
  const image = meta(html, 'property', 'og:image');
  assert.equal(image, `${BASE}/og/course/seorak-gongryong.png?date=2026-12-26&pace=slow`);
  const px = decodePng((await app.get(image.slice(BASE.length))).body);
  assert.equal(readText(px, OG_TEXT.date, 10), '2026-12-26');
  assert.equal(readText(px, OG_TEXT.notInDaylight, 15), 'NOT IN DAYLIGHT');
  assert.ok(titleOf(html).includes('12월 26일(토) 해 있는 동안 불가'));
  assert.match(html, /<p class="verdict no" data-v>해 있는 동안 불가<\/p>/);
});

test('산·첫 화면·카테고리 페이지도 og:image·og:url에 날짜·걸음을 붙이고 canonical은 그대로 둔다', async (t) => {
  const app = await setup(t);
  const pages = [
    [`/mountain/${encodeURIComponent('태백산')}`, '/og/course/taebaek-yuilsa.png'],
    ['/', '/og/home.png'],
    ['/category/places-travel-mountains', '/og/home.png'],
  ];
  for (const [p, img] of pages) {
    for (const [q, share] of [['', ''], ['?date=2026-12-26&pace=slow', '?date=2026-12-26&pace=slow'], ['?date=2026-12-24', '?date=2026-12-24'], ['?date=nope&pace=x', '']]) {
      const html = (await app.get(`${p}${q}`)).body.toString('utf8');
      assert.equal(canonicalOf(html), `${BASE}${p}`, `${p}${q} canonical`);
      assert.equal(meta(html, 'property', 'og:url'), `${BASE}${p}${share}`, `${p}${q} og:url`);
      assert.equal(meta(html, 'property', 'og:image'), `${BASE}${img}${share}`, `${p}${q} og:image`);
    }
  }
  const mountain = (await app.get(`/mountain/${encodeURIComponent('태백산')}?date=2026-12-26&pace=slow`)).body.toString('utf8');
  const px = decodePng((await app.get(meta(mountain, 'property', 'og:image').slice(BASE.length))).body);
  const clock = readText(px, OG_TEXT.deadline, 5);
  assert.ok(meta(mountain, 'property', 'og:description').includes(`유일사 → 천제단 늦어도 ${clock} 출발`), '산 페이지 설명과 그림 시각');
});

// 좌우 여백(70px) 밖에 글자 칸이 있는지: 맨 위 막대(14px) 아래에서 바탕색이 아닌 칸을 센다
function marginInk(px) {
  const paper = px(0, 629).join();
  let ink = 0;
  for (let y = 15; y < 630; y++) for (const x of [...Array(69).keys()].map((i) => 1131 + i)) if (px(x, y).join() !== paper) ink += 1;
  return ink;
}

test('og 그림 6종(첫 화면·발견·질문·코스·산·카테고리)의 글자 줄이 캔버스 폭 안에 들어간다', async (t) => {
  const app = await setup(t);
  const pages = ['/', '/findings?date=2026-12-26', '/question/mountains-hiking-ko', '/course/taebaek-yuilsa?date=2026-12-26&pace=slow', `/mountain/${encodeURIComponent('태백산')}`, '/category/places-travel-mountains'];
  for (const p of pages) {
    const html = (await app.get(p)).body.toString('utf8');
    const image = meta(html, 'property', 'og:image');
    const r = await app.get(image.slice(BASE.length));
    assert.equal(r.headers.get('content-type'), 'image/png', image);
    assert.equal(marginInk(decodePng(r.body)), 0, `${p} → ${image}: 오른쪽 여백에 글자가 넘쳤다`);
  }
  // 첫 화면 그림의 'N TRAILS FROM AI ANSWERS  WEEK 2026-12-20' 줄은 배율을 줄여 다 읽힌다
  const home = decodePng((await app.get('/og/home.png')).body);
  const line = '2 TRAILS FROM AI ANSWERS  WEEK 2026-12-20';
  assert.equal(readText(home, { x: 70, y: 250, s: fitText(line, 5).s }, line.length), line);
});

test('fitText: 긴 줄은 배율을 줄이고, 최소 배율로도 넘치면 자른다. 그린 그림에도 넘친 글자가 없다', () => {
  const home = fitText('16 TRAILS FROM AI ANSWERS  WEEK 2026-12-20', 5);
  assert.equal(home.s, 4);
  assert.ok(textWidth(home.text, home.s) <= TEXT_MAX_W);
  const long = fitText('X'.repeat(80), 6);
  assert.equal(long.s, 3);
  assert.ok(textWidth(long.text, long.s) <= TEXT_MAX_W && long.text.length < 80);
  const wide = 'SEORAKSAN OSAEK DAECHEONGBONG LONG NAME';
  assert.equal(marginInk(decodePng(renderOgPng({ name: wide, date: '2026-12-26', facts: `${'9'.repeat(3)} TRAILS FROM AI ANSWERS  WEEK 2026-12-20 EXTRA` }))), 0);
  assert.equal(marginInk(decodePng(renderOgText({ title: wide, big: '+12:34 AFTER DARK AND MORE', lines: ['12 OF 34 TRAILS: START TIME SPLITS 1H+ AND MORE TEXT', wide, 'WEEKS 2026-11-29 TO 2026-12-20'] }))), 0);
});

test('AI 서비스 이름 바로 뒤에 조사가 붙지 않는다', async (t) => {
  const app = await setup(t);
  // 화면에 쓰는 영문 AI 서비스 이름 전부(mock API 응답에는 Claude, ChatGPT가 나온다)
  const names = MODEL_NAMES.map(([, n]) => n).filter((n) => /[A-Za-z]$/.test(n));
  const attached = new RegExp(`(${names.join('|')})[가-힣]`);
  const paths = ['/', '/?pace=slower', '/category/places-travel-mountains', `/mountain/${encodeURIComponent('태백산')}`, `/mountain/${encodeURIComponent('설악산')}`, '/question/mountains-hiking-ko', '/question/mountain-trails-beginners-ko'];
  for (const id of ['taebaek-yuilsa', 'seorak-gongryong']) {
    for (const q of ['', '?date=2026-12-26&pace=slow']) paths.push(`/course/${id}${q}`, `/calendar/${id}.ics${q}`);
  }
  let seen = 0;
  for (const p of paths) {
    // .ics는 75바이트마다 접힌 줄을 펴서 본다
    const text = (await app.get(p)).body.toString('utf8').replace(/\r\n /g, '');
    if (names.some((n) => text.includes(n))) seen += 1;
    assert.doesNotMatch(text, attached, p);
  }
  assert.ok(seen >= 6, '모델 이름이 나오는 출력을 검사했다');
  // 화면·공유·알림 문구를 만드는 코드: 모델 이름 값 바로 뒤에 한글이 오는 템플릿이 없다
  for (const f of ['lib/render.mjs', 'lib/plan.mjs', 'lib/ics.mjs', 'lib/build.mjs', 'public/app.js', 'server.mjs']) {
    assert.doesNotMatch(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), /\$\{[^}]*\.(model|modelName)\}[가-힣]/, f);
  }
  assert.doesNotMatch(readFileSync(new URL('../README.md', import.meta.url), 'utf8'), /(Claude|GPT|Gemini|Grok|Perplexity|Copilot|Llama|Mistral|DeepSeek|Qwen)[\w .-]*?[A-Za-z0-9.][가-힣]/, 'README');
});
