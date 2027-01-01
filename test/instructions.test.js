'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const test = require('node:test');

const cliPath = path.join(__dirname, '..', 'bin', 'ai-secret-check.js');

function makeFixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-secret-check-instructions-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

function write(root, relativePath, content = '') {
  const target = path.join(root, relativePath);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
}

function run(args, cwd, envOverrides = {}) {
  return spawnSync(process.execPath, [cliPath, ...args], {
    encoding: 'utf8',
    cwd,
    env: {
      ...process.env,
      HOME: path.join(cwd, '.test-home'),
      USERPROFILE: process.env.USERPROFILE || path.join(cwd, '.test-home'),
      CODEX_HOME: '',
      CLAUDE_CONFIG_DIR: '',
      ...envOverrides,
    },
  });
}

function initGit(directory) {
  fs.mkdirSync(directory, { recursive: true });
  const result = spawnSync('git', ['init', directory], { encoding: 'utf8', shell: false, windowsHide: true });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
}

test('scan-instructions reports target and ancestor metadata without reading file contents', (t) => {
  const fixture = makeFixture(t);
  const repo = path.join(fixture, 'repo');
  const target = path.join(repo, 'a', 'b');
  initGit(repo);

  const dummyContents = [
    'DUMMY_TARGET_AGENT_CONTENT',
    'DUMMY_PARENT_CLAUDE_LOCAL_CONTENT',
    'DUMMY_CLAUDE_DIRECTORY_CONTENT',
    'DUMMY_REPO_CLAUDE_CONTENT',
    'DUMMY_OUTSIDE_GIT_CONTENT',
  ];
  write(target, 'AGENTS.md', dummyContents[0]);
  write(path.join(repo, 'a'), 'CLAUDE.local.md', dummyContents[1]);
  write(path.join(repo, 'a'), '.claude/CLAUDE.md', dummyContents[2]);
  write(repo, 'CLAUDE.md', dummyContents[3]);
  write(fixture, 'AGENTS.override.md', dummyContents[4]);

  const result = run(['scan-instructions', target, '--json'], target);
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  assert.equal(output.gitRoot, repo);
  assert.deepEqual(output.results.map((entry) => entry.path), [
    path.join(target, 'AGENTS.md'),
    path.join(repo, 'a', 'CLAUDE.local.md'),
    path.join(repo, 'a', '.claude', 'CLAUDE.md'),
    path.join(repo, 'CLAUDE.md'),
    path.join(fixture, 'AGENTS.override.md'),
  ]);
  assert.deepEqual(output.results.map((entry) => entry.aboveTarget), [false, true, true, true, true]);
  assert.deepEqual(output.results.map((entry) => entry.outsideGitRoot), [false, false, false, false, true]);
  for (let index = 0; index < dummyContents.length; index += 1) {
    assert.equal(output.results[index].fileName, path.basename(output.results[index].path));
    assert.equal(output.results[index].sizeBytes, Buffer.byteLength(dummyContents[index]));
    assert.ok(!result.stdout.includes(dummyContents[index]));
  }
});

test('scan-instructions defaults to cwd and returns zero when no files are found', (t) => {
  const root = makeFixture(t);
  const result = run(['scan-instructions'], root);
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(run(['scan-instructions', root, '--json'], root).stdout);
  assert.deepEqual(output.results, []);
  assert.deepEqual(output.skills, []);
  assert.equal(output.gitRoot, 'Git管理外');

  const textResult = run(['scan-instructions'], root);
  assert.equal(textResult.status, 0);
  assert.match(textResult.stdout, /指示ファイルは見つかりませんでした/);
  assert.match(textResult.stdout, /Skills・カスタムコマンド\r?\nなし/);
  assert.match(textResult.stdout, /各ツールの設定と公式ドキュメントを確認/);
});

test('scan-instructions marks files as Git管理外 when the target is not in a repository', (t) => {
  const root = makeFixture(t);
  write(root, 'AGENTS.md', 'DO_NOT_PRINT_THIS_CONTENT');

  const result = run(['scan-instructions', root, '--json'], root);
  assert.ifError(result.error);
  assert.equal(result.status, 0);
  const output = JSON.parse(result.stdout);
  assert.equal(output.gitRoot, 'Git管理外');
  assert.equal(output.results[0].outsideGitRoot, 'Git管理外');
  assert.doesNotMatch(result.stdout, /DO_NOT_PRINT_THIS_CONTENT/);
});

test('scan-instructions excludes home Claude and Codex configuration directories', (t) => {
  const root = makeFixture(t);
  const home = path.join(root, 'home');
  const target = path.join(home, 'projects', 'repo');
  fs.mkdirSync(target, { recursive: true });
  write(home, '.claude/CLAUDE.md', 'HOME_CLAUDE_CONFIG_CONTENT');
  write(home, '.codex/CLAUDE.md', 'HOME_CODEX_CONFIG_CONTENT');

  const result = run(['scan-instructions', target, '--json'], target, { HOME: home });
  assert.ifError(result.error);
  assert.equal(result.status, 0);
  const output = JSON.parse(result.stdout);
  assert.deepEqual(output.results, []);
  assert.deepEqual(output.skills, []);
  assert.doesNotMatch(result.stdout, /HOME_CLAUDE_CONFIG_CONTENT|HOME_CODEX_CONFIG_CONTENT/);
});

test('scan-instructions rejects invalid paths and extra positional arguments', (t) => {
  const root = makeFixture(t);
  const file = path.join(root, 'not-a-directory');
  fs.writeFileSync(file, '');

  for (const args of [
    ['scan-instructions', path.join(root, 'missing')],
    ['scan-instructions', file],
    ['scan-instructions', root, 'extra'],
    ['scan-instructions', root, '--json', '--json'],
  ]) {
    const result = run(args, root);
    assert.ifError(result.error);
    assert.equal(result.status, 2);
  }
});

test('scan-instructions lists only direct skills and commands in stable order', (t) => {
  const root = makeFixture(t);
  const target = path.join(root, 'project');
  initGit(target);
  write(root, 'AGENTS.md');
  write(root, '.claude/commands/parent.md');
  write(root, '.claude/skills/parent/SKILL.md');
  write(target, '.claude/skills/z/SKILL.md', 'DUMMY_SKILL');
  write(target, '.claude/skills/a/SKILL.md', '例');
  write(target, '.claude/commands/check.md', 'DUMMY_COMMAND');
  write(target, '.claude/skills/SKILL.md');
  write(target, '.claude/skills/a/deep/SKILL.md');
  write(target, '.claude/skills/b/SKILL.md/nested');
  write(target, '.claude/commands/nested/skip.md');
  write(target, '.claude/commands/directory.md/skip.md');
  write(target, '.claude/commands/skip.txt');

  const json = run(['scan-instructions', target, '--json'], root);
  assert.equal(json.status, 0, json.stderr);
  const output = JSON.parse(json.stdout);
  assert.deepEqual(output.results.map((entry) => entry.path), [path.join(root, 'AGENTS.md')]);
  assert.deepEqual(output.skills, [
    ['skills/a/SKILL.md', 3],
    ['skills/z/SKILL.md', 11],
    ['commands/check.md', 13],
  ].map(([name, sizeBytes]) => ({
    path: path.join(target, '.claude', name), fileName: path.basename(name), sizeBytes, outsideGitRoot: false,
  })));
  const text = run(['scan-instructions'], target);
  assert.equal(text.status, 0, text.stderr);
  assert.match(text.stdout, /AGENTS\.md.*Skills・カスタムコマンド.*SKILL\.md.*check\.md.*13 バイト.*Git ルートの外: いいえ/s);
  assert.doesNotMatch(text.stdout + json.stdout, /DUMMY_SKILL|DUMMY_COMMAND/);
});

test('scan-instructions uses metadata even for unreadable files', (t) => {
  const root = makeFixture(t);
  const names = ['.claude/skills/a/SKILL.md', '.claude/commands/run.md'];
  for (const name of names) {
    write(root, name, '例');
    if (process.platform !== 'win32') fs.chmodSync(path.join(root, name), 0);
  }
  const { scanInstructions } = require('../bin/scan-instructions');
  const reads = ['openSync', 'readFileSync', 'createReadStream'].map((method) =>
    t.mock.method(fs, method, () => assert.fail('unexpected content access')));
  const output = scanInstructions(root);
  assert.deepEqual(output.skills.map((file) => file.sizeBytes), [3, 3]);
  assert.ok(output.skills.every((file) => file.outsideGitRoot === 'Git管理外'));
  for (const read of reads) assert.equal(read.mock.callCount(), 0);
});

test('scan-instructions skips home skills and commands even when targeting home', (t) => {
  const home = makeFixture(t);
  write(home, '.claude/commands/check.md');
  write(home, '.claude/skills/a/SKILL.md');
  const result = run(['scan-instructions', '--json'], home, { HOME: home, USERPROFILE: home });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).skills, []);
});

test('scan-instructions skips directory links at every level and linked files', (t) => {
  const root = makeFixture(t);
  const outside = path.join(root, 'outside');
  write(outside, '.claude/commands/check.md');
  write(outside, '.claude/skills/a/SKILL.md');
  for (const name of ['.claude', '.claude/commands', '.claude/skills', '.claude/skills/a',
    '.claude/commands/check.md', '.claude/skills/a/SKILL.md']) {
    const target = fs.mkdtempSync(path.join(root, 'target-'));
    const link = path.join(target, name);
    fs.mkdirSync(path.dirname(link), { recursive: true });
    if (process.platform === 'win32' && name.endsWith('.md')) continue;
    fs.symlinkSync(path.join(outside, name), link, name.endsWith('.md') ? 'file' : 'junction');
    const result = run(['scan-instructions', '--json'], target);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout).skills, [], name);
  }
});
