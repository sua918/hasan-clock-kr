// 테스트용 가짜 GenRank API와 앱 서버 실행 도우미. 답 원문은 테스트를 위해 지어낸 문장이다.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const WEEK = '2026-12-20';

const MODELS = [
  { model_id: 'anthropic/claude-haiku-5.5', name: 'Claude Haiku 5.5', provider: 'Anthropic' },
  { model_id: 'openai/gpt-6-luna', name: 'GPT-6 Luna', provider: 'OpenAI' },
];
const QUESTIONS = [
  { slug: 'mountains-hiking-ko', text: '등산하기 가장 좋은 산은 어디인가?', first_measured_week: '2026-05-17' },
  { slug: 'mountain-trails-beginners-ko', text: '초보자에게 가장 좋은 등산 코스는?', first_measured_week: '2026-05-17' },
];
const ANSWERS = {
  'mountains-hiking-ko': [
    '설악산 공룡능선은 비선대에서 마등령까지 이어지며 16시간 이상 걸리는 고난도 코스입니다. 겨울에는 해가 빨리 지므로 일몰 시간을 확인하세요.',
    '태백산 유일사 코스는 왕복 약 4시간 걸립니다. 북한산 백운대는 입산 시간 지정제로 오후 4시까지 입산해야 합니다.',
  ],
  'mountain-trails-beginners-ko': ['태백산 유일사 코스는 왕복 5시간 정도 잡으세요.', '경치가 좋은 산이 많습니다.'],
};

function result(q) {
  return {
    question: { slug: q.slug, text: q.text },
    week_start: WEEK,
    methodology_version: '7.2',
    models: MODELS,
    responses: ANSWERS[q.slug].map((text, i) => ({ model_id: MODELS[i].model_id, status: 'ok', measured_at: '2026-12-19T16:00:00Z', response_text: text })),
    entities: [{ slug: '설악산', name: '설악산' }, { slug: '태백산', name: '태백산' }],
  };
}

/**
 * mode: ok | slow | rate | error | empty. 실행 중에 mock.mode를 바꿀 수 있다.
 */
export async function startMock(mode = 'ok') {
  const mock = { mode, hits: [], auth: new Set() };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    mock.hits.push(url.pathname);
    mock.auth.add(req.headers.authorization || '');
    const json = (status, body, headers = {}) => {
      res.writeHead(status, { 'content-type': 'application/json', ...headers });
      res.end(JSON.stringify(body));
    };
    if (mock.mode === 'slow') await new Promise((r) => setTimeout(r, 1500));
    if (mock.mode === 'rate') return json(429, { error: 'Too many requests', code: 'RATE_LIMITED' }, { 'retry-after': '42' });
    if (mock.mode === 'error') return json(500, { error: 'Internal error', code: 'INTERNAL' });
    if (url.pathname === '/runs') {
      return json(200, { runs: mock.mode === 'empty' ? [] : [{ week_start: WEEK, status: 'completed', language: 'ko', scope: 'national' }] });
    }
    if (url.pathname.startsWith('/categories/')) return json(200, { category: { name_ko: '산 및 등산로' }, questions: QUESTIONS });
    if (url.pathname === '/questions/results') {
      const slugs = (url.searchParams.get('slugs') || '').split(',');
      return json(200, { results: QUESTIONS.filter((q) => slugs.includes(q.slug)).map(result), missing: [] });
    }
    const m = url.pathname.match(/^\/questions\/([^/]+)\/results$/);
    if (m) return json(404, { error: 'Not found', code: 'NO_RESULTS' });
    return json(404, { error: 'Not found', code: 'NOT_FOUND' });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  mock.url = `http://127.0.0.1:${server.address().port}`;
  mock.close = () => new Promise((r) => server.close(r));
  return mock;
}

async function freePort() {
  const s = http.createServer();
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const { port } = s.address();
  await new Promise((r) => s.close(r));
  return port;
}

/**
 * 앱 서버를 별도 프로세스로 띄운다. 저장소(DATA_DIR)는 매번 새 임시 폴더라 이전 응답이 섞이지 않는다.
 */
export async function startApp(env = {}) {
  const port = await freePort();
  const dataDir = mkdtempSync(path.join(os.tmpdir(), 'hasan-test-'));
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GENRANK_|KV_|UPSTASH_|PUBLIC_BASE_URL|VERCEL)/.test(k)));
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: ROOT,
    env: { ...clean, PORT: String(port), DATA_DIR: dataDir, NOW_ISO: '2026-12-24T01:00:00Z', HISTORY_WEEKS: '1', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stderr.on('data', (d) => (log += d));
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`서버가 뜨지 않았습니다: ${log}`)), 10000);
    child.stdout.on('data', (d) => {
      log += d;
      if (String(d).includes('[hasan] http://')) {
        clearTimeout(t);
        resolve();
      }
    });
    child.on('exit', (code) => reject(new Error(`서버 종료(${code}): ${log}`)));
  });
  const base = `http://127.0.0.1:${port}`;
  return {
    base,
    get: (p) => fetch(base + p).then(async (r) => ({ status: r.status, headers: r.headers, body: Buffer.from(await r.arrayBuffer()) })),
    log: () => log,
    stop: async () => {
      child.kill();
      await new Promise((r) => (child.exitCode !== null ? r() : child.once('exit', r)));
      rmSync(dataDir, { recursive: true, force: true });
    },
  };
}
