// 첫 화면·발견 페이지·설명문·공유 그림 글의 발견 숫자가 같은 계산(findingsSummary)에서 나오는지.
// 답 문장은 실제 답의 표현 유형(편도 표기, 여러 산을 나열한 문장)을 본떠 지었다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildView, planAll } from '../lib/build.mjs';
import { findingsSummary } from '../lib/findings.mjs';
import { countEn, findingsOgText, questionOgText } from '../lib/og.mjs';
import { fmtDur } from '../lib/plan.mjs';
import { renderFindings, renderHome } from '../lib/render.mjs';

const Q = { slug: 'mountains-hiking-ko', text: '등산하기 가장 좋은 산은 어디인가?' };
const week = (w, answers) => ({
  week: w,
  results: [{ question: Q, week: w, models: {}, entities: [], responses: Object.entries(answers).map(([model, text]) => ({ model, measuredAt: `${w}T03:00:00Z`, text })) }],
});
const SNAP = {
  latestWeek: '2026-12-20',
  questions: [Q],
  category: { name_ko: '산 및 등산로' },
  stale: null,
  weeks: [
    week('2026-12-20', {
      'anthropic/claude-x': '선자령은 대관령마을휴게소에서 순환 약 5시간~6시간 걸립니다.\n\n북한산 백운대는 왕복 3 ~ 5시간 걸리는 코스입니다.',
      'openai/gpt-x': '선자령 순환 코스는 3시간 30분~4시간이면 충분합니다.\n\n한강 전망을 즐기며 약 1 ~ 2시간에 다녀올 수 있고, 이후 인왕산 약 2시간, 관악산 약 4시간, 북한산 백운대 편도 약 1시간 30분 순으로 난이도를 높이는 편이 좋아요.',
    }),
    week('2026-12-13', { 'anthropic/claude-x': '선자령은 대관령마을휴게소에서 순환 약 4시간 걸립니다.' }),
  ],
};
const DATE = '2026-12-26';
const NOW = Date.parse('2026-12-24T01:00:00Z');

test('발견 숫자: 첫 화면·발견 페이지·설명문·공유 그림이 같은 값을 쓴다', () => {
  const view = buildView(SNAP);
  const sum = findingsSummary(view.courses, view.weeks, DATE);
  const { head, multi, changes, rows } = sum;
  assert.ok(head, '가장 크게 갈린 코스가 있다');
  assert.ok(!rows.some((r) => r.id === 'bukhan-baegundae'), '백운대의 편도·여러 산 문장 답은 비교에서 빠져 백운대 행이 없다');
  assert.equal(head.id, 'seonjaryeong');
  assert.equal(head.total, multi);
  assert.equal(changes.length, 1);

  const opts = { date: DATE, pace: 'ai', base: 'https://hasan.example', now: NOW };
  const home = renderHome(view, planAll(view, DATE, 'ai'), opts);
  const find = renderFindings(view, planAll(view, DATE, 'ai'), opts);
  const og = findingsOgText(head, view.weeks, view.latestWeek, DATE);

  assert.ok(home.includes(`AI가 왕복 시간을 두 번 이상 말한 코스 ${head.total}곳 중 ${head.over60}곳`), '첫 화면 위쪽');
  assert.ok(home.includes(`data-fact-split>${head.over60}<small>/${head.total}</small>`), '첫 화면 사실 목록');
  assert.ok(home.includes(`AI가 말한 시간이 지난주와 달라진 코스 ${changes.length}곳`), '첫 화면 바뀐 답');
  assert.ok(find.includes(`<span class="big">${head.over60}</span>곳: AI가 왕복 시간을 두 번 이상 말한 코스 ${head.total}곳`), '발견 페이지 본문');
  assert.ok(find.includes(`AI가 왕복 시간을 두 번 이상 말한 코스 ${head.total}곳 중 ${head.over60}곳은`), '발견 페이지 설명문');
  assert.ok(find.includes(`<title>AI 답변에 따라 출발 마감이 1시간 이상 달라지는 코스 ${head.over60}곳 · ${head.name} ${fmtDur(head.late)} · 하산 시계</title>`), '발견 페이지 제목');
  assert.ok(find.includes(`AI가 말한 시간이 지난주와 달라진 코스 ${changes.length}곳`), '발견 페이지 바뀐 답');
  assert.equal(og.lines[0], `${head.over60} OF ${countEn(head.total, 'TRAIL')}: START TIME SPLITS 1H+`);
  assert.equal(og.big, `+${Math.floor(head.late / 60)}:${String(head.late % 60).padStart(2, '0')} AFTER DARK`);
});

test('공유 그림 글의 영문 수량은 단수·복수를 맞춘다', () => {
  assert.equal(countEn(1, 'AI ANSWER'), '1 AI ANSWER');
  assert.equal(countEn(2, 'AI ANSWER'), '2 AI ANSWERS');
  assert.deepEqual(questionOgText('q-ko', 1, 1, '2026-12-20'), { title: 'AI ANSWER CHECK', big: '1 TRAIL', lines: ['Q-KO', '1 AI ANSWER  WEEK 2026-12-20'] });
  assert.equal(questionOgText('q-ko', 3, 2, '2026-12-20').lines[1], '2 AI ANSWERS  WEEK 2026-12-20');
});
