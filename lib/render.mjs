// 서버 렌더링 HTML. 카드 내용, 판정, 사실 숫자는 모두 첫 HTML에 글로 들어간다.
// 브라우저(public/app.js)는 날짜·걸음·위치를 바꿀 때 같은 계산(lib/plan.mjs)으로 일부만 고쳐 쓴다.
import { addDays, cardKind, dateKo, fmtClock, fmtDur, formulaText, kstNow, PACES, timelineSvg, verdictText, weekdayKo, windowText } from './plan.mjs';
import { catalog } from './build.mjs';
import { genrankUrl } from './genrank.mjs';
import { bigDur, claimDur, claimWho, findingsSummary, gapText, headlineHtml, nextWeek, shiftText } from './findings.mjs';

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
}

// 2026-12-20 → '12월 20일'
export function weekKo(week) {
  const [, m, d] = week.split('-').map(Number);
  return `${m}월 ${d}일`;
}
const weekShort = (week) => week.slice(5).replace('-', '/').replace(/^0/, '').replace('/0', '/');

export const coursePath = (id) => `/course/${encodeURIComponent(id)}`;
export const mountainPath = (name) => `/mountain/${encodeURIComponent(name)}`;
export const questionPath = (slug) => `/question/${encodeURIComponent(slug)}`;
export const CATEGORY_PATH = '/category/places-travel-mountains';
export const FINDINGS_PATH = '/findings';

// 발견(답마다 갈린 코스)은 날짜·걸음에 따라 출발 마감이 달라지므로 화면을 그릴 때마다 계산한다(lib/findings.mjs findingsSummary).
const summaryOf = (view, date, pace = 'ai') => findingsSummary(view.courses, view.weeks, date, pace);
const headlineOf = (view, date, pace = 'ai') => summaryOf(view, date, pace).head;

// 다시 올 이유: 이번 측정에서 답이 바뀐 코스와 다음 측정일. 출발 마감 변화(data-change-shift)는 브라우저가 날짜·걸음에 맞춰 다시 쓴다.
function changesHtml(view, date, pace) {
  const list = summaryOf(view, date, pace).changes;
  const next = `다음 측정 ${esc(dateKo(nextWeek(view.latestWeek)))}`;
  if (!list.length) return `<p class="changes"><b>${esc(weekKo(view.latestWeek))} 측정에서 AI가 말한 시간이 지난주와 달라진 코스 없음</b> · ${next}</p>`;
  const c = list[0];
  return `<p class="changes"><b>${esc(weekKo(view.latestWeek))} 측정에서 AI가 말한 시간이 지난주와 달라진 코스 ${list.length}곳</b> · <a href="#c-${esc(c.id)}">${esc(c.name)}</a> ${esc(claimDur(c.before))}→${esc(claimDur(c.after))}<span data-change-shift>${shiftText(c.shift)}</span> · ${next} · <a href="${FINDINGS_PATH}#changes">모두 보기</a></p>`;
}

function withQuery(path, date, pace) {
  const p = new URLSearchParams();
  if (date) p.set('date', date);
  if (pace && pace !== 'ai') p.set('pace', pace);
  const q = p.toString();
  return q ? `${path}?${q}` : path;
}

// 공유 미리보기(og:url, og:image)에 붙이는 날짜·걸음. 날짜는 주소에 명시된 경우(dateFixed)에만 붙여,
// 메신저가 다른 날 다시 수집해도 그림 날짜가 제목과 같게 한다. 걸음은 AI 추정이면 붙이지 않는다.
const shareQuery = (date, pace, dateFixed) => withQuery('', dateFixed ? date : null, pace);

const ICON = {
  bell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z M10 20a2 2 0 0 0 4 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  cal: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5.5" width="16" height="14" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" stroke="currentColor" stroke-width="1.8"/></svg>',
  share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M5 13v6h14v-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="10" r="2.3" fill="currentColor"/></svg>',
  out: '<svg viewBox="0 0 24 24" aria-hidden="true" class="out"><path d="M9 5h10v10M19 5 8 16" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  ridge: '<svg viewBox="0 0 64 28" aria-hidden="true" class="ridge"><circle cx="44" cy="15" r="6.5" fill="var(--hike)"/><path d="M0 28 14 11l7 7 10-12 11 13 6-5 16 14z" fill="var(--ink)"/></svg>',
};

const CSS = `
:root{color-scheme:light;--paper:#f2ede3;--card:#fbf8f2;--ink:#1d2127;--sub:#5f5a50;--rule:#d9d0bf;--day:#f0c36d;--night:#3a414e;--hike:#c4471a;--warn:#b3261e;--ctl:#1d2127;--ok:#1d2127;--serif:"Noto Serif KR","Nanum Myeongjo",serif;--sans:"Pretendard","Apple SD Gothic Neo","Malgun Gothic",system-ui,sans-serif}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.6 var(--sans);word-break:keep-all;overflow-wrap:anywhere}
a{color:inherit;text-decoration-thickness:1px;text-underline-offset:.2em}
a:hover{color:var(--hike)}
svg{display:block}
.out{display:inline-block;width:.8em;height:.8em;vertical-align:-.05em;margin-left:.15em}
.wrap{max-width:44rem;margin:0 auto;padding:0 1.1rem}
.top{display:flex;align-items:center;justify-content:space-between;gap:.8rem;padding:.7rem 0 .55rem;border-bottom:2px solid var(--ink)}
.brand{display:flex;align-items:center;gap:.55rem;text-decoration:none;font:800 1.32rem/1 var(--serif);letter-spacing:-.02em}
.ridge{width:42px;height:19px}
.src{font-size:.78rem;color:var(--sub);text-align:right;line-height:1.35}
.src a{color:var(--ink);font-weight:600}
h1.lede{font:700 1.06rem/1.42 var(--sans);letter-spacing:-.01em;margin:.6rem 0 .45rem}
h1.lede .who{color:var(--hike)}
.topfact{display:grid;grid-template-columns:auto 1fr;align-items:center;gap:.2rem .7rem;margin:0 0 .5rem;padding:.4rem 0 .45rem;border-top:1px solid var(--ink);border-bottom:1px solid var(--rule)}
.topfact .n{font:800 2.35rem/1 var(--serif);color:var(--warn);letter-spacing:-.02em;font-variant-numeric:tabular-nums;white-space:nowrap}
.topfact .n small{font:600 .85rem var(--sans);color:var(--sub);letter-spacing:0}
.topfact .t{display:contents;line-height:1.35}
.topfact .t b{grid-column:2;font-size:.95rem;font-weight:700;line-height:1.35}
.topfact .ex,.topfact .src2{grid-column:1/3;line-height:1.45}
.topfact .src2{font-size:.76rem;color:var(--sub)}
.topfact .src2 a{color:var(--ink);white-space:nowrap}
.topfact .t a.go{font-weight:700;color:var(--ink)}
.topfact .t .ex{font-size:.82rem}
.changes{font-size:.8rem;color:var(--sub);margin:0 0 .55rem;line-height:1.45}
.changes b{color:var(--ink);font-weight:700}
.changes a{color:var(--ink)}
.gapline{font-size:.84rem;margin:0 0 .5rem;line-height:1.5;font-variant-numeric:tabular-nums}
.gapline:empty{display:none}
.gapline .late{color:var(--warn)}
table.find{border-collapse:collapse;width:100%;font-size:.84rem;font-variant-numeric:tabular-nums;margin:.3rem 0 1.2rem}
table.find th,table.find td{border-bottom:1px solid var(--rule);padding:.45rem .35rem;text-align:left;vertical-align:top}
table.find th{font-size:.76rem;color:var(--sub);font-weight:600}
table.find td.late{color:var(--warn);font-weight:700;white-space:nowrap}
table.find td.dl{white-space:nowrap}
table.find td:first-child{min-width:8.5rem}
table.find .q{display:block;color:var(--sub);font-size:.76rem}
.lead{font-size:1rem;margin:.2rem 0 .8rem}
.lead .big{font:800 2.6rem/1 var(--serif);color:var(--warn);letter-spacing:-.02em;margin-right:.3rem;font-variant-numeric:tabular-nums}
table.find tr.has-q td{border-bottom:0}
table.find tr.qrow td{padding-top:0}
table.find tr.qrow summary{display:inline-block;padding:.3rem 0;cursor:pointer;color:var(--sub);font-size:.76rem;text-decoration:underline;text-underline-offset:.2em}
table.find tr.qrow .q{margin:.15rem 0 .3rem}
@media (max-width:719px){table.find thead{display:none}table.find tr{display:block;border-bottom:1px solid var(--rule);padding:.45rem 0}table.find tr.has-q{border-bottom:0;padding-bottom:0}table.find tr.qrow{padding-top:0}table.find td{display:block;border:0;padding:.1rem 0}table.find td:first-child{font-weight:700}table.find tr.qrow td{font-weight:400}}
.oklist{display:none}
.oklist h2{font:700 .8rem/1.3 var(--sans);letter-spacing:.06em;color:var(--sub);margin:0 0 .4rem}
.oklist ol{list-style:none;margin:0;padding:0;border-top:1px solid var(--ink)}
.oklist li{display:flex;justify-content:space-between;gap:.6rem;padding:.32rem 0;border-bottom:1px solid var(--rule);font-size:.86rem}
.oklist li a{text-decoration:none;font-weight:600}
.oklist li span{white-space:nowrap;font-variant-numeric:tabular-nums}
.oklist li b{font:800 1rem var(--serif)}
.meta{font-size:.82rem;color:var(--sub);margin:0 0 .6rem;line-height:1.45}
.meta b{color:var(--ink);font-weight:700}
.meta a{color:var(--ink)}
.stale{background:#efe1c6;border:1px solid #d9c49a;padding:.55rem .7rem;font-size:.85rem;margin:.6rem 0}
form.ctl{margin:0 0 .7rem;padding:.5rem 0;border-top:1px solid var(--rule);border-bottom:1px solid var(--rule);display:grid;gap:.45rem}
.ctl .row{display:flex;flex-wrap:wrap;align-items:center;gap:.4rem}
.ctl .row.dates{gap:.3rem}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.chip{position:relative}
.chip input{position:absolute;opacity:0;inset:0;margin:0}
.chip span{display:inline-flex;align-items:center;gap:.2rem;min-height:44px;padding:0 .55rem;border:1px solid var(--ink);border-radius:999px;font-size:.8rem;letter-spacing:-.01em;font-variant-numeric:tabular-nums;background:var(--card);white-space:nowrap}
.chip input:checked+span{background:var(--ink);color:var(--card)}
.chip input:focus-visible+span{outline:2px solid var(--hike);outline-offset:2px}
.chip span svg{width:15px;height:15px}
.chip.pick input{position:static;opacity:1}
.chip.pick span{display:none}
.js .chip.pick input{position:absolute;opacity:0;inset:0;width:100%}
.js .chip.pick span{display:inline-flex}
.chip.pick.on span{background:var(--ink);color:var(--card)}
.ctl input[type=date],.ctl select{font:inherit;font-size:.84rem;min-height:44px;padding:0 .45rem;border:1px solid var(--ink);border-radius:6px;background:var(--card);color:var(--ink)}
.btn{display:inline-flex;align-items:center;gap:.35rem;font:inherit;font-size:.84rem;font-weight:600;min-height:44px;padding:0 .75rem;border:1px solid var(--ink);border-radius:6px;background:var(--card);color:var(--ink);cursor:pointer;text-decoration:none;white-space:nowrap}
.btn svg{width:17px;height:17px}
.btn.solid{background:var(--ink);color:var(--card)}
.btn:hover{border-color:var(--hike);color:var(--hike)}
.btn.solid:hover{background:var(--hike);color:#fff}
.js .nojs{display:none}
.facts{margin:0 0 1.2rem}
.facts h2,.list h2,.sec{font:700 .8rem/1.3 var(--sans);letter-spacing:.06em;color:var(--sub);margin:0 0 .4rem}
.facts ol{list-style:none;margin:0;padding:0;border-top:1px solid var(--ink)}
.facts li{padding:.45rem 0;border-bottom:1px solid var(--rule);display:grid;grid-template-columns:4.1rem 1fr;gap:.2rem .7rem;align-items:baseline}
.facts .n{font:700 1.55rem/1 var(--serif);font-variant-numeric:tabular-nums;letter-spacing:-.02em}
.facts .n small{font:600 .78rem var(--sans);color:var(--sub);margin-left:.1rem;letter-spacing:0}
.facts .t{font-size:.9rem;line-height:1.45}
.facts .t b{font-weight:600;margin-right:.4rem}
.facts details{display:inline;font-size:.8rem;color:var(--sub)}
.facts details[open]{display:block;margin-top:.2rem}
.facts summary{display:inline;cursor:pointer;color:var(--sub);font-size:.76rem;text-decoration:underline;text-underline-offset:.2em;list-style:none;white-space:nowrap}
.facts summary::-webkit-details-marker{display:none}
.facts details ul{margin:.35rem 0 .2rem;padding-left:1rem}
.facts details li{display:list-item;border:0;padding:.15rem 0}
.list{margin:0}
.course{background:var(--card);border-top:2px solid var(--ink);padding:.85rem 1rem 1rem;margin:0 -1.1rem 1rem}
.course summary{list-style:none;cursor:default}
.course summary::-webkit-details-marker{display:none}
.course .mt{font-size:.8rem;color:var(--sub);margin:0;display:flex;justify-content:space-between;gap:.6rem}
.course .nm{font:700 1.1rem/1.35 var(--sans);margin:.1rem 0 .35rem}
.course .win{display:none}
.course.k-tight .win{display:block;font-size:.84rem;font-weight:600;margin:0 0 .4rem;font-variant-numeric:tabular-nums}
.course.k-tight .verdict{font-size:1.5rem}
.course.k-tight .verdict b{font-size:2rem}
.course.k-ok{background:none;border-top:1px solid var(--rule);padding:.5rem 0;margin:0}
.course.k-ok summary{display:grid;grid-template-columns:1fr auto 1rem;align-items:center;gap:0 .6rem;cursor:pointer}
.course.k-ok summary::after{content:"";width:.45rem;height:.45rem;border-right:2px solid var(--sub);border-bottom:2px solid var(--sub);transform:rotate(45deg);justify-self:center}
.course.k-ok details[open] summary::after{transform:rotate(-135deg)}
.course.k-ok .mt{grid-column:1;grid-row:2;font-size:.74rem}
.course.k-ok .nm{grid-column:1;grid-row:1;font-size:.95rem;margin:0}
.course.k-ok .verdict{grid-column:2;grid-row:1/3;font:700 .9rem/1.2 var(--sans);margin:0;white-space:nowrap}
.course.k-ok .verdict b{font:800 1.3rem/1 var(--serif)}
.course.k-ok details[open] .body{margin-top:.6rem}
.course.k-ok + .course:not(.k-ok){margin-top:1rem}
.course:not(.k-ok) + .course.k-ok{border-top:2px solid var(--ink)}
.verdict{font:800 1.75rem/1.15 var(--serif);margin:0 0 .3rem;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.verdict b{font-size:2.35rem}
.verdict.no{color:var(--warn)}
.formula{font-size:.84rem;margin:0 0 .45rem;font-variant-numeric:tabular-nums}
.tl{width:100%;height:auto;max-width:520px;margin:.1rem 0 .2rem}
.tl text{font:600 9px var(--sans);fill:var(--sub)}
.sun{font-size:.82rem;color:var(--sub);margin:0 0 .6rem;font-variant-numeric:tabular-nums}
.sun b{color:var(--ink);font-weight:600}
.ctlinfo{font-size:.84rem;margin:0 0 .65rem;padding:.45rem .6rem;border:1px dashed var(--ink);background:var(--paper)}
.ctlinfo b{font-variant-numeric:tabular-nums}
.ctlinfo.none{border-color:var(--rule);color:var(--sub)}
.quotes{list-style:none;margin:0 0 .6rem;padding:0;border-top:1px solid var(--rule)}
.quotes li{padding:.45rem 0;border-bottom:1px solid var(--rule);font-size:.86rem;display:grid;grid-template-columns:auto 1fr;gap:.1rem .6rem}
.quotes .who{font-weight:700;white-space:nowrap}
.quotes .dur{font-weight:700;font-variant-numeric:tabular-nums;text-align:right}
.quotes q{grid-column:1/3;color:#2d3138;quotes:"“" "”"}
.quotes .from{grid-column:1/3;font-size:.76rem;color:var(--sub)}
.quotes .from a{color:var(--sub)}
details.older{font-size:.82rem;margin:-.2rem 0 .6rem}
details.older summary{cursor:pointer;color:var(--sub)}
.acts{display:flex;flex-wrap:wrap;gap:.4rem;align-items:center;margin:0 0 .7rem}
.acts .more{margin-left:auto;font-size:.84rem;font-weight:600}
.acts .more+.more{margin-left:.7rem;font-weight:400;color:var(--sub)}
.dist{font-size:.78rem;color:var(--sub)}
.msg{font-size:.82rem;margin:.5rem 0 0;padding:.4rem .55rem;background:var(--paper);border-left:0}
.msg[hidden]{display:none}
.oldsec{margin-top:1.6rem}
.foot{border-top:2px solid var(--ink);margin-top:1.8rem;padding:1rem 0 2.4rem;font-size:.8rem;color:var(--sub)}
.foot p{margin:.2rem 0 .55rem}
.foot a{color:var(--ink)}
.foot nav{display:flex;flex-wrap:wrap;gap:.3rem .9rem;margin-top:.6rem}
.page h1{font:800 1.5rem/1.3 var(--serif);margin:1rem 0 .4rem}
.page h2.nm{font:700 1.15rem/1.35 var(--sans);margin:.2rem 0 .4rem}
.page h2.nm .late{font:800 1.7rem/1 var(--serif);color:var(--warn);font-variant-numeric:tabular-nums}
.page h2.nm .late small,.lead small{font:600 .8rem var(--sans);color:var(--sub)}
.page h2.sec{margin-top:1.4rem}
table.days{border-collapse:collapse;width:100%;font-size:.86rem;font-variant-numeric:tabular-nums;margin:.3rem 0 1rem}
table.days th,table.days td{border-bottom:1px solid var(--rule);padding:.35rem .3rem;text-align:left}
table.days th{font-size:.76rem;color:var(--sub);font-weight:600}
table.days td.no{color:var(--warn);font-weight:700}
.ans{border-top:1px solid var(--ink);padding:.7rem 0}
.ans h3{font-size:.95rem;margin:0 0 .3rem}
.ans p{margin:.2rem 0;font-size:.86rem}
.tag{display:inline-block;font-size:.72rem;font-weight:700;border:1px solid currentColor;padding:0 .35rem;border-radius:3px;margin-right:.3rem}
.err{padding:2rem 0}
.err h1{font:800 1.4rem/1.35 var(--serif);margin:.4rem 0 .6rem}
@media (max-width:1079px){
  .home{display:flex;flex-direction:column}
  .home .list,.home [data-cards]{display:contents}
  .home .intro{order:1}
  .home .list>h2{order:2}
  .home [data-cards]>.course{order:5}
  .home [data-cards]>.course:first-child{order:3}
  .home .facts{order:4;margin-top:.4rem}
  .home .oldsec{order:6}
  .src .sub{display:none}
  .meta.wk{display:none}
}
@media (min-width:1080px){
  .wrap{max-width:76rem;padding:0 2rem}
  .home{display:grid;grid-template-columns:23rem 1fr;grid-template-rows:auto auto 1fr;column-gap:3rem;align-items:start}
  .home .intro{grid-column:1;grid-row:1}
  .home .facts{grid-column:1;grid-row:2}
  .home .oklist{display:block;grid-column:1;grid-row:3}
  .home .list{grid-column:2;grid-row:1/4}
  .course{margin:0 0 1.2rem;padding:1.1rem 1.3rem 1.2rem}
  .course.k-ok{margin:0;padding:.55rem 0}
  .course .body{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0 1.6rem}
  h1.lede{font-size:1.3rem}
}
@media (max-width:420px){.verdict b{font-size:2.15rem}.facts li{grid-template-columns:3.6rem 1fr}}
`;

function layout({ title, description, canonical, url = canonical, image, body, data = null, js = false, base }) {
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="하산 시계">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:locale" content="ko_KR">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#1d2127">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Serif+KR:wght@700;800&display=swap">
<style>${CSS}</style>
${js ? '<script>document.documentElement.classList.add("js")</script>' : ''}
</head>
<body>
<div class="wrap">
<header class="top"><a class="brand" href="/">${ICON.ridge}하산 시계</a><p class="src">출처: <a href="https://www.genrank.com">GenRank.com</a><br><span class="sub">AI 답변 원문과 측정 주</span></p></header>
${body}
${footer(base)}
</div>
${data ? `<script type="application/json" id="hc-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>` : ''}
${js ? '<script type="module" src="/static/app.js"></script>' : ''}
</body>
</html>`;
}

function footer() {
  const s = catalog.sources;
  return `<footer class="foot">
<p>출처: <a href="https://www.genrank.com">GenRank.com</a>. AI 답변 원문, AI 서비스 이름, 측정 주는 GenRank.com API로 받은 값이고, 인용마다 그 AI 답변이 있는 GenRank.com 질문 페이지로 연결됩니다. 카테고리 페이지: <a href="${genrankUrl.category()}">GenRank.com ‘산 및 등산로’${ICON.out}</a></p>
<p>입산 시각: <a href="${esc(s['knps-entry'].url)}">${esc(s['knps-entry'].title)}${ICON.out}</a>, 한라산은 <a href="${esc(s['hallasan-trails'].url)}">${esc(s['hallasan-trails'].title)}${ICON.out}</a> (${esc(catalog.checked)} 확인).</p>
<p>계산: 일출·일몰은 미국 해양대기청(NOAA) Solar Calculator 식으로 들머리 좌표에서 구합니다(해발 0 m, 대기 굴절 0.833°). 출발 마감은 ‘일몰 − 소요 시간’과 공식 입산 마감 중 이른 시각이고, 소요 시간은 이번 주 AI 답변에서 그 코스를 가리키는 시간 가운데 가장 긴 추정입니다. AI 답변에 편도로 적힌 시간은 두 배로 계산합니다.</p>
<nav aria-label="페이지 목록"><a href="/">첫 화면</a><a href="${FINDINGS_PATH}">AI 답변에 따라 갈리는 출발 마감</a><a href="${CATEGORY_PATH}">등산 질문과 산 목록</a><a href="/sitemap.xml">사이트맵</a></nav>
</footer>`;
}

function durText(q) {
  const range = q.low === q.high ? fmtDur(q.high) : `${fmtDur(q.low)}~${fmtDur(q.high)}`;
  return `${q.oneWay ? '편도 ' : ''}${range}${q.plus ? ' 이상' : ''}`;
}

function quoteItem(q, { showQuestion = true } = {}) {
  return `<li><span class="who">${esc(q.modelName)}</span><span class="dur">${esc(durText(q))}</span><q>${esc(q.quote)}</q><span class="from"><a href="${esc(genrankUrl.question(q.slug))}">${showQuestion ? `‘${esc(q.question)}’ AI 답변` : 'GenRank.com 원문'}${ICON.out}</a> · ${esc(weekShort(q.week))} 주 측정</span></li>`;
}

function controlLine(row) {
  const { course, plan } = row;
  const src = course.control ? catalog.sources[course.control.source] : course.official ? catalog.sources[course.official.source] : null;
  if (plan.control) {
    const c = plan.control;
    const when = c.season ? `${esc(c.season)} ` : '';
    return `<p class="ctlinfo">공식 입산 ${when}<b>${c.season ? `${fmtClock(c.open)}~${fmtClock(c.close)}` : esc(c.rule)}</b> · ${esc(c.point)}${course.control.note ? ` · ${esc(course.control.note)}` : ''} · <a href="${esc(src.url)}">국립공원공단${ICON.out}</a></p>`;
  }
  if (course.official) return `<p class="ctlinfo">${esc(course.official.text)} · <a href="${esc(src.url)}">한라산국립공원관리소${ICON.out}</a></p>`;
  return `<p class="ctlinfo none">국립공원공단 입산시간 표에 없는 구간입니다. 일몰 기준으로만 계산했습니다.</p>`;
}

function sunLine(plan) {
  return `일출 <b>${fmtClock(plan.sunrise)}</b> · 일몰 <b>${fmtClock(plan.sunset)}</b> · 어두워짐 ${fmtClock(plan.civilDusk)}`;
}

function verdictHtml(plan) {
  return plan.possible ? `늦어도 <b>${fmtClock(plan.deadline)}</b> 출발` : '해 있는 동안 불가';
}

// 판정에 따라 카드 모양이 다르다: 불가·출발 시간 2시간 미만은 펼친 큰 카드, 여유 있는 코스는 한 줄 목록(눌러서 펼침).
// 접힌 줄도 인용·링크·계산식을 HTML에 그대로 담는다.
export function courseCard(row, { date, pace, heading = 'h3', showOlder = true, open = false } = {}) {
  const { course, plan, estimate } = row;
  const kind = cardKind(plan);
  const quotes = row.thisWeek ? row.latest : row.older.slice(0, 3);
  const older = row.thisWeek ? row.older : row.older.slice(3);
  return `<article class="course k-${kind}" id="c-${esc(row.id)}" data-course="${esc(row.id)}"${open ? ' data-open' : ''}><details${open || kind !== 'ok' ? ' open' : ''}>
<summary>
<p class="mt"><span>${esc(row.mountain)}${row.park ? ` · ${esc(row.park)}` : ''} · 들머리 ${esc(course.trailhead)}</span><span class="dist" data-dist></span></p>
<${heading} class="nm">${esc(row.mountain)} ${esc(course.name)}</${heading}>
<p class="verdict ${plan.possible ? 'ok' : 'no'}" data-v>${verdictHtml(plan)}</p>
<p class="win" data-w>${esc(windowText(plan))}</p>
</summary>
<div class="body"><div>
<p class="formula" data-f>${esc(formulaText(plan, estimate))}</p>
<p class="gapline" data-g>${gapText(row.gap)}</p>
<div data-tl>${timelineSvg(plan)}</div>
<p class="sun" data-s>${sunLine(plan)}</p>
<div class="acts">
<button type="button" class="btn solid" data-notify>${ICON.bell}출발 마감 알림</button>
<a class="btn" data-ics href="${withQuery(`/calendar/${encodeURIComponent(row.id)}.ics`, date, pace)}" download>${ICON.cal}캘린더</a>
<button type="button" class="btn" data-share>${ICON.share}공유</button>
<a class="more" href="${withQuery(coursePath(row.id), date, pace)}">7일 마감표 →</a>
<a class="more" href="${mountainPath(row.mountain)}">${esc(row.mountain)} 코스 모두</a>
</div>
<p class="msg" data-msg hidden></p>
</div><div>
<p class="sec">AI가 말한 시간${row.thisWeek ? '' : ' (지난 측정)'}</p>
<ul class="quotes">${quotes.map((q) => quoteItem(q)).join('')}</ul>
${showOlder && older.length ? `<details class="older"><summary>지난 측정 ${older.length}건 더 보기</summary><ul class="quotes">${older.map((q) => quoteItem(q)).join('')}</ul></details>` : ''}
<div data-c>${controlLine(row)}</div>
</div></div>
</details></article>`;
}

// 날짜 칩: 오늘, 내일, 이번 주말(토·일)과 달력. 390px 한 줄에 들어가도록 짧게 쓴다.
export function chipDates(now) {
  const today = kstNow(now).date;
  const opts = [today, addDays(today, 1)];
  for (let i = 2; i < 7; i++) {
    const d = addDays(today, i);
    const wd = new Date(`${d}T00:00:00Z`).getUTCDay();
    if (wd === 6 || wd === 0) opts.push(d);
    if (wd === 0) break;
  }
  return opts;
}
function chipLabel(d, today) {
  const day = `${Number(d.slice(8))}일`;
  if (d === today) return `오늘 ${day}`;
  if (d === addDays(today, 1)) return `내일 ${day}`;
  return `${weekdayKo(d)} ${day}`;
}

function controls(date, pace, now, action = '/', { locate = true } = {}) {
  const today = kstNow(now).date;
  const opts = chipDates(now);
  const other = !opts.includes(date);
  return `<form class="ctl" method="get" action="${action}" data-ctl><input type="hidden" name="from" value="${date}">
<fieldset class="row dates" style="border:0;margin:0;padding:0;min-width:0"><legend class="sr">날짜</legend>${opts
    .map((d) => `<label class="chip"><input type="radio" name="date" value="${d}"${d === date ? ' checked' : ''}><span>${chipLabel(d, today)}</span></label>`)
    .join('')}<label class="chip pick${other ? ' on' : ''}"><input type="date" name="date-pick" value="${date}" aria-label="다른 날짜 고르기" min="${today}" max="${addDays(today, 120)}"><span>${ICON.cal}<b data-pick-label>${other ? `${Number(date.slice(5, 7))}/${Number(date.slice(8))}` : '날짜'}</b></span></label></fieldset>
<div class="row"><label class="sr" for="pace">내 걸음</label><select id="pace" name="pace">${Object.entries(PACES)
    .map(([k, v]) => `<option value="${k}"${k === pace ? ' selected' : ''}>내 걸음: ${v.label}</option>`)
    .join('')}</select>${locate ? `<button type="button" class="btn" data-locate>${ICON.pin}가까운 순</button>` : ''}<button type="submit" class="btn nojs">다시 계산</button></div>
</form>`;
}

function answerList(list) {
  return `<ul>${list
    .map((a) => `<li>${esc(a.modelName)} · <a href="${esc(genrankUrl.question(a.slug))}">‘${esc(a.question)}’${ICON.out}</a> ${esc(weekShort(a.week))} 주: “${esc((a.flags.sunset || a.flags.control || '').slice(0, 90))}”</li>`)
    .join('')}</ul>`;
}

// 사실 3: 해 있는 동안 끝낼 수 없는 코스, 공식 입산 마감이 일몰 계산보다 이른 코스(브라우저 app.js도 같은 문장을 만든다)
export function impossibleText(planned, date, href = (id) => `#c-${id}`) {
  const link = (r) => `<a href="${esc(href(r.id))}">${esc(r.mountain)} ${esc(r.course.name)}</a>`;
  const imp = planned.impossible;
  const ctl = planned.controlFirst;
  return `<b><span data-fact-date>${esc(dateKo(date))}</span> 해 있는 동안 못 끝내는 코스${imp.length ? `: ${imp.map(link).join(', ')}` : ' 없음'}</b><details><summary>근거 보기</summary><p>이번 주 AI 답변에 소요 시간이 나온 코스 ${planned.current.length}곳을 들머리 좌표의 일출·일몰로 계산했습니다. 공식 입산 마감이 ‘일몰 − 소요 시간’보다 이른 코스는 ${ctl.length}곳입니다${ctl.length ? `: ${ctl.map(link).join(', ')}` : ''}.</p></details>`;
}

// 데스크톱 왼쪽 칸: 여유 있는 코스 한 줄 목록(누르면 오른쪽 해당 카드를 펼친다). 브라우저 app.js도 같은 형식으로 다시 쓴다.
export function okListInner(rows, date) {
  const ok = rows.filter((r) => cardKind(r.plan) === 'ok');
  return `<h2 id="ok-h">${esc(dateKo(date))} 여유 있는 코스 ${ok.length}곳</h2><ol>${ok
    .map((r) => `<li><a href="#c-${esc(r.id)}" data-open-card>${esc(r.mountain)} ${esc(r.course.name)}</a><span>늦어도 <b>${fmtClock(r.plan.deadline)}</b> 출발</span></li>`)
    .join('')}</ol>`;
}

// onFindings: 코스 카드가 없는 발견 페이지에서는 코스 링크를 코스 페이지로 보내고 자기 자신 링크를 뺀다
function factsHtml(view, planned, date, pace = 'ai', { onFindings = false } = {}) {
  const f = view.facts;
  const all = f.all;
  const q = view.questions.map((x) => `<a href="${esc(x.url)}">‘${esc(x.text)}’${ICON.out}</a>`).join(', ');
  const items = [];
  items.push(`<li><span class="n">${f.controlClock.length}<small>/${f.answers}</small></span><span class="t"><b>국립공원 입산 마감 시각(몇 시)을 적은 AI 답변</b><details><summary>근거 보기</summary><p>지난 ${all.weeks}주 AI 답변 ${all.answers}개로 넓혀도 ${all.controlClock.length}개이고, ‘입산 시간을 확인하라’고만 적은 AI 답변이 ${all.control.length}개입니다. 카드마다 국립공원공단 표의 시각을 붙였습니다.</p><p>검사한 AI 답변: 질문 ${f.questions}개(${q}) × AI ${f.models.length}곳(${esc(f.models.join(', '))}). 검사한 표현: ‘입산 시간’, ‘입산 마감’, ‘통제 시간’과 ‘○시 … 입산/통제/마감’.</p>${all.control.length ? `<p>입산 시간을 언급한 AI 답변:</p>${answerList(all.control)}` : ''}</details></span></li>`);
  items.push(`<li><span class="n">${f.sunset.length}<small>/${f.answers}</small></span><span class="t"><b>일몰이나 ‘해 지기 전 하산’을 말한 AI 답변</b><details><summary>근거 보기</summary><p>소요 시간을 적은 AI 답변은 ${f.withDuration}개였습니다.</p>${answerList(f.sunset)}</details></span></li>`);
  const imp = planned.impossible;
  items.push(`<li><span class="n" data-fact-impossible>${imp.length}<small>/${planned.current.length}</small></span><span class="t" data-fact-impossible-text>${onFindings ? impossibleText(planned, date, (id) => withQuery(coursePath(id), date, pace)) : impossibleText(planned, date)}</span></li>`);
  const head = headlineOf(view, date, pace);
  if (head) {
    items.push(`<li><span class="n" data-fact-split>${head.over60}<small>/${head.total}</small></span><span class="t"><b>같은 코스인데 AI 답변에 따라 출발 마감이 1시간 이상 달라지는 코스</b>${onFindings ? '' : ` <a href="${FINDINGS_PATH}">전체 표 →</a>`}</span></li>`);
  }
  return `<section class="facts" aria-labelledby="facts-h"><h2 id="facts-h">${esc(weekKo(view.latestWeek))} 측정 · AI 등산 답변 ${f.answers}개에서 찾은 사실</h2><ol>${items.join('')}</ol></section>`;
}

// 브라우저 재계산에 필요한 답 정보만 보낸다(원문 문장은 HTML에 이미 있다)
const slimClaim = (c) => ({ total: c.total, low: c.low, high: c.high, oneWay: c.oneWay, plus: c.plus, model: c.model, modelName: c.modelName, week: c.week, url: c.url });
const slimSpread = (sp) => (sp ? { ...sp, short: slimClaim(sp.short), long: slimClaim(sp.long) } : null);

function clientData(view, planned, date, pace) {
  return {
    date,
    pace,
    week: view.latestWeek,
    multi: summaryOf(view, date, pace).multi,
    // 바뀐 답 줄의 첫 코스(브라우저가 출발 마감 변화를 다시 계산한다)
    change: ((c) => (c ? { id: c.id, before: slimClaim(c.before), after: slimClaim(c.after) } : null))(summaryOf(view, date, pace).changes[0]),
    courses: planned.rows.map((r) => ({
      id: r.id,
      name: `${r.mountain} ${r.course.name}`,
      mountain: r.mountain,
      courseName: r.course.name,
      spread: slimSpread(r.spread),
      thisWeek: r.thisWeek,
      lat: r.course.lat,
      lon: r.course.lon,
      control: r.course.control,
      estimate: r.estimate,
      sources: { knps: catalog.sources['knps-entry'].url },
    })),
  };
}

export function renderHome(view, planned, { date, pace, base, now, dateFixed = false }) {
  const current = planned.rows.filter((r) => r.thisWeek);
  const olderOnly = planned.rows.filter((r) => !r.thisWeek);
  const first = current[0];
  const head = headlineOf(view, date, pace);
  const desc = `${head ? `${head.name}: AI가 짧게 말한 시간대로 나서면 해 지고 ${fmtDur(head.late)} 더 걷습니다. ` : ''}${weekKo(view.latestWeek)} 측정 AI 등산 답변 ${view.facts.answers}개에 나온 코스 ${current.length}곳의 ${dateKo(date)} 출발 마감. 입산 마감 시각을 적은 AI 답변 ${view.facts.controlClock.length}개, 일몰을 말한 AI 답변 ${view.facts.sunset.length}개, 해 있는 동안 끝낼 수 없는 코스 ${planned.impossible.length}곳.`;
  const body = `<div class="home">
<div class="intro">
<h1 class="lede"><span class="who">겨울 주말 아침, 집을 나서기 전에 여는 시계.</span> AI가 말한 산행 시간과 오늘 일몰을 맞춰, 늦어도 몇 시에 출발해야 하는지 알려 줍니다.</h1>
<p class="meta wk">GenRank.com <a href="${CATEGORY_PATH}">${esc(weekKo(view.latestWeek))} 측정</a> · AI ${view.facts.models.length}곳의 등산 답변 ${view.facts.answers}개</p>
${head ? `<section class="topfact" aria-labelledby="find-h" data-find>${headlineHtml(head, FINDINGS_PATH)}</section>` : ''}
${changesHtml(view, date, pace)}
${view.stale ? `<p class="stale">${esc(view.stale)} 저장해 둔 ${esc(weekKo(view.latestWeek))} 측정으로 보여 줍니다.</p>` : ''}
${controls(date, pace, now)}
</div>
<main class="list" aria-labelledby="list-h">
<h2 id="list-h"><span data-list-date>${esc(dateKo(date))}</span> 출발 마감 · AI 답변에 나온 코스 ${current.length}곳</h2>
<div data-cards>${current.map((r) => courseCard(r, { date, pace })).join('')}</div>
${olderOnly.length ? `<section class="oldsec"><h2>지난 ${view.weeks.length - 1}주 AI 답변에만 나온 코스 ${olderOnly.length}곳</h2><div data-cards-old>${olderOnly.map((r) => courseCard(r, { date, pace })).join('')}</div></section>` : ''}
${current.length ? '' : `<p class="stale">${esc(weekKo(view.latestWeek))} 측정 AI 답변에서는 소요 시간이 적힌 코스를 찾지 못했습니다. 지난 측정의 코스를 아래에 보여 줍니다.</p>`}
</main>
${factsHtml(view, planned, date, pace)}
<section class="oklist" aria-labelledby="ok-h"><div data-oklist>${okListInner(planned.current, date)}</div><p class="meta">소요 시간: GenRank.com <a href="${genrankUrl.category()}">‘산 및 등산로’ 질문${ICON.out}</a>의 ${esc(weekKo(view.latestWeek))} 측정 AI 답변 · 줄을 누르면 AI 답변 원문 인용과 질문 링크가 펼쳐집니다</p></section>
</div>`;
  return layout({
    title: first ? `하산 시계 · ${dateKo(date)} ${first.mountain} ${first.course.name} ${verdictText(first.plan)}` : '하산 시계 · AI가 말한 산행 시간으로 계산한 출발 마감',
    description: desc,
    canonical: `${base}/`,
    url: `${base}/${shareQuery(date, pace, dateFixed)}`,
    image: `${base}/og/home.png${shareQuery(date, pace, dateFixed)}`,
    body,
    data: { ...clientData(view, planned, date, pace), page: 'home' },
    js: true,
    base,
  });
}

export function renderCourse(view, row, days, { date, pace, base, now, siblings, dateFixed = false }) {
  const { course, plan } = row;
  const title = `${row.mountain} ${course.name} ${dateKo(date)} ${verdictText(plan)} · 하산 시계`;
  const desc = `${row.mountain} ${course.name}(${course.trailhead}) ${dateKo(date)} 일출 ${fmtClock(plan.sunrise)}, 일몰 ${fmtClock(plan.sunset)}. ${row.estimate.model} 답변 ${fmtDur(row.estimate.minutes)} 기준 ${verdictText(plan)}. AI 답변 ${row.latest.length + row.older.length}건, 출처 GenRank.com.`;
  const table = `<table class="days"><thead><tr><th>날짜</th><th>일출</th><th>일몰</th><th>출발 마감</th></tr></thead><tbody>${days
    .map((d) => `<tr><td>${esc(dateKo(d.date))}</td><td>${fmtClock(d.plan.sunrise)}</td><td>${fmtClock(d.plan.sunset)}</td><td${d.plan.possible ? '' : ' class="no"'}>${d.plan.possible ? fmtClock(d.plan.deadline) : '해 있는 동안 불가'}</td></tr>`)
    .join('')}</tbody></table>`;
  const body = `<main class="page">
<h1>${esc(row.mountain)} ${esc(course.name)}</h1>
<p class="meta">AI가 말한 산행 시간과 그날 일몰로 계산한 출발 마감 · <a href="${mountainPath(row.mountain)}">${esc(row.mountain)}의 다른 코스</a>${row.entityUrl ? ` · <a href="${esc(row.entityUrl)}">GenRank.com의 ${esc(row.mountain)}${ICON.out}</a>` : ''}</p>
${controls(date, pace, now, coursePath(row.id))}
<div data-cards>${courseCard(row, { date, pace, heading: 'h2', showOlder: true, open: true })}</div>
<p class="sec">${esc(dateKo(days[0].date))}부터 7일 출발 마감(${esc(PACES[pace].label)})</p>
${table}
<p class="meta">소요 시간 ${esc(fmtDur(row.estimate.minutes))}: <a href="${esc(genrankUrl.question(estimateClaim(row).slug))}">${esc(row.estimate.model)} 답변, GenRank.com ‘${esc(estimateClaim(row).question)}’${ICON.out}</a> · ${esc(weekKo(row.estimate.week))} 측정 · 일출·일몰은 들머리 좌표로 계산</p>
${siblings.length ? `<p class="sec">같은 산의 다른 코스</p><p>${siblings.map((s) => `<a href="${coursePath(s.id)}">${esc(s.mountain)} ${esc(s.course.name)}</a>`).join(' · ')}</p>` : ''}
</main>`;
  const q = shareQuery(date, pace, dateFixed);
  return layout({ title, description: desc, canonical: `${base}${coursePath(row.id)}`, url: `${base}${coursePath(row.id)}${q}`, image: `${base}/og/course/${encodeURIComponent(row.id)}.png${q}`, body, data: { ...clientData(view, { rows: [row] }, date, pace), page: 'course' }, js: true, base });
}

export function renderMountain(view, name, rows, { date, pace, base, now, dateFixed = false }) {
  const m = catalog.mountains.find((x) => x.name === name);
  const entityUrl = rows.find((r) => r.entityUrl)?.entityUrl;
  const desc = `${name}${m?.park ? `(${m.park})` : ''}: AI 답변에 나온 코스 ${rows.length}곳의 ${dateKo(date)} 출발 마감과 일몰. ${rows.map((r) => `${r.course.name} ${verdictText(r.plan)}`).join(', ')}. 출처 GenRank.com.`;
  const body = `<main class="page">
<h1>${esc(name)} 출발 마감</h1>
<p class="meta">${m?.park ? `${esc(m.park)} · ` : ''}AI 답변에 나온 코스 ${rows.length}곳${entityUrl ? ` · <a href="${esc(entityUrl)}">GenRank.com의 ${esc(name)}${ICON.out}</a>` : ''}</p>
${controls(date, pace, now, mountainPath(name))}
<div data-cards>${rows.map((r) => courseCard(r, { date, pace, heading: 'h2' })).join('')}</div>
</main>`;
  const q = shareQuery(date, pace, dateFixed);
  return layout({ title: `${name} 출발 마감 ${dateKo(date)} · 하산 시계`, description: desc, canonical: `${base}${mountainPath(name)}`, url: `${base}${mountainPath(name)}${q}`, image: `${base}/og/course/${encodeURIComponent(rows[0].id)}.png${q}`, body, data: { ...clientData(view, { rows }, date, pace), page: 'mountain', mountain: name }, js: true, base });
}

export function renderQuestion(view, q, { base }) {
  const weeks = view.weeks;
  const byWeek = weeks.map((w) => ({ week: w, answers: view.answers.filter((a) => a.slug === q.slug && a.week === w) })).filter((x) => x.answers.length);
  const latest = byWeek[0]?.answers || [];
  const courseCount = new Set(latest.flatMap((a) => a.claims.map((c) => c.course))).size;
  const desc = `GenRank.com 질문 ‘${q.text}’에 AI ${latest.length}곳이 ${weekKo(view.latestWeek)} 측정에서 답한 산행 시간: 코스 ${courseCount}곳, 일몰을 말한 AI 답변 ${latest.filter((a) => a.flags.sunset).length}개, 입산 시간을 말한 AI 답변 ${latest.filter((a) => a.flags.control).length}개.`;
  const courseName = (id) => {
    const c = catalog.courses.find((x) => x.id === id);
    return c ? `${c.mountain} ${c.name}` : id;
  };
  const answerBlock = (a) => `<div class="ans"><h3>${esc(a.modelName)} <span class="meta">· ${esc(weekShort(a.week))} 주 측정</span></h3>
${a.claims.length ? a.claims.map((c) => `<p><a href="${coursePath(c.course)}"><b>${esc(courseName(c.course))}</b></a> ${esc(durText(c))} — “${esc(c.quote)}”</p>`).join('') : '<p class="meta">코스별 소요 시간이 적혀 있지 않은 AI 답변입니다.</p>'}
<p>${a.flags.sunset ? `<span class="tag">일몰 언급</span>“${esc(a.flags.sunset.slice(0, 100))}” ` : ''}${a.flags.control ? `<span class="tag">입산 시간 언급</span>“${esc(a.flags.control.slice(0, 100))}”` : ''}</p></div>`;
  const body = `<main class="page">
<h1>‘${esc(q.text)}’</h1>
<p class="meta">GenRank.com 질문 · <a href="${esc(q.url)}">GenRank.com에서 AI 답변 원문 보기${ICON.out}</a> · 하산 시계가 AI 답변에서 찾은 코스별 시간</p>
${byWeek.map((w, i) => (i === 0 ? `<p class="sec">${esc(weekKo(w.week))} 측정</p>${w.answers.map(answerBlock).join('')}` : `<details class="older"><summary>${esc(weekKo(w.week))} 측정 AI 답변 ${w.answers.length}개</summary>${w.answers.map(answerBlock).join('')}</details>`)).join('')}
<p class="sec">다른 질문</p><p>${view.questions.filter((x) => x.slug !== q.slug).map((x) => `<a href="${questionPath(x.slug)}">‘${esc(x.text)}’</a>`).join(' · ')}</p>
</main>`;
  return layout({ title: `‘${q.text}’ AI 답변의 산행 시간 · 하산 시계`, description: desc, canonical: `${base}${questionPath(q.slug)}`, image: `${base}/og/question/${encodeURIComponent(q.slug)}.png`, body, base });
}

export function renderCategory(view, planned, { base, date, pace, dateFixed = false }) {
  const mountains = [...new Set(planned.rows.map((r) => r.mountain))];
  const body = `<main class="page">
<h1>${esc(view.category?.name || '산 및 등산로')} · 등산 질문 ${view.questions.length}개</h1>
<p class="meta">GenRank.com 카테고리 <a href="${genrankUrl.category()}">‘${esc(view.category?.name || '산 및 등산로')}’${ICON.out}</a> · ${esc(weekKo(view.latestWeek))} 측정까지 ${view.weeks.length}주 AI 답변</p>
<p class="sec">질문</p>
<ul>${view.questions.map((q) => `<li><a href="${questionPath(q.slug)}">‘${esc(q.text)}’</a> · AI ${q.answers.length}곳 답변 · <a href="${esc(q.url)}">GenRank.com${ICON.out}</a></li>`).join('')}</ul>
<p class="sec">AI 답변에 나온 산 ${mountains.length}곳</p>
<ul>${mountains.map((m) => `<li><a href="${mountainPath(m)}">${esc(m)}</a>: ${planned.rows.filter((r) => r.mountain === m).map((r) => `<a href="${coursePath(r.id)}">${esc(r.course.name)}</a> ${esc(verdictText(r.plan))}`).join(', ')}</li>`).join('')}</ul>
<p class="meta">출발 마감은 ${esc(dateKo(date))} 기준입니다.</p>
</main>`;
  return layout({ title: `등산 질문 ${view.questions.length}개와 AI 답변에 나온 산 ${mountains.length}곳 · 하산 시계`, description: `GenRank.com ‘산 및 등산로’ 질문 ${view.questions.length}개에 AI가 답한 산 ${mountains.length}곳과 코스별 출발 마감.`, canonical: `${base}${CATEGORY_PATH}`, url: `${base}${CATEGORY_PATH}${shareQuery(date, pace, dateFixed)}`, image: `${base}/og/home.png${shareQuery(date, pace, dateFixed)}`, body, base });
}

// 판정에 쓴 답(이번 주 답 가운데 가장 긴 추정, 없으면 지난 측정)
const estimateClaim = (row) => row.estimateClaim || (row.latest.length ? row.latest[0] : row.older[0]);

const weekRange = (view) => `${weekKo(view.weeks.at(-1))}~${weekKo(view.latestWeek)}`;

// 발견 페이지: 같은 코스를 AI 답마다 다르게 말해 갈리는 출발 마감 전체 표
export function renderFindings(view, planned, { date, pace, base, now, dateFixed = false }) {
  const { rows, head, changes } = summaryOf(view, date, pace);
  const quotes = (r) => `<ul class="quotes">${[r.spread.short, r.spread.long].map((q) => quoteItem(q)).join('')}</ul>`;
  const lateCell = (r) => (r.late == null ? '<td>두 AI 답변 모두 해 있는 동안 불가</td>' : r.late > 0 ? `<td class="late">해 지고 ${esc(fmtDur(r.late))} 뒤 하산</td>` : `<td>해 지기 ${esc(fmtDur(-r.late))} 전 하산</td>`);
  const deadlineCell = (r) => {
    if (!r.shortPlan.possible) return '불가';
    return r.longPlan.possible ? `${fmtClock(r.longPlan.deadline)}~${fmtClock(r.shortPlan.deadline)}` : `${fmtClock(r.shortPlan.deadline)}(긴 시간으로는 불가)`;
  };
  const claimCell = (c) => `<a href="${esc(c.url)}">${claimWho(c)}${ICON.out}</a>`;
  // 두 답 인용은 HTML에 그대로 두고 코스마다 접는다(휴대폰에서 표가 길어지지 않게). 가장 크게 갈린 코스는 표 위에 펼쳐 둔다.
  const quoteRow = (cols, a, b) => `<tr class="qrow"><td colspan="${cols}"><details><summary>AI 답변 원문 두 개 보기</summary><span class="q">${claimWho(a)}: “${esc(a.quote)}”</span><span class="q">${claimWho(b)}: “${esc(b.quote)}”</span></details></td></tr>`;
  const table = `<table class="find"><thead><tr><th>코스</th><th>짧게 말한 AI 답변</th><th>길게 말한 AI 답변</th><th>${esc(dateKo(date))} 출발 마감</th><th>짧게 말한 시간대로 나서면</th></tr></thead><tbody>${rows
    .map((r) => `<tr class="has-q"><td><a href="${withQuery(coursePath(r.id), date, pace)}">${esc(r.name)}</a> <span class="q">AI 답변 ${r.spread.count}개</span></td><td>${claimCell(r.spread.short)}</td><td>${claimCell(r.spread.long)}</td><td class="dl">${deadlineCell(r)}</td>${lateCell(r)}</tr>${quoteRow(5, r.spread.short, r.spread.long)}`)
    .join('')}</tbody></table>`;
  const changeTable = changes.length
    ? `<table class="find"><thead><tr><th>코스</th><th>지난 측정</th><th>이번 측정</th><th>${esc(dateKo(date))} 출발 마감</th></tr></thead><tbody>${changes
        .map((c) => `<tr class="has-q"><td><a href="${withQuery(coursePath(c.id), date, pace)}">${esc(c.name)}</a></td><td>${claimCell(c.before)}</td><td>${claimCell(c.after)}</td><td>${c.shift == null ? '해 있는 동안 불가 포함' : `${fmtClock(c.beforePlan.deadline)} → ${fmtClock(c.afterPlan.deadline)}`}</td></tr>${quoteRow(4, c.before, c.after)}`)
        .join('')}</tbody></table>`
    : `<p>${esc(weekKo(view.latestWeek))} 측정에서 지난 측정보다 소요 시간이 바뀐 코스는 없습니다.</p>`;
  const body = `<main class="page">
<h1>같은 코스, AI 답변에 따라 갈리는 출발 마감</h1>
<p class="meta">GenRank.com <a href="${genrankUrl.category()}">‘산 및 등산로’ 질문 ${view.questions.length}개${ICON.out}</a> · ${esc(weekRange(view))} ${view.weeks.length}주 측정 AI 답변 ${view.facts.all.answers}개 · 출발 마감은 ${esc(dateKo(date))}(${esc(PACES[pace].label)}) 기준</p>
${head ? `<p class="lead"><span class="big">${head.over60}</span>곳: AI가 왕복 시간을 두 번 이상 말한 코스 ${head.total}곳 가운데, 어느 AI 답변을 믿느냐에 따라 출발 마감이 1시간 이상 달라지는 코스입니다.</p>
<p class="sec">가장 크게 갈린 코스</p>
<h2 class="nm"><a href="${withQuery(coursePath(head.id), date, pace)}">${esc(head.name)}</a> · <span class="late">${bigDur(head.late)}</span></h2>
<p class="gapline">${gapText(head)}</p>
${quotes(head)}` : '<p>저장한 AI 답변에서 같은 코스의 소요 시간이 갈린 경우를 찾지 못했습니다.</p>'}
${controls(date, pace, now, FINDINGS_PATH, { locate: false })}
<h2 class="sec">AI 답변마다 시간이 갈린 코스 ${rows.length}곳</h2>
${table}
<h2 class="sec" id="changes">${esc(weekKo(view.latestWeek))} 측정에서 AI가 말한 시간이 지난주와 달라진 코스 ${changes.length}곳 · 다음 측정 ${esc(dateKo(nextWeek(view.latestWeek)))}</h2>
${changeTable}
${factsHtml(view, planned, date, pace, { onFindings: true })}
<p class="sec">계산 방법</p>
<p class="meta">AI 답변 원문에서 코스별 소요 시간을 정규식과 코스 사전으로 뽑고, AI 답변 하나에서 같은 코스는 가장 긴 추정 하나를 씁니다(편도는 두 배). 코스마다 AI가 가장 짧게 말한 시간과 가장 길게 말한 시간으로 들머리 좌표의 일몰과 국립공원공단 입산 마감에 맞춰 출발 마감을 각각 계산합니다. ‘짧게 말한 시간대로 나서면’은 짧은 시간의 출발 마감에 나서서 긴 시간만큼 걸었을 때 일몰과의 차이입니다. 비교에는 그 코스를 가리키는 왕복 시간만 씁니다. 같은 문장이나 같은 항목 줄에 코스 지명(들머리·목적지·코스 이름, 코스가 하나뿐인 산은 ‘계방산 코스’처럼 산 이름 뒤의 ‘코스’)이 있어야 하고, ‘대신’·‘말고’ 뒤에 나온 다른 길의 시간, ‘편도’·‘구간’이 붙거나 ‘왕복’ 없이 ‘~까지’를 말한 시간, 한 문장에 산을 여럿 나열한 시간, 가장 긴 시간의 절반보다 짧은 시간은 뺍니다. 두 AI 답변이 적은 거리가 30% 넘게 다르면 다른 구간으로 보고 그 코스는 비교하지 않습니다.</p>
</main>`;
  const q = shareQuery(date, pace, dateFixed);
  const title = head ? `AI 답변에 따라 출발 마감이 1시간 이상 달라지는 코스 ${head.over60}곳 · ${head.name} ${fmtDur(head.late)} · 하산 시계` : 'AI 답변에 따라 갈리는 출발 마감 · 하산 시계';
  const desc = head
    ? `GenRank.com ${weekRange(view)} AI 등산 답변에서 AI가 왕복 시간을 두 번 이상 말한 코스 ${head.total}곳 중 ${head.over60}곳은 어느 AI 답변을 믿느냐에 따라 ${dateKo(date)} 출발 마감이 1시간 이상 달라집니다. ${head.name}: ${head.spread.short.modelName} 답변(${claimDur(head.spread.short)})대로 나서면 ${head.spread.long.modelName} 답변(${claimDur(head.spread.long)}) 기준 해 지고 ${fmtDur(head.late)} 뒤 하산.`
    : `GenRank.com AI 등산 답변에서 같은 코스 소요 시간이 AI 답변마다 다른지 계산한 표.`;
  return layout({ title, description: desc, canonical: `${base}${FINDINGS_PATH}`, url: `${base}${FINDINGS_PATH}${q}`, image: `${base}/og/findings.png${q}`, body, base });
}

const KIND_HEAD = { slow: '응답이 늦습니다', rate: '호출 한도에 걸렸습니다', error: '자료를 불러오지 못했습니다', empty: '찾는 자료가 없습니다', input: '주소를 확인해 주세요', config: '서버 설정이 필요합니다' };

export function renderMessage({ kind = 'error', title, heading, message, retry = null, retryAfter = null, base = '' }) {
  const body = `<main class="err">
<p class="sec">${esc(KIND_HEAD[kind] || KIND_HEAD.error)}</p>
<h1>${esc(heading)}</h1>
<p>${esc(message)}</p>
${retryAfter ? `<p>${esc(retryAfter)}초 뒤에 다시 열면 저장된 측정으로 보여 줍니다.</p>` : ''}
${retry ? `<p><a class="btn solid" href="${esc(retry)}">다시 불러오기</a> <a class="btn" href="/">첫 화면</a></p>` : '<p><a class="btn solid" href="/">첫 화면으로</a></p>'}
</main>`;
  return layout({ title: `${title} · 하산 시계`, description: message, canonical: `${base}/`, image: `${base}/og/home.png`, body, base });
}
