// og:image(1200×630 PNG)를 외부 의존성 없이 만든다. 출발 마감 시각과 하루 일조 막대를 그린다.
// 글꼴은 5×7 픽셀 글꼴(영문 대문자·숫자)이라 코스 이름은 catalog의 영문 표기(en)를 쓴다.
import { deflateSync } from 'node:zlib';

const W = 1200;
const H = 630;
const C = { paper: [242, 237, 227], ink: [29, 33, 39], sub: [95, 90, 80], day: [240, 195, 109], night: [58, 65, 78], hike: [196, 71, 26], warn: [179, 38, 30] };

export const FONT = {
  0: '01110100011001110101110011000101110', 1: '00100011000010000100001000010001110', 2: '01110100010000100010001000100011111',
  3: '11110000010000101110000010000111110', 4: '00010001100101010010111110001000010', 5: '11111100001111000001000011000101110',
  6: '00110010001000011110100011000101110', 7: '11111000010001000100010000100001000', 8: '01110100011000101110100011000101110',
  9: '01110100011000101111000010001001100', A: '01110100011000111111100011000110001', B: '11110100011000111110100011000111110',
  C: '01110100011000010000100001000101110', D: '11100100101000110001100011001011100', E: '11111100001000011110100001000011111',
  F: '11111100001000011110100001000010000', G: '01110100011000010111100011000101111', H: '10001100011000111111100011000110001',
  I: '01110001000010000100001000010001110', J: '00111000100001000010000101001001100', K: '10001100101010011000101001001010001',
  L: '10000100001000010000100001000011111', M: '10001110111010110101100011000110001', N: '10001110011010110011100011000110001',
  O: '01110100011000110001100011000101110', P: '11110100011000111110100001000010000', Q: '01110100011000110001101011001001101',
  R: '11110100011000111110101001001010001', S: '01111100001000001110000010000111110', T: '11111001000010000100001000010000100',
  U: '10001100011000110001100011000101110', V: '10001100011000110001100010101000100', W: '10001100011000110101101011010101010',
  X: '10001100010101000100010101000110001', Y: '10001100010101000100001000010000100', Z: '11111000010001000100010001000011111',
  ':': '00000011000110000000011000110000000', '.': '00000000000000000000000000110001100', '/': '00001000100001000100010000100010000',
  '-': '00000000000000011111000000000000000', '+': '00000001000010011111001000010000000', '~': '00000000000100010101010001000000000', ' ': '00000000000000000000000000000000000',
};

function canvas(bg) {
  const px = Buffer.alloc(W * H * 3);
  for (let i = 0; i < W * H; i++) px.set(bg, i * 3);
  return {
    px,
    rect(x, y, w, h, c) {
      x = Math.round(x);
      y = Math.round(y);
      for (let yy = Math.max(0, y); yy < Math.min(H, y + Math.round(h)); yy++)
        for (let xx = Math.max(0, x); xx < Math.min(W, x + Math.round(w)); xx++) px.set(c, (yy * W + xx) * 3);
    },
  };
}

// 날짜와 출발 마감 글자의 위치(x, y, 글자 배율). 테스트가 그림에서 글자를 읽을 때도 쓴다.
export const OG_TEXT = { date: { x: 70, y: 118, s: 4 }, deadline: { x: 70, y: 225, s: 22 }, notInDaylight: { x: 70, y: 200, s: 11 }, daylight: { x: 70, y: 560, s: 4 } };

export const textWidth = (text, s) => String(text).length * 6 * s - s;
// 글자 줄이 들어갈 폭: 좌우 여백 70px를 뺀 캔버스 폭
export const TEXT_MAX_W = W - 140;

/** 줄이 폭 안에 들어가도록 배율을 줄인다(최소 3). 최소 배율로도 넘치면 뒤를 자른다. */
export function fitText(text, s, maxWidth = TEXT_MAX_W, min = 3) {
  let t = String(text);
  while (s > min && textWidth(t, s) > maxWidth) s -= 1;
  while (t.length > 1 && textWidth(t, s) > maxWidth) t = t.slice(0, -1);
  return { text: t.trimEnd(), s };
}
function drawFit(cv, text, x, y, s, c) {
  const f = fitText(text, s, W - 70 - x);
  drawText(cv, f.text, x, y, f.s, c);
}
function drawText(cv, text, x, y, s, c) {
  for (const ch of String(text).toUpperCase()) {
    const g = FONT[ch] || FONT[' '];
    for (let i = 0; i < 35; i++) if (g[i] === '1') cv.rect(x + (i % 5) * s, y + Math.floor(i / 5) * s, s, s, c);
    x += 6 * s;
  }
}

const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(buf) {
  let c = -1;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encode(px) {
  const raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0; y < H; y++) px.copy(raw, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.round(m) % 60).padStart(2, '0')}`;

/**
 * plan: lib/plan.mjs planCourse 결과(없으면 첫 화면용 그림), name: 영문 코스 이름, date: YYYY-MM-DD
 */
export function renderOgPng({ plan = null, name = 'HASAN CLOCK', date = '', facts = null } = {}) {
  const cv = canvas(C.paper);
  cv.rect(0, 0, W, 14, C.ink);
  drawFit(cv, name, 70, 60, 6, C.ink);
  if (date) drawText(cv, date, OG_TEXT.date.x, OG_TEXT.date.y, OG_TEXT.date.s, C.sub);
  if (plan) {
    if (plan.possible) {
      drawText(cv, 'LATEST START', 70, 170, 5, C.sub);
      drawText(cv, clock(plan.deadline), OG_TEXT.deadline.x, OG_TEXT.deadline.y, OG_TEXT.deadline.s, C.ink);
    } else {
      drawText(cv, 'NOT IN DAYLIGHT', OG_TEXT.notInDaylight.x, OG_TEXT.notInDaylight.y, OG_TEXT.notInDaylight.s, C.warn);
    }
  } else if (facts) {
    drawText(cv, 'LATEST START TIMES', 70, 170, 7, C.ink);
    drawFit(cv, facts, 70, 250, 5, C.sub);
  }
  // 일조 막대 04~20시
  const x0 = 70;
  const bw = W - 140;
  const x = (m) => x0 + Math.max(0, Math.min(1, (m - 240) / 960)) * bw;
  const y = 430;
  const sunrise = plan?.sunrise ?? 465;
  const sunset = plan?.sunset ?? 1038;
  cv.rect(x0, y, bw, 60, C.night);
  cv.rect(x(sunrise), y, x(sunset) - x(sunrise), 60, C.day);
  if (plan?.possible) {
    cv.rect(x(plan.deadline), y + 16, x(plan.deadline + plan.duration) - x(plan.deadline), 28, C.hike);
    cv.rect(x(plan.deadline) - 3, y - 20, 6, 100, C.ink);
  } else if (plan) {
    for (let px = x(plan.earliest); px < x0 + bw; px += 30) cv.rect(px, y + 16, Math.min(15, x0 + bw - px), 28, C.warn);
  }
  for (const h of [6, 9, 12, 15, 18]) drawText(cv, String(h), x(h * 60) - textWidth(String(h), 4) / 2, y + 80, 4, C.sub);
  // 해 있는 시간(일출-일몰). 'SUN'은 요일(일요일)로 읽힐 수 있어 DAYLIGHT로 적는다.
  drawText(cv, `DAYLIGHT ${clock(sunrise)}-${clock(sunset)}`, OG_TEXT.daylight.x, OG_TEXT.daylight.y, OG_TEXT.daylight.s, C.ink);
  const src = 'SOURCE: GENRANK.COM';
  drawText(cv, src, W - 70 - textWidth(src, 4), 560, 4, C.ink);
  return encode(cv.px);
}

/**
 * 글자 중심 공유 그림(발견 페이지, 질문 페이지). 영문 대문자·숫자 픽셀 글꼴만 쓴다.
 * title: 위 제목, big: 가운데 큰 글자, bigColor: 'warn' | 'ink', lines: 아래 작은 줄들
 */
export function renderOgText({ title = 'HASAN CLOCK', big = '', bigColor = 'ink', lines = [], date = '' } = {}) {
  const cv = canvas(C.paper);
  cv.rect(0, 0, W, 14, C.ink);
  drawFit(cv, title, 70, 60, 6, C.ink);
  if (date) drawText(cv, date, OG_TEXT.date.x, OG_TEXT.date.y, OG_TEXT.date.s, C.sub);
  if (big) {
    drawFit(cv, big, 70, 190, 22, C[bigColor] || C.ink);
  }
  lines.slice(0, 3).forEach((line, i) => drawFit(cv, line, 70, 400 + i * 48, 4, i ? C.sub : C.ink));
  const src = 'SOURCE: GENRANK.COM';
  drawText(cv, src, W - 70 - textWidth(src, 4), 560, 4, C.ink);
  return encode(cv.px);
}

// 영문 수량: 1 AI ANSWER, 2 AI ANSWERS
export const countEn = (n, word) => `${n} ${word}${n === 1 ? '' : 'S'}`;

/** 발견 공유 그림 글(head: lib/findings.mjs findingsSummary().head, 발견 페이지와 같은 계산) */
export function findingsOgText(head, weeks, latestWeek, date) {
  const h = Math.floor(head.late / 60);
  const mm = String(head.late % 60).padStart(2, '0');
  const first = weeks.at(-1);
  return {
    title: 'SAME TRAIL  DIFFERENT AI ANSWERS',
    date,
    big: `+${h}:${mm} AFTER DARK`,
    bigColor: 'warn',
    lines: [`${head.over60} OF ${countEn(head.total, 'TRAIL')}: START TIME SPLITS 1H+`, head.course.en, first === latestWeek ? `WEEK ${latestWeek}` : `WEEKS ${first} TO ${latestWeek}`],
  };
}

/** 질문 페이지 공유 그림 글 */
export function questionOgText(slug, trails, answers, week) {
  return { title: 'AI ANSWER CHECK', big: countEn(trails, 'TRAIL'), lines: [slug.toUpperCase(), `${countEn(answers, 'AI ANSWER')}  WEEK ${week}`] };
}
