// 일출·일몰 계산과 출발 마감 판정, 캘린더 파일
import test from 'node:test';
import assert from 'node:assert/strict';
import { sunTimes } from '../lib/sun.mjs';
import { controlFor, defaultDate, fmtClock, formulaText, planCourse } from '../lib/plan.mjs';
import { deadlineIcs, kstToMs } from '../lib/ics.mjs';
import { catalog } from '../lib/build.mjs';

const course = (id) => catalog.courses.find((c) => c.id === id);
const near = (actual, expected, tol, msg) => assert.ok(Math.abs(actual - expected) <= tol, `${msg}: ${fmtClock(actual)} (기대 ${fmtClock(expected)} ± ${tol}분)`);

// 기준값: 한국천문연구원 천문우주지식정보 일출몰 시각(서울)
test('서울 일출·일몰이 천문연 발표 시각과 2분 안에서 맞는다', () => {
  const dec = sunTimes('2026-12-23', 37.5665, 126.978);
  near(dec.sunrise, 7 * 60 + 45, 2, '12/23 일출');
  near(dec.sunset, 17 * 60 + 17, 2, '12/23 일몰');
  const jun = sunTimes('2026-06-21', 37.5665, 126.978);
  near(jun.sunrise, 5 * 60 + 11, 2, '6/21 일출');
  near(jun.sunset, 19 * 60 + 57, 2, '6/21 일몰');
  assert.ok(dec.civilDusk > dec.sunset && dec.civilDusk - dec.sunset < 40, '시민박명 끝은 일몰 뒤 40분 안');
});

test('해 있는 시간보다 긴 코스는 불가로 판정하고 모자란 시간을 계산한다', () => {
  const p = planCourse(course('seorak-gongryong'), { minutes: 960, model: 'Claude' }, '2026-12-24');
  assert.equal(p.possible, false);
  assert.equal(p.short, 960 - (p.sunset - p.sunrise));
  assert.match(formulaText(p, { model: 'Claude' }), /^해 있는 시간 07:\d\d~17:\d\d = 9시간 \d+분 < 16시간\(Claude\), \d+시간 \d+분 모자람$/);
});

test('출발 마감 = 일몰 − 소요 시간', () => {
  const p = planCourse(course('taebaek-yuilsa'), { minutes: 300, model: 'ChatGPT' }, '2026-12-24');
  assert.equal(p.possible, true);
  assert.equal(p.limitedBy, 'sun');
  assert.equal(p.deadline, p.sunset - 300);
  assert.equal(formulaText(p, { model: 'ChatGPT' }), `일몰 ${fmtClock(p.sunset)} − 5시간(ChatGPT) = ${fmtClock(p.deadline)}`);
});

test('공식 입산 마감이 더 이르면 그 시각을 쓴다', () => {
  const p = planCourse(course('deogyu-gondola'), { minutes: 90, model: 'Gemini' }, '2026-12-24');
  assert.equal(p.limitedBy, 'control');
  assert.equal(p.deadline, 15 * 60);
  assert.match(formulaText(p, { model: 'Gemini' }), /공식 입산 마감 15:00이 더 이름$/);
});

test('걸음 계수를 소요 시간에 곱한다', () => {
  const ai = planCourse(course('taebaek-yuilsa'), { minutes: 240 }, '2026-12-24', 'ai');
  const slower = planCourse(course('taebaek-yuilsa'), { minutes: 240 }, '2026-12-24', 'slower');
  assert.equal(slower.duration, 360);
  assert.equal(ai.deadline - slower.deadline, 120);
});

test('입산 통제는 공원별 동절기 달에 맞춰 적용한다', () => {
  const sun = { sunrise: 450, sunset: 1040 };
  assert.equal(controlFor(course('bukhan-baegundae'), '2026-12-24', sun).close, 16 * 60);
  assert.equal(controlFor(course('bukhan-baegundae'), '2026-03-10', sun).close, 17 * 60, '북한산 3월은 하절기');
  assert.equal(controlFor(course('taebaek-yuilsa'), '2026-03-10', sun).close, 15 * 60, '태백산 3월은 동절기');
  const sunlimit = controlFor(course('seorak-ulsanbawi'), '2026-12-24', sun);
  assert.equal(sunlimit.close, 1040);
  assert.equal(sunlimit.open, 450 - 120);
  assert.equal(controlFor(course('seonjaryeong'), '2026-12-24', sun), null, '사전에 통제 시각이 없는 코스');
});

test('첫 화면 기본 날짜: 한국 시간 14시 전은 오늘, 뒤는 내일', () => {
  assert.equal(defaultDate(Date.parse('2026-12-24T04:59:00Z')), '2026-12-24');
  assert.equal(defaultDate(Date.parse('2026-12-24T05:00:00Z')), '2026-12-25');
  assert.equal(defaultDate(Date.parse('2026-12-24T16:00:00Z')), '2026-12-25', '한국 시간 다음 날 01시');
});

test('캘린더 파일은 출발 마감을 UTC로 적고 30분 전 알림을 단다', () => {
  const plan = planCourse(course('taebaek-yuilsa'), { minutes: 300, model: 'ChatGPT' }, '2026-12-24');
  const ics = deadlineIcs({ id: 'taebaek-yuilsa', name: '태백산 유일사', date: '2026-12-24', plan, formula: formulaText(plan, { model: 'ChatGPT' }), url: 'https://example.com/course/taebaek-yuilsa', now: 0 });
  const start = new Date(kstToMs('2026-12-24', plan.deadline));
  const hh = String(start.getUTCHours()).padStart(2, '0');
  const mm = String(start.getUTCMinutes()).padStart(2, '0');
  assert.match(ics, new RegExp(`DTSTART:20261224T${hh}${mm}00Z`));
  assert.match(ics, /TRIGGER:-PT30M/);
  for (const l of ics.split('\r\n')) assert.ok(Buffer.byteLength(l) <= 75, `75바이트 넘는 줄: ${l}`);
});
