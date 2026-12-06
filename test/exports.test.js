'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');

const cliPath = path.join(__dirname, '..', 'bin', 'ai-secret-check.js');

function makeRoot(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-secret-check-exports-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

function run(root, ...args) {
  return spawnSync(process.execPath, [cliPath, 'scan-exports', root, ...args], {
    encoding: 'utf8', windowsHide: true,
  });
}

function initGit(root) {
  const result = spawnSync('git', ['init', '--quiet'], { cwd: root, encoding: 'utf8', windowsHide: true });
  if (result.error?.code === 'ENOENT') return false;
  assert.equal(result.status, 0, 'git init should succeed');
  return true;
}

test('scan-exports detects filename and content keys without printing values', (t) => {
  const root = makeRoot(t);
  const filenameSecret = 'sk-proj-DUMMYVALUE012345678901234567';
  const contentSecret = 'ghp_DUMMYVALUE012345678901234567';
  const filename = `2026-12-07-123456-${filenameSecret}.txt`;
  fs.writeFileSync(path.join(root, filename), `ordinary text\nGITHUB_TOKEN=${contentSecret}\n`, 'utf8');
  initGit(root);

  const result = run(root);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /2026-12-07-123456-\[REDACTED\]\.txt:ファイル名: APIキー形式 \(sk-\)/);
  assert.match(result.stdout, /2026-12-07-123456-\[REDACTED\]\.txt:行 2: GitHubトークン形式 \(ghp_\)/);
  assert.match(result.stdout, /gitignore 済み: いいえ/);
  assert.doesNotMatch(result.stdout + result.stderr, /DUMMYVALUE/);
  assert.doesNotMatch(result.stdout + result.stderr, /GITHUB_TOKEN=/);
});

test('scan-exports checks ignored status and ignores names outside the export pattern', (t) => {
  const root = makeRoot(t);
  if (!initGit(root)) return t.skip('git is unavailable');
  fs.writeFileSync(path.join(root, '.gitignore'), '2026-12-07-123456-*.txt\n', 'utf8');
  fs.writeFileSync(path.join(root, '2026-12-07-123456-safe.txt'), 'sk-ant-DUMMYVALUE0123456789', 'utf8');
  fs.writeFileSync(path.join(root, 'notes.txt'), 'sk-ant-DUMMYVALUE0123456789', 'utf8');

  const result = run(root);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /:行 1: Anthropic APIキー形式（gitignore 済み: はい）/);
  assert.doesNotMatch(result.stdout, /notes\.txt/);
  assert.doesNotMatch(result.stdout, /DUMMYVALUE/);
});

test('scan-exports returns zero when there are no matching exports', (t) => {
  const root = makeRoot(t);
  fs.writeFileSync(path.join(root, 'not-an-export.txt'), 'ghp_DUMMYVALUE012345678901234567', 'utf8');
  const result = run(root);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /一致なし/);
  assert.doesNotMatch(result.stdout, /DUMMYVALUE/);
});
