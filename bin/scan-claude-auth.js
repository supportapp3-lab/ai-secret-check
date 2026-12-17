'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { TextDecoder } = require('node:util');

const MAX_JSON_BYTES = 16 * 1024 * 1024;
const LITERAL_TOKEN = /sk-ant-[A-Za-z0-9_-]{10,}/;
const STATE_NAME = '.claude.json';
const CURRENT_SOURCE = '~/.claude.json';
const BACKUP_NAME = `${STATE_NAME}.backup`;
const BACKUP_SOURCE = '~/.claude/backups';
const MESSAGES = {
  literal_api_key: 'apiKeyHelper に Anthropic API キーらしい文字列があります',
  auth_coexistence: 'apiKeyHelper と環境変数 ANTHROPIC_API_KEY が併存しています',
};

function sameFile(a, b) {
  return a.dev === b.dev && a.ino === b.ino;
}

function directoryChain(directory) {
  const directories = [];
  let current = path.parse(directory).root;
  for (const segment of ['', ...directory.slice(current.length).split(path.sep).filter(Boolean)]) {
    current = path.join(current, segment);
    const stat = fs.lstatSync(current, { bigint: true });
    if (!stat.isDirectory()) return null;
    directories.push({ path: current, stat });
  }
  return directories;
}

function verifyDirectories(directories) {
  for (const directory of directories) {
    const stat = fs.lstatSync(directory.path, { bigint: true });
    if (!stat.isDirectory() || !sameFile(directory.stat, stat)) throw new Error();
  }
}

function readJson(file, source, warnings, directories) {
  try {
    directories ??= directoryChain(path.dirname(file));
    if (!directories) return null;
    verifyDirectories(directories);
    const stat = fs.lstatSync(file, { bigint: true });
    if (!stat.isFile()) return null;
    if (stat.size > MAX_JSON_BYTES) throw new Error();

    const fd = fs.openSync(file, fs.constants.O_RDONLY
      | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0));
    try {
      const opened = fs.fstatSync(fd, { bigint: true });
      verifyDirectories(directories);
      const named = fs.lstatSync(file, { bigint: true });
      if (!opened.isFile() || !named.isFile() || !sameFile(stat, opened)
          || !sameFile(opened, named) || opened.size > MAX_JSON_BYTES) throw new Error();

      const buffer = Buffer.alloc(Number(opened.size) + 1);
      let length = 0;
      while (length < buffer.length) {
        const count = fs.readSync(fd, buffer, length, buffer.length - length, length);
        if (!count) break;
        length += count;
      }
      const after = fs.fstatSync(fd, { bigint: true });
      if (BigInt(length) !== opened.size || after.size !== opened.size
          || after.mtimeNs !== opened.mtimeNs || after.ctimeNs !== opened.ctimeNs) throw new Error();

      const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, length)));
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
      return data;
    } finally {
      fs.closeSync(fd);
    }
  } catch (error) {
    if (error.code !== 'ENOENT') warnings.push(`${source} の JSON を確認できません。`);
    return null;
  }
}

function addResponseCounts(data, totals) {
  const responses = data?.customApiKeyResponses;
  for (const key of ['approved', 'rejected']) {
    if (Array.isArray(responses?.[key])) totals[key] += responses[key].length;
  }
}

function scanBackups(folder, totals, warnings) {
  try {
    const directories = directoryChain(folder);
    if (!directories) return;
    const backups = fs.opendirSync(folder);
    try {
      verifyDirectories(directories);
      for (let entry = backups.readSync(); entry; entry = backups.readSync()) {
        if (!entry.isFile()) continue;
        const { name } = entry;
        if (name !== STATE_NAME && name !== BACKUP_NAME
            && !(name.startsWith(BACKUP_NAME + '.') && name.length > BACKUP_NAME.length + 1)) continue;
        const data = readJson(path.join(folder, name), BACKUP_SOURCE, warnings, directories);
        addResponseCounts(data, totals);
      }
    } finally {
      backups.closeSync();
    }
  } catch (error) {
    if (error.code !== 'ENOENT') warnings.push(`${BACKUP_SOURCE} を確認できません。`);
  }
}

function runScanClaudeAuth(directory, jsonOutput) {
  const root = path.resolve(directory);
  const home = path.resolve(process.env.HOME || os.homedir());
  // The in operator checks presence without fetching the value, even if it is empty.
  const envPresent = 'ANTHROPIC_API_KEY' in process.env;
  const findings = [];
  const warnings = [];
  const helpers = [];

  const settingsRoots = new Map([[root, '.claude'], [home, '~/.claude']]);
  for (const [base, label] of settingsRoots) {
    for (const name of ['settings.json', 'settings.local.json']) {
      const source = `${label}/${name}`;
      const data = readJson(path.join(base, '.claude', name), source, warnings);
      if (!data || !Object.hasOwn(data, 'apiKeyHelper')) continue;
      helpers.push(source);
      if (typeof data.apiKeyHelper === 'string' && LITERAL_TOKEN.test(data.apiKeyHelper)) {
        findings.push({ source, severity: 'high', type: 'literal_api_key' });
      }
      if (envPresent) findings.push({ source, severity: 'medium', type: 'auth_coexistence' });
    }
  }

  const responses = {
    current: { approved: 0, rejected: 0 },
    backups: { approved: 0, rejected: 0 },
  };
  addResponseCounts(readJson(path.join(home, STATE_NAME), CURRENT_SOURCE, warnings), responses.current);
  scanBackups(path.join(home, '.claude', 'backups'), responses.backups, warnings);
  const hasFindings = findings.length > 0 || Object.values(responses).some(({ approved, rejected }) =>
    approved > 0 || rejected > 0);

  if (jsonOutput) {
    console.log(JSON.stringify({ findings, helpers, responses, warnings }, null, 2));
  } else {
    for (const source of helpers) console.log(`${source}: apiKeyHelper あり`);
    for (const { source, severity, type } of findings) {
      console.log(`[${severity}] ${source}: ${MESSAGES[type]}`);
    }
    const { current, backups } = responses;
    console.log(`${CURRENT_SOURCE} の customApiKeyResponses: approved ${current.approved}件、rejected ${current.rejected}件`);
    console.log(`${BACKUP_SOURCE} の customApiKeyResponses 合計: approved ${backups.approved}件、rejected ${backups.rejected}件`);
    if (!hasFindings) console.log('認証設定の検出事項はありません。');
    for (const warning of warnings) console.error(`警告: ${warning}`);
  }
  return hasFindings ? 1 : 0;
}

module.exports = { runScanClaudeAuth };
