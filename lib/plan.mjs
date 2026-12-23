// 출발 마감 판정. 서버 렌더링과 브라우저 재계산이 같은 파일을 쓴다(Node 전용 모듈 없음).
// 출발 마감 = min(일몰 − 소요 시간, 공식 입산 마감 시각). 일출 또는 공식 입산 시작보다 이르면 '해 있는 동안 불가'.
import { sunTimes } from './sun.mjs';

export const PACES = {
  ai: { factor: 1, label: 'AI 추정 그대로' },
  slow: { factor: 1.25, label: '25% 더 걸림' },
  slower: { factor: 1.5, label: '50% 더 걸림' },
};

export function pad2(n) {
  return String(n).padStart(2, '0');
}

// 자정부터의 분 → 'HH:MM'
export function fmtClock(min) {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
}

// 분 → '4시간 30분'
export function fmtDur(min) {
  const m = Math.round(min);
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return `${r}분`;
  return r ? `${h}시간 ${r}분` : `${h}시간`;
}

export function parseClock(text) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(text || '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

// 한국 시간 기준 날짜(YYYY-MM-DD)와 시각(분)
export function kstNow(now = Date.now()) {
  const d = new Date(now + 9 * 3600 * 1000);
  return { date: `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`, minutes: d.getUTCHours() * 60 + d.getUTCMinutes() };
}

export function addDays(date, n) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
export function weekdayKo(date) {
  return WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()];
}

// 2026-12-26 → '12월 26일(토)'
export function dateKo(date) {
  const [, m, d] = date.split('-').map(Number);
  return `${m}월 ${d}일(${weekdayKo(date)})`;
}

export function isDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text || '')) return false;
  const d = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === text;
}

// 첫 화면 기본 날짜: 오후 2시 전이면 오늘, 그 뒤면 내일(오늘 출발은 대부분 마감이 지났으므로)
export function defaultDate(now = Date.now()) {
  const { date, minutes } = kstNow(now);
  return minutes < 14 * 60 ? date : addDays(date, 1);
}

// 그 날짜에 적용되는 공식 입산 통제. 공원마다 동절기 달이 다르다(북한산 12~2월, 대부분 11~3월).
export function controlFor(course, date, sun) {
  const c = course.control;
  if (!c) return null;
  const month = Number(date.slice(5, 7));
  if (c.type === 'sunlimit') {
    // '일몰 후부터 다음 날 일출 2시간 전까지 탐방 제한'
    return { open: sun.sunrise - 120, close: sun.sunset, point: c.point, rule: '일몰 후부터 다음 날 일출 2시간 전까지 탐방 제한', season: null, source: c.source };
  }
  const winter = c.winterMonths.includes(month);
  const pair = winter ? c.winter : c.summer;
  if (!pair) return null;
  return { open: parseClock(pair[0]), close: parseClock(pair[1]), point: c.point, rule: `${pair[0]}~${pair[1]} 입산`, season: winter ? c.winterLabel : c.summerLabel, source: c.source };
}

/**
 * 코스 하나의 판정.
 * estimate: { minutes, model, oneWay, plus } 판정에 쓰는 소요 시간(이번 주 답 중 가장 긴 추정)
 */
export function planCourse(course, estimate, date, pace = 'ai') {
  const sun = sunTimes(date, course.lat, course.lon);
  const factor = (PACES[pace] || PACES.ai).factor;
  const duration = Math.round(estimate.minutes * factor);
  const control = controlFor(course, date, sun);
  const sunrise = Math.round(sun.sunrise);
  const sunset = Math.round(sun.sunset);
  const bySun = sunset - duration;
  let deadline = bySun;
  let limitedBy = 'sun';
  if (control && control.close < deadline) {
    deadline = control.close;
    limitedBy = 'control';
  }
  const earliest = control ? Math.max(sunrise, control.open) : sunrise;
  const daylight = sunset - sunrise;
  const possible = deadline >= earliest;
  return {
    date,
    pace,
    sunrise,
    sunset,
    civilDusk: Math.round(sun.civilDusk),
    duration,
    control,
    bySun,
    deadline,
    earliest,
    limitedBy,
    possible,
    daylight,
    short: possible ? 0 : duration > daylight ? duration - daylight : earliest - deadline,
  };
}

// 판정 문장과 계산식(화면·og·캘린더 공통)
export function verdictText(plan) {
  return plan.possible ? `늦어도 ${fmtClock(plan.deadline)} 출발` : '해 있는 동안 불가';
}

// 공유 버튼 문장(public/app.js). og:title·og:image와 같은 판정을 쓴다.
export function shareText(name, date, plan) {
  return `${name} ${dateKo(date)} ${verdictText(plan)} (일몰 ${fmtClock(plan.sunset)})`;
}

// 카드 모양을 정하는 판정 종류: no(해 있는 동안 불가), tight(출발할 수 있는 시간이 2시간 미만), ok(여유)
export const TIGHT_MINUTES = 120;
export function cardKind(plan) {
  if (!plan.possible) return 'no';
  return plan.deadline - plan.earliest < TIGHT_MINUTES ? 'tight' : 'ok';
}

// 정렬 기준: 해 있는 동안 불가(모자란 시간 큰 순) → 출발 시간 2시간 미만 → 여유, 같은 종류 안에서는 출발 마감 이른 순
export function cardOrder(plan) {
  const kind = cardKind(plan);
  if (kind === 'no') return -100000 - plan.short;
  return (kind === 'tight' ? 0 : 10000) + plan.deadline;
}

// 출발할 수 있는 시간대: 일출(또는 입산 시작) ~ 출발 마감
export function windowText(plan) {
  if (!plan.possible) return `${fmtDur(plan.short)} 모자람`;
  return `출발할 수 있는 시간 ${fmtClock(plan.earliest)}~${fmtClock(plan.deadline)}, ${fmtDur(plan.deadline - plan.earliest)}`;
}

export function formulaText(plan, estimate) {
  const who = estimate.model ? `${estimate.model}${estimate.oneWay ? ' 편도×2' : ''}` : '';
  const paceNote = plan.pace !== 'ai' ? ` × ${PACES[plan.pace].factor}` : '';
  const dur = `${fmtDur(plan.duration)}(${who}${paceNote})`;
  if (!plan.possible && plan.duration > plan.daylight) {
    return `해 있는 시간 ${fmtClock(plan.sunrise)}~${fmtClock(plan.sunset)} = ${fmtDur(plan.daylight)} < ${dur}, ${fmtDur(plan.short)} 모자람`;
  }
  const base = `일몰 ${fmtClock(plan.sunset)} − ${dur} = ${fmtClock(plan.bySun)}`;
  if (plan.control && plan.limitedBy === 'control') return `${base}, 공식 입산 마감 ${fmtClock(plan.control.close)}이 더 이름`;
  if (!plan.possible) return `${base}, 일출 ${fmtClock(plan.sunrise)}보다 이름`;
  return base;
}

// 하루 일조 막대(04:00~20:00). 해 있는 시간, 산행 구간, 입산 마감 눈금.
export function timelineSvg(plan) {
  const W = 320;
  const from = 4 * 60;
  const to = 20 * 60;
  const x = (m) => Math.max(0, Math.min(W, ((m - from) / (to - from)) * W)).toFixed(1);
  const parts = [];
  parts.push(`<rect x="0" y="14" width="${W}" height="16" fill="var(--night)"/>`);
  parts.push(`<rect x="${x(plan.sunrise)}" y="14" width="${(x(plan.sunset) - x(plan.sunrise)).toFixed(1)}" height="16" fill="var(--day)"/>`);
  if (plan.possible) {
    parts.push(`<rect x="${x(plan.deadline)}" y="18" width="${(x(plan.deadline + plan.duration) - x(plan.deadline)).toFixed(1)}" height="8" fill="var(--hike)"/>`);
    parts.push(`<path d="M${x(plan.deadline)} 8v28" stroke="var(--ink)" stroke-width="2"/>`);
  } else {
    const start = plan.earliest;
    parts.push(`<rect x="${x(start)}" y="18" width="${(x(start + plan.duration) - x(start)).toFixed(1)}" height="8" fill="url(#hatch)"/>`);
  }
  if (plan.control && plan.control.close < to && plan.control.close > from) {
    parts.push(`<path d="M${x(plan.control.close)} 10v24" stroke="var(--ctl)" stroke-width="1.5" stroke-dasharray="2 2"/>`);
  }
  const ticks = [6, 9, 12, 15, 18]
    .map((h) => `<text x="${x(h * 60)}" y="48" text-anchor="middle">${h}</text><path d="M${x(h * 60)} 30v4" stroke="var(--sub)"/>`)
    .join('');
  return `<svg class="tl" viewBox="0 0 ${W} 52" role="img" aria-label="해 있는 시간 ${fmtClock(plan.sunrise)}~${fmtClock(plan.sunset)}, ${plan.possible ? `출발 마감 ${fmtClock(plan.deadline)}` : '해 있는 동안 끝낼 수 없음'}"><defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="6" fill="var(--warn)"/></pattern></defs>${parts.join('')}${ticks}</svg>`;
}

// 두 좌표 사이 직선 거리(km)
export function distanceKm(a, b) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
