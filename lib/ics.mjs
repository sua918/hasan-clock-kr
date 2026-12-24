// 출발 마감을 캘린더 일정(.ics, RFC 5545)으로. 시각은 UTC(Z)로 적어 어느 캘린더 앱에서도 같은 순간을 가리키게 한다.
import { fmtClock } from './plan.mjs';

const pad = (n) => String(n).padStart(2, '0');
function utcStamp(ms) {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;
}

// 한국 시간 날짜 + 자정부터의 분 → epoch ms
export function kstToMs(date, minutes) {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d) + (minutes - 540) * 60000;
}

// 75바이트마다 줄을 접고, 쉼표·세미콜론·줄바꿈을 이스케이프한다.
function line(text) {
  const out = [];
  let rest = text;
  while (Buffer.byteLength(rest) > 73) {
    let cut = 73;
    while (Buffer.byteLength(rest.slice(0, cut)) > 73) cut -= 1;
    out.push(rest.slice(0, cut));
    rest = ` ${rest.slice(cut)}`;
  }
  out.push(rest);
  return out.join('\r\n');
}
const escText = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');

export function deadlineIcs({ id, name, date, plan, formula, url, now = Date.now() }) {
  const start = kstToMs(date, plan.possible ? plan.deadline : plan.sunrise);
  const summary = plan.possible ? `출발 마감 ${fmtClock(plan.deadline)} · ${name}` : `${name}: 해 있는 동안 끝낼 수 없는 코스`;
  const desc = `${formula}\n일출 ${fmtClock(plan.sunrise)} · 일몰 ${fmtClock(plan.sunset)}\n출처: GenRank.com(AI 답변), 국립공원공단(입산 시각)\n${url}`;
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//hasan-clock//KO',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${id}-${date}@hasan-clock`,
    `DTSTAMP:${utcStamp(now)}`,
    `DTSTART:${utcStamp(start)}`,
    `DTEND:${utcStamp(start + 15 * 60000)}`,
    line(`SUMMARY:${escText(summary)}`),
    line(`DESCRIPTION:${escText(desc)}`),
    line(`URL:${url}`),
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'TRIGGER:-PT30M',
    line(`DESCRIPTION:${escText(`30분 뒤 ${summary}`)}`),
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}
