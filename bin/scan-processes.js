'use strict';

const fs = require('node:fs');
const path = require('node:path');

const SENSITIVE_NAME = /(?:KEY|TOKEN|SECRET|PASSWORD)/i;
const PROCESS_HINT = '対応の目安: `codex app-server daemon stop` の後も `pid-update-loop` が残る場合があります。次回は `--no-daemon` で起動するとデーモンを作りません。';

function hasBytes(buffer, value) {
  return buffer.includes(Buffer.from(value));
}

function hasArgument(buffer, value) {
  const expected = Buffer.from(value);
  let start = 0;
  for (let index = 0; index <= buffer.length; index += 1) {
    if (index !== buffer.length && buffer[index] !== 0) continue;
    if (buffer.subarray(start, index).equals(expected)) return true;
    start = index + 1;
  }
  return false;
}

function matchingEnvironmentNames(buffer) {
  const names = new Set();
  let start = 0;
  for (let index = 0; index <= buffer.length; index += 1) {
    if (index !== buffer.length && buffer[index] !== 0) continue;
    const end = index;
    let equals = start;
    while (equals < end && buffer[equals] !== 61) equals += 1;
    if (equals > start && equals < end) {
      const name = buffer.toString('utf8', start, equals);
      if (SENSITIVE_NAME.test(name)) names.add(name);
    }
    start = index + 1;
  }
  return [...names].sort((a, b) => a.localeCompare(b));
}

function processKind(cmdline) {
  if (hasBytes(cmdline, 'pid-update-loop')) return 'pid-update-loop';
  if (hasArgument(cmdline, 'app-server')) return 'app-server';
  return 'その他';
}

function runScanProcesses({
  procRoot = '/proc',
  platform = process.platform,
  uid = typeof process.getuid === 'function' ? process.getuid() : null,
  readExecutablePath = (file) => fs.readlinkSync(file),
  readProcessUid = (directory) => fs.statSync(directory).uid,
  stdout = console.log,
  stderr = console.error,
  jsonOutput = false,
} = {}) {
  if (platform !== 'linux') {
    const result = { supported: false, message: 'このOSでは未対応です。' };
    stdout(jsonOutput ? JSON.stringify(result, null, 2) : result.message);
    return 0;
  }

  if (!Number.isInteger(uid)) {
    stderr('実行ユーザーを確認できません。');
    return 2;
  }

  let entries;
  try {
    entries = fs.readdirSync(procRoot, { withFileTypes: true });
  } catch {
    stderr('プロセス一覧を確認できません。');
    return 2;
  }

  const processes = [];
  for (const entry of entries) {
    if (!/^\d+$/.test(entry.name)) continue;
    const pid = Number(entry.name);
    const directory = path.join(procRoot, entry.name);
    let cmdline;
    let executable;
    let kind;
    try {
      if (readProcessUid(directory) !== uid) continue;
      cmdline = fs.readFileSync(path.join(directory, 'cmdline'));
      if (!hasBytes(cmdline, 'app-server')) continue;
      executable = readExecutablePath(path.join(directory, 'exe'));
      if (!executable.toLowerCase().includes('codex')) continue;
      kind = processKind(cmdline);
      // Recheck ownership before reading environ in case the process exited and the PID was reused.
      if (readProcessUid(directory) !== uid) continue;
    } catch {
      continue;
    } finally {
      cmdline?.fill(0);
    }

    let variableNames = [];
    let environment;
    try {
      environment = fs.readFileSync(path.join(directory, 'environ'));
      variableNames = matchingEnvironmentNames(environment);
    } catch {
      // A process may exit or become unreadable while the scan is running.
      continue;
    } finally {
      environment?.fill(0);
    }
    processes.push({ pid, kind, variableNames });
  }

  processes.sort((a, b) => a.pid - b.pid);
  const foundNames = processes.some((item) => item.variableNames.length > 0);
  if (jsonOutput) {
    stdout(JSON.stringify({ supported: true, processes, hint: PROCESS_HINT }, null, 2));
  } else {
    for (const item of processes) {
      const names = item.variableNames.length
        ? item.variableNames.map((name) => JSON.stringify(name)).join(', ')
        : '該当する変数名なし';
      stdout(`pid ${item.pid} | ${item.kind} | ${names}`);
    }
    if (processes.length === 0) stdout('条件に一致する Codex app-server プロセスはありませんでした。');
    stdout(PROCESS_HINT);
  }
  return foundNames ? 1 : 0;
}

module.exports = { matchingEnvironmentNames, runScanProcesses };
