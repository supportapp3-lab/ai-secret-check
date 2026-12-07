'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');
const cli = path.resolve(__dirname, '../bin/ai-secret-check.js');
const fixture = path.join(__dirname, 'fixtures/allow-rules-settings.json');

function setup(t) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'allow-rules-test-'));
  const root = path.join(temp, 'project');
  const home = path.join(temp, 'home');
  for (const dir of [root, home]) fs.mkdirSync(path.join(dir, '.claude'), { recursive: true });
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const emptyGitConfig = path.join(temp, 'gitconfig');
  fs.writeFileSync(emptyGitConfig, '');
  const clean = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
  const env = { ...clean, HOME: home, USERPROFILE: home, GIT_CONFIG_GLOBAL: emptyGitConfig, GIT_CONFIG_NOSYSTEM: '1' };
  return {
    root, home,
    scan: (args = [], extra = {}) => spawnSync(process.execPath, [cli, 'scan-allow-rules', ...args], {
      cwd: root, encoding: 'utf8', timeout: 8000, env: { ...env, ...extra },
    }),
    git: (...args) => spawnSync('git', args, { cwd: root, encoding: 'utf8', env }),
    gitAt: (cwd, ...args) => spawnSync('git', args, { cwd, encoding: 'utf8', env }),
  };
}

function write(base, filename, permissions) {
  fs.writeFileSync(path.join(base, '.claude', filename), JSON.stringify({ permissions }));
}

test('identifies assignment, known format, and URL findings without showing rules or values', (t) => {
  const { root, scan } = setup(t);
  const target = path.join(root, '.claude', 'settings.local.json');
  fs.copyFileSync(fixture, target);
  const before = fs.readFileSync(target);
  const result = scan();
  assert.equal(result.status, 1);
  assert.equal(result.stderr, '');
  assert.match(result.stdout, /permissions\.allow\[1\]: NAME=値/);
  assert.match(result.stdout, /permissions\.allow\[4\]: HTTPS URL パストークン/);
  assert.match(result.stdout, /permissions\.ask\[1\]: HTTPS URL クエリトークン/);
  assert.match(result.stdout, /permissions\.ask\[2\]: HTTPS URL user:pass/);
  assert.match(result.stdout, /permissions\.deny\[2\]: GitHubトークン形式/);
  assert.match(result.stdout, /permissions\.deny\[3\]: NAME=値/);
  assert.match(result.stdout, /\[REDACTED\]/);
  assert.doesNotMatch(result.stdout, /permissions\.allow\[[235]\]|permissions\.deny\[1\]|dummy-|EXAMPLEUSER|example\.invalid|ghp_T|X_AUTH|npm test|Bash\(/);
  assert.deepEqual(fs.readFileSync(target), before);
  assert.equal(fs.existsSync(path.join(root, 'should-not-exist')), false);
});

test('scans both project files and only the global settings.json', (t) => {
  const { root, home, scan } = setup(t);
  write(root, 'settings.json', { allow: ['Bash(X=12345678 test)'] });
  write(home, 'settings.json', { ask: ['Bash(Y=09876543 test)'] });
  write(home, 'settings.local.json', { deny: ['Bash(Z=12312312 test)'] });
  const result = scan([root]);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /^\.claude\/settings.json: permissions\.allow\[1\]/m);
  assert.match(result.stdout, /^~\/\.claude\/settings.json: permissions\.ask\[1\]/m);
  assert.doesNotMatch(result.stdout, /permissions\.deny|12345678|09876543|12312312/);
});

test('does not double-count when cwd and home are identical', (t) => {
  const { home, scan } = setup(t);
  write(home, 'settings.json', { deny: ['Bash(X=12345678 test)'] });
  const result = scan([home]);
  assert.equal(result.status, 1);
  assert.equal(result.stdout.trim().split(/\r?\n/).length, 1);
});

test('distinguishes tracked, ignored and untracked paths', (t) => {
  const { root, home, scan, git } = setup(t);
  const init = git('init', '--quiet');
  if (init.error?.code === 'ENOENT') return t.skip('Git unavailable');
  assert.equal(init.status, 0, init.stderr);
  fs.writeFileSync(path.join(root, '.gitignore'), '.claude/settings.local.json\n');
  const rules = { allow: ['Bash(X=dummy-test-value test)'] };
  write(root, 'settings.json', rules);
  write(root, 'settings.local.json', rules);
  write(home, 'settings.json', rules);
  assert.match(scan().stdout, /^\.claude\/settings.json:.*未追跡/m);
  assert.equal(git('add', '--', '.claude/settings.json').status, 0);
  const result = scan();
  assert.equal(result.status, 1);
  assert.match(result.stdout, /^\.claude\/settings.local.json:.*ignore済み/m);
  assert.match(result.stdout, /^\.claude\/settings.json:.*追跡済み/m);
  assert.match(result.stdout, /^~\/\.claude\/settings.json:.*未確認/m);
});

test('malformed files do not print input and do not suppress other findings', (t) => {
  const { root, home, scan } = setup(t);
  fs.writeFileSync(path.join(root, '.claude', 'settings.local.json'), '\uFEFFnot-json-secret-fixture');
  write(home, 'settings.json', { allow: ['Bash(X=long-dummy-value test)'] });
  let result = scan();
  assert.equal(result.status, 2);
  assert.match(result.stderr, /\.claude\/settings.local.json: JSON/);
  assert.match(result.stdout, /~\/\.claude\/settings.json/);
  assert.doesNotMatch(result.stdout + result.stderr, /secret-fixture|long-dummy-value/);
  result = scan(['--json']);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /Usage:/);
});

test('no Git and benign input still produce a valid result', (t) => {
  const { root, scan } = setup(t);
  write(root, 'settings.json', { allow: ['Bash(npm test)', 'Bash(X=short npm test)', 'WebFetch(https://example.invalid/docs?q=hello)'] });
  assert.equal(scan([], { PATH: '' }).status, 0);
  write(root, 'settings.json', { allow: ['Bash(NAME=dummy-test-value npm test)'] });
  const result = scan([], { PATH: '' });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /Git: 未確認/);
});

test('skips large input safely and accepts a UTF-8 BOM on a valid file', (t) => {
  const { root, scan } = setup(t);
  const target = path.join(root, '.claude', 'settings.json');
  fs.writeFileSync(target, '\uFEFF' + JSON.stringify({ permissions: { ask: ['Bash(FLAG=dummy-fixture test)'] } }));
  assert.equal(scan().status, 1);
  fs.writeFileSync(target, 's'.repeat(1024 * 1024 + 1));
  const result = scan();
  assert.equal(result.status, 2);
  assert.match(result.stderr, /サイズ上限/);
  assert.equal(result.stdout, '');
});

test('does not read a redirected .claude directory', (t) => {
  const { root, home, scan } = setup(t);
  const source = path.join(root, '.claude');
  const other = path.join(home, 'redirect-target');
  fs.mkdirSync(other);
  fs.writeFileSync(path.join(other, 'settings.local.json'), JSON.stringify({ permissions: { allow: ['Bash(X=synthetic-value test)'] } }));
  fs.rmdirSync(source);
  try {
    fs.symlinkSync(other, source, process.platform === 'win32' ? 'junction' : 'dir');
  } catch (error) {
    if (['EPERM', 'EACCES', 'ENOSYS'].includes(error.code)) return t.skip('directory link unavailable');
    throw error;
  }
  const result = scan();
  assert.equal(result.status, 2);
  assert.match(result.stderr, /通常の設定ファイルではない/);
  assert.equal(result.stdout, '');
  assert.doesNotMatch(result.stderr, /synthetic-value/);
});

test('Git overrides do not redirect classification or write elsewhere', (t) => {
  const { root, home, scan, git } = setup(t);
  const init = git('init', '--quiet');
  if (init.error?.code === 'ENOENT') return t.skip('Git unavailable');
  assert.equal(init.status, 0, init.stderr);
  const local = path.join(root, '.claude', 'settings.json');
  write(root, 'settings.json', { allow: ['Bash(X=dummy-test-value test)'] });
  assert.equal(git('add', '--', '.claude/settings.json').status, 0);
  const unrelated = path.join(home, 'not-an-index');
  const before = fs.readFileSync(local);
  const result = scan([], {
    GIT_DIR: path.join(home, '.git'),
    GIT_WORK_TREE: home,
    GIT_INDEX_FILE: unrelated,
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: 'core.bare',
    GIT_CONFIG_VALUE_0: 'true',
  });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /追跡済み/);
  assert.equal(fs.existsSync(unrelated), false);
  assert.deepEqual(fs.readFileSync(local), before);
});

test('Git repository paths ending in a space retain their classification', (t) => {
  if (process.platform === 'win32') return t.skip('Windows does not use POSIX trailing-space paths');
  const { root, scan, gitAt } = setup(t);
  const spaced = path.join(root, 'spaced repo ');
  fs.mkdirSync(path.join(spaced, '.claude'), { recursive: true });
  const init = gitAt(spaced, 'init', '--quiet');
  if (init.error?.code === 'ENOENT') return t.skip('Git unavailable');
  assert.equal(init.status, 0);
  write(spaced, 'settings.json', { allow: ['Bash(X=dummy-test-value test)'] });
  const result = scan([spaced]);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /未追跡/);
});

test('a non-regular settings path is skipped without opening it', (t) => {
  if (process.platform === 'win32') return t.skip('FIFO unavailable on Windows');
  const { root, scan } = setup(t);
  const file = path.join(root, '.claude', 'settings.local.json');
  const pipe = spawnSync('mkfifo', [file], { timeout: 3000 });
  if (pipe.error?.code === 'ENOENT') return t.skip('mkfifo unavailable');
  assert.equal(pipe.status, 0);
  const result = scan();
  assert.equal(result.status, 2);
  assert.match(result.stderr, /通常の設定ファイルではない/);
});
