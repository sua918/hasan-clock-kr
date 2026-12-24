// 답마다 갈린 소요 시간, 그 차이로 생기는 출발 마감 차이, 측정 사이에 바뀐 답 계산.
import test from 'node:test';
import assert from 'node:assert/strict';
import { answerChanges, answerSpread, KM_MAX_RATIO, gapPlan, gapText, headlineFinding, headlineHtml, multiAnswerCount, nextWeek, spreadRows } from '../lib/findings.mjs';
import { planCourse } from '../lib/plan.mjs';

// 들머리 좌표와 입산 통제가 없는 코스(일몰로만 계산)
const COURSE = { id: 'x', name: '테스트 코스', lat: 37.69, lon: 128.75, control: null };
const claim = (total, modelName, week = '2026-12-20', extra = {}) => ({ total, low: total, high: total, oneWay: false, plus: false, model: modelName, modelName, week, slug: 'q', url: 'https://www.genrank.com/ko-kr/q/q', quote: `${total}분`, ...extra });

test('answerSpread: 가장 짧은 답과 가장 긴 답, 절반보다 짧은 답은 뺀다', () => {
  const s = answerSpread([claim(300, 'A'), claim(240, 'B'), claim(360, 'C'), claim(90, 'D')]);
  assert.equal(s.short.modelName, 'B');
  assert.equal(s.long.modelName, 'C');
  assert.equal(s.gap, 120);
  assert.equal(s.count, 3);
  assert.equal(s.dropped, 1, '90분은 360분의 절반보다 짧아 편도·구간 시간일 수 있다');
  assert.equal(answerSpread([claim(240, 'A')]), null, '답이 하나면 폭이 없다');
  assert.equal(answerSpread([claim(240, 'A'), claim(240, 'B')]), null, '같은 시간이면 폭이 없다');
  assert.equal(answerSpread([claim(300, 'A'), claim(100, 'B')]), null, '남는 답이 하나면 폭이 없다');
});

test('answerSpread·multiAnswerCount: 편도·구간·여러 산 문장의 답은 왕복 비교에서 뺀다', () => {
  const s = answerSpread([claim(300, 'A'), claim(180, 'B', undefined, { oneWay: true }), claim(240, 'C')]);
  assert.equal(s.short.modelName, 'C');
  assert.equal(s.count, 2);
  assert.equal(answerSpread([claim(300, 'A'), claim(180, 'B', undefined, { multi: true })]), null, '여러 산을 나열한 문장');
  assert.equal(answerSpread([claim(300, 'A'), claim(180, 'B', undefined, { partial: true })]), null, '구간·~까지 시간');
  assert.equal(multiAnswerCount([{ latest: [claim(300, 'A')], older: [claim(180, 'B', undefined, { oneWay: true })] }]), 0, '왕복 답이 하나뿐인 코스는 분모에 넣지 않는다');
});

test('answerSpread·multiAnswerCount·answerChanges: 두 답의 거리(km)가 30% 넘게 다르면 다른 구간으로 보고 비교하지 않는다', () => {
  assert.equal(KM_MAX_RATIO, 1.3);
  // 북한산 둘레길 3.5km 1~1.5시간 / 5.2km 2시간 30분
  assert.equal(answerSpread([claim(90, 'A', undefined, { km: 3.5 }), claim(150, 'B', undefined, { km: 5.2 })]), null);
  assert.equal(multiAnswerCount([{ latest: [claim(90, 'A', undefined, { km: 3.5 }), claim(150, 'B', undefined, { km: 5.2 })], older: [] }]), 0);
  // 선자령 10km / 11km, 한쪽만 거리를 적은 답은 비교한다
  assert.equal(answerSpread([claim(240, 'A', undefined, { km: 10 }), claim(300, 'B', undefined, { km: 11 })]).gap, 60);
  assert.equal(answerSpread([claim(180, 'A', undefined, { km: 5.6 }), claim(240, 'B')]).gap, 60);
  const courses = [{ id: 'a', mountain: '가산', course: { ...COURSE, name: '가' }, latest: [claim(150, 'A', '2026-12-20', { km: 5.2 })], older: [claim(90, 'A', '2026-12-13', { km: 3.5 })] }];
  assert.deepEqual(answerChanges(courses, ['2026-12-20', '2026-12-13'], '2026-12-26'), []);
});

test('answerSpread: 다른 길을 말한 답·코스 지명이 없는 답은 뺀다', () => {
  assert.equal(answerSpread([claim(240, 'A'), claim(180, 'B', undefined, { other: true })]), null);
  assert.equal(answerSpread([claim(240, 'A'), claim(120, 'B', undefined, { named: false })]), null);
});

test('gapPlan: 짧은 답대로 나서면 긴 답 기준 해 지고 (긴 답 − 짧은 답)만큼 더 걷는다', () => {
  const s = answerSpread([claim(240, '짧은 AI'), claim(360, '긴 AI')]);
  const g = gapPlan(COURSE, s, '2026-12-26');
  const sun = planCourse(COURSE, { minutes: 240 }, '2026-12-26').sunset;
  assert.equal(g.shortPlan.deadline, sun - 240);
  assert.equal(g.longPlan.deadline, sun - 360);
  assert.equal(g.late, 120);
  assert.equal(g.deadlineGap, 120);
  assert.match(gapText(g), /^<b>AI 답변에 따라 출발 마감 \d\d:\d\d~\d\d:\d\d<\/b> · 짧은 AI 12\/20 답변\(4시간\)대로 \d\d:\d\d에 나서면 긴 AI 12\/20 답변\(6시간\) 기준 해 지고 <b class="late">2시간<\/b> 뒤 하산$/);
});

test('gapPlan: 공식 입산 마감이 더 이르면 차이가 줄고, 둘 다 해 있는 동안 불가면 문장을 쓰지 않는다', () => {
  const ctl = { ...COURSE, control: { type: 'clock', winterMonths: [12], winter: ['05:00', '11:00'], summer: ['04:00', '14:00'], point: '입구', source: 'knps-entry' } };
  const g = gapPlan(ctl, answerSpread([claim(240, 'A'), claim(300, 'B')]), '2026-12-26');
  assert.equal(g.shortPlan.deadline, 11 * 60);
  assert.equal(g.longPlan.deadline, 11 * 60);
  assert.equal(g.deadlineGap, 0);
  assert.ok(g.late < 0, '11:00에 나서 5시간이면 해 지기 전에 내려온다');
  assert.match(gapText(g), /해 지기 \d+시간( \d+분)? 전 하산$/);
  const none = gapPlan(COURSE, answerSpread([claim(880, 'A'), claim(960, 'B')]), '2026-12-26');
  assert.equal(none.late, null);
  assert.equal(gapText(none), '');
});

test('spreadRows·headlineFinding: 더 걷는 시간이 긴 코스가 첫 발견, 1시간 이상 갈린 코스 수', () => {
  const courses = [
    { id: 'a', mountain: '가산', course: { ...COURSE, name: '가 코스' }, thisWeek: true, latest: [claim(240, 'A'), claim(300, 'B')], older: [] },
    { id: 'b', mountain: '나산', course: { ...COURSE, name: '나 코스' }, thisWeek: true, latest: [claim(240, 'A')], older: [claim(360, 'A', '2026-12-13')] },
    { id: 'c', mountain: '다산', course: { ...COURSE, name: '다 코스' }, thisWeek: true, latest: [claim(120, 'A'), claim(150, 'B')], older: [] },
    { id: 'd', mountain: '라산', course: { ...COURSE, name: '라 코스' }, thisWeek: true, latest: [claim(200, 'A')], older: [] },
  ];
  const rows = spreadRows(courses, '2026-12-26');
  assert.deepEqual(rows.map((r) => r.id), ['b', 'a', 'c']);
  assert.equal(rows[0].spread.sameModel, true);
  const head = headlineFinding(rows);
  assert.equal(head.id, 'b');
  assert.equal(head.late, 120);
  assert.equal(head.total, 3);
  assert.equal(head.over60, 2);
  const html = headlineHtml(head);
  assert.match(html, /^<span class="n">2<small>시간<\/small><\/span>/);
  assert.match(html, /<a href="#c-b">나산 나 코스<\/a> · 짧게 말한 AI 답변 <a href="https:\/\/www\.genrank\.com\/ko-kr\/q\/q">A 12\/20 답변\(4시간\)<\/a> · 길게 말한 AI 답변 <a href="https:\/\/www\.genrank\.com\/ko-kr\/q\/q">A 12\/13 답변\(6시간\)<\/a>/);
  assert.match(html, /AI가 왕복 시간을 두 번 이상 말한 코스 3곳 중 2곳은 어느 AI 답변을 믿느냐에 따라 출발 마감이 1시간 이상 달라집니다/);
  assert.equal(headlineFinding([]), null);
});

test('answerChanges: 최신 측정과 지난 측정의 가장 긴 추정이 다르면 출발 마감 변화와 함께 돌려준다', () => {
  const courses = [
    { id: 'a', mountain: '가산', course: { ...COURSE, name: '가' }, latest: [claim(300, 'A')], older: [claim(360, 'A', '2026-12-13'), claim(420, 'B', '2026-12-06')] },
    { id: 'b', mountain: '나산', course: { ...COURSE, name: '나' }, latest: [claim(240, 'A')], older: [claim(240, 'B', '2026-12-13')] },
    { id: 'c', mountain: '다산', course: { ...COURSE, name: '다' }, latest: [claim(240, 'A')], older: [] },
  ];
  const list = answerChanges(courses, ['2026-12-20', '2026-12-13', '2026-12-06'], '2026-12-26');
  assert.equal(list.length, 1);
  assert.equal(list[0].id, 'a');
  assert.equal(list[0].before.total, 360, '바로 전 측정(12/13)과 비교한다');
  assert.equal(list[0].shift, 60, '소요 시간이 1시간 줄어 출발 마감이 1시간 늦어진다');
  assert.deepEqual(answerChanges(courses, ['2026-12-20'], '2026-12-26'), []);
  assert.equal(nextWeek('2026-12-20'), '2026-12-27');
});

test('headlineFinding: 분모는 답이 둘 이상인 코스 전체, 긴 답으로만 불가인 코스도 갈린 코스로 센다', () => {
  const courses = [
    { id: 'a', mountain: '가산', course: { ...COURSE, name: '가' }, thisWeek: true, latest: [claim(240, 'A'), claim(360, 'B')], older: [] },
    // 두 답이 같은 코스: 폭은 없지만 답이 둘 이상인 코스다
    { id: 'b', mountain: '나산', course: { ...COURSE, name: '나' }, thisWeek: true, latest: [claim(240, 'A'), claim(240, 'B')], older: [] },
    // 짧은 답(7시간)은 해 있을 때 가능, 긴 답(10시간)은 해 있는 동안 불가
    { id: 'c', mountain: '다산', course: { ...COURSE, name: '다' }, thisWeek: true, latest: [claim(420, 'A'), claim(600, 'B')], older: [] },
    { id: 'd', mountain: '라산', course: { ...COURSE, name: '라' }, thisWeek: true, latest: [claim(200, 'A')], older: [] },
  ];
  assert.equal(multiAnswerCount(courses), 3);
  const rows = spreadRows(courses, '2026-12-26');
  const c = rows.find((r) => r.id === 'c');
  assert.equal(c.shortPlan.possible, true);
  assert.equal(c.longPlan.possible, false);
  assert.equal(c.deadlineGap, null);
  const head = headlineFinding(rows, multiAnswerCount(courses));
  assert.equal(head.total, 3, '두 답이 같은 코스도 분모에 들어간다');
  assert.equal(head.over60, 2, '긴 답으로는 불가인 코스도 1시간 이상 갈린 코스다');
});
