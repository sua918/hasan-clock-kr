// Vercel 배포 설정: 프레임워크 프리셋 자동 감지를 끄고, 루트를 포함한 모든 경로를 함수로 보낸다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

test('vercel.json: framework null, 함수 설정, 루트 rewrite', () => {
  assert.ok(Object.hasOwn(vercel, 'framework') && vercel.framework === null);
  assert.ok(vercel.functions['api/index.mjs'], 'api/index.mjs 함수');
  assert.ok(existsSync(new URL('../api/index.mjs', import.meta.url)));
  const root = vercel.rewrites.find((r) => r.source === '/');
  assert.ok(root && root.destination.startsWith('/api/index'), '루트(/) rewrite');
  assert.ok(vercel.rewrites.some((r) => r.source === '/:path*' && r.destination.startsWith('/api/index')), '나머지 경로 rewrite');
  assert.ok(!('buildCommand' in vercel) || !vercel.buildCommand, '빌드 명령 없음');
});

test('package.json: Node 24.x, npm 의존성 없음', () => {
  assert.equal(pkg.engines?.node, '24.x');
  assert.equal(Object.keys(pkg.dependencies || {}).length, 0);
});

test('Vercel 진입점이 원래 경로를 복원해 같은 처리기로 넘긴다', async () => {
  const { default: handler } = await import('../api/index.mjs');
  const res = { headers: {}, status: 0, body: '', headersSent: false, writeHead(s, h) { this.status = s; Object.assign(this.headers, h); this.headersSent = true; }, end(b = '') { this.body += b; this.done?.(); } };
  const finished = new Promise((r) => (res.done = r));
  handler({ url: '/api/index?__path=robots.txt', headers: { host: 'example.com' }, method: 'GET' }, res);
  await finished;
  assert.equal(res.status, 200);
  assert.match(res.body, /Sitemap: http:\/\/example\.com\/sitemap\.xml/);
});
