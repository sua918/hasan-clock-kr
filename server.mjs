// 하산 시계 서버. 외부 의존성 없이 Node 내장 http만 쓴다.
// 로컬: node server.mjs / Vercel: api/index.mjs 가 requestListener를 그대로 쓴다.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { GenRankError, getSnapshot } from './lib/genrank.mjs';
import { buildView, catalog, planAll } from './lib/build.mjs';
import { addDays, defaultDate, formulaText, isDate, kstNow, PACES, planCourse } from './lib/plan.mjs';
import { CATEGORY_PATH, coursePath, FINDINGS_PATH, mountainPath, questionPath, renderCategory, renderCourse, renderFindings, renderHome, renderMessage, renderMountain, renderQuestion } from './lib/render.mjs';
import { countEn, findingsOgText, questionOgText, renderOgPng, renderOgText } from './lib/og.mjs';
import { findingsSummary } from './lib/findings.mjs';
import { deadlineIcs } from './lib/ics.mjs';

const STATIC = {
  '/static/app.js': ['public/app.js', 'text/javascript; charset=utf-8'],
  '/static/plan.mjs': ['lib/plan.mjs', 'text/javascript; charset=utf-8'],
  '/static/sun.mjs': ['lib/sun.mjs', 'text/javascript; charset=utf-8'],
  '/static/findings.mjs': ['lib/findings.mjs', 'text/javascript; charset=utf-8'],
  '/favicon.svg': ['public/favicon.svg', 'image/svg+xml'],
};

function send(res, status, body, type = 'text/html; charset=utf-8', extra = {}) {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', ...extra });
  res.end(body);
}

// 공개 주소. PUBLIC_BASE_URL이 없으면 요청의 Host(프록시 헤더 포함)로 만든다.
function baseUrl(req) {
  if (process.env.PUBLIC_BASE_URL) return process.env.PUBLIC_BASE_URL.replace(/\/+$/, '');
  const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost').split(',')[0].trim();
  return `${proto}://${host}`;
}

// 테스트에서 시계를 고정할 수 있게 한다(NOW_ISO). 운영에서는 쓰지 않는다.
const nowMs = () => (process.env.NOW_ISO ? Date.parse(process.env.NOW_ISO) : Date.now());

function readParams(url) {
  const now = nowMs();
  const today = kstNow(now).date;
  // 자바스크립트 없이 폼을 보낼 때: 달력 칸(date-pick)을 바꿨거나(화면에 그렸던 from과 다르면) 선택된 날짜 칩이 없으면 그 값을, 아니면 날짜 칩(date)을 쓴다.
  const pick = url.searchParams.get('date-pick');
  let date = url.searchParams.get('date');
  if (pick && (pick !== url.searchParams.get('from') || !date)) date = pick;
  const valid = isDate(date) && date >= addDays(today, -1) && date <= addDays(today, 366);
  const pace = PACES[url.searchParams.get('pace')] ? url.searchParams.get('pace') : 'ai';
  // dateFixed: 주소에 유효한 날짜가 명시됨. 공유 미리보기(og:image, og:url)에 그 날짜를 그대로 붙인다.
  return { date: valid ? date : defaultDate(now), pace, now, badDate: Boolean(date) && !valid, dateFixed: valid };
}

const STATUS = { config: 503, not_found: 404, empty: 404, rate: 429, upstream: 502, timeout: 504, shape: 502 };
const KIND = { timeout: 'slow', rate: 'rate', config: 'config', empty: 'empty', not_found: 'empty' };

function failPage(res, err, base, retry) {
  if (!(err instanceof GenRankError)) throw err;
  const kind = KIND[err.code] || 'error';
  const heading = {
    slow: 'GenRank.com AI 답변을 아직 받지 못했습니다',
    rate: 'GenRank API 호출 한도에 걸렸습니다',
    config: '서버에 GenRank API 키가 없습니다',
    empty: 'GenRank.com에서 등산 AI 답변을 찾지 못했습니다',
    error: 'GenRank.com AI 답변을 불러오지 못했습니다',
  }[kind];
  const extra = err.code === 'rate' ? { 'retry-after': String(err.retryAfter || 60) } : {};
  return send(res, STATUS[err.code] || 502, renderMessage({ kind, title: heading, heading, message: err.message, retry, retryAfter: err.code === 'rate' ? err.retryAfter || 60 : null, base }), undefined, extra);
}

async function loadView() {
  const snap = await getSnapshot();
  const view = buildView(snap);
  if (!view.answers.length) throw new GenRankError('empty', `GenRank.com의 ‘산 및 등산로’ 질문 ${snap.questions.length}개에 저장된 AI 답변이 없습니다.`);
  return view;
}

function sitemapXml(base, view) {
  const paths = ['/', FINDINGS_PATH, CATEGORY_PATH, ...view.questions.map((q) => questionPath(q.slug)), ...[...new Set(view.courses.map((c) => c.mountain))].map(mountainPath), ...view.courses.map((c) => coursePath(c.id))];
  const urls = paths.map((p) => `<url><loc>${base}${p.replace(/&/g, '&amp;')}</loc><lastmod>${view.latestWeek}</lastmod></url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

function decodeSeg(seg) {
  try {
    const v = decodeURIComponent(seg);
    return /^[\p{L}\p{N}\-_. ]{1,60}$/u.test(v) ? v : null;
  } catch {
    return null;
  }
}

async function handle(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method Not Allowed', 'text/plain; charset=utf-8', { allow: 'GET, HEAD' });
  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname;
  const base = baseUrl(req);
  let m;

  if (STATIC[path]) {
    const [file, type] = STATIC[path];
    // 화면 HTML과 스크립트가 함께 바뀌므로 브라우저가 매번 새 파일인지 확인하게 한다
    return send(res, 200, await readFile(new URL(file, import.meta.url)), type, { 'cache-control': 'no-cache' });
  }
  if (path === '/robots.txt') return send(res, 200, `User-agent: *\nAllow: /\nSitemap: ${base}/sitemap.xml\n`, 'text/plain; charset=utf-8', { 'cache-control': 'public, max-age=3600' });
  if (path === '/favicon.ico') return send(res, 301, '', 'text/plain', { location: '/favicon.svg' });

  const params = readParams(url);
  const { date, pace, now, dateFixed } = params;
  const retry = `${path}${url.search}`;

  if (path === '/sitemap.xml') {
    try {
      return send(res, 200, sitemapXml(base, await loadView()), 'application/xml; charset=utf-8', { 'cache-control': 'public, max-age=3600' });
    } catch (err) {
      if (!(err instanceof GenRankError)) throw err;
      return send(res, 200, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n<url><loc>${base}/</loc></url>\n</urlset>\n`, 'application/xml; charset=utf-8');
    }
  }

  // og:image. 페이지와 같은 저장 응답을 쓰므로 페이지를 연 뒤에는 API를 다시 부르지 않는다.
  if (path.startsWith('/og/')) {
    let png;
    try {
      const view = await loadView();
      if ((m = path.match(/^\/og\/course\/([^/]+)\.png$/))) {
        const row = view.courses.find((c) => c.id === decodeSeg(m[1]));
        if (row) png = renderOgPng({ plan: planCourse(row.course, row.estimate, date, pace), name: row.course.en, date });
      }
      if (!png && path === '/og/findings.png') {
        const head = findingsSummary(view.courses, view.weeks, date, pace).head;
        if (head) png = renderOgText(findingsOgText(head, view.weeks, view.latestWeek, date));
      }
      if (!png && (m = path.match(/^\/og\/question\/([^/]+)\.png$/))) {
        const q = view.questions.find((x) => x.slug === decodeSeg(m[1]));
        if (q) {
          const latest = view.latest.filter((a) => a.slug === q.slug);
          const trails = new Set(latest.flatMap((a) => a.claims.map((c) => c.course))).size;
          png = renderOgText(questionOgText(q.slug, trails, latest.length, view.latestWeek));
        }
      }
      if (!png) {
        const planned = planAll(view, date, pace);
        png = renderOgPng({ name: 'HASAN CLOCK', date, facts: `${countEn(planned.current.length, 'TRAIL')} FROM AI ANSWERS  WEEK ${view.latestWeek}` });
      }
    } catch (err) {
      if (!(err instanceof GenRankError)) throw err;
      png = renderOgPng({ name: 'HASAN CLOCK' });
    }
    return send(res, 200, png, 'image/png', { 'cache-control': 'public, max-age=600' });
  }

  if (path === '/') {
    try {
      const view = await loadView();
      return send(res, 200, renderHome(view, planAll(view, date, pace), { date, pace, base, now, dateFixed }));
    } catch (err) {
      return failPage(res, err, base, retry);
    }
  }

  if ((m = path.match(/^\/course\/([^/]+)\/?$/))) {
    const id = decodeSeg(m[1]);
    try {
      const view = await loadView();
      const planned = planAll(view, date, pace);
      const row = planned.rows.find((r) => r.id === id);
      if (!row) {
        const known = catalog.courses.find((c) => c.id === id);
        return send(res, 404, renderMessage({ kind: 'empty', title: '코스를 찾지 못했습니다', heading: known ? `${known.mountain} ${known.name}은 최근 ${view.weeks.length}주 AI 답변에 나오지 않았습니다` : '없는 코스 주소입니다', message: '첫 화면에서 이번 주 AI 답변에 나온 코스를 확인할 수 있습니다.', base }));
      }
      const days = Array.from({ length: 7 }, (_, i) => addDays(date, i)).map((d) => ({ date: d, plan: planCourse(row.course, row.estimate, d, pace) }));
      const siblings = planned.rows.filter((r) => r.mountain === row.mountain && r.id !== row.id);
      return send(res, 200, renderCourse(view, row, days, { date, pace, base, now, siblings, dateFixed }));
    } catch (err) {
      return failPage(res, err, base, retry);
    }
  }

  if ((m = path.match(/^\/mountain\/([^/]+)\/?$/))) {
    const name = decodeSeg(m[1]);
    try {
      const view = await loadView();
      const rows = planAll(view, date, pace).rows.filter((r) => r.mountain === name);
      if (!rows.length) return send(res, 404, renderMessage({ kind: 'empty', title: '산을 찾지 못했습니다', heading: `${name || '이 산'}은 최근 ${view.weeks.length}주 AI 답변의 코스 목록에 없습니다`, message: '첫 화면에서 이번 주 AI 답변에 나온 산을 확인할 수 있습니다.', base }));
      return send(res, 200, renderMountain(view, name, rows, { date, pace, base, now, dateFixed }));
    } catch (err) {
      return failPage(res, err, base, retry);
    }
  }

  if ((m = path.match(/^\/question\/([^/]+)\/?$/))) {
    const slug = decodeSeg(m[1]);
    try {
      const view = await loadView();
      const q = view.questions.find((x) => x.slug === slug);
      if (!q) return send(res, 404, renderMessage({ kind: 'empty', title: '질문을 찾지 못했습니다', heading: 'GenRank.com ‘산 및 등산로’에 없는 질문 주소입니다', message: `측정 중인 질문은 ${view.questions.length}개입니다.`, retry: CATEGORY_PATH, base }));
      return send(res, 200, renderQuestion(view, q, { base }));
    } catch (err) {
      return failPage(res, err, base, retry);
    }
  }

  if (path === FINDINGS_PATH || path === `${FINDINGS_PATH}/`) {
    try {
      const view = await loadView();
      return send(res, 200, renderFindings(view, planAll(view, date, pace), { date, pace, base, now, dateFixed }));
    } catch (err) {
      return failPage(res, err, base, retry);
    }
  }

  if (path === CATEGORY_PATH || path === '/category') {
    try {
      const view = await loadView();
      return send(res, 200, renderCategory(view, planAll(view, date, pace), { base, date, pace, now, dateFixed }));
    } catch (err) {
      return failPage(res, err, base, retry);
    }
  }

  if ((m = path.match(/^\/calendar\/([^/]+)\.ics$/))) {
    const id = decodeSeg(m[1]);
    try {
      const view = await loadView();
      const row = view.courses.find((c) => c.id === id);
      if (!row) return send(res, 404, 'not found', 'text/plain; charset=utf-8');
      const plan = planCourse(row.course, row.estimate, date, pace);
      const pageUrl = `${base}${coursePath(id)}?date=${date}${pace !== 'ai' ? `&pace=${pace}` : ''}`;
      const ics = deadlineIcs({ id, name: `${row.mountain} ${row.course.name}`, date, plan, formula: formulaText(plan, row.estimate), url: pageUrl, now });
      return send(res, 200, ics, 'text/calendar; charset=utf-8', { 'content-disposition': `attachment; filename="hasan-${id}-${date}.ics"` });
    } catch (err) {
      return failPage(res, err, base, retry);
    }
  }

  return send(res, 404, renderMessage({ kind: 'empty', title: '페이지를 찾을 수 없습니다', heading: '페이지를 찾을 수 없습니다', message: '주소는 /course/코스, /mountain/산, /question/질문 형식입니다.', base }));
}

export function requestListener(req, res) {
  return handle(req, res).catch((err) => {
    // 내부 오류 메시지는 화면에 싣지 않는다.
    console.error('[hasan] 요청 처리 실패:', err?.message);
    if (!res.headersSent) send(res, 500, renderMessage({ title: '서버 오류', heading: '서버에서 오류가 발생했습니다', message: '잠시 후 다시 열어 주세요.' }));
    else res.end();
  });
}

export function createApp() {
  return http.createServer(requestListener);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 3030);
  createApp().listen(port, () => console.log(`[hasan] http://localhost:${port}`));
}
