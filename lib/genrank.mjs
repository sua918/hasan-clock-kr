// GenRank.com API v2 호출부(문서: https://www.genrank.com/api/v2/docs.md, API 2.13.1).
// API 키는 서버 환경 변수에서만 읽고, 응답·오류 메시지·로그에 넣지 않는다.
//
// 저장과 갱신(문서 "Caching and freshness"): 측정 주 하나의 답은 그 주가 completed가 되면 바뀌지 않으므로
// 주마다 한 번 받아 KV에 저장하고 계속 쓴다. /runs 를 정해진 간격(기본 15분, 일요일 60분)으로만 확인해
// 새 주가 completed가 되면 그 주의 답을 새로 받는다. 화면을 여는 사람이 많아도 API 호출은 늘지 않는다.
import { kvGet, kvSet } from './kv.mjs';

export class GenRankError extends Error {
  constructor(code, message, extra = {}) {
    super(message);
    this.code = code; // 'config' | 'not_found' | 'empty' | 'rate' | 'upstream' | 'timeout' | 'shape'
    Object.assign(this, extra);
  }
}

const DEFAULT_BASE = 'https://www.genrank.com/api/v2';
export const CATEGORY = 'places-travel-mountains';
export const LANGUAGE = 'ko';
const SITE = 'https://www.genrank.com/ko-kr';

// GenRank.com 공개 페이지 주소(2026-12-23 브라우저로 확인). 질문 페이지는 최신 에디션을 보여 준다.
export const genrankUrl = {
  question: (slug) => `${SITE}/q/${encodeURIComponent(slug)}`,
  entity: (slug) => `${SITE}/e/${encodeURIComponent(slug)}`,
  category: (key = CATEGORY) => `${SITE}/c/${encodeURIComponent(key)}`,
};

function config() {
  const env = process.env;
  return {
    key: env.GENRANK_API_KEY || '',
    base: (env.GENRANK_API_BASE || DEFAULT_BASE).replace(/\/+$/, ''),
    timeoutMs: Number(env.GENRANK_TIMEOUT_MS || 8000),
    runsCheckMs: Number(env.RUNS_CHECK_MS ?? 15 * 60 * 1000),
    sundayRunsCheckMs: Number(env.SUNDAY_RUNS_CHECK_MS ?? 60 * 60 * 1000),
    // 대회 키 한도: 분당 30(일요일은 기본 한도 분당 10). 서버 인스턴스 하나가 그보다 적게 부르도록 막는다.
    perMinute: Number(env.API_PER_MINUTE || 25),
    sundayPerMinute: Number(env.SUNDAY_API_PER_MINUTE || 8),
    historyWeeks: Math.max(0, Math.min(8, Number(env.HISTORY_WEEKS ?? 3))),
  };
}

export function isSundayKST(now = Date.now()) {
  return new Date(now + 9 * 3600 * 1000).getUTCDay() === 0;
}

const budget = { windowStart: 0, used: 0, cooldownUntil: 0 };

function takeBudget(c) {
  const now = Date.now();
  if (now < budget.cooldownUntil) {
    const wait = Math.ceil((budget.cooldownUntil - now) / 1000);
    throw new GenRankError('rate', `GenRank API 호출 한도에 걸려 ${wait}초 동안 새로 부르지 않습니다.`, { retryAfter: wait });
  }
  if (now - budget.windowStart >= 60000) Object.assign(budget, { windowStart: now, used: 0 });
  const limit = isSundayKST(now) ? c.sundayPerMinute : c.perMinute;
  if (budget.used >= limit) throw new GenRankError('rate', `이 서비스가 1분 동안 쓸 GenRank API 호출 ${limit}회를 다 썼습니다.`, { retryAfter: 60 });
  budget.used += 1;
}

// 오류 본문은 문서상 항상 { error, code }다. 화면에는 상태와 code만 싣는다.
async function call(pathname, params = {}) {
  const c = config();
  if (!c.key) throw new GenRankError('config', '서버에 GENRANK_API_KEY 환경 변수가 설정되지 않았습니다.');
  takeBudget(c);
  const url = new URL(c.base + pathname);
  url.searchParams.set('language', LANGUAGE);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  let res;
  try {
    res = await fetch(url, { headers: { Authorization: `Bearer ${c.key}`, accept: 'application/json' }, signal: AbortSignal.timeout(c.timeoutMs) });
  } catch (err) {
    if (err.name === 'TimeoutError') throw new GenRankError('timeout', `GenRank API가 ${c.timeoutMs / 1000}초 안에 응답하지 않았습니다.`);
    throw new GenRankError('upstream', 'GenRank API에 연결하지 못했습니다.');
  }
  let body = null;
  try {
    body = await res.json();
  } catch {
    if (res.ok) throw new GenRankError('shape', 'GenRank API 응답이 JSON이 아닙니다.');
  }
  if (res.ok) return { body, stale: res.headers.get('x-genrank-stale') };
  const code = body?.code || '';
  if (res.status === 404) throw new GenRankError('not_found', `GenRank API에 이 자료가 없습니다(${code || 'HTTP 404'}).`, { apiCode: code });
  if (res.status === 429) {
    const wait = Number(res.headers.get('retry-after') || body?.retry_after_seconds);
    if (Number.isFinite(wait)) budget.cooldownUntil = Date.now() + Math.min(wait, 3600) * 1000;
    const what = code === 'QUOTA_EXCEEDED' ? '오늘 또는 이번 달 GenRank API 호출 한도를 다 썼습니다' : '1분 동안 보낼 수 있는 GenRank API 호출 수를 넘었습니다';
    throw new GenRankError('rate', `${what}(${code || 'HTTP 429'}).`, { retryAfter: Number.isFinite(wait) ? wait : 60 });
  }
  if (res.status === 401) throw new GenRankError('upstream', 'GenRank API 키가 없거나 유효하지 않습니다(HTTP 401).');
  throw new GenRankError('upstream', `GenRank API가 오류를 돌려주었습니다(HTTP ${res.status}${code ? ` ${code}` : ''}).`);
}

const WEEK_RE = /^\d{4}-\d{2}-\d{2}$/;
export function weekBefore(week, n) {
  const d = new Date(`${week}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 7 * n);
  return d.toISOString().slice(0, 10);
}

// 마지막으로 completed가 된 측정 주. /runs 는 간격마다 한 번만 부르고 결과를 KV에 둔다.
export async function latestCompletedWeek() {
  const c = config();
  const rec = await kvGet('runs').catch(() => null);
  const interval = isSundayKST() ? c.sundayRunsCheckMs : c.runsCheckMs;
  if (rec && Date.now() - Date.parse(rec.checkedAt) < interval) return { week: rec.week, error: null };
  let week = rec?.week ?? null;
  let error = null;
  try {
    const { body } = await call('/runs', { weeks: 4 });
    const done = (body?.runs || [])
      .filter((r) => r?.status === 'completed' && (r.language == null || r.language === LANGUAGE) && (r.scope == null || r.scope === 'national') && WEEK_RE.test(r.week_start || ''))
      .map((r) => r.week_start)
      .sort()
      .at(-1);
    if (done && (!week || done > week)) week = done;
  } catch (err) {
    if (!(err instanceof GenRankError)) throw err;
    error = err;
  }
  // 실패해도 확인 시각은 기록해 다음 간격까지 다시 부르지 않는다(저장된 응답을 계속 쓴다). 키가 없을 때는 기록하지 않는다.
  if (!error || error.code !== 'config') await kvSet('runs', { week, checkedAt: new Date().toISOString() }).catch((e) => console.error('[hasan] 저장 실패:', e.message));
  return { week, error };
}

// 카테고리 '산 및 등산로'의 질문 목록(측정 주마다 한 번)
async function getQuestions(week) {
  const key = `questions:${week}`;
  const stored = await kvGet(key).catch(() => null);
  if (stored) return stored;
  const { body } = await call(`/categories/${CATEGORY}/questions`, { limit: 50 });
  const questions = (body?.questions || [])
    .filter((q) => q?.slug && q.status !== 'retired' && !q.region_id)
    .map((q) => ({ slug: q.slug, text: q.text || q.slug, firstWeek: q.first_measured_week || null }));
  if (!questions.length) throw new GenRankError('empty', 'GenRank.com의 ‘산 및 등산로’ 카테고리에 측정 중인 질문이 없습니다.');
  const data = { week, category: { key: CATEGORY, name: body?.category?.name_ko || '산 및 등산로' }, questions };
  await kvSet(key, data).catch((e) => console.error('[hasan] 저장 실패:', e.message));
  return data;
}

// 질문 결과 하나를 화면에 필요한 만큼만 남긴다(답 원문, 모델 이름, 측정 시각, 답에 나온 산의 GenRank slug).
function trimResult(r) {
  if (!r?.question?.slug || !WEEK_RE.test(r.week_start || '')) return null;
  const models = Object.fromEntries((r.models || []).map((m) => [m.model_id, { name: m.name || m.model_id, provider: m.provider || '' }]));
  return {
    question: { slug: r.question.slug, text: r.question.text || r.question.slug },
    week: r.week_start,
    methodology: r.methodology_version || null,
    models,
    responses: (r.responses || [])
      .filter((x) => x?.status === 'ok' && typeof x.response_text === 'string' && x.response_text.trim())
      .map((x) => ({ model: x.model_id, measuredAt: x.measured_at || null, text: x.response_text })),
    entities: (r.entities || []).filter((e) => e?.slug && e?.name).map((e) => ({ slug: e.slug, name: e.name })),
  };
}

// 측정 주 하나의 질문별 답. 최신 주는 /questions/results 한 번(질문 수만큼 하루 한도에 셈), 지난 주는 질문마다 week 지정.
async function getWeek(week, slugs, isLatest) {
  const key = `week:${week}`;
  const stored = await kvGet(key).catch(() => null);
  if (stored && slugs.every((s) => stored.results.some((r) => r.question.slug === s) || stored.missing?.includes(s))) return stored;
  let results = [];
  let missing = [];
  if (isLatest) {
    const { body } = await call('/questions/results', { slugs: slugs.join(',') });
    results = (body?.results || []).map(trimResult).filter(Boolean);
    missing = body?.missing || [];
    const other = results.find((r) => r.week !== week);
    if (other) {
      // /runs 와 결과의 측정 주가 다르면(갱신 직후 등) 결과의 주를 따른다
      week = other.week;
      results = results.filter((r) => r.week === week);
    }
  } else {
    const settled = await Promise.allSettled(slugs.map((s) => call(`/questions/${encodeURIComponent(s)}/results`, { week })));
    settled.forEach((x, i) => {
      if (x.status === 'fulfilled') {
        const r = trimResult(x.value.body);
        if (r && r.week === week) results.push(r);
      } else if (x.reason instanceof GenRankError && x.reason.code === 'not_found') missing.push(slugs[i]);
      else throw x.reason;
    });
  }
  if (!results.length && !missing.length) throw new GenRankError('shape', 'GenRank API 응답에서 질문별 답을 찾지 못했습니다.');
  const data = { week, results, missing, fetchedAt: new Date().toISOString() };
  await kvSet(`week:${week}`, data).catch((e) => console.error('[hasan] 저장 실패:', e.message));
  return data;
}

let inflight = null;

/**
 * 화면에 쓰는 묶음: 최신 측정 주와 그 전 N주(기본 3주)의 등산 질문 답.
 * 최신 주를 받지 못하면 마지막으로 저장한 묶음을 stale 표시와 함께 돌려준다.
 */
export function getSnapshot() {
  if (!inflight) inflight = loadSnapshot().finally(() => (inflight = null));
  return inflight;
}

async function loadSnapshot() {
  const c = config();
  const last = await kvGet('snapshot:last').catch(() => null);
  const { week: latest, error: runsError } = await latestCompletedWeek();
  const fallback = async (err) => {
    if (last && err.code !== 'config') {
      const weeks = (await Promise.all(last.weeks.map((w) => kvGet(`week:${w}`).catch(() => null)))).filter(Boolean);
      if (weeks.length) return { latestWeek: last.latestWeek, weeks, questions: last.questions, category: last.category, stale: err.message, fetchedAt: last.fetchedAt };
    }
    throw err;
  };
  if (!latest) return fallback(runsError || new GenRankError('empty', 'GenRank API의 /runs 에 완료된 측정 주가 없습니다.'));
  try {
    const q = await getQuestions(latest);
    const slugs = q.questions.map((x) => x.slug);
    const head = await getWeek(latest, slugs, true);
    const older = await Promise.allSettled(Array.from({ length: c.historyWeeks }, (_, i) => getWeek(weekBefore(head.week, i + 1), slugs, false)));
    const weeks = [head, ...older.filter((x) => x.status === 'fulfilled').map((x) => x.value)];
    const snap = { latestWeek: head.week, weeks, questions: q.questions, category: q.category, stale: runsError ? runsError.message : null, fetchedAt: head.fetchedAt };
    if (!last || last.latestWeek !== head.week || last.weeks.length !== weeks.length) {
      await kvSet('snapshot:last', { latestWeek: head.week, weeks: weeks.map((w) => w.week), questions: q.questions, category: q.category, fetchedAt: head.fetchedAt }).catch(() => {});
    }
    return snap;
  } catch (err) {
    if (!(err instanceof GenRankError)) throw err;
    return fallback(err);
  }
}
