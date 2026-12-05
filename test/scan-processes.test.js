'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { runScanProcesses } = require('../bin/scan-processes');

function fixture(t, processes) {
  const procRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'scan-processes-'));
  t.after(() => fs.rmSync(procRoot, { recursive: true, force: true }));
  const owners = new Map();
  const executables = new Map();
  for (const item of processes) {
    const directory = path.join(procRoot, String(item.pid));
    fs.mkdirSync(directory);
    fs.writeFileSync(path.join(directory, 'cmdline'), Buffer.from(item.cmdline.join('\0')));
    if (item.environ !== undefined) {
      fs.writeFileSync(path.join(directory, 'environ'), Buffer.from(item.environ));
    }
    owners.set(String(item.pid), item.uid);
    executables.set(String(item.pid), item.executable);
  }
  return {
    procRoot,
    options: {
      procRoot,
      platform: 'linux',
      uid: 1000,
      readProcessUid: (directory) => owners.get(path.basename(directory)),
      readExecutablePath: (file) => executables.get(path.basename(path.dirname(file))),
    },
  };
}

function run(options) {
  const stdout = [];
  const stderr = [];
  const status = runScanProcesses({
    ...options,
    stdout: (line) => stdout.push(line),
    stderr: (line) => stderr.push(line),
  });
  return { status, stdout: stdout.join('\n'), stderr: stderr.join('\n') };
}

test('scan-processes reports only matching variable names and identifies the pid update loop', (t) => {
  const { options } = fixture(t, [
    {
      pid: 101,
      uid: 1000,
      executable: '/usr/bin/codex',
      cmdline: ['codex', 'app-server', '--listen', 'unix://socket'],
      environ: 'DUMMY_API_KEY=sk-dummy-xxxx\0safe=value-not-for-output\0',
    },
    {
      pid: 202,
      uid: 1000,
      executable: '/opt/codex/bin/codex',
      cmdline: ['codex', 'app-server', 'daemon', 'pid-update-loop'],
      environ: 'auth_token=dummy-token-value\0OTHER=not-a-key\0',
    },
    {
      pid: 203,
      uid: 1000,
      executable: '/usr/bin/codex',
      cmdline: ['codex', '--label=app-server'],
      environ: 'LANG=C\0',
    },
    {
      pid: 303,
      uid: 1000,
      executable: '/usr/bin/node',
      cmdline: ['node', 'server.js'],
      environ: 'DUMMY_SECRET=not-selected\0',
    },
    {
      pid: 404,
      uid: 2000,
      executable: '/usr/bin/codex',
      cmdline: ['codex', 'app-server'],
      environ: 'DUMMY_PASSWORD=other-user\0',
    },
    {
      pid: 505,
      uid: 1000,
      executable: '/usr/bin/codex',
      cmdline: ['codex', 'app-server'],
    },
  ]);
  const result = run({ ...options, jsonOutput: true });
  assert.equal(result.status, 1);
  assert.equal(result.stderr, '');
  assert.deepEqual(JSON.parse(result.stdout), {
    supported: true,
    processes: [
      { pid: 101, kind: 'app-server', variableNames: ['DUMMY_API_KEY'] },
      { pid: 202, kind: 'pid-update-loop', variableNames: ['auth_token'] },
      { pid: 203, kind: 'その他', variableNames: [] },
    ],
    hint: '対応の目安: `codex app-server daemon stop` の後も `pid-update-loop` が残る場合があります。次回は `--no-daemon` で起動するとデーモンを作りません。',
  });
  assert.doesNotMatch(result.stdout, /sk-dummy-xxxx|dummy-token-value|not-for-output|other-user/);
  assert.doesNotMatch(result.stderr, /sk-dummy-xxxx|dummy-token-value|not-for-output|other-user/);
});

test('scan-processes returns zero for matching processes without secret-like names', (t) => {
  const { options } = fixture(t, [{
    pid: 601,
    uid: 1000,
    executable: '/usr/bin/codex',
    cmdline: ['codex', 'app-server'],
    environ: 'LANG=C\0HOME=/home/example\0',
  }]);
  const result = run({ ...options, jsonOutput: false });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /pid 601 \| app-server \| 該当する変数名なし/);
  assert.match(result.stdout, /--no-daemon/);
  assert.equal(result.stderr, '');
});

test('scan-processes skips unreadable PIDs without printing errors or values', (t) => {
  const { options } = fixture(t, [{
    pid: 701,
    uid: 1000,
    executable: '/usr/bin/codex',
    cmdline: ['codex', 'app-server'],
  }]);
  const result = run(options);
  assert.equal(result.status, 0);
  assert.equal(result.stdout, '条件に一致する Codex app-server プロセスはありませんでした。\n'
    + '対応の目安: `codex app-server daemon stop` の後も `pid-update-loop` が残る場合があります。次回は `--no-daemon` で起動するとデーモンを作りません。');
  assert.equal(result.stderr, '');
});

test('scan-processes reports unsupported operating systems and exits successfully', () => {
  const result = run({ platform: 'win32', procRoot: 'missing-proc-root' });
  assert.equal(result.status, 0);
  assert.equal(result.stdout, 'このOSでは未対応です。');
  assert.equal(result.stderr, '');
});
