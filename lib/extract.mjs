// AI 답 원문에서 산행 소요 시간을 뽑는다. 실행 중 LLM을 부르지 않고 정규식과 코스 사전(catalog/courses.json)만 쓴다.
// 1) 문장마다 'N시간 M분', 'N~M시간', '40분 ~ 1시간', '16시간 이상' 같은 시간 표현을 찾고
// 2) 그 시간 앞쪽(같은 문장 → 같은 문단 앞 문장 → 바로 위 제목 줄)에서 가장 가까운 산·코스 이름을 찾아 코스에 붙인다.
// 3) '왕복 2~3시간 이내의 짧은 코스부터'처럼 특정 코스를 가리키지 않는 일반론과 교통 시간은 버린다.
// 4) 답마다 시간을 비교할 때(findings.mjs) 쓸 수 있는지 표시한다: 다른 길을 말한 시간(other), 코스 지명이 문장·항목 줄에 있는지(named), 거리(km).
import { identified } from './findings.mjs';

// 답 원문의 마크다운·각주·링크를 걷어 화면에 인용할 수 있는 글로 만든다.
export function cleanText(text) {
  return String(text || '')
    .replace(/\\([~()[\]*_#|.-])/g, '$1')
    // 답 끝의 참고 문헌 줄 '[1] [글 제목](주소)': 글 제목의 '2시간 3시간'을 시간으로 잡지 않도록 지운다
    .replace(/^\s*\[\d+\]\s*\[[^\]]*\]\([^)]*\)\s*$/gm, '')
    .replace(/\(\[[^\]]*\]\([^)]*\)\)/g, '')
    .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '$1')
    .replace(/\[(\d+)\](?!\()/g, '')
    .replace(/\[강조 표시 (시작|끝)\]/g, '')
    .replace(/\*\*|__/g, '')
    .replace(/[∼～]/g, '~')
    .replace(/(\d)\s*[–—]\s*(\d)/g, '$1~$2');
}

const NUM = String.raw`(\d+(?:\.\d+)?)`;
// 값 하나: '2시간 30분', '1시간 반', '1.5시간', '40분'
const ONE = String.raw`${NUM}\s*(시간|분)(?:\s*(\d{1,2})\s*분|\s*(반))?`;
// 범위 앞쪽은 단위가 없을 수도 있다: '4~5시간', '4 ~ 4시간 30분'
const RANGE_HEAD = String.raw`${NUM}\s*(시간|분)?(?:\s*(\d{1,2})\s*분|\s*(반))?\s*(?:~|-|에서)\s*`;
const DURATION = new RegExp(String.raw`(?:${RANGE_HEAD})?${ONE}(\s*이상)?`, 'g');

function toMinutes(num, unit, extraMin, half) {
  const n = Number(num);
  if (unit === '분') return n;
  return n * 60 + (extraMin ? Number(extraMin) : 0) + (half ? 30 : 0);
}

// 문장 하나에서 시간 표현 목록. 반환 분 단위 { low, high, plus, index, end, raw }
export function parseDurations(sentence) {
  const out = [];
  DURATION.lastIndex = 0;
  let m;
  while ((m = DURATION.exec(sentence))) {
    const [raw, aNum, aUnit, aMin, aHalf, bNum, bUnit, bMin, bHalf, plus] = m;
    // 'km' 뒤의 숫자 등 시간 단위가 아닌 앞쪽 숫자는 범위로 보지 않는다
    const high = toMinutes(bNum, bUnit, bMin, bHalf);
    let low = high;
    if (aNum != null) {
      const unit = aUnit || bUnit;
      low = toMinutes(aNum, unit, aMin, aHalf);
      if (low > high) low = high;
    }
    out.push({ low, high, plus: Boolean(plus), index: m.index, end: m.index + raw.length, raw: raw.trim() });
  }
  return out;
}

// 특정 코스를 가리키지 않는 일반론
const GENERIC = /(이내|내외|안팎|전후|이하)(의|인)?\s*(짧은|가벼운|완만한)?\s*(코스|산|길)|코스(부터|를 권|로 시작|가 적당|가 좋)|부터 시작|정도의 완만|적당함|처음에는|처음이라면|소요 시간이 짧고|인 코스가|권장|기준으로는/;
// 산행이 아닌 이동·대기 시간
const TRAVEL = /(버스|차로|자동차|승용차|도보|역에서|운행|대기|배차|셔틀|드라이브|비행|KTX|기차|이동)\S{0,4}\s*(약\s*)?$/;
const ONE_WAY = /편도/;
// 왕복이 아닐 수 있는 시간: 시간 앞에 '구간'이 있거나 '~까지 (약)' 바로 뒤에 오는 시간(앞에 '왕복'이 있으면 왕복으로 본다)
const PART_BEFORE = /구간|까지\s*(약\s*)?$/;
const ROUND = /왕복/;
// '정상까지 약 1km(30~40분)'처럼 문장에 장소 '~까지'가 있고 '왕복'이 없으며 시간 앞에 돌아오는 말도 없으면 한쪽 방향 시간으로 본다
// '오후 3시까지', '4시간까지'처럼 시각·시간 뒤의 '까지'는 장소가 아니어서 뺀다
const TO_POINT = /까지/;
const TIME_UNTIL = /\d+\s*(시간|시|분)\s*까지/g;
const ROUND_TRIP = /왕복|순환|다녀오|돌아오|돌아 오|되돌아|원점|내려오/;
// '연주대 코스 대신 숲길을 선택하면 2~3시간': 산·코스 이름 뒤에 다른 길을 고르는 말이 오면 그 시간은 그 코스 시간이 아니다
const OTHER_WAY = /대신|말고/;
// '1~2시간 코스 다양': 산의 여러 코스를 묶어 말한 시간
const MANY_COURSES = /코스\s*(가\s*)?다양|다양한\s*코스|여러\s*(갈래|코스)/;
const KM = /(\d+(?:\.\d+)?)\s*km/gi;
const isItem = (line) => /^\s*([-*•|]|\d+[.)])/.test(line);
// 코스 전체가 아닌 일부 구간 시간
const PARTIAL = /더\s*걸|남고|남아|남았|구간(이|은)\s*약|오르막 구간|하산 구간/;

function sentencesOf(line) {
  // 문장 끝(. ! ?) 뒤 공백에서 나눈다. 숫자 소수점(7.5km)은 뒤에 공백이 없어 나뉘지 않는다.
  const parts = [];
  let start = 0;
  const re = /[.!?。](?=\s)/g;
  let m;
  while ((m = re.exec(line))) {
    parts.push({ text: line.slice(start, m.index + 1), start });
    start = m.index + 1;
  }
  if (start < line.length) parts.push({ text: line.slice(start), start });
  return parts.filter((p) => p.text.trim());
}

const isHeading = (line) => /^\s*#{1,6}\s/.test(line) || /^\s*(?:\d+\.\s*)?\*\*[^*]+\*\*\s*[:：]?\s*$/.test(line);
const isSeparator = (line) => /^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line) || /^\s*\|?\s*:?-{3,}/.test(line);

const COMMON_WORDS = new Set(['정상', '왕복', '방향', '순환', '코스']);

export function compileCatalog(catalog) {
  const mountains = new Map(catalog.mountains.map((m) => [m.name, m]));
  const strong = []; // [이름, {kind, mountain, course}]
  for (const m of catalog.mountains) for (const a of m.aliases) strong.push([a, { kind: 'mountain', mountain: m.name }]);
  for (const c of catalog.courses) for (const a of c.aliases || []) strong.push([a, { kind: 'course', mountain: c.mountain, course: c.id }]);
  strong.sort((a, b) => b[0].length - a[0].length);
  const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(strong.map(([a]) => escape(a)).join('|'), 'g');
  const lookup = new Map(strong);
  // 시간 표현을 붙이지는 않지만 '모르는 산'으로 보지 않을 이름(코스 단서, 봉우리)
  const known = new Set([...lookup.keys(), ...catalog.courses.flatMap((c) => c.hints || []), ...catalog.mountains.flatMap((m) => m.peaks || [])]);
  const byMountain = new Map();
  for (const c of catalog.courses) {
    if (!byMountain.has(c.mountain)) byMountain.set(c.mountain, []);
    byMountain.get(c.mountain).push(c);
  }
  // 코스 지명: 코스 별칭·단서와 코스 이름의 낱말(산 이름과 '정상'·'왕복' 같은 일반 낱말은 뺀다)
  const places = new Map();
  for (const c of catalog.courses) {
    const words = c.name.split(/[\s→·]+/).filter((w) => w && w !== c.mountain && !COMMON_WORDS.has(w));
    places.set(c.id, [...new Set([...(c.aliases || []), ...(c.hints || []), ...words])]);
  }
  return { mountains, re, lookup, known, byMountain, places, courses: new Map(catalog.courses.map((c) => [c.id, c])) };
}

// 사전에 없는 산 이름(예: '응봉산:')이 사전의 산보다 시간 표현에 더 가까우면 그 시간은 버린다.
const PEAK = /([가-힣]{1,4}(?:산|봉))(?=[^가-힣]|$)/g;
const NOT_PEAK = new Set(['등산', '하산', '입산', '화산', '야산', '설산', '명산', '고산', '근교산', '겨울산', '정상봉', '봉']);
function lastUnknownPeak(cat, text) {
  let last = -1;
  PEAK.lastIndex = 0;
  let m;
  while ((m = PEAK.exec(text))) {
    const word = m[1];
    if (NOT_PEAK.has(word)) continue;
    // 사전 이름의 일부이거나 사전 이름을 포함하면 아는 산이다
    let known = false;
    for (const name of cat.known) if (name.includes(word) || word.includes(name)) known = true;
    if (!known) last = m.index;
  }
  return last;
}

// 문장 하나에 나온 사전의 산 수. 둘 이상이면 시간이 어느 산 것인지 문장만으로 정하기 어렵다.
// 사전에 없는 이름(새봉, 공릉산)은 한 코스의 경유지로 자주 나와 세지 않는다.
function mountainsIn(cat, text) {
  return new Set(mentions(cat, text).map((x) => x.mountain)).size;
}

/**
 * 그 코스를 가리킨다고 볼 수 있는 글인지(문장 + 항목 줄이면 그 줄).
 * 코스 지명(들머리·목적지·코스 이름)이 있어야 한다. 코스가 하나뿐인 산은 '계방산 코스'도 코스 지명으로 본다.
 * 위 제목 줄에서만 산·코스를 찾은 시간과 '코스 다양'처럼 여러 코스를 묶은 시간은 가리키지 않는다고 본다.
 */
function namesCourse(cat, courseId, text) {
  if (MANY_COURSES.test(text)) return false;
  const course = cat.courses.get(courseId);
  const places = cat.places.get(courseId) || [];
  if (places.some((p) => text.includes(p))) return true;
  const aliases = cat.mountains.get(course.mountain).aliases;
  // 코스 지명이 사전에 없는 코스(금련산)는 산 이름으로 본다
  if (!places.length) return aliases.some((a) => text.includes(a));
  // 코스가 하나뿐인 산은 '계방산 코스'처럼 산 이름 바로 뒤에 '코스'가 붙은 말도 그 코스로 본다('청계산 · 618m · 2시간' 같은 산 소개는 보지 않는다)
  const single = (cat.byMountain.get(course.mountain) || []).length === 1;
  return single && aliases.some((a) => new RegExp(`${a}\\s*(등산\\s*)?코스`).test(text));
}

// 시간 표현에 가장 가까운 거리(km). 없으면 null
function nearestKm(text, d) {
  let best = null;
  KM.lastIndex = 0;
  let m;
  while ((m = KM.exec(text))) {
    const dist = m.index < d.index ? d.index - m.index : m.index - d.end;
    if (!best || dist < best.dist) best = { km: Number(m[1]), dist };
  }
  return best ? best.km : null;
}

function mentions(cat, text) {
  const out = [];
  cat.re.lastIndex = 0;
  let m;
  while ((m = cat.re.exec(text))) out.push({ name: m[0], index: m.index, ...cat.lookup.get(m[0]) });
  return out;
}

// 산 이름이 잡혔을 때 같은 범위(context) 안의 코스 단서로 코스를 고른다. 없으면 그 산의 기본 코스.
function resolveCourse(cat, mountain, context) {
  const list = cat.byMountain.get(mountain) || [];
  let best = null;
  for (const c of list) {
    for (const a of [...(c.aliases || []), ...(c.hints || [])]) {
      if (a && context.includes(a) && (!best || a.length > best.len)) best = { id: c.id, len: a.length };
    }
  }
  if (best) return best.id;
  return list.find((c) => c.default)?.id || null;
}

/**
 * 답 하나에서 코스별 소요 시간 주장 목록.
 * 반환: [{ course, low, high, plus, oneWay, partial, multi, other, named, km, sentence, raw }]
 */
export function extractClaims(text, cat) {
  const lines = cleanText(text).split('\n');
  const claims = [];
  const unmatched = [];
  lines.forEach((line, li) => {
    const sents = sentencesOf(line);
    sents.forEach((s, si) => {
      const durations = parseDurations(s.text);
      if (!durations.length) return;
      if (GENERIC.test(s.text) || PARTIAL.test(s.text)) return;
      // 위쪽 문맥: 같은 줄의 앞 문장들, 위 줄들(제목 줄을 만나면 거기까지, 구분선이면 멈춤, 최대 8줄)
      const above = [];
      for (let k = si - 1; k >= 0; k--) above.push(sents[k].text);
      for (let k = li - 1, n = 0; k >= 0 && n < 8; k--, n++) {
        if (isSeparator(lines[k])) break;
        above.push(lines[k]);
        if (isHeading(lines[k])) break;
      }
      for (const d of durations) {
        const before = s.text.slice(0, d.index);
        if (TRAVEL.test(before)) continue;
        if (d.high < 15 || d.high > 24 * 60) continue;
        let hit = mentions(cat, before).at(-1) || null;
        const unknownAt = lastUnknownPeak(cat, before);
        if (unknownAt >= 0 && (!hit || unknownAt > hit.index)) {
          unmatched.push(s.text.trim());
          continue;
        }
        let context = s.text;
        // 같은 문장 앞쪽에서 찾은 이름과 시간 사이(못 찾았으면 시간 앞 전체)에 '대신'·'말고'가 있는지
        const other = OTHER_WAY.test(hit ? before.slice(hit.index) : before);
        if (!hit) {
          // 같은 문장 뒤쪽 가까운 곳(30자 이내)
          const after = mentions(cat, s.text.slice(d.end)).find((x) => x.index <= 30);
          if (after) hit = after;
        }
        if (!hit) {
          for (const t of above) {
            const found = mentions(cat, t).at(-1);
            if (found) {
              hit = found;
              context = `${t}\n${s.text}`;
              break;
            }
          }
        }
        if (!hit) {
          unmatched.push(s.text.trim());
          continue;
        }
        const course = hit.kind === 'course' ? hit.course : resolveCourse(cat, hit.mountain, `${above.slice(0, 3).join('\n')}\n${context}`);
        if (!course) {
          unmatched.push(s.text.trim());
          continue;
        }
        const near = s.text.slice(Math.max(0, d.index - 25), d.index);
        claims.push({
          course,
          low: d.low,
          high: d.high,
          plus: d.plus,
          oneWay: ONE_WAY.test(near),
          // 아래 값들이 참이면 왕복 시간 비교(findings.mjs)에서 뺀다
          partial: (PART_BEFORE.test(before) && !ROUND.test(near)) || (TO_POINT.test(s.text.replace(TIME_UNTIL, '')) && !ROUND.test(s.text) && !ROUND_TRIP.test(before)),
          multi: mountainsIn(cat, s.text) >= 2,
          other,
          // 아래 값이 거짓이면 그 코스 시간인지 문장만으로 알 수 없어 비교와 대표 판정에서 뺀다
          named: namesCourse(cat, course, isItem(line) ? line : s.text),
          km: nearestKm(s.text, d),
          sentence: s.text.trim(),
          raw: d.raw,
        });
      }
    });
  });
  // 한 답 안에서 같은 코스는 하나만 남긴다(같은 숫자를 표와 본문에 되풀이하는 답이 많다).
  // 그 코스를 가리키는 추정(identified)을 먼저, 그중 가장 긴 추정을 고른다.
  const best = new Map();
  const total = (c) => (c.oneWay ? c.high * 2 : c.high);
  for (const c of claims) {
    const prev = best.get(c.course);
    if (!prev || identified(c) > identified(prev) || (identified(c) === identified(prev) && total(c) > total(prev))) best.set(c.course, c);
  }
  return { claims: [...best.values()], unmatched };
}

// 인용문: 시간 표현을 가운데 두고 120자 안으로 자른다.
export function quoteOf(sentence, raw, max = 120) {
  const s = sentence
    .replace(/^\s*[-*•]\s*/, '')
    .replace(/^\s*#+\s*/, '')
    .replace(/\s*\|\s*/g, ' · ')
    .replace(/^\s*·\s*|\s*·\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (s.length <= max) return s;
  const at = Math.max(0, s.indexOf(raw));
  let start = Math.max(0, at - Math.floor(max / 2));
  const end = Math.min(s.length, start + max);
  start = Math.max(0, end - max);
  return `${start > 0 ? '…' : ''}${s.slice(start, end).trim()}${end < s.length ? '…' : ''}`;
}

// 답 하나가 일몰·입산 통제를 언급했는지(첫 화면 사실 숫자에 쓰는 기준)
export const SUNSET_RE = /일몰\s*(시간|시각|전|이\s*빨|을\s*확인|까지)|해가?\s*(빨리|일찍)?\s*(지기|지므로|지니|지면|지는\s*시간)|어두워지기|일몰이\s*빨/;
export const CONTROL_RE = /입산\s*(가능\s*)?(시간|마감|시각)|입산시간\s*지정|입산\s*(통제|제한)\s*시간|탐방\s*(통제|제한)\s*시간|통제\s*시간/;
// 실제 입산 마감 시각(몇 시)까지 적었는지
export const CONTROL_CLOCK_RE = /(\d{1,2})\s*(시|:\d{2})[^.\n]{0,15}(입산|통제|마감)|(입산|통제|마감)[^.\n]{0,15}(\d{1,2})\s*(시|:\d{2})/;

export function mentionFlags(text) {
  const t = cleanText(text);
  const pick = (re) => {
    const s = t.split(/(?<=[.!?。])\s+|\n+/).find((x) => re.test(x));
    return s ? s.trim() : null;
  };
  return { sunset: pick(SUNSET_RE), control: pick(CONTROL_RE), controlClock: pick(CONTROL_CLOCK_RE) };
}
