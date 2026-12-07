'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { matchingTypes } = require('./scan-exports');

const GROUPS = ['allow', 'ask', 'deny'];
const MAX_BYTES = 1024 * 1024;
const ASSIGNMENT = /(?:^|[\s(;])([A-Za-z_]\w*)[ \t]*=[ \t]*(?:"([^"\r\n]*)"|'([^'\r\n]*)'|([^ \t\r\n;|&()'"<>]+))/g;
const URL_TEXT = /https:\/\/[^\s"'<>\\()]+/gi;
const CREDENTIAL_PARAM = /^(?:api[-_]?key|access[-_]?token|auth(?:orization)?|key|token|password|passwd|secret|signature|sig|(?:x[-_]amz|x[-_]goog)[-_](?:credential|signature|security[-_]token))$/i;

function tokenLike(value) {
  return /^[a-z0-9._~+=/-]{16,}$/i.test(value) && /[a-z]/i.test(value) && /\d/.test(value);
}

function urlTypes(rule) {
  const types = new Set();
  for (const [raw] of rule.matchAll(URL_TEXT)) {
    let url;
    try {
      url = new URL(raw);
    } catch {
      continue;
    }
    if (url.username && url.password) types.add('HTTPS URL user:pass');
    const segments = url.pathname.split('/').filter(Boolean).map((segment) => {
      try {
        return decodeURIComponent(segment);
      } catch {
        return segment;
      }
    });
    if (segments.some((segment, i) => tokenLike(segment)
        || (i > 0 && /^(?:hooks?|webhooks?|token|secret)$/i.test(segments[i - 1]) && segment.length >= 8)
        || (/^(?:[a-z0-9]+[_-]){1,}[a-z0-9]+$/i.test(segment)
            && i > 1 && /^(?:hooks?|webhooks?)$/i.test(segments[i - 2]) && segment.length >= 12))) {
      types.add('HTTPS URL パストークン');
    }
    for (const [name, value] of url.searchParams) {
      if (value && (CREDENTIAL_PARAM.test(name) || tokenLike(value))) {
        types.add('HTTPS URL クエリトークン');
        break;
      }
    }
  }
  return types;
}

function ruleTypes(rule) {
  const types = new Set(matchingTypes(rule, { includeAssignments: false }));
  for (const match of rule.matchAll(ASSIGNMENT)) {
    const value = match[2] ?? match[3] ?? match[4];
    if (Array.from(value).length >= 8) {
      types.add('NAME=値（8文字以上）');
      break;
    }
  }
  for (const type of urlTypes(rule)) types.add(type);
  return [...types];
}

function git(cwd, args) {
  // Resolve only from absolute PATH entries, not from the inspected directory.
  // On Windows an unqualified executable can otherwise be found in the cwd.
  const name = process.platform === 'win32' ? 'git.exe' : 'git';
  const searchPath = process.env.PATH || '';
  let executable;
  for (const entry of searchPath.split(path.delimiter)) {
    const dir = entry.replace(/^"(.*)"$/, '$1');
    if (!path.isAbsolute(dir) || (process.platform === 'win32' && dir.startsWith('\\'))) continue;
    const candidate = path.join(dir, name);
    try {
      if (!fs.statSync(candidate).isFile()) continue;
      fs.accessSync(candidate, fs.constants.X_OK);
      executable = candidate;
      break;
    } catch {
      // Continue to the next PATH entry.
    }
  }
  if (!executable) return { error: { code: 'ENOENT' } };
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => (
    !/^(?:GIT_(?:TRACE|CURL_VERBOSE|DIR$|WORK_TREE$|INDEX_FILE$|COMMON_DIR$|CONFIG_PARAMETERS$|CONFIG_COUNT$|CONFIG_KEY_|CONFIG_VALUE_))/i.test(key)
  )));
  return spawnSync(executable, args, {
    cwd, encoding: 'utf8', windowsHide: true, timeout: 5000,
    stdio: ['ignore', 'pipe', 'ignore'],
    env: { ...env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' },
  });
}

function gitStatus(fullPath) {
  const top = git(path.dirname(fullPath), ['rev-parse', '--show-toplevel']);
  if (top.error || top.status !== 0 || !top.stdout.trim()) return '未確認';
  const root = top.stdout.trim();
  const relative = path.relative(root, fullPath).split(path.sep).join('/');
  if (!relative || relative === '..' || relative.startsWith('../') || path.isAbsolute(relative)) return '未確認';
  const tracked = git(root, ['--literal-pathspecs', 'ls-files', '--error-unmatch', '--', relative]);
  if (tracked.error) return '未確認';
  if (tracked.status === 0) return '追跡済み';
  if (tracked.status !== 1) return '未確認';
  const ignored = git(root, ['check-ignore', '--quiet', '--', relative]);
  if (ignored.error) return '未確認';
  if (ignored.status === 0) return 'ignore済み';
  return ignored.status === 1 ? '未追跡' : '未確認';
}

function readSettings(fullPath) {
  try {
    const dir = fs.lstatSync(path.dirname(fullPath));
    if (dir.isSymbolicLink() || !dir.isDirectory()) return { error: '通常の設定ファイルではないためスキップ' };
    const file = fs.lstatSync(fullPath);
    if (file.isSymbolicLink() || !file.isFile()) {
      return { error: '通常の設定ファイルではないためスキップ' };
    }
    if (file.size > MAX_BYTES) return { error: '設定ファイルのサイズ上限を超過' };
    const fd = fs.openSync(fullPath, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
    try {
      const opened = fs.fstatSync(fd);
      const latest = fs.lstatSync(fullPath);
      const latestDir = fs.lstatSync(path.dirname(fullPath));
      if (!opened.isFile() || opened.ino !== file.ino || opened.dev !== file.dev
          || latest.isSymbolicLink() || latest.ino !== opened.ino || latest.dev !== opened.dev
          || latestDir.isSymbolicLink() || latestDir.ino !== dir.ino || latestDir.dev !== dir.dev) {
        return { error: '設定ファイルが確認中に変更されたためスキップ' };
      }
      const buffer = Buffer.allocUnsafe(MAX_BYTES + 1);
      let used = 0;
      while (used < buffer.length) {
        const n = fs.readSync(fd, buffer, used, buffer.length - used, null);
        if (!n) break;
        used += n;
      }
      if (used > MAX_BYTES) return { error: '設定ファイルのサイズ上限を超過' };
      try {
        const data = JSON.parse(buffer.toString('utf8', 0, used).replace(/^\uFEFF/, ''));
        return data && typeof data === 'object' && !Array.isArray(data)
          ? { data } : { error: '設定の形式が不正' };
      } catch {
        return { error: 'JSONを解析できません' };
      }
    } finally {
      fs.closeSync(fd);
    }
  } catch (error) {
    return error.code === 'ENOENT' ? null : { error: '設定ファイルを確認できません' };
  }
}

function runScanAllowRules(args) {
  if (args.length > 1 || args[0]?.startsWith('-')) {
    console.error('Usage: ai-secret-check scan-allow-rules [ディレクトリ]');
    return 2;
  }
  const root = path.resolve(args[0] || process.cwd());
  try {
    if (!fs.statSync(root).isDirectory()) throw new Error();
  } catch {
    console.error('指定したディレクトリを確認できません。');
    return 2;
  }
  const targets = new Map();
  function add(base, filename, displayPath) {
    const fullPath = path.join(base, '.claude', filename);
    const identity = process.platform === 'win32' ? fullPath.toLowerCase() : fullPath;
    if (!targets.has(identity)) targets.set(identity, { fullPath, displayPath });
  }
  add(root, 'settings.local.json', '.claude/settings.local.json');
  add(root, 'settings.json', '.claude/settings.json');
  const home = os.homedir();
  if (home) add(home, 'settings.json', '~/.claude/settings.json');
  let failed = false;
  let count = 0;
  let findings = 0;
  for (const { fullPath, displayPath } of targets.values()) {
    const result = readSettings(fullPath);
    if (!result) continue;
    if (result.error) {
      console.error(displayPath + ': ' + result.error);
      failed = true;
      continue;
    }
    count += 1;
    const matches = [];
    for (const group of GROUPS) {
      const rules = result.data.permissions?.[group];
      if (!Array.isArray(rules)) continue;
      rules.forEach((rule, index) => {
        if (typeof rule !== 'string') return;
        for (const type of ruleTypes(rule)) {
          matches.push('permissions.' + group + '[' + (index + 1) + ']: ' + type);
        }
      });
    }
    if (!matches.length) continue;
    const status = gitStatus(fullPath);
    for (const match of matches) {
      console.log(displayPath + ': ' + match + '（Git: ' + status + '、値: [REDACTED]）');
      findings += 1;
    }
  }
  if (!findings && !failed) console.log('一致なし（Claude Code 設定 ' + count + '件を確認）。');
  return failed ? 2 : findings ? 1 : 0;
}

module.exports = { runScanAllowRules };
