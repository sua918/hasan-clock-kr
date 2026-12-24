// 브라우저 쪽 동작: 날짜·걸음·내 위치가 바뀌면 서버와 같은 계산(lib/plan.mjs)으로 카드를 다시 쓴다.
// 위치는 거리 계산에만 쓰고 서버로 보내지 않는다. GenRank API는 서버만 부른다.
import { cardKind, cardOrder, dateKo, distanceKm, fmtClock, formulaText, planCourse, shareText, timelineSvg, verdictText, windowText } from './plan.mjs';
import { changeShift, gapPlan, gapText, headlineFinding, headlineHtml, shiftText, spreadRows } from './findings.mjs';

const data = JSON.parse(document.getElementById('hc-data').textContent);
const byId = new Map(data.courses.map((c) => [c.id, c]));
const state = { date: data.date, pace: data.pace, here: null };
const ALARMS = 'hc-alarms';
const OUT = '<svg viewBox="0 0 24 24" aria-hidden="true" class="out"><path d="M9 5h10v10M19 5 8 16" fill="none" stroke="currentColor" stroke-width="2"/></svg>';

const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const query = () => `?date=${state.date}${state.pace !== 'ai' ? `&pace=${state.pace}` : ''}`;
const kstToMs = (date, minutes) => {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d) + (minutes - 540) * 60000;
};

function planOf(c) {
  return planCourse(c, c.estimate, state.date, state.pace);
}

function controlHtml(c, plan) {
  if (!plan.control) return null;
  const k = plan.control;
  const when = k.season ? `${esc(k.season)} ` : '';
  const range = k.season ? `${fmtClock(k.open)}~${fmtClock(k.close)}` : esc(k.rule);
  return `<p class="ctlinfo">공식 입산 ${when}<b>${range}</b> · ${esc(k.point)}${c.control.note ? ` · ${esc(c.control.note)}` : ''} · <a href="${esc(c.sources.knps)}">국립공원공단${OUT}</a></p>`;
}

function updateCard(el) {
  const c = byId.get(el.dataset.course);
  if (!c) return null;
  const plan = planOf(c);
  const kind = cardKind(plan);
  const prev = [...el.classList].find((k) => k.startsWith('k-'));
  if (prev !== `k-${kind}`) {
    el.classList.remove(prev);
    el.classList.add(`k-${kind}`);
    // 판정 종류가 바뀌면 모양도 바꾼다: 불가·빠듯함은 펼치고, 여유는 한 줄로 접는다(코스 페이지는 항상 펼침)
    if (!el.hasAttribute('data-open')) el.querySelector('details').open = kind !== 'ok';
  }
  el.querySelector('[data-w]').textContent = windowText(plan);
  const v = el.querySelector('[data-v]');
  v.className = `verdict ${plan.possible ? 'ok' : 'no'}`;
  v.innerHTML = plan.possible ? `늦어도 <b>${fmtClock(plan.deadline)}</b> 출발` : '해 있는 동안 불가';
  el.querySelector('[data-f]').textContent = formulaText(plan, c.estimate);
  const g = el.querySelector('[data-g]');
  if (g) g.innerHTML = gapText(gapPlan(c, c.spread, state.date, state.pace));
  el.querySelector('[data-tl]').innerHTML = timelineSvg(plan);
  el.querySelector('[data-s]').innerHTML = `일출 <b>${fmtClock(plan.sunrise)}</b> · 일몰 <b>${fmtClock(plan.sunset)}</b> · 어두워짐 ${fmtClock(plan.civilDusk)}`;
  const ctl = controlHtml(c, plan);
  if (ctl) el.querySelector('[data-c]').innerHTML = ctl;
  el.querySelector('[data-ics]').href = `/calendar/${encodeURIComponent(c.id)}.ics${query()}`;
  for (const a of el.querySelectorAll(`a[href^="/course/${encodeURIComponent(c.id)}"]`)) a.href = `/course/${encodeURIComponent(c.id)}${query()}`;
  const dist = el.querySelector('[data-dist]');
  if (state.here) dist.textContent = `여기서 직선 ${Math.round(distanceKm(state.here, c))} km`;
  el._plan = plan;
  el._dist = state.here ? distanceKm(state.here, c) : null;
  return { el, c, plan };
}

function sortKey(x) {
  if (state.here) return x.el._dist;
  return cardOrder(x.plan);
}

function render() {
  for (const box of document.querySelectorAll('[data-cards], [data-cards-old]')) {
    const items = [...box.querySelectorAll(':scope > [data-course]')].map(updateCard).filter(Boolean);
    items.sort((a, b) => sortKey(a) - sortKey(b)).forEach((x) => box.appendChild(x.el));
  }
  // 첫 화면 사실 숫자: 해 있는 동안 끝낼 수 없는 코스 수
  const n = document.querySelector('[data-fact-impossible]');
  if (n) {
    const current = data.courses.filter((c) => c.thisWeek).map((c) => ({ c, plan: planOf(c) }));
    const imp = current.filter((x) => !x.plan.possible);
    const ctl = current.filter((x) => x.plan.possible && x.plan.limitedBy === 'control');
    const link = (x) => `<a href="#c-${esc(x.c.id)}">${esc(x.c.name)}</a>`;
    n.innerHTML = `${imp.length}<small>/${current.length}</small>`;
    document.querySelector('[data-fact-impossible-text]').innerHTML = `<b><span data-fact-date>${esc(dateKo(state.date))}</span> 해 있는 동안 못 끝내는 코스${imp.length ? `: ${imp.map(link).join(', ')}` : ' 없음'}</b><details><summary>근거 보기</summary><p>이번 주 AI 답변에 소요 시간이 나온 코스 ${current.length}곳을 들머리 좌표의 일출·일몰로 계산했습니다. 공식 입산 마감이 ‘일몰 − 소요 시간’보다 이른 코스는 ${ctl.length}곳입니다${ctl.length ? `: ${ctl.map(link).join(', ')}` : ''}.</p></details>`;
  }
  for (const el of document.querySelectorAll('[data-list-date]')) el.textContent = dateKo(state.date);
  // 첫 화면 위쪽 발견(lib/findings.mjs headlineHtml, 서버와 같은 문장)
  const find = document.querySelector('[data-find]');
  if (find) {
    const head = headlineFinding(spreadRows(data.courses.map((c) => ({ ...c, course: { ...c, name: c.courseName }, latest: [], older: [] })), state.date, state.pace), data.multi);
    if (head) find.innerHTML = headlineHtml(head);
    const split = document.querySelector('[data-fact-split]');
    if (head && split) split.innerHTML = `${head.over60}<small>/${head.total}</small>`;
  }
  // 바뀐 답 줄의 출발 마감 변화(lib/render.mjs changesHtml과 같은 문장)
  const shiftEl = document.querySelector('[data-change-shift]');
  const ch = data.change && byId.get(data.change.id);
  if (shiftEl && ch) shiftEl.textContent = shiftText(changeShift(ch, data.change.before, data.change.after, state.date, state.pace).shift);
  // 데스크톱 왼쪽 칸의 여유 있는 코스 목록(lib/render.mjs okListInner와 같은 형식)
  const okBox = document.querySelector('[data-oklist]');
  if (okBox) {
    const ok = data.courses
      .filter((c) => c.thisWeek)
      .map((c) => ({ c, plan: planOf(c) }))
      .filter((x) => cardKind(x.plan) === 'ok')
      .sort((a, b) => cardOrder(a.plan) - cardOrder(b.plan));
    okBox.innerHTML = `<h2 id="ok-h">${esc(dateKo(state.date))} 여유 있는 코스 ${ok.length}곳</h2><ol>${ok
      .map((x) => `<li><a href="#c-${esc(x.c.id)}" data-open-card>${esc(x.c.name)}</a><span>늦어도 <b>${fmtClock(x.plan.deadline)}</b> 출발</span></li>`)
      .join('')}</ol>`;
  }
  document.title = titleText();
  const pick = form?.querySelector('.pick');
  if (pick) {
    const other = ![...form.querySelectorAll('input[name=date]')].some((r) => r.value === state.date);
    pick.classList.toggle('on', other);
    pick.querySelector('[data-pick-label]').textContent = other ? `${Number(state.date.slice(5, 7))}/${Number(state.date.slice(8))}` : '날짜';
  }
  history.replaceState(null, '', `${location.pathname}${query()}${location.hash}`);
}

// 탭 제목: 서버가 만든 제목과 같은 형식(lib/render.mjs)
function titleText() {
  const day = dateKo(state.date);
  if (data.page === 'mountain') return `${data.mountain} 출발 마감 ${day} · 하산 시계`;
  const first = document.querySelector('[data-cards] > [data-course]');
  const c = first && byId.get(first.dataset.course);
  if (!c) return document.title;
  const verdict = verdictText(first._plan || planOf(c));
  if (data.page === 'course') return `${c.name} ${day} ${verdict} · 하산 시계`;
  return `하산 시계 · ${day} ${c.name} ${verdict}`;
}

// 왼쪽 목록이나 사실의 코스 링크를 누르면 오른쪽 카드를 펼친다
function openCard(hash) {
  const el = hash ? document.getElementById(decodeURIComponent(hash.slice(1))) : null;
  const d = el?.matches('.course') && el.querySelector('details');
  if (d) d.open = true;
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#c-"]');
  if (a) openCard(a.getAttribute('href'));
});
openCard(location.hash);

// 펼친 큰 카드(불가·빠듯함)의 머리를 눌러도 접히지 않게 한다
document.addEventListener('click', (e) => {
  const sum = e.target.closest('.course > details > summary');
  if (sum && !sum.closest('.k-ok') && !e.target.closest('a')) e.preventDefault();
});

// 입력
const form = document.querySelector('[data-ctl]');
if (form) {
  form.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener('change', (e) => {
    const t = e.target;
    if (t.name === 'date') state.date = t.value;
    if (t.name === 'date-pick' && t.value) {
      state.date = t.value;
      for (const r of form.querySelectorAll('input[name=date]')) r.checked = r.value === t.value;
    }
    if (t.name === 'pace') state.pace = t.value;
    if (t.name === 'date') form.querySelector('input[name=date-pick]').value = state.date;
    render();
  });
  // 달력 칩: 숨긴 date 입력의 선택 창을 연다(지원하지 않는 브라우저는 입력 칸을 그대로 누른다)
  const pickInput = form.querySelector('.pick input');
  pickInput?.addEventListener('click', () => {
    try {
      pickInput.showPicker();
    } catch {}
  });
  const locate = form.querySelector('[data-locate]');
  const note = document.createElement('p');
  note.className = 'msg';
  note.hidden = true;
  form.appendChild(note);
  locate.addEventListener('click', () => {
    if (!navigator.geolocation) {
      note.hidden = false;
      note.textContent = '이 브라우저는 위치 확인을 지원하지 않습니다.';
      return;
    }
    locate.disabled = true;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        state.here = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        locate.disabled = false;
        locate.lastChild.textContent = '가까운 순으로 정렬함';
        note.hidden = false;
        note.textContent = '내 위치에서 들머리까지 직선거리 순입니다. 위치는 이 화면에서만 쓰고 서버로 보내지 않습니다.';
        render();
      },
      (err) => {
        locate.disabled = false;
        note.hidden = false;
        note.textContent = err.code === 1 ? '위치 권한을 허용하지 않아 마감 이른 순을 유지합니다.' : '위치를 확인하지 못해 마감 이른 순을 유지합니다.';
      },
      { timeout: 10000, maximumAge: 600000 },
    );
  });
}

// 알림과 공유
function message(el, text) {
  const m = el.querySelector('[data-msg]');
  m.hidden = false;
  m.textContent = text;
}

const timers = new Map();
function schedule(alarm) {
  const wait = alarm.at - Date.now();
  if (wait < 0 || wait > 2 ** 31 - 1) return;
  clearTimeout(timers.get(alarm.key));
  timers.set(
    alarm.key,
    setTimeout(() => {
      if (Notification.permission === 'granted') new Notification(`30분 뒤 출발 마감 ${alarm.deadline}`, { body: `${alarm.name} · ${alarm.dateLabel}. 이때까지 출발해야 해 지기 전에 내려옵니다.`, tag: alarm.key });
    }, wait),
  );
}

function stored() {
  try {
    return JSON.parse(localStorage.getItem(ALARMS) || '[]').filter((a) => a.at > Date.now());
  } catch {
    return [];
  }
}

for (const a of stored()) {
  schedule(a);
  const el = document.querySelector(`[data-course="${CSS.escape(a.id)}"]`);
  if (el && a.date === state.date) message(el, `${a.dateLabel} ${a.alertClock}(마감 ${a.deadline}의 30분 전)에 이 브라우저로 알립니다.`);
}

document.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-notify], [data-share]');
  if (!btn) return;
  const el = btn.closest('[data-course]');
  const c = byId.get(el.dataset.course);
  const plan = el._plan || planOf(c);
  if (btn.matches('[data-share]')) {
    const url = `${location.origin}/course/${encodeURIComponent(c.id)}${query()}`;
    const text = shareText(c.name, state.date, plan);
    try {
      if (navigator.share) await navigator.share({ title: '하산 시계', text, url });
      else {
        await navigator.clipboard.writeText(`${text} ${url}`);
        message(el, '공유할 문장과 주소를 복사했습니다.');
      }
    } catch (err) {
      if (err?.name !== 'AbortError') message(el, `이 주소를 복사해 공유하세요: ${url}`);
    }
    return;
  }
  if (!plan.possible) return message(el, `${dateKo(state.date)}에는 해 있는 동안 끝낼 수 없는 코스라 알림을 만들지 않았습니다. 날짜나 걸음을 바꿔 보세요.`);
  const deadlineMs = kstToMs(state.date, plan.deadline);
  if (deadlineMs <= Date.now()) return message(el, `${dateKo(state.date)} 출발 마감 ${fmtClock(plan.deadline)}이 이미 지났습니다. 다른 날짜를 고르세요.`);
  if (!('Notification' in window)) return message(el, '이 브라우저는 알림을 지원하지 않습니다. 캘린더 버튼으로 일정에 넣어 두세요.');
  const perm = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
  if (perm !== 'granted') return message(el, '알림 권한이 꺼져 있습니다. 캘린더 버튼으로 일정에 넣어 두세요.');
  const at = Math.max(Date.now() + 1000, deadlineMs - 30 * 60000);
  const alarm = { key: `${c.id}:${state.date}`, id: c.id, name: c.name, date: state.date, dateLabel: dateKo(state.date), at, deadline: fmtClock(plan.deadline), alertClock: fmtClock(plan.deadline - 30) };
  localStorage.setItem(ALARMS, JSON.stringify([...stored().filter((a) => a.key !== alarm.key), alarm]));
  schedule(alarm);
  message(el, `${alarm.dateLabel} ${alarm.alertClock}(마감 ${alarm.deadline}의 30분 전)에 이 브라우저로 알립니다. 탭을 닫아도 받으려면 캘린더에도 넣어 두세요.`);
});

