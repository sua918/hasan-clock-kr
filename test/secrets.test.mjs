// 저장소와 브라우저로 보내는 파일에 키가 없는지 확인한다.
// GENRANK_API_KEY를 넣고 실행하면(npm test 앞에 --env-file) 실제 키 값도 찾는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function trackedFiles() {
  try {
    const out = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' });
    return out.split('\n').filter(Boolean);
  } catch {
    return null;
  }
}

test('.env 파일은 저장소에 올라가지 않는다', (t) => {
  const files = trackedFiles();
  if (!files) return t.skip('git 없음');
  assert.deepEqual(files.filter((f) => /(^|\/)\.env(\..+)?$/.test(f) && !f.endsWith('.env.example')), []);
});

test('저장소 파일에 키 값이 없다', (t) => {
  const files = trackedFiles();
  if (!files) return t.skip('git 없음');
  const key = process.env.GENRANK_API_KEY;
  for (const f of files) {
    const text = readFileSync(path.join(ROOT, f), 'latin1');
    if (key) assert.ok(!text.includes(key), `${f}에 GENRANK_API_KEY 값이 있습니다`);
    assert.doesNotMatch(text, /Bearer\s+[A-Za-z0-9_-]{24,}/, `${f}에 토큰처럼 보이는 값이 있습니다`);
  }
});

test('브라우저로 보내는 스크립트는 키와 GenRank API를 쓰지 않는다', () => {
  for (const f of ['public/app.js', 'lib/plan.mjs', 'lib/sun.mjs']) {
    const text = readFileSync(path.join(ROOT, f), 'utf8');
    assert.doesNotMatch(text, /GENRANK_API_KEY|api\.genrank|\/api\/v2/, f);
  }
});
