// 저장한 GenRank 답 묶음(getSnapshot) + 코스 사전 → 화면에 쓰는 자료.
// 코스 카드, 사실 숫자와 근거 답 목록을 여기서 모두 API 응답으로 계산한다(화면 숫자를 코드에 적어 두지 않는다).
import { readFileSync } from 'node:fs';
import { compileCatalog, extractClaims, mentionFlags, quoteOf } from './extract.mjs';
import { genrankUrl } from './genrank.mjs';
import { cardOrder, planCourse } from './plan.mjs';

export const catalog = JSON.parse(readFileSync(new URL('../catalog/courses.json', import.meta.url), 'utf8'));
const compiled = compileCatalog(catalog);

// 화면에 쓰는 AI 서비스 이름(GenRank.com 질문 페이지의 표기와 맞춘다)
export const MODEL_NAMES = [
  [/^anthropic\//, 'Claude'],
  [/^openai\//, 'ChatGPT'],
  [/^google\/gemini/, 'Gemini'],
  [/google-ai-overview/, '구글 AI 개요'],
  [/google-ai-mode/, '구글 AI 모드'],
  [/naver-ai-mode/, '네이버 AI탭'],
  [/naver-ai-overview/, '네이버 AI 브리핑'],
  [/copilot/, 'Copilot'],
  [/perplexity/, 'Perplexity'],
];
export function modelName(id, models = {}) {
  for (const [re, name] of MODEL_NAMES) if (re.test(id)) return name;
  return models[id]?.name || id;
}

const totalOf = (c) => (c.oneWay ? c.high * 2 : c.high);

// 같은 snapshot이면 다시 계산하지 않는다.
const memo = new WeakMap();

export function buildView(snap) {
  if (memo.has(snap)) return memo.get(snap);
  const questionText = new Map(snap.questions.map((q) => [q.slug, q.text]));
  const entitySlug = new Map();
  const answers = [];
  for (const wk of snap.weeks) {
    for (const r of wk.results) {
      for (const e of r.entities) if (!entitySlug.has(e.name)) entitySlug.set(e.name, e.slug);
      for (const resp of r.responses) {
        const { claims } = extractClaims(resp.text, compiled);
        answers.push({
          week: wk.week,
          slug: r.question.slug,
          question: questionText.get(r.question.slug) || r.question.text,
          model: resp.model,
          modelName: modelName(resp.model, r.models),
          measuredAt: resp.measuredAt,
          flags: mentionFlags(resp.text),
          claims: claims.map((c) => ({ ...c, quote: quoteOf(c.sentence, c.raw), total: totalOf(c) })),
        });
      }
    }
  }

  const latest = answers.filter((a) => a.week === snap.latestWeek);
  const courseMap = new Map();
  for (const a of answers) {
    for (const c of a.claims) {
      if (!courseMap.has(c.course)) courseMap.set(c.course, { latest: [], older: [] });
      const item = { ...c, week: a.week, slug: a.slug, question: a.question, model: a.model, modelName: a.modelName };
      courseMap.get(c.course)[a.week === snap.latestWeek ? 'latest' : 'older'].push(item);
    }
  }
  const courses = [];
  for (const [id, v] of courseMap) {
    const course = compiled.courses.get(id);
    const mountain = compiled.mountains.get(course.mountain);
    v.latest.sort((a, b) => b.total - a.total);
    v.older.sort((a, b) => (a.week < b.week ? 1 : a.week > b.week ? -1 : b.total - a.total));
    const basis = v.latest.length ? v.latest : v.older;
    const top = basis[0];
    courses.push({
      id,
      course,
      mountain: course.mountain,
      park: mountain?.park || null,
      entityUrl: entitySlug.has(course.mountain) ? genrankUrl.entity(entitySlug.get(course.mountain)) : null,
      thisWeek: v.latest.length > 0,
      latest: v.latest,
      older: v.older,
      estimate: { minutes: top.total, model: top.modelName, oneWay: top.oneWay, plus: top.plus, week: top.week, low: Math.min(...basis.map((x) => (x.oneWay ? x.low * 2 : x.low))) },
    });
  }

  // 같은 코스를 두 곳 이상의 AI가 말했을 때 가장 크게 갈린 코스. 짧은 산책로의 차이보다 출발 시각이 걸린 하루 산행(가장 긴 추정 4~8시간)만 본다.
  let spread = null;
  for (const c of courses.filter((x) => x.thisWeek)) {
    const byModel = new Map();
    for (const q of c.latest) if (!byModel.has(q.model) || byModel.get(q.model).total < q.total) byModel.set(q.model, q);
    if (byModel.size < 2) continue;
    const list = [...byModel.values()].sort((a, b) => a.total - b.total);
    if (list.at(-1).total < 240 || list.at(-1).total > 480) continue;
    const gap = list.at(-1).total - list[0].total;
    if (!spread || gap > spread.gap) spread = { id: c.id, name: `${c.mountain} ${c.course.name}`, gap, min: list[0], max: list.at(-1) };
  }

  const view = {
    latestWeek: snap.latestWeek,
    weeks: snap.weeks.map((w) => w.week),
    stale: snap.stale,
    category: snap.category,
    questions: snap.questions.map((q) => ({ ...q, url: genrankUrl.question(q.slug), answers: latest.filter((a) => a.slug === q.slug) })),
    answers,
    latest,
    courses,
    facts: {
      answers: latest.length,
      questions: new Set(latest.map((a) => a.slug)).size,
      models: [...new Set(latest.map((a) => a.modelName))],
      withDuration: latest.filter((a) => a.claims.length).length,
      sunset: latest.filter((a) => a.flags.sunset),
      control: latest.filter((a) => a.flags.control),
      controlClock: latest.filter((a) => a.flags.controlClock),
      all: { answers: answers.length, weeks: snap.weeks.length, sunset: answers.filter((a) => a.flags.sunset), control: answers.filter((a) => a.flags.control), controlClock: answers.filter((a) => a.flags.controlClock) },
      spread,
    },
  };
  memo.set(snap, view);
  return view;
}

// 날짜·걸음에 따라 바뀌는 부분(서버 첫 화면과 같은 계산을 브라우저도 plan.mjs로 한다)
export function planAll(view, date, pace) {
  const rows = view.courses.map((c) => ({ ...c, plan: planCourse(c.course, c.estimate, date, pace) }));
  // 정렬: 해 있는 동안 불가 → 출발 시간이 빠듯한 코스 → 여유 있는 코스. 순위가 아니라 '먼저 챙길 코스' 순서다.
  const key = (r) => cardOrder(r.plan);
  rows.sort((a, b) => (a.thisWeek === b.thisWeek ? key(a) - key(b) : a.thisWeek ? -1 : 1));
  const current = rows.filter((r) => r.thisWeek);
  return {
    rows,
    impossible: current.filter((r) => !r.plan.possible),
    controlFirst: current.filter((r) => r.plan.possible && r.plan.limitedBy === 'control'),
    current,
  };
}
