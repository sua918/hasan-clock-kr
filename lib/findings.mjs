// 저장한 AI 답(최신 주 + 지난 주들)에서 계산하는 사실. 서버 렌더링과 브라우저 재계산이 같은 파일을 쓴다(Node 전용 모듈 없음).
// 1) answerSpread: 같은 코스를 답마다 다르게 말한 폭(가장 짧은 답과 가장 긴 답)
// 2) gapPlan: 그 두 답으로 같은 날 출발 마감을 계산하고, 짧은 답대로 출발했을 때 긴 답 기준으로 해 지고 몇 분 뒤 내려오는지
// 3) answerChanges: 최신 측정에서 지난 측정보다 소요 시간이 바뀐 코스
import { fmtClock, fmtDur, planCourse } from './plan.mjs';

// 가장 긴 답의 절반보다 짧은 답은 편도·구간 시간을 왕복처럼 적었을 수 있어 폭 계산에서 뺀다.
export const SPREAD_MIN_RATIO = 0.5;

// 두 답이 모두 거리(km)를 적었고 긴 쪽이 짧은 쪽보다 이 비율을 넘게 길면 다른 구간을 말한 답으로 본다.
export const KM_MAX_RATIO = 1.3;

/** 그 코스를 가리킨다고 볼 수 있는 답: 다른 길을 말하지 않고 코스 지명(코스가 하나뿐인 산은 산 이름)이 문장·항목 줄에 있다(extract.mjs 표시) */
export const identified = (c) => c.named !== false && !c.other;

// 왕복 시간으로 비교할 수 있는 답: 그 코스를 가리키는 답(identified) 중 편도·구간·'~까지' 시간과 여러 산을 나열한 문장의 시간은 뺀다(extract.mjs 표시)
export const comparable = (c) => identified(c) && !c.oneWay && !c.partial && !c.multi;

// 거리를 적은 답끼리 거리가 크게 다르면 true
export function kmApart(list) {
  const kms = list.map((c) => c.km).filter((k) => k > 0);
  return kms.length >= 2 && Math.max(...kms) > Math.min(...kms) * KM_MAX_RATIO;
}

// 한 코스에서 왕복 시간으로 서로 비교할 수 있는 답 목록. 답마다 적은 거리가 크게 다르면 같은 구간이라고 볼 수 없어 비교하지 않는다(빈 목록).
export function comparableClaims(all) {
  const list = (all || []).filter(comparable);
  return kmApart(list) ? [] : list;
}

/**
 * claims: [{ total, modelName, model, week, slug, question, quote, low, high, oneWay, plus }] (답 하나에 코스 하나씩)
 * 반환: { short, long, gap, count, models } 또는 null(답이 둘 미만이거나 폭이 0)
 */
export function answerSpread(all) {
  const claims = comparableClaims(all);
  if (claims.length < 2) return null;
  const longest = Math.max(...claims.map((c) => c.total));
  const kept = claims.filter((c) => c.total >= longest * SPREAD_MIN_RATIO);
  if (kept.length < 2) return null;
  // 같은 길이면 최근 측정을 앞에 둔다
  const byRecent = (a, b) => (a.week < b.week ? 1 : a.week > b.week ? -1 : 0);
  const short = [...kept].sort((a, b) => a.total - b.total || byRecent(a, b))[0];
  const long = [...kept].sort((a, b) => b.total - a.total || byRecent(a, b))[0];
  const gap = long.total - short.total;
  if (gap <= 0) return null;
  return { short, long, gap, count: kept.length, dropped: claims.length - kept.length, sameModel: short.model === long.model };
}

/**
 * 짧은 답과 긴 답 각각으로 그날 출발 마감을 계산한다.
 * late: 짧은 답의 출발 마감에 나서서 긴 답의 시간만큼 걸으면 일몰 뒤 몇 분에 내려오는지(0 이하이면 해 있을 때 내려온다)
 */
export function gapPlan(course, spread, date, pace = 'ai') {
  if (!spread) return null;
  const est = (c) => ({ minutes: c.total, model: c.modelName, oneWay: c.oneWay, plus: c.plus });
  const shortPlan = planCourse(course, est(spread.short), date, pace);
  const longPlan = planCourse(course, est(spread.long), date, pace);
  if (!shortPlan.possible) return { spread, shortPlan, longPlan, late: null, deadlineGap: null };
  const late = shortPlan.deadline + longPlan.duration - longPlan.sunset;
  const deadlineGap = longPlan.possible ? shortPlan.deadline - longPlan.deadline : null;
  return { spread, shortPlan, longPlan, late, deadlineGap };
}

/**
 * 코스 목록(build.mjs의 view.courses 또는 같은 모양)에서 답마다 갈린 코스를 모아 정렬한다.
 * 정렬: 짧은 답대로 나섰을 때 해 지고 더 걷는 시간이 긴 순 → 같은 AI가 다르게 말한 코스 → 최근 측정 순
 */
export function spreadRows(courses, date, pace = 'ai') {
  const rows = [];
  for (const c of courses) {
    const spread = c.spread !== undefined ? c.spread : answerSpread([...c.latest, ...c.older]);
    if (!spread) continue;
    const g = gapPlan(c.course, spread, date, pace);
    rows.push({ id: c.id, mountain: c.mountain, name: `${c.mountain} ${c.course.name}`, course: c.course, thisWeek: c.thisWeek, spread, ...g });
  }
  const lateKey = (r) => (r.late == null ? -Infinity : r.late);
  const lastWeek = (r) => (r.spread.short.week > r.spread.long.week ? r.spread.short.week : r.spread.long.week);
  rows.sort((a, b) => lateKey(b) - lateKey(a) || Number(b.spread.sameModel) - Number(a.spread.sameModel) || (lastWeek(a) < lastWeek(b) ? 1 : lastWeek(a) > lastWeek(b) ? -1 : 0));
  return rows;
}

/** 첫 화면 위쪽에 쓰는 발견 하나: 해 지고 더 걷는 시간이 가장 긴 코스(없으면 null) */
// total: 왕복 시간 답이 둘 이상인 코스 수(소요 시간이 모두 같아 rows에 없는 코스도 센다). 없으면 rows 수.
// 1시간 이상 갈린 코스: 두 출발 마감 차이가 60분 이상이거나, 짧은 답으로는 가능하고 긴 답으로는 해 있는 동안 불가인 코스
export function headlineFinding(rows, total = rows.length) {
  const top = rows.find((r) => r.late != null && r.late > 0);
  if (!top) return null;
  const split = (r) => r.shortPlan?.possible && (r.longPlan.possible ? r.deadlineGap >= 60 : true);
  return { ...top, over60: rows.filter(split).length, total: Math.max(total, rows.length) };
}

/** 저장한 측정 주에서 왕복 시간으로 비교할 수 있는 답이 둘 이상 나온 코스 수(답 하나에 코스 하나씩 센다) */
export function multiAnswerCount(courses) {
  return courses.filter((c) => comparableClaims([...c.latest, ...c.older]).length >= 2).length;
}

/**
 * 최신 측정에서 지난 측정보다 가장 긴 추정이 바뀐 코스.
 * weeks: 최신부터 내림차순 측정 주 목록. 두 주 모두 답이 있는 코스만 본다.
 */
export function answerChanges(courses, weeks, date, pace = 'ai') {
  if (!weeks || weeks.length < 2) return [];
  const [latest, prev] = weeks;
  const out = [];
  for (const c of courses) {
    const now = c.latest.filter((x) => x.week === latest && comparable(x));
    const before = c.older.filter((x) => x.week === prev && comparable(x));
    if (!now.length || !before.length) continue;
    const top = (list) => list.reduce((a, b) => (b.total > a.total ? b : a));
    const a = top(before);
    const b = top(now);
    if (a.total === b.total || kmApart([a, b])) continue;
    out.push({ id: c.id, name: `${c.mountain} ${c.course.name}`, before: a, after: b, ...changeShift(c.course, a, b, date, pace) });
  }
  return out.sort((x, y) => Math.abs(y.after.total - y.before.total) - Math.abs(x.after.total - x.before.total));
}

/** 지난 답(before)과 이번 답(after)으로 그날 출발 마감이 얼마나 옮겨 갔는지(서버와 브라우저가 함께 쓴다) */
export function changeShift(course, before, after, date, pace = 'ai') {
  const est = (x) => ({ minutes: x.total, model: x.modelName });
  const beforePlan = planCourse(course, est(before), date, pace);
  const afterPlan = planCourse(course, est(after), date, pace);
  return { beforePlan, afterPlan, shift: beforePlan.possible && afterPlan.possible ? afterPlan.deadline - beforePlan.deadline : null };
}

// '(출발 마감 1시간 30분 늦게)'. 변화가 없거나 계산할 수 없으면 빈 글
export function shiftText(shift) {
  return shift ? `(출발 마감 ${fmtDur(Math.abs(shift))} ${shift > 0 ? '늦게' : '일찍'})` : '';
}

/** 첫 화면·발견 페이지·공유 그림·설명문이 함께 쓰는 발견 숫자. 화면마다 따로 세지 않고 이 계산 하나를 쓴다. */
export function findingsSummary(courses, weeks, date, pace = 'ai') {
  const rows = spreadRows(courses, date, pace);
  const multi = multiAnswerCount(courses);
  return { rows, multi, head: headlineFinding(rows, multi), changes: answerChanges(courses, weeks, date, pace) };
}

// 측정 주(일요일 시작) 다음 측정 주
export function nextWeek(week) {
  const d = new Date(`${week}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 7);
  return d.toISOString().slice(0, 10);
}

// 화면 문장(서버 render.mjs와 브라우저 app.js가 함께 쓴다)

const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const weekMd = (week) => `${Number(week.slice(5, 7))}/${Number(week.slice(8))}`;

export function claimDur(c) {
  const range = c.low === c.high ? fmtDur(c.high) : `${fmtDur(c.low)}~${fmtDur(c.high)}`;
  return `${c.oneWay ? '편도 ' : ''}${range}${c.plus ? ' 이상' : ''}`;
}

// '네이버 AI탭 12/13 답변(4시간)'
export function claimWho(c) {
  return `${escHtml(c.modelName)} ${weekMd(c.week)} 답변(${escHtml(claimDur(c))})`;
}

/** 코스 카드의 한 줄: 짧은 답대로 나서면 긴 답 기준 해 지고 몇 분 뒤 하산 */
export function gapText(g) {
  if (!g || !g.spread || g.late == null) return '';
  const { short, long } = g.spread;
  const range = g.longPlan.possible ? `${fmtClock(g.longPlan.deadline)}~${fmtClock(g.shortPlan.deadline)}` : `${fmtClock(g.shortPlan.deadline)}(긴 시간으로는 해 있는 동안 불가)`;
  const head = `<b>AI 답변에 따라 출발 마감 ${range}</b>`;
  if (g.late > 0) return `${head} · ${claimWho(short)}대로 ${fmtClock(g.shortPlan.deadline)}에 나서면 ${claimWho(long)} 기준 해 지고 <b class="late">${fmtDur(g.late)}</b> 뒤 하산`;
  return `${head} · ${claimWho(short)}대로 나서도 ${claimWho(long)} 기준 해 지기 ${fmtDur(-g.late)} 전 하산`;
}

// 큰 숫자: 2시간 30분 → '2<small>시간</small> 30<small>분</small>'
export function bigDur(min) {
  const m = Math.round(min);
  const h = Math.floor(m / 60);
  const r = m % 60;
  return `${h ? `${h}<small>시간</small>` : ''}${r ? `${h ? ' ' : ''}${r}<small>분</small>` : ''}`;
}

/** 첫 화면 위쪽 발견(서버 첫 HTML과 브라우저 재계산이 같은 문장을 쓴다). claim마다 url(GenRank.com 질문 페이지)이 있어야 한다. */
export function headlineHtml(head, findingsPath = '/findings') {
  if (!head) return '';
  const { short, long } = head.spread;
  const link = (c) => `<a href="${escHtml(c.url)}">${claimWho(c)}</a>`;
  return `<span class="n">${bigDur(head.late)}</span><span class="t"><b id="find-h">AI가 짧게 말한 시간대로 나서면 해 지고 더 걷는 시간</b><span class="ex"><a href="#c-${escHtml(head.id)}">${escHtml(head.name)}</a> · 짧게 말한 AI 답변 ${link(short)} · 길게 말한 AI 답변 ${link(long)}</span><span class="src2">GenRank.com에서 AI가 왕복 시간을 두 번 이상 말한 코스 ${head.total}곳 중 ${head.over60}곳은 어느 AI 답변을 믿느냐에 따라 출발 마감이 1시간 이상 달라집니다 · <a class="go" href="${findingsPath}">발견 전체&nbsp;→</a></span></span>`;
}
