// 답 원문에서 코스별 소요 시간을 뽑는 규칙. 문장은 실제 답의 표현 유형을 본떠 지었다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanText, compileCatalog, extractClaims, mentionFlags, parseDurations } from '../lib/extract.mjs';
import { catalog } from '../lib/build.mjs';

const cat = compileCatalog(catalog);
const claims = (text) => extractClaims(text, cat).claims.map((c) => ({ id: c.course.id ?? c.course, low: c.low, high: c.high, plus: c.plus, oneWay: c.oneWay }));

test('시간 표현: 단일·범위·분·이상', () => {
  const pick = (s) => parseDurations(s).map(({ low, high, plus }) => ({ low, high, plus }));
  assert.deepEqual(pick('약 3시간 30분~4시간'), [{ low: 210, high: 240, plus: false }]);
  assert.deepEqual(pick('4~5시간'), [{ low: 240, high: 300, plus: false }]);
  assert.deepEqual(pick('1시간 반'), [{ low: 90, high: 90, plus: false }]);
  assert.deepEqual(pick('16시간 이상'), [{ low: 960, high: 960, plus: true }]);
  assert.deepEqual(pick('40분'), [{ low: 40, high: 40, plus: false }]);
});

test('같은 문장의 코스 이름에 붙인다', () => {
  assert.deepEqual(claims('설악산 공룡능선은 비선대에서 마등령까지 이어지며 16시간 이상 걸리는 고난도 코스입니다.'), [
    { id: 'seorak-gongryong', low: 960, high: 960, plus: true, oneWay: false },
  ]);
});

test('위쪽 제목 줄의 산 이름과 목록 줄의 코스 이름을 함께 쓴다', () => {
  assert.deepEqual(claims('**태백산**\n- 유일사 코스: 왕복 약 4~5시간, 겨울 눈꽃 명소'), [
    { id: 'taebaek-yuilsa', low: 240, high: 300, plus: false, oneWay: false },
  ]);
});

test('편도 시간은 편도로 표시한다', () => {
  assert.deepEqual(claims('한라산 성판악 코스는 편도 4시간 30분 정도 걸립니다.'), [
    { id: 'halla-seongpanak', low: 270, high: 270, plus: false, oneWay: true },
  ]);
});

test('둘레길은 같은 산의 정상 코스와 구분한다', () => {
  assert.deepEqual(claims('북한산 둘레길 구름정원길은 2시간 30분 코스입니다.').map((c) => c.id), ['bukhan-dulle']);
});

test('구간 시간·교통 시간·사전에 없는 산은 버린다', () => {
  assert.deepEqual(claims('계방산은 운두령에서 출발하면 정상까지 30분 더 걸립니다.'), []);
  assert.deepEqual(claims('서울역에서 버스로 1시간 30분 걸려 들머리에 도착합니다.'), []);
  assert.deepEqual(claims('응봉산은 2시간이면 충분합니다.'), []);
});

test('왕복 비교에서 뺄 시간을 표시한다: 편도·구간·~까지, 여러 산을 나열한 문장', () => {
  const flags = (text) => extractClaims(text, cat).claims.map((c) => ({ id: c.course, oneWay: c.oneWay, partial: c.partial, multi: c.multi }));
  // 여러 산을 한 문장에 나열하고 백운대만 편도로 적은 답(운영 데이터의 표현 유형)
  const list = flags('한강 전망을 즐기며 약 1 ~ 2시간에 다녀올 수 있고, 이후 인왕산 약 2시간, 관악산 약 4시간, 북한산 백운대 편도 약 1시간 30분 순으로 난이도를 높이는 편이 좋아요.');
  assert.deepEqual(list.find((c) => c.id === 'bukhan-baegundae'), { id: 'bukhan-baegundae', oneWay: true, partial: false, multi: true });
  assert.ok(list.length >= 2 && list.every((c) => c.multi), '나열한 산마다 여러 산 문장으로 표시한다');
  assert.equal(flags('북한산 둘레길 1구간으로, 편도 3.1km를 약 1시간 30분에 걷는 초급 코스입니다.')[0].partial, true, '구간');
  assert.equal(flags('태백산 유일사 코스는 천제단까지 약 2시간 걸립니다.')[0].partial, true, '~까지 약');
  // 왕복을 적었거나 한 코스의 경유지만 나열한 문장은 그대로 비교한다
  assert.deepEqual(flags('인왕산은 성곽길을 따라 정상까지 왕복 1시간 30분이면 충분합니다.'), [{ id: 'inwang', oneWay: false, partial: false, multi: false }]);
  assert.equal(flags('불암산 · 상계동 나들이철쭉동산→불암산전망대→공릉산백세문→화랑대역 · 약 2시간 30분')[0].multi, false, '사전에 없는 경유지는 산으로 세지 않는다');
});

test('한 답 안에서 같은 코스는 가장 긴 추정 하나만 남긴다', () => {
  const r = claims('태백산 유일사 코스는 왕복 4시간입니다.\n\n태백산 유일사 코스는 눈이 오면 5시간 넘게 걸립니다.');
  assert.equal(r.length, 1);
  assert.equal(r[0].high, 300);
});

test('답 끝의 참고 문헌 제목 속 시간은 잡지 않는다', () => {
  const text = cleanText('태백산 유일사 코스는 왕복 4시간입니다.\n\n[1] [북한산 백운대 3시간 산행기](https://example.com/a)');
  assert.deepEqual(claims(text).map((c) => c.id), ['taebaek-yuilsa']);
});

test('일몰·입산 시간 언급을 찾는다', () => {
  const f = mentionFlags('해가 빨리 지므로 일몰 시간을 확인하세요. 입산 시간 지정제로 오후 4시까지 입산해야 합니다.');
  assert.ok(f.sunset);
  assert.ok(f.control);
  assert.ok(f.controlClock);
  assert.deepEqual(mentionFlags('경치가 좋습니다.'), { sunset: null, control: null, controlClock: null });
});
