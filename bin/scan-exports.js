'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const EXPORT_NAME = /^\d{4}-\d{2}-\d{2}-\d{6}-.*\.txt$/;
// Keep these known token formats aligned with scan-logs. Match lowercase forms too.
const TOKEN_PATTERNS = [
  { type: 'Anthropic APIキー形式', regex: /sk-ant-[A-Za-z0-9_-]{10,}/gi },
  { type: 'APIキー形式 (sk-)', regex: /sk-(?!ant-)[A-Za-z0-9_-]{20,}/gi },
  { type: 'GitHubトークン形式 (ghp_)', regex: /ghp_[A-Za-z0-9]{20,}/gi },
  { type: 'GitHubトークン形式 (github_pat_)', regex: /github_pat_[A-Za-z0-9_]{20,}/gi },
  { type: 'AWSアクセスキーID形式', regex: /AKIA[A-Z0-9]{16}/gi },
  { type: 'Slackトークン形式', regex: /xox[baprs]-[A-Za-z0-9-]{10,}/gi },
];
const KEY_ASSIGNMENT = /\b([A-Za-z_][A-Za-z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD)[A-Za-z0-9_]*)[ \t]*=[ \t]*(?:"[^"\r\n]*"|'[^'\r\n]*'|[^,\s}"']+)/gi;

function safeName(name) {
  let safe = name.replace(/[\x00-\x1f\x7f]/g, '?');
  safe = safe.replace(/\b([A-Za-z_][A-Za-z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD)[A-Za-z0-9_]*)[ \t]*=.*$/i,
    (_match, key) => `${key}=[REDACTED].txt`);
  for (const { regex } of TOKEN_PATTERNS) {
    regex.lastIndex = 0;
    safe = safe.replace(regex, '[REDACTED]');
  }
  return safe;
}

function matchingTypes(text, { includeAssignments = true } = {}) {
  const types = new Set();
  for (const { type, regex } of TOKEN_PATTERNS) {
    regex.lastIndex = 0;
    if (regex.test(text)) types.add(type);
  }
  KEY_ASSIGNMENT.lastIndex = 0;
  if (includeAssignments && KEY_ASSIGNMENT.test(text)) types.add('KEY=値形式');
  return [...types];
}

function gitIgnoreContext(root) {
  const result = spawnSync('git', ['rev-parse', '--show-toplevel'], {
    cwd: root, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
  });
  if (result.error?.code === 'ENOENT') return { status: 'skip', reason: 'gitなし' };
  if (result.error || result.status !== 0 || !result.stdout.trim()) {
    return { status: 'skip', reason: 'git管理外' };
  }
  return { status: 'git', root: path.resolve(result.stdout.trim()) };
}

function ignoredStatus(git, fullPath) {
  if (git.status === 'skip') return `未確認（${git.reason}）`;
  const relative = path.relative(git.root, fullPath).split(path.sep).join('/');
  if (!relative || relative === '..' || relative.startsWith('../')) return null;
  const result = spawnSync('git', ['check-ignore', '--quiet', '--', relative], {
    cwd: git.root, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'ignore', 'ignore'],
  });
  if (result.error?.code === 'ENOENT') return '未確認（gitなし）';
  if (result.error || result.status > 1) return null;
  return result.status === 0 ? 'はい' : 'いいえ';
}

function readRegularFile(fullPath) {
  const before = fs.lstatSync(fullPath);
  if (before.isSymbolicLink() || !before.isFile()) return null;
  const fd = fs.openSync(fullPath, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    const opened = fs.fstatSync(fd);
    const latest = fs.lstatSync(fullPath);
    if (!opened.isFile() || latest.isSymbolicLink() || opened.ino !== before.ino
        || opened.dev !== before.dev || latest.ino !== opened.ino || latest.dev !== opened.dev) {
      throw new Error('file changed');
    }
    return fs.readFileSync(fd, 'utf8');
  } finally {
    fs.closeSync(fd);
  }
}

function runScanExports(args) {
  if (args.length > 1 || (args[0] && args[0].startsWith('-'))) {
    console.error('Usage: ai-secret-check scan-exports [ディレクトリ]');
    return 2;
  }
  const root = path.resolve(args[0] || process.cwd());
  let rootStat;
  try {
    rootStat = fs.lstatSync(root);
  } catch {
    console.error('指定したディレクトリを確認できません。');
    return 2;
  }
  if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
    console.error('scan-exports の対象には通常のディレクトリを指定してください。');
    return 2;
  }

  let entries;
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    console.error('指定したディレクトリを走査できません。');
    return 2;
  }

  const targets = entries.filter((entry) => entry.isFile() && EXPORT_NAME.test(entry.name));
  const git = gitIgnoreContext(root);
  const findings = [];
  let failed = false;

  for (const entry of targets) {
    const fullPath = path.join(root, entry.name);
    let contents;
    try {
      contents = readRegularFile(fullPath);
      if (contents === null) continue;
    } catch {
      findings.push(`${safeName(entry.name)}:ファイルを確認できません`);
      failed = true;
      continue;
    }

    const ignored = ignoredStatus(git, fullPath);
    if (ignored === null) {
      findings.push(`${safeName(entry.name)}:gitignore を確認できません`);
      failed = true;
      continue;
    }
    const label = `gitignore 済み: ${ignored}`;
    for (const type of matchingTypes(entry.name)) {
      findings.push(`${safeName(entry.name)}:ファイル名: ${type}（${label}）`);
    }
    const lines = contents.split(/\r\n?|\n/);
    for (let index = 0; index < lines.length; index += 1) {
      for (const type of matchingTypes(lines[index])) {
        findings.push(`${safeName(entry.name)}:行 ${index + 1}: ${type}（${label}）`);
      }
    }
  }

  if (findings.length) console.log(findings.join('\n'));
  else console.log(`一致なし（既定名の export .txt ${targets.length}件を確認）。`);
  if (failed) return 2;
  return findings.length > 0 ? 1 : 0;
}

module.exports = { runScanExports, matchingTypes, safeName };
