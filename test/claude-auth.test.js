'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const cli = path.join(__dirname, '..', 'bin', 'ai-secret-check.js');
const TOKEN_SUFFIX = 'SYNTHETIC_LITERAL_SUFFIX_000';
const TOKEN = 'sk-ant-' + TOKEN_SUFFIX;
const HELPER = '/synthetic/SYNTHETIC_HELPER_COMMAND';
const ENV_VALUE = 'SYNTHETIC_ENV_VALUE';
const APPROVED = 'SYNTHETIC_APPROVED_SUFFIX';
const REJECTED = 'SYNTHETIC_REJECTED_SUFFIX';
const MALFORMED = 'SYNTHETIC_MALFORMED_INPUT';
const BACKUP = 'SYNTHETIC_BACKUP_FILENAME';
const READ_ERROR = 'SYNTHETIC_RAW_READ_ERROR';
const BACKUP_DIR = '.claude/backups';
const EMPTY_COUNTS = { approved: 0, rejected: 0 };

function write(root, relative, data) {
  const file = path.join(root, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data));
  return file;
}

function fixture(t) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'claude-auth-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const home = path.join(root, 'SYNTHETIC_HOME');
  const project = path.join(root, 'SYNTHETIC_PROJECT');
  fs.mkdirSync(home);
  fs.mkdirSync(project);
  return { root, home, project };
}

function scan({ root, home, project }, args, expected, { env, preload, cwd = project } = {}) {
  const stdoutFile = path.join(root, 'stdout.txt');
  const stderrFile = path.join(root, 'stderr.txt');
  const stdout = fs.openSync(stdoutFile, 'w');
  const stderr = fs.openSync(stderrFile, 'w');
  let result;
  try {
    result = spawnSync(process.execPath, [
      ...(preload ? ['--require', preload] : []), cli, 'scan-claude-auth', ...args,
    ], {
      cwd,
      env: { HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: path.join(root, 'ignored'), ...env },
      stdio: ['ignore', stdout, stderr],
      timeout: 5000,
    });
  } finally {
    fs.closeSync(stdout);
    fs.closeSync(stderr);
  }
  assert.ifError(result.error);
  result.stdout = fs.readFileSync(stdoutFile, 'utf8');
  result.stderr = fs.readFileSync(stderrFile, 'utf8');
  for (const secret of [root, home, project, 'sk-ant-', TOKEN_SUFFIX, HELPER, 'SYNTHETIC_HELPER_COMMAND',
    ENV_VALUE, APPROVED, REJECTED, MALFORMED, BACKUP, READ_ERROR]) {
    assert.ok(!result.stdout.includes(secret) && !result.stderr.includes(secret), 'scan leaked fixture data');
  }
  assert.equal(result.status, expected, result.stderr);
  return result;
}

test('scan-claude-auth: missing paths are clear and off-scope settings are ignored', (t) => {
  const f = fixture(t);
  write(f.project, '.claude/nested/settings.json', { apiKeyHelper: TOKEN });
  write(f.project, '.claude.json', { customApiKeyResponses: { approved: [APPROVED] } });
  write(f.project, '.claude/settings.other.json', MALFORMED);
  write(f.root, '.claude/settings.json', { apiKeyHelper: TOKEN });
  write(f.root, 'ignored/settings.json', { apiKeyHelper: TOKEN });

  const json = scan(f, ['--json'], 0, { env: { ANTHROPIC_API_KEY: ENV_VALUE } });
  assert.deepEqual(JSON.parse(json.stdout), {
    findings: [], helpers: [], responses: { current: EMPTY_COUNTS, backups: EMPTY_COUNTS }, warnings: [],
  });
  assert.equal(json.stderr, '');
  const text = scan(f, [], 0);
  assert.match(text.stdout, /検出事項はありません/);
  assert.equal(text.stderr, '');
});

test('scan-claude-auth: reports all four top-level helpers and flags embedded literal tokens', (t) => {
  const f = fixture(t);
  write(f.project, '.claude/settings.json', { apiKeyHelper: HELPER });
  write(f.project, '.claude/settings.local.json', { nested: { apiKeyHelper: TOKEN } });
  write(f.home, '.claude/settings.json', { apiKeyHelper: null });
  write(f.home, '.claude/settings.local.json', { apiKeyHelper: HELPER });
  const ordinary = JSON.parse(scan(f, [f.project, '--json'], 0, { cwd: f.root }).stdout);
  assert.deepEqual(ordinary.helpers, [
    '.claude/settings.json', '~/.claude/settings.json', '~/.claude/settings.local.json',
  ]);
  assert.deepEqual(ordinary.findings, []);
  assert.match(scan(f, [], 0).stdout, /apiKeyHelper あり/);

  write(f.project, '.claude/settings.local.json', { apiKeyHelper: `printf '%s' '${TOKEN}'` });
  const json = scan(f, ['--json', f.project], 1, { cwd: f.root });
  const output = JSON.parse(json.stdout);
  assert.equal(output.helpers.length, 4);
  assert.deepEqual(output.findings, [
    { source: '.claude/settings.local.json', severity: 'high', type: 'literal_api_key' },
  ]);
  assert.equal(json.stderr, '');
  assert.match(scan(f, [], 1).stdout, /\[high\].*settings\.local\.json/);
});

test('scan-claude-auth: checks environment presence without reading its value or running helpers', (t) => {
  const f = fixture(t);
  write(f.home, '.claude/settings.local.json', { apiKeyHelper: HELPER });
  const preload = write(f.root, 'guard.cjs', `
const name = 'ANTHROPIC_API_KEY';
const fail = () => { throw new Error('forbidden access'); };
process.env = new Proxy(process.env, {
  get(target, key) { return key === name ? fail() : Reflect.get(target, key); },
  getOwnPropertyDescriptor(target, key) {
    return key === name ? fail() : Reflect.getOwnPropertyDescriptor(target, key);
  },
});
const childProcess = require('node:child_process');
for (const method of ['exec', 'execSync', 'execFile', 'execFileSync', 'fork', 'spawn', 'spawnSync']) {
  childProcess[method] = () => process.exit(99);
}
for (const protocol of ['node:http', 'node:https']) {
  const client = require(protocol);
  client.get = client.request = fail;
}
require('node:net').Socket.prototype.connect = fail;
globalThis.fetch = fail;
`);
  for (const value of ['', ENV_VALUE]) {
    const options = { preload, env: { ANTHROPIC_API_KEY: value } };
    const json = scan(f, ['--json'], 1, options);
    assert.equal(json.stderr, '');
    assert.deepEqual(JSON.parse(json.stdout).findings, [
      { source: '~/.claude/settings.local.json', severity: 'medium', type: 'auth_coexistence' },
    ]);
    assert.match(scan(f, [], 1, options).stdout, /\[medium\].*ANTHROPIC_API_KEY/);
  }
});

test('scan-claude-auth: counts only response arrays in the home state and direct named backups', (t) => {
  const f = fixture(t);
  const state = (approved, rejected) => ({ customApiKeyResponses: { approved, rejected }, apiKeyHelper: TOKEN });
  write(f.home, '.claude.json', state([APPROVED, APPROVED], [REJECTED]));
  write(f.home, `${BACKUP_DIR}/.claude.json.backup.${BACKUP}`, state([APPROVED], [REJECTED, REJECTED]));
  write(f.home, `${BACKUP_DIR}/.claude.json.backup`, state(APPROVED, [REJECTED]));
  write(f.home, `${BACKUP_DIR}/.claude.json`, state([APPROVED], []));
  write(f.home, `${BACKUP_DIR}/unrelated.json`, MALFORMED);
  write(f.home, `${BACKUP_DIR}/.claude.json.backups`, MALFORMED);
  write(f.home, `${BACKUP_DIR}/nested/.claude.json`, MALFORMED);
  write(f.home, `${BACKUP_DIR}/nested/.claude.json.backup.001`, MALFORMED);
  write(f.home, '.claude/.claude.json.backup.002', MALFORMED);
  write(f.project, `${BACKUP_DIR}/.claude.json.backup.003`, MALFORMED);
  fs.mkdirSync(path.join(f.home, BACKUP_DIR, '.claude.json.backup.directory'));

  const json = scan(f, ['--json'], 1);
  assert.deepEqual(JSON.parse(json.stdout), {
    findings: [], helpers: [], warnings: [],
    responses: { current: { approved: 2, rejected: 1 }, backups: { approved: 2, rejected: 3 } },
  });
  const lines = scan(f, [], 1).stdout.trim().split('\n');
  assert.deepEqual(lines, [
    '~/.claude.json の customApiKeyResponses: approved 2件、rejected 1件',
    '~/.claude/backups の customApiKeyResponses 合計: approved 2件、rejected 3件',
  ]);
});

test('scan-claude-auth: current-only approvals and backup-only rejections exit 1, empty arrays exit 0', (t) => {
  const f = fixture(t);
  const state = (approved, rejected) => ({ customApiKeyResponses: { approved, rejected } });
  write(f.home, '.claude.json', state([APPROVED], []));
  assert.deepEqual(JSON.parse(scan(f, ['--json'], 1).stdout).responses, {
    current: { approved: 1, rejected: 0 }, backups: EMPTY_COUNTS,
  });

  write(f.home, '.claude.json', state([], []));
  const backupFile = `${BACKUP_DIR}/.claude.json`;
  write(f.home, backupFile, state([], [REJECTED]));
  assert.deepEqual(JSON.parse(scan(f, ['--json'], 1).stdout).responses, {
    current: EMPTY_COUNTS, backups: { approved: 0, rejected: 1 },
  });

  write(f.home, backupFile, state([], []));
  assert.deepEqual(JSON.parse(scan(f, ['--json'], 0).stdout).responses, {
    current: EMPTY_COUNTS, backups: EMPTY_COUNTS,
  });
});

test('scan-claude-auth: malformed or unreadable inputs produce sanitized notices and scanning continues', (t) => {
  const f = fixture(t);
  write(f.project, '.claude/settings.json', MALFORMED);
  write(f.project, '.claude/settings.local.json', { apiKeyHelper: TOKEN });
  write(f.home, '.claude/settings.json', {});
  write(f.home, '.claude.json', MALFORMED);
  write(f.home, `${BACKUP_DIR}/.claude.json.backup.${BACKUP}`, MALFORMED);
  write(f.home, `${BACKUP_DIR}/.claude.json.backup.002`, {
    customApiKeyResponses: { approved: [APPROVED] },
  });
  const preload = write(f.root, 'unreadable.cjs', `
const fs = require('node:fs');
const path = require('node:path');
const original = fs.openSync;
const unreadable = path.join(process.env.HOME, '.claude', 'settings.json');
fs.openSync = function (file, ...args) {
  if (file === unreadable) throw Object.assign(new Error('${READ_ERROR}'), { code: 'EACCES' });
  return original.call(this, file, ...args);
};
`);
  const json = scan(f, ['--json'], 1, { preload });
  const output = JSON.parse(json.stdout);
  assert.equal(json.stderr, '');
  assert.equal(output.findings.length, 1);
  assert.deepEqual(output.responses, { current: EMPTY_COUNTS, backups: { approved: 1, rejected: 0 } });
  assert.deepEqual(output.warnings, [
    '.claude/settings.json の JSON を確認できません。',
    '~/.claude/settings.json の JSON を確認できません。',
    '~/.claude.json の JSON を確認できません。',
    '~/.claude/backups の JSON を確認できません。',
  ]);
  const text = scan(f, [], 1, { preload });
  assert.match(text.stdout, /\[high\]/);
  assert.equal(text.stderr.split('警告:').length - 1, 4);
  fs.rmSync(path.join(f.project, '.claude/settings.local.json'));
  fs.rmSync(path.join(f.home, BACKUP_DIR, '.claude.json.backup.002'));
  assert.equal(JSON.parse(scan(f, ['--json'], 0, { preload }).stdout).warnings.length, 4);
});

test('scan-claude-auth: skips linked settings, state, backup files and directories', {
  skip: process.platform === 'win32',
}, (t) => {
  const f = fixture(t);
  const outside = path.join(f.root, 'outside');
  const settings = write(outside, 'settings.json', { apiKeyHelper: TOKEN });
  const state = write(outside, '.claude.json.backup.001', { customApiKeyResponses: { approved: [APPROVED] } });
  fs.symlinkSync(outside, path.join(f.project, '.claude'), 'dir');
  fs.mkdirSync(path.join(f.home, BACKUP_DIR), { recursive: true });
  fs.symlinkSync(settings, path.join(f.home, '.claude/settings.json'));
  fs.symlinkSync(state, path.join(f.home, '.claude.json'));
  fs.symlinkSync(state, path.join(f.home, BACKUP_DIR, '.claude.json'));
  fs.symlinkSync(state, path.join(f.home, BACKUP_DIR, '.claude.json.backup.002'));
  fs.mkdirSync(path.join(f.home, '.claude/settings.local.json'));

  for (const linkedFolder of [false, true]) {
    if (linkedFolder) {
      fs.rmSync(path.join(f.home, BACKUP_DIR), { recursive: true });
      fs.symlinkSync(outside, path.join(f.home, BACKUP_DIR), 'dir');
    }
    assert.deepEqual(JSON.parse(scan(f, ['--json'], 0).stdout), {
      findings: [], helpers: [], responses: { current: EMPTY_COUNTS, backups: EMPTY_COUNTS }, warnings: [],
    });
  }
});

test('scan-claude-auth: invalid options use the standard usage error', (t) => {
  const f = fixture(t);
  for (const args of [['--json', '--json'], ['--unknown'], [f.project, f.home]]) {
    const result = scan(f, args, 2);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /Usage: .*scan-claude-auth/);
  }
});
