# ai-secret-check

AIコーディングエージェントから `.env` や鍵が読めないかを点検する、Node.js製の読み取り専用CLIです。ファイルを変更せず、秘密の値や対象ファイルの中身を出力せず、外部通信を行いません。

役に立ったら Star を押してもらえると、続けて改善する励みになります。見落としや誤検出は Issue で教えてください。

## まず1行で試す（Claude Code）

プロジェクトのルートで、確認したい項目の1行を実行します。

~~~sh
npx github:supportapp3-lab/ai-secret-check scan .
npx github:supportapp3-lab/ai-secret-check scan-allow-rules .
npx github:supportapp3-lab/ai-secret-check scan-logs
~~~

- `scan .`：`.env` などのパスが Claude Code の `permissions.deny` に該当するかを確認します。
- `scan-allow-rules .`：`.claude/settings.local.json` などの許可ルールに秘密の値が残っていないか点検し、対象設定ファイルの Git 状態も表示します。
- `scan-logs`：Claude Code と Codex CLI の会話ログにある既知の鍵形式を検出し、件数を報告します。

3つの点検は読み取り専用で、秘密の値は出力せず、点検自体は外部通信しません。`npx` がパッケージを取得する際は GitHub への通信が発生する場合があります。

詳しい引数とローカルでの実行方法は[使い方](#使い方)を参照してください。

次の項目を点検します。

- Claude Codeの `permissions.deny`
- Cursorの `.cursorignore`
- Codexのpermission profileのdeny
- Claude Codeの会話ログにある既知の鍵形式（`scan-logs`）
- Git履歴に残った `.env` 系ファイルのパス（`scan-history`）
- npmパッケージの配布対象に入る秘密ファイルらしいパス（`scan-package`）
- bash・zshの履歴に残った秘密情報らしい行の件数（`scan-shell-history`）
- Python起動用ファイルの import 行・ファイル件数（`scan-python-startup`）
- 作業ディレクトリと親階層にある指示ファイルの場所とサイズ（`scan-instructions`）
- 明示的opt-inで、ソース内の `debuglevel=1`、URLクエリの `api_key`、エラー丸ごと出力、pytest の `-l` / `--showlocals` 設定の危険候補（`scan-code`）
- 明示的opt-inで、対象直下の `.mcp.json` と `.codex/config.toml` にある MCP の環境変数・ヘッダー値の候補（`scan-code`）
- Linux上の実行ユーザー自身のCodex app-serverに残る秘密関連の環境変数名（`scan-processes`、値は出しません）
- Claude Code の許可ルール内の秘密値候補（`node bin/ai-secret-check.js scan-allow-rules [ディレクトリ]`、既定はカレント。プロジェクトの2設定とホームの `~/.claude/settings.json` のみ読み取り、ルール番号・検出種別・Git状態を表示します。値は表示しません。終了コード: 一致なし `0`、検出 `1`、読込・引数エラー `2`）
- Claude Code `/export` の既定名 `.txt` に含まれる秘密情報らしいファイル名と値（`scan-exports`、値は出しません）
- Claude Code の認証ヘルパー設定と保存済み承認・拒否の件数（`scan-claude-auth`）

## 出力例

ダミーの `.env`（`DUMMY=example`）を置き、拒否・除外設定のない一時ディレクトリで `node bin/ai-secret-check.js scan /path/to/project` を実行した結果です（修正例の一部を省略）。秘密の値やファイルの中身は出力されません。

~~~text
.env
  Claude Code: 拒否設定なし → 読める可能性あり
  Cursor: 除外設定なし → 読める可能性あり
  Codex: 拒否設定なし → 読める可能性あり
  修正例: Claude Code: "Read(./.env)" を permissions.deny に追加
  修正例: Cursor: ./.env を .cursorignore に追加
…
https://github.com/supportapp3-lab/ai-secret-check
役に立ったら Star をお願いします
~~~

`scan` は秘密情報らしい**ファイル名とパスだけ**を探し、拒否設定と照合します。`scan-logs` は指定の会話ログを読みますが、値は出力しません。点検で問題が見つからなくても、実際の読み取り防止や秘密情報が存在しないことを保証するものではありません。

## 必要環境とセットアップ

- Node.js 20以上（LTS版を推奨）
- npm（Node.jsに同梱）

GitHubからnpxで実行できます（Node.js 20以上とGitが必要です）。

~~~sh
npx github:supportapp3-lab/ai-secret-check scan
~~~

cloneして実行する場合:

~~~sh
git clone https://github.com/supportapp3-lab/ai-secret-check.git && cd ai-secret-check && node bin/ai-secret-check.js scan
~~~

追加の依存パッケージはありません。npxによる取得やcloneは通信しますが、CLI自体の点検は外部通信を行いません。
上記URLは公開時の名前を示します。リポジトリ改名・公開設定の変更はこの実装には含まれません。`private: true` を維持し、npmには公開していません。

## 使い方

~~~sh
node bin/ai-secret-check.js scan
node bin/ai-secret-check.js scan ./対象ディレクトリ
node bin/ai-secret-check.js scan ./対象ディレクトリ --json
node bin/ai-secret-check.js scan-code ./対象ディレクトリ
node bin/ai-secret-check.js scan-code ./対象ディレクトリ --json
node bin/ai-secret-check.js scan-code ./対象ディレクトリ --claude-json
node bin/ai-secret-check.js scan-code ./対象ディレクトリ --claude-json --json
node bin/ai-secret-check.js scan-logs
node bin/ai-secret-check.js scan-shell-history
node bin/ai-secret-check.js scan-python-startup
node bin/ai-secret-check.js scan-processes
node bin/ai-secret-check.js scan-processes --json
node bin/ai-secret-check.js scan-exports ./対象ディレクトリ
node bin/ai-secret-check.js scan-claude-auth ./対象ディレクトリ --json
node bin/ai-secret-check.js scan-history ./対象ディレクトリ
node bin/ai-secret-check.js scan-history ./対象ディレクトリ --json
node bin/ai-secret-check.js scan-instructions
node bin/ai-secret-check.js scan-instructions ./対象ディレクトリ --json
node bin/ai-secret-check.js scan-package ./対象ディレクトリ
node bin/ai-secret-check.js --version
node bin/ai-secret-check.js --help
~~~

コマンドをPATHに導入した環境では、`ai-secret-check scan`、`ai-secret-check scan-history`、`ai-secret-check scan-logs` のように実行します。
旧コマンド `github-qiita-x` は非推奨の別名として残しています。実行するとstderrへ `github-qiita-x は非推奨です。ai-secret-check を使ってください` の1行を表示し、新しいCLIと同じ本文出力・終了コードを返します。

`scan` のテキスト出力の最後にはリポジトリURLと Star の案内が出ます。機械処理には、案内が出ない既存の `--json` を使用してください。
調べる対象フォルダの親からファイルシステムのルートまでにある `.env` は、存在だけを確認し、パスを注意書きとして表示します（python-dotenv の `load_dotenv()` などが読むことがあります）。中身は読まず、`.env.*` は対象外で、`--json` と終了コードには影響しません。

ディレクトリを省略するとカレントディレクトリを調べます。--version と引数なしの使い方表示も利用できます。終了コードは、読めそうな対象ファイルがない場合 0、ある場合 1、引数や対象ディレクトリが不正な場合 2 です。サンプル環境変数ファイルだけの場合は INFO として表示し、終了コードは 0 です。

### Claude Code の認証設定を点検する

```sh
node bin/ai-secret-check.js scan-claude-auth [ディレクトリ] [--json]
```

ディレクトリを省略するとカレントディレクトリを使います。プロジェクトとホームの
`.claude/settings.json` および `.claude/settings.local.json` で、トップレベルの
`apiKeyHelper` の有無を確認します。ヘルパーに Anthropic API キーらしい文字列が
あれば `high`、環境変数 `ANTHROPIC_API_KEY` が併存すれば `medium` として報告します。
環境変数は空でも存在として扱い、値は取得しません。

現在の `~/.claude.json` と `~/.claude/backups/` 直下の `.claude.json`、
`.claude.json.backup`、`.claude.json.backup.*` から、`customApiKeyResponses` の
`approved` と `rejected` の配列の長さだけを集計します。JSON 出力の `responses.current`
に現在の件数、`responses.backups` にバックアップの合計件数を出します。テキスト出力では
それぞれのパスを表示名にして別々の行に出します。シンボリックリンクや通常ファイル以外はスキップします。
ファイルがなければそのまま進み、壊れた JSON や読み取れないファイル、16 MiB を超える
ファイルは固定の表示名で警告して点検を続けます。

出力にヘルパーのコマンド、キーの値や断片、配列の中身、バックアップのファイル名は含めません。
Claude Code やヘルパーの起動、ファイルの変更、外部通信は行いません。
`high` または `medium` の検出がある場合や、現在またはバックアップの承認・拒否が
1 件以上ある場合は終了コード `1` です。問題のないヘルパー設定、警告、空の配列だけであれば
`0` です。引数が不正なら `2` です。

### ソースと Git リモートの危険候補を点検する（明示的opt-in）

```sh
node bin/ai-secret-check.js scan-code [ディレクトリ] [--claude-json] [--json]
```

`scan-code` を明示的に実行したときだけ内容を読みます。省略時はcwdで、親フォルダやユーザー設定を内容検査しません。既存の `scan` は引き続きファイル名と拒否設定だけを点検し、出力・JSON・終了コード・親 `.env` の注意書きも変わりません。

- 対象は `.py` / `.js` / `.mjs` / `.cjs` / `.ts` / `.tsx` / `.jsx` / `.sh` / `.bash`（拡張子の大文字小文字は不問）の通常UTF-8ソースと、対象直下の `.github/workflows/*.yml` / `*.yaml` です。対象ソースを実行・importせず、Node標準機能のみで読み取ります。書込み・削除・自動修正・外部コマンド実行・通信・送信はしません。
- Pythonのみ `debuglevel = 1` の代入や `f(debuglevel=1)` の呼出し引数を、1行単位で文字照合します。空白・タブに対応。`0` / `10` / `== 1`、通常のlogging DEBUGは非検出です。`1` の後が行末・`,`・`)`・`;`・`#` の場合を扱い、`1.0`・`1e2`・計算式は解釈しません。文字列の例でも、その区切り条件を満たせば検出し得ます。
- Pythonでは、同じ行に `print(` または logging の `.debug(` / `.info(` / `.warning(` / `.error(` / `.exception(` / `.critical(` / `.log(` と `.request.headers` がある場合、`python_request_headers_output` として検出します。送信ヘッダを出力しようとする候補を示す行単位のヒューリスティックです。変数に代入してから出力する場合や複数行の呼出しは見逃し、漏洩を断定しません。行の内容やヘッダ値は表示しません。
- HTTP(S)の文字列リテラルやコメント等に、同じ行で連続して書かれたURLの `?api_key=値` / `&api_key=値` を点検します。クエリ名は小文字の `api_key` 完全一致のみ、値が空・フラグメント内・別のクエリ名・URLでない変数名は非検出。URLスキームは大文字小文字を問いません。引用符・空白・バックスラッシュでURLを区切り、末尾の `)` / `,` / `;` / `]` はソースの区切りとして扱います。`{}` / `$` を含む値は動的プレースホルダーとして対象外です。URLや値の正当性・本物の鍵かどうかを検証する機能ではありません。
- Pythonでは、同じ行の呼出し引数 `params=` / `params =` に続く辞書の引用符付き小文字キー `api_key`、または `dict(api_key=...)` を `python_params_api_key` として検出します。1行単位の字句ヒューリスティックであり、変数に入れた辞書 `params=p` や複数行の辞書は見逃します。コメントや文字列例も一致し得て、漏洩を断定しません。ヘッダ・`json=`・`data=`内のキーや、単独の `params = {...}` 代入は検出しません。値や行の中身は表示しません。
- 対象直下の通常ファイル `.git/config` にある `[remote "<name>"]` の `url` / `pushurl` を点検します。URL の `@` より前に `:` がある場合や、`ghp_` / `github_pat_` / `gho_` / `glpat-` の後に英数字・アンダースコア・ハイフンが10文字以上続くトークンだけがある場合、リモート名・キー名・ホスト名だけを報告します。普通のユーザー名だけでは検出しません。worktree の `.git` ファイル、リンク、入れ子のリポジトリ、include、ユーザー設定は読みません。認証情報を除いた URL へ変更するには `git remote set-url [--push] <remote> <clean-url>`、今後の警告を有効にするには `git config --global transfer.credentialsInUrl warn` を利用できます。
- JavaScript/TypeScriptの6拡張子では、`console.log/error/warn/info/debug` または `JSON.stringify` に `err` / `error` / `e` を引数1つだけ丸ごと渡す同一行の呼出しを `js_error_object_output` として検出します。空白・タブに対応します。catchとの対応づけをしない**識別子名のヒューリスティック**です。catch外でも同名なら候補になる一方、別名のcatch引数は見逃します。コメント・文字列のサンプルも一致し得て、shadowingや独自のconsole/JSONは区別しません。プロパティ参照（`err.message`、`err.response?.status`）、テンプレート埋込み、`data`など別の名前、複数引数、複数行、別名・ブラケット表記は対象外です。漏洩やaxios由来とは断定しません。
- シェル `.sh` / `.bash` と対象直下の `.github/workflows/*.yml` / `*.yaml` は、同じ行に `curl` と詳細出力（`-v` / `--verbose` / `--trace` / `--trace-ascii` または `v` を含む短いオプションのまとまり）、さらに `Authorization:` ヘッダー指定（`-H` / `--header`）または `-u` / `--user` がある場合に `curl_verbose_auth` として検出します。1行単位の字句照合で、シェルの展開・行継続・エイリアス・`.curlrc` は解析しません。
- 対象直下の `pytest.ini` / `tox.ini`（`[pytest]`）、`setup.cfg`（`[tool:pytest]`）、`pyproject.toml`（`[tool.pytest.ini_options]`）の `addopts` も点検し、`-l` / `--showlocals` が有効な場合だけ `pytest_showlocals` を候補にします。後続の `--no-showlocals` は打ち消し、`-lf` など似た別オプションは一致しません。設定値や行の中身は出力しません。
- 既存の秘密ファイル名判定を優先して除外します。追加で `.env` 始まり、名前に `.env`＋末尾/`.`/`~`/`_`/`-` を含むもの（サンプル・バックアップ・ソース拡張子付きも含む）、秘密鍵名・`.pem` / `.key` / `.p12` / `.pfx` のバックアップも除外。区切り文字付きの `credential(s)` / `secret(s)` / `token(s)` を名前に含むファイル・フォルダも内容検査しません。値を秘匿できる保証としてこの名前判定を使わないでください。
- 対象直下の上記 `.git/config` 以外は `.git` / `.hg` / `.svn` をたどりません。`node_modules` / `vendor` / `.venv` / `venv`、`dist` / `build`、認証・設定領域 `.ssh` / `.aws` / `.azure` / `.gnupg` / `.config` / `.codex` / `.claude` も除外し、これらを対象ルートやルートの途中に指定した場合は終了2。リンクはファイル・ディレクトリとも追わず、ルートやその親がリンクなら拒否します。
- `.mcp.json` の `mcpServers.<name>.env` / `headers` と `.codex/config.toml` の `[mcp_servers.<name>.env]` を、対象直下だけ調べます。空でない固定文字列は値を表示せず、ファイル名・行番号・キーだけを候補として報告します。JSONの環境変数参照だけの値（`${VAR}` / `${VAR:-default}`）と、参照を含むヘッダー値（`Bearer ${VAR}` など）は候補にしません。TOMLの `env_vars` は対象外です。既存のリンク除外と1 MiB上限を適用します。
- `--claude-json` を指定したときだけ、`os.homedir()` 直下の `~/.claude.json` も読み取り専用で確認します。userスコープの `mcpServers.<name>` と、localスコープの `projects.<path>.mcpServers.<name>` にある `env` / `headers` を対象にします。固定文字列は `~/.claude.json`・行番号・scope・サーバー名・キー名だけを報告し、値はテキスト・JSONのどちらにも出しません。envの `${VAR}` / `${VAR:-default}` だけの値と、`${` を含むヘッダー値は候補にしません。オプションを省略した場合はユーザー設定を読みません。
- `~/.claude.json` は最大16 MiBです。ファイルがない場合は通常どおり完了します。リンク、上限超過、不正JSON、その他の読取り不能時は中身や例外を出さず、「判定できません」として `complete=false`・終了コード2を返します。
- 1ファイル1 MiB（1,048,576バイト）を上限とし、サイズ超過はopen前に除外。最初の最大8 KiBでNUL・制御文字を調べ、バイナリなら残りを読みません。その後も全体の制御文字・不正UTF-8を除外します。増大検知用の1バイトを含め、1ファイルの実読取りは最大1 MiB＋1バイトに制限します。読取り前後のファイル/各親ディレクトリのリンク・種類・識別子、ファイルのサイズ/更新時刻を確認し、可能な環境では `O_NOFOLLOW` も使います。Node標準機能だけでは、同時に別プロセスが繰り返し差し替えるすべての競合を完全には排除できません。変更中のツリーで実行しないでください。

ソースの検出項目は、対象内の**相対パス・1始まりの行番号・固定種別**（`python_debuglevel_1` / `python_request_headers_output` / `url_query_api_key` / `python_params_api_key` / `js_error_object_output` / `subprocess_auth_arg`）だけです。GitリモートのJSONには固定種別 `git_remote_credentials` と `remote` / `key` / `host` が入ります。値・URL・該当行・抜粋・生の例外はstdout/stderr/JSONに出しません。テキストのパスとリモート名はJSON文字列としてエスケープします。JSONは `findings` / `complete` / `excluded` / 固定の `policy` と、未完了時の固定 `message` です。除外件数は入らなかったディレクトリも1件と数え、その中のファイル数を意味しません。

`.py` と6種類のJS/TSファイルでは、同じ行に `subprocess.run` 等の対象Python API、または `execSync` / `execFileSync` / `exec` / `execFile` / `spawn` / `spawnSync` と、文字列内の `Authorization:` または `Bearer ` がある場合に `subprocess_auth_arg` を候補として報告します。`-H "@-"` または `input=` / `input:` を含む行は対象外です。行単位の字句ヒューリスティックで、複数行の呼出しや変数経由は見逃すことがあり、漏洩を断定しません。

終了コードは候補あり=1、対応範囲内の候補なし=0、引数・対象不正・読取り失敗・差し替え検知などの検査未完了=2。候補があっても未完了なら2です。リンク・バイナリ・サイズ超過等の意図的除外は件数と方針を案内し、未読を「安全」と扱いません。

結果は危険候補のヒューリスティックで、漏洩を断定しません。コメント `# debuglevel=1` やドキュメント用URLも検出し、誤検知になり得ます。一方、変数・関数・文字列連結・テンプレート展開で生成するURL/値、別名、難読化、URLエンコード、複数行の表現は見逃し得ます（例: `"https://example.invalid/?api_key=" + value` は非検出）。**見つからない＝安全ではありません。**

## 検出と照合

`scan` は .env、.env.*、*.env、.env~、*.pem / *.key / *.p12 / *.pfx、id_rsa / id_ed25519 / id_ecdsa をファイル名で検出します。.env.example、.env.sample、.env.template はサンプルとして別扱いにし、*.pub は除外します。.git/ と node_modules/ は走査せず、シンボリックリンクもたどりません。

- **Claude Code**: プロジェクトの .claude/settings.json と .claude/settings.local.json、およびユーザーの ~/.claude/settings.json にある permissions.deny の Read(...) ルールを対象パスに照合します。CLAUDE_CONFIG_DIR が設定されている場合は、そのディレクトリの settings.json をユーザー設定として読みます。拒否設定が見つかった場合は設定ファイルの場所を表示し、そのファイル向けの修正例は出しません。ユーザー設定が見つからない、読めない、JSONとして不正な場合は警告して続行します。.claudeignore があれば警告します。2026-10-15に確認した公式設定資料はJSON形式の設定と permissions.deny を案内し、.claudeignore をアクセス制御設定として記載していません。拒否ルールの存在確認は、OSレベルの読み取り防止を保証しません。
- **Cursor**: ルートの .cursorignore をgitignore形式のパターンとして照合します。一致したファイルもターミナルやMCP経由で読める可能性があります。.cursorignore は完全な保護境界ではありません。
- **Codex**: ユーザーの `~/.codex/config.toml`（`CODEX_HOME` があればその `config.toml`）と、対象直下の `.codex/config.toml` を読み、選択されたpermission profileの `:workspace_roots` 配下のdenyルールとパスを照合します。設定ファイルがなければ警告しません。読めない・対応する構文として解析できない場合は「判定できません」と警告して続行します。終了コードは従来どおり対象ファイルの有無で決まり、設定警告では変えません。

ツールの仕様、設定の読み込み条件、OSやサンドボックスは変化することがあります。この結果だけで機密ファイルを保護できるとは判断しないでください。設定ファイルのルールと実行環境の制限を別途確認してください。

仕様確認先（2026-10-15確認）:

- [Claude Codeの設定](https://code.claude.com/docs/en/settings)
- [Claude Codeの権限](https://code.claude.com/docs/en/permissions)
- [Cursorのignoreファイル](https://cursor.com/docs/reference/ignore-file)
- [Codexの高度な設定](https://developers.openai.com/codex/config-advanced)
- [Codexの設定リファレンス](https://developers.openai.com/codex/config-reference)

### Codexのpermission profile判定（Beta）

2026-10-19に[公式Permissions](https://developers.openai.com/codex/permissions)と[Config basics](https://developers.openai.com/codex/config-basic)を確認しました。
プロジェクト設定をユーザー設定より優先して照合します。ただし、**プロジェクト設定は信頼済みプロジェクトでのみ有効**です。
このツールは信頼状態を確認できないため、プロジェクト設定があればこの条件を注記します。

- どちらかの設定にトップレベルの `sandbox_mode` があれば、古いサンドボックス設定が優先されてdenyが使われない可能性を表示します。
- `default_permissions` がない場合、`:workspace`・`:read-only` などの組み込みプロファイルだけの場合は「拒否設定なし → 読める可能性あり」です。
- 名前付きプロファイルでは `extends` の継承をたどり、親のルールと深さを引き継ぎます。同じキーは子の指定、同じ設定キーはプロジェクトの指定を優先します。循環・不明な継承先などは判定不能です。
- 一致すれば「拒否設定あり」とその設定元（`~/.codex/config.toml`、`CODEX_HOME/config.toml`、`.codex/config.toml`）を表示します。`.env` の完全一致はルートだけに一致します。`**/*.env` だけでは `.env.local` は一致しません。
- `**` を含むルールだけが一致し、`glob_scan_max_depth` が未指定、またはファイルのディレクトリ階層がその値を超える場合は、Linux・WSL・Windowsで拒否されない可能性を警告します。比較ではルート直下を0階層として扱いますが、Codex内部の深さの数え方を実証したものではありません。

拒否設定なし、解析不能、深さの警告があるファイルには、テキストの `修正例: Codex:` とJSONの `suggestions.codex` に次の設定例を表示します。
深さの警告なしに拒否ルールが一致したファイルには修正例を出しません。

```toml
# ~/.codex/config.toml（または $CODEX_HOME/config.toml）
default_permissions = "no-env"

[permissions.no-env]
extends = ":workspace"

[permissions.no-env.filesystem]
glob_scan_max_depth = 6  # リポジトリの深さに合わせて調整

[permissions.no-env.filesystem.":workspace_roots"]
"**/.env" = "deny"
"**/.env.*" = "deny"
"**/*.env" = "deny"
```

`sandbox_mode` と一緒に書かないでください。`"**/.env.*"` は `.env.example` も拒否します。
設定後、`codex sandbox -- cat .env` が `Permission denied` になるか、自分で確かめてください。このツールはCodexを実行せず、設定例を表示するだけです。

依存を増やさない最小限のTOMLパーサーです。単一行の文字列・整数・真偽値、通常/引用付きキーとテーブル、コメントを扱います。
配列・インラインテーブル・複数行文字列・dotted keyによる代入など、未対応の書き方や重複・矛盾があれば、設定全体を推測せず判定不能にします。
globは `*`・`**`・`?` に対応し、文字クラスなど未対応のルールも判定不能にします。

限界: 仕様はBetaで変わる可能性があります。Issue #15で報告された実機確認はCodex CLI 0.163.0・Linuxだけで、macOS・Windowsの実際の遮断動作は未確認です。
この変更のテストはダミー設定の静的照合であり、拒否設定があってもOSレベルの読み取り防止を保証しません。
`/etc/codex/config.toml`、managed `requirements.toml`、`--profile`・CLI引数による上書き、network、`:root`・絶対パスのdeny、Git履歴にある値は対象外です。
`scan` は `app/prod.env` など `*.env` と `.env~` もファイル名で検出します。この範囲は `scan-package`、`scan-history`、`scan-dist` には適用しません。

### 会話ログの鍵点検（試験版）

```sh
node bin/ai-secret-check.js scan-logs
```

Claude Code の `projects/` 配下にある `.jsonl` と、Codex CLI の `sessions/` 配下（再帰）および `archived_sessions/` 直下にある `rollout-*.jsonl` を読み取り、`sk-ant-`、`sk-`、`ghp_`、`github_pat_`、`AKIA`、`xoxb-` などの既知プレフィックスと、鍵・トークン・秘密情報を表す名前の `KEY=値` 形式を数えます。出力するのは保存先が分かる相対パス、形式名、件数だけで、検出した値は表示しません。

Claude Code のログ保存先は `CLAUDE_CONFIG_DIR` が設定されていればその `projects/`、未設定なら `~/.claude/projects/` です。Codex CLI は `CODEX_HOME` が設定されていればその `sessions/` と `archived_sessions/`、未設定なら `~/.codex/` 配下を確認します。Codex の `archived_sessions/` は直下の rollout ファイルだけが対象です。存在しないディレクトリは対象0件として扱い、リンクはたどりません。Codex の SQLite ファイル（`state_*.sqlite`、`thread_history_*.sqlite` など）と `history.jsonl` は対象外です。既知形式以外の鍵や値は検出しません。見つからないことは安全の保証ではありません。

#### scan-logs の対象と対象外

| 保存先 | scan-logs の対象か | 備考 |
| --- | --- | --- |
| Claude Code `~/.claude/projects/**/*.jsonl` | 対象 | `CLAUDE_CONFIG_DIR` があればその `projects/` を確認します。 |
| Codex CLI `~/.codex/sessions/`（再帰）の `rollout-*.jsonl`、`archived_sessions/` 直下 | 対象 | `CODEX_HOME` があればそのディレクトリを確認します。 |
| Claude Code `~/.claude/history.jsonl` | 対象外 |  |
| Claude Code `~/.claude/file-history/` | 対象外 |  |
| Claude Code の `/heapdump` が書く `*.heapsnapshot`（`~/Desktop` またはホーム直下） | 対象外 |  |
| Codex CLI `~/.codex/history.jsonl` | 対象外 |  |
| Codex CLI の SQLite（`state_*.sqlite`、`thread_history_*.sqlite` など） | 対象外 |  |
| Codex CLI `~/.codex/shell_snapshots/` | 対象外 |  |

対象外の保存先は、関連記事（Qiita）の確認コマンドで手で確かめてください。

この版はローカルの Claude Code / Codex CLI ログ保存仕様を前提にした試験版で、ファイルは読み取るだけです。変更・削除・通信はしません。終了コードは一致なし=0、一致あり=1、使い方または読み取りエラー=2 です。テストには一時ディレクトリのダミーログだけを使います。

### Claude Code `/export` ファイルの点検

```sh
node bin/ai-secret-check.js scan-exports [ディレクトリ]
```

指定ディレクトリ（省略時はカレント）の直下だけを確認し、Claude Code `/export` の既定名 `YYYY-MM-DD-HHMMSS-*.txt` に一致する通常ファイルを対象にします。ファイル名と各行を既知の鍵プレフィックスおよび鍵・トークン・秘密情報を表す名前の `KEY=値` 形式で調べます。出力は値を伏せた相対ファイル名、行番号、パターン名、`gitignore` 済みかどうかだけです。Gitリポジトリ外ではignore状態を未確認として扱い、Gitが利用できない場合も読み取り検査は続けます。ファイルの変更・削除、通信、テスト用ファイルの作成は行いません。検出あり=1、一致なし=0、読み取りやignore状態を確認できない場合=2です。既知形式以外の値やネストしたファイルは対象外で、見つからないことは安全の保証ではありません。

### シェル履歴の鍵点検

```sh
node bin/ai-secret-check.js scan-shell-history
```

`HOME`（未設定ならOSのホーム）の `.bash_history`・`.zsh_history` と、空でない `HISTFILE` が指すファイルを読み取り、秘密情報らしい**行の件数**を点検します。引数やJSON出力には対応していません。`scan-history` はGit履歴用の別コマンドです。

KEY・TOKEN・SECRET・PASSWORD・PASSWDを含む変数名への空でない代入、値のある `Authorization: Bearer`、`scan-logs` と同じ既知の鍵プレフィックスを確認します。zshの拡張履歴形式にも対応します。同じ行が複数の形式に一致しても合計は1件、種類別の内訳はそれぞれ1件と数えます。

表示は `~/.bash_history`・`~/.zsh_history`・`HISTFILE` という表示名と種類名・件数だけです。値・該当行・行番号・HISTFILEの実パス・生のエラーは出しません。`path.resolve` 後に同じファイルを指す指定は1回だけ確認し、存在しないファイルは「なし」として飛ばします。リンク（親ディレクトリのリンクを含む）や通常ファイル以外、読み取り不能は「確認できません」として終了コード2になります。一致あり=1、一致なし（対象0件を含む）=0です。

見つかった場合は鍵の再発行、すべての端末を閉じてからの手動編集、今後の `read -rs` とbashの `HISTCONTROL=ignorespace` または `ignoreboth`、AIエージェントの `Read(~/.bash_history)` などの拒否設定を案内します。編集やコマンド実行は行いません。既知の形式だけの確認で、見つからなくても安全の保証にはなりません。fish・PowerShellなど他のシェル、`.python_history`、`ZDOTDIR` は対象外です。

### Python起動時に実行されるファイルの点検

```sh
node bin/ai-secret-check.js scan-python-startup
```

Pythonやpipを起動せず、Node.jsでファイルだけを点検します。引数や `--json` は受け付けません。HOMEは `process.env.HOME || os.homedir()` で決め、次の場所の `lib/python3*/site-packages` だけを探します。

| 環境の場所 | 出力の表示名 |
| --- | --- |
| 空でない `VIRTUAL_ENV` | `$VIRTUAL_ENV` |
| カレントディレクトリの `.venv` | `./.venv` |
| カレントディレクトリの `venv` | `./venv` |
| `$HOME/.local` | `~/.local` |

各site-packagesの直下の `.pth` にある、行頭が `import `（空白）または `import\t`（タブ）の行数を数えます。パスだけの行や、先頭に空白のあるimport行は数えません。`.start`（Python 3.15で追加）・`sitecustomize.py`・`usercustomize.py` は、それぞれファイルを1件と数えます。内容の評価やインポートは行いません。これは[Python公式site仕様](https://docs.python.org/3.15/library/site.html)にある起動用ファイルの点検であり、実際のPython起動を再現するものではありません。同名の `.start` があっても `.pth` のimport行は報告します。

出力は `./.venv: demo.pth（import 行 1件）` のように、固定の表示名・ファイル名・種類・件数だけです。行の中身・フルパス・生のエラーは出しません。ファイル名の制御文字などはエスケープします。`path.resolve` 後に同じ場所は1回だけ数え、上の表の順で最初の表示名を使います。シンボリックリンク（親ディレクトリを含む）はたどらず、通常ファイルだけを対象にします。

該当なしの場合は `起動時に実行されるものはありません（確認した場所 N か所）` と表示します。終了コードは該当あり=1、該当なし（対象ディレクトリ0か所を含む）=0、引数不正・読み取り不能=2です。読み取り不能があれば該当ありより優先して2になります。

見つかったら `*.dist-info/RECORD` で所属パッケージを確かめ、中身を自分の目で見てください。setuptoolsの `distutils-precedence.pth` など正規のものもあります。心当たりがなければ `pip uninstall` し、その環境で使えたキーを再発行する目安を表示します。ツール自身はこれらのコマンドを実行しません。正規のパッケージでも該当し、怪しいかどうかは判定しません。見つからなくても安全の保証にはなりません。

Windowsの `Lib\site-packages`、macOS framework、conda、システムのsite-packages、上記以外の環境やネストしたファイルは対象外です。RECORDからのパッケージ名の自動表示、内容の危険度判定、自動削除、JSON出力には対応していません。

### Git履歴の環境変数ファイル点検

```sh
node bin/ai-secret-check.js scan-history
node bin/ai-secret-check.js scan-history ./対象ディレクトリ --json
```

Gitが必要です。省略時はカレントディレクトリが属するリポジトリの履歴を調べます。
どの階層の `.env` と `.env.*` も対象です。履歴検査では秘密鍵ファイルや `prod.env` などは対象にしません。
`.env.example`・`.env.sample`・`.env.template` はサンプルのINFOとして区別します。

シェルを介さず、Node.js標準の `spawnSync` で `git log --all --full-history --root -m --no-renames --diff-filter=A --name-only` を実行します。
NUL区切りでパスを扱い、追加したコミットの短いハッシュ（12桁・複数あればすべて）、件数、HEADのツリーにそのパスがあるかを出力します。
`git ls-tree --name-only` と `rev-parse` は参照とパスの確認にだけ使います。blobのハッシュや内容、コミットメッセージは出力しません。
`.gitignore` を追加して `git rm --cached` したファイル、別ブランチだけのファイル、`refs/stash` から到達できるファイルも含みます。
名前を `.env` に変更したコミットは、そのパスの追加として扱います。マージでは親との差分による追加も含め、同じパス・コミットの重複は除きます。

終了コードは、サンプル以外の対象あり=1、対象なし・サンプルのみ=0、引数・ディレクトリ・Git実行のエラー=2です。
Gitリポジトリでない場合は「gitリポジトリではないため履歴は確認できません」と表示して0、コミットのない空リポジトリは0件で0です。
`--json` は同じ判定と `path`・`commits`・`commitCount`・`inHead`・`sample`、対応手順を出します。

見つかったら、**最初に鍵・トークンを再発行（ローテーション）**してください。履歴を消しても、漏れた鍵は無効になりません。
そのうえで必要なら、新しく取ったクローンで git-filter-repo 2.47以上の
`git filter-repo --sensitive-data-removal --invert-paths --path <パス>` を実行し、force pushする手順を検討します。
書き換え前のクローン、フォーク、GitHub上のキャッシュには残ることがあります。
[GitHub公式の削除手順](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository)に従ってください（2026-10-19確認）。
ツールは案内だけを行い、履歴の書き換え・filter-repo・push・gc・ファイル削除は実行しません。

限界: ファイル名を対象外の名前に変えてコミットした秘密情報は検出できません。
ローカル参照から到達できる履歴だけを見るため、未取得のリモート参照、フォーク、GitHubのキャッシュ、参照から到達できない古いオブジェクトは確認できません。
浅いクローンや部分クローンなどで必要な履歴がない場合も、外部通信による補完はしません。Git実行は1回あたり60秒・出力16MiBを上限とし、超えた場合は成功扱いせず2で終了します。
見つからなくても安全の保証にはなりません。

### 指示ファイルの場所点検

```sh
node bin/ai-secret-check.js scan-instructions
node bin/ai-secret-check.js scan-instructions ./対象ディレクトリ --json
```

指定ディレクトリ（省略時はカレントディレクトリ）と、その親からファイルシステムのルートまでを調べます。各階層の `CLAUDE.md`、`CLAUDE.local.md`、`.claude/CLAUDE.md`、`AGENTS.md`、`AGENTS.override.md` について、見つかったパス・ファイル名・サイズ（バイト）・対象より上の階層か・Gitルートの外かを表示します。Git管理外の対象ではその旨を表示します。ホームディレクトリのClaude Code / Codex設定ディレクトリ（`~/.claude/`、`~/.codex/`）は点検対象外です。

「Skills・カスタムコマンド」には、指定ディレクトリ直下の `.claude/skills/*/SKILL.md` と `.claude/commands/*.md` のみを一覧します。親階層・ホームの `~/.claude/`・シンボリックリンクは対象外です。該当なしの場合は「なし」と表示し、`--json` では `skills` が空配列になります。

ファイルの中身は読みません。作成・変更・外部通信もせず、Gitが利用できる場合もローカルの `git rev-parse --show-toplevel` でルートだけを確認します。指示ファイルの場所を示すだけで、各ツールが実際に読み込むかは各ツールの設定と公式ドキュメントを確認してください。見つからない場合はその旨を表示し、終了コード0で終了します。

### npmパッケージの配布ファイル点検

```sh
npx github:supportapp3-lab/ai-secret-check scan-package ./対象ディレクトリ
# clone済みの場合（省略するとカレントディレクトリ）
node bin/ai-secret-check.js scan-package
```

対象の`package.json`とnpmが必要です。`npm pack . --dry-run --json --ignore-scripts --offline --workspaces=false --global=false`で、現在の対象パッケージの配布ファイル一覧を取得します。tarballの作成・publish・インストール・外部通信は行いません。prepack・prepare・postpackも実行しないため、生成前のファイルは含めず、必要なビルドは別途行ってから点検してください。初回のnpx取得自体には通信が必要です。

一覧の各階層の`.env`・`.env.*`、`*.pem`、`*.key`、`id_rsa*`をファイル名だけで判定し、`.env.example`・`.env.sample`・`.env.template`は除外します。検出パスは引用して表示し、ファイルの値、npmの生の出力・エラー、パッケージのハッシュは表示しません。JSON出力には対応していません。

検出あり=1、なし=0、package.jsonやnpmがない・実行/解析できない場合=2です。見つかったら、ルートの`.npmignore`が`.gitignore`の代わりになることや、`files`に含めたディレクトリを原因の目安として案内します。修正例は`.npmignore`へ`.env*`・`*.pem`・`*.key`・`id_rsa*`を追加、または`files`を必要な範囲に絞る方法です。ルートの`.npmignore`だけでは`files`の明示指定を除外できない場合があるため、修正後も再点検してください。公開を阻止するフックは追加しません。

2026-10-21に[npm packの公式仕様](https://docs.npmjs.com/cli/v11/commands/npm-pack/)と[package.jsonのfiles仕様](https://docs.npmjs.com/cli/v11/configuring-npm/package-json/#files)を確認しました。npmのバージョンや設定で配布対象は変わるため、実際に使う環境で点検してください。

### ビルド出力に含まれる.env値の点検

```sh
npx github:supportapp3-lab/ai-secret-check scan-dist ./対象ディレクトリ
# clone済みの場合。ディレクトリ省略時はカレントディレクトリ
node bin/ai-secret-check.js scan-dist --out build
```

`scan-dist [ディレクトリ] [--out dist]` は、対象直下の`.env`・`.env.*`を読み、8文字以上の空でない値が、ビルド済み出力のファイル内にそのまま含まれるかを再帰的に点検します。`.env.example`・`.env.sample`・`.env.template`、空の値、8文字未満の値は除外します。ビルド・外部コマンド・通信は実行せず、ファイルも変更しません。初回のnpx取得には通信が必要です。

報告は`FINDING | "キー名" | "dist/assets/index.js"`の形式で、値・前後の文字列・ファイルの中身は表示しません。`VITE_`で始まるキーの一致は公開前提の`INFO`として扱います。それ以外の一致があれば、`define`に`loadEnv`の結果をまとめて渡していないか確認する目安を1行表示します。キー名やパス自体に対象の値が含まれる場合も、その部分を`[REDACTED]`にします。JSON出力は非対応です。

終了コードは検出あり=1、検出なし・INFOのみ=0、点検不能=2です。出力ディレクトリがない場合や、対象.envがない・除外後に8文字以上の値が1つも残らない場合は2になります。`--out`は対象内のディレクトリを指定します。リンクはたどらず、対象の.envや出力内にリンクがある場合、読み取りや形式の解析に失敗した場合も2で終了します。

`.env`は`KEY=value`、任意の`export`、`#`コメント、単一・二重・バッククォートで囲んだ値と複数行を扱います。二重引用符内の`\n`・`\r`・`\"`・`\\`を復元します。変数展開やシェル評価はせず、同じキーでも各.envファイルに書かれた値を点検します。対象直下以外の.env、プロセス環境だけの値、暗号化・エンコード・エスケープ等で変換された値は点検対象になりません。一致なしは安全の保証ではありません。

## 安全性

`scan-python-startup` は指定範囲の起動用ファイルをNode.jsで読み取るだけです。Python・pipやその他の外部コマンドを起動せず、ファイルの作成・変更・削除、外部通信は行いません。シンボリックリンクをたどらず、行の中身・フルパス・生のエラーを表示せず、表示名・ファイル名・種類・件数だけを報告します。

`scan-shell-history` は指定された履歴を読み取り、表示名・形式名・行数だけを出します。値・該当行・生のエラーを出力せず、ファイルの作成・変更・削除、`history`などの外部コマンド実行、外部通信は行いません。

`scan-processes` はLinuxのみ対応し、実行ユーザー自身のプロセスに限定して `/proc` を読み取ります。コマンド行に `app-server` を含み、実行ファイル名またはパスに `codex` を含むプロセスのうち、環境変数名に `KEY`・`TOKEN`・`SECRET`・`PASSWORD` のいずれかを含む名前だけを報告します。値は出力せず、読み取った環境バッファは走査後に消去します。出力にはPID、種別、名前だけを含み、読めないPIDは黙って飛ばします。`--json` でも値や生のエラーは含みません。該当する名前があれば終了コード1、なければ0、プロセス一覧を確認できない場合は2です。WindowsやmacOSでは未対応と表示して0で終了します。プロセスを停止したり、通信したりしません。ヒントとして、`codex app-server daemon stop` の後も `pid-update-loop` が残る場合があり、次回は `--no-daemon` で起動するとデーモンを作らないことを表示します。値を出さなくても検出結果は安全の保証にはなりません。

`scan`は対象ファイルの中身や値を開かず、表示もしません。.claude/settings.json、.claude/settings.local.json、ユーザー設定（~/.claude/settings.json または CLAUDE_CONFIG_DIR/settings.json）、.cursorignore は設定確認に必要な場合だけ読みます。Codexのユーザー設定と対象直下の .codex/config.toml は上記の判定に必要な範囲で解析し、トークンなど無関係な設定値や解析に失敗した行の内容は出力しません。.claudeignore は存在のみを確認します。スキャンは読み取り専用で、ファイルの作成・変更・削除をせず、外部コマンドの実行や外部通信もしません。

Claude設定のJSON構文が不正な場合、または明示された `cleanupPeriodDays` が数値の1以上の整数でない場合は、固定の警告と設定元だけを表示し、その文書の拒否設定を判定から除外します。他の設定ファイルの拒否設定は引き続き使用し、設定値や生の解析エラーは表示しません。

`scan-dist`は照合のため対象直下の.env系ファイルとビルド出力の内容を読みますが、値・内容・生のエラーは出力しません。ファイル変更・ビルド・外部コマンド・通信は行いません。

`scan-history` も読み取り専用で、内容を取得する `git show <rev>:<path>`、`git cat-file -p`、`git grep` は実行しません。
HEAD・参照・作業ツリー・インデックスを変更せず、Gitの外部diff・textconv・署名表示・fsmonitorは使いません。
遅延取得も無効にし、fetchなどの外部通信は行いません。

`scan-package`は上記のnpm dry-runを子プロセスとして実行します。点検対象の秘密ファイルの内容をCLIから読み取る処理はありませんが、npm自身はパッケージ一覧の計算のためにファイルを処理します。対象のファイルを変更せず、npmのスクリプト・外部通信・更新通知・ログ保存を無効にします。npm実行は60秒・出力16MiBを上限とし、超過・失敗は2で終了します。

## テスト

~~~sh
npm test
~~~

Node.js標準の node:test を使い、対象の検出、サンプル・公開鍵・除外ディレクトリ・シンボリックリンクの除外、各設定との照合、終了コード、JSON出力、ダミー秘密値が出力に含まれないことを確認します。

## 関連記事（Qiita）

- [pip install しただけで、import しなくても起動のたびに動く .pth](https://qiita.com/supportapp3/items/8a96b81b5e8fed62cb53)

- [シェル履歴に残るAPIキーの点検と対策](https://qiita.com/supportapp3/items/1e02584be1add8b7f1a2)

- [.env点検CLI](https://qiita.com/supportapp3/items/76254d663f4da32d41da)
- [Codex CLIに.envを読ませない設定](https://qiita.com/supportapp3/items/949794973a65fa5aac11)
- [過去にコミットした.envはGitの履歴から読める](https://qiita.com/supportapp3/items/5833f7d38254ad4f6cf6)
- [pre-commitで.envや鍵のコミットを止める](https://qiita.com/supportapp3/items/d10c7f510955059f53dc)
- [.npmignoreがあると.envがnpmパッケージに入る](https://qiita.com/supportapp3/items/fa4f271888e6f6899100)
- [claude mcp add -e で渡した API キーは .mcp.json や ~/.claude/backups に平文で残る](https://qiita.com/supportapp3/items/0b9ae8203efe03bf1805)
- [claude mcp add --header の Authorization は .mcp.json に平文](https://qiita.com/supportapp3/items/b73c21efacc605616bf9)
- [claude mcp get / codex mcp get --json は MCP の API キーをそのまま出す](https://qiita.com/supportapp3/items/d8d15ba02b2937aa293f)
- [codex login --with-api-key の API キーは ~/.codex/auth.json に平文で残る](https://qiita.com/supportapp3/items/8124ba9be236314cc5f2)
- [Codex CLI に貼った API キーは ~/.codex/sessions と SQLite に平文で残る](https://qiita.com/supportapp3/items/48ddf2dba69dc2382f41)

## ライセンス

[MIT License](LICENSE)。Copyright (c) 2026 supportapp3-lab。

## English summary

ai-secret-check is a read-only Node.js CLI for checking whether coding agents may
access `.env` files or private-key-like paths. It inspects Claude Code deny rules,
Cursor ignore rules, Codex permission profiles, Claude Code conversation logs,
and `.env` paths recorded in Git history. It does not print secret values, modify
files, or make network requests. Results are advisory and do not guarantee that
secrets are protected.

`scan-instructions` also lists metadata for `.claude/skills/*/SKILL.md` and
`.claude/commands/*.md` only under the target directory, excluding parents and
`~/.claude/`. It never reads their contents. JSON includes a `skills` array.

### Claude Code quick start

From the project root, run the line for the check you need:

~~~sh
npx github:supportapp3-lab/ai-secret-check scan .
npx github:supportapp3-lab/ai-secret-check scan-allow-rules .
npx github:supportapp3-lab/ai-secret-check scan-logs
~~~

- `scan .`: checks whether paths such as `.env` match Claude Code deny rules.
- `scan-allow-rules .`: checks Claude Code allow rules for possible secret values and reports the settings files' Git status.
- `scan-logs`: reports counts of known key patterns in Claude Code and Codex CLI conversation logs.

All three checks are read-only, do not print secret values, and make no network requests themselves. `npx` may contact GitHub to fetch the package. See [Usage](#使い方) for details.

`scan-claude-auth [directory] [--json]` checks the four user and project Claude Code
settings files for a top-level `apiKeyHelper`, flags likely literal Anthropic keys
and coexistence with `ANTHROPIC_API_KEY`, and reports approved and rejected array
counts for the current home `.claude.json` and aggregate counts for direct regular
files named `.claude.json`, `.claude.json.backup`, or `.claude.json.backup.*` in
`~/.claude/backups/`. It runs offline and reports only fixed labels, counts, and
sanitized notices. A risk finding or a positive count in either group exits 1.
A helper path alone, warnings alone, and empty arrays exit 0. Invalid arguments exit 2.

### scan-logs target scope

`scan-logs` checks these conversation logs:

- Claude Code `~/.claude/projects/**/*.jsonl` (or the configured `CLAUDE_CONFIG_DIR/projects/`).
- Codex CLI `rollout-*.jsonl` files under `~/.codex/sessions/` recursively and directly under `archived_sessions/` (or the configured `CODEX_HOME`).

It does not check these locations:

- Claude Code `~/.claude/history.jsonl`, `~/.claude/file-history/`, or `*.heapsnapshot` files written by `/heapdump` under `~/Desktop` or the home directory.
- Codex CLI `~/.codex/history.jsonl`, SQLite files such as `state_*.sqlite` and `thread_history_*.sqlite`, or `~/.codex/shell_snapshots/`.

Use the verification commands in the related Qiita articles to check excluded locations manually.

### Check Codex app-server processes

Run `ai-secret-check scan-processes` (or `node bin/ai-secret-check.js scan-processes`), with optional `--json`. This command is Linux-only and reads `/proc` for processes owned by the current user. It selects processes whose command line contains `app-server` and whose executable name or path contains `codex`, then reports only PIDs, a process kind, and names containing `KEY`, `TOKEN`, `SECRET`, or `PASSWORD` (case-insensitive). Environment values are never printed; the temporary environment buffer is cleared after inspection. Unreadable or exited PIDs are silently skipped. Exit codes are 1 when a matching name is found, 0 when none is found or the OS is unsupported, and 2 when the process list itself cannot be read. It never stops processes or makes network requests. The output includes a hint that `codex app-server daemon stop` may leave `pid-update-loop` behind and that starting with `--no-daemon` avoids creating the daemon. This check is advisory and does not guarantee that no secret remains in another process.

`scan-code [directory] [--json]` is a separate, explicit opt-in source-content check;
omitting the directory uses cwd. The existing filename-only `scan` behavior is unchanged.
It checks Python `debuglevel=1` assignments/call arguments and same-line literal HTTP(S)
URL queries with a nonempty, exact lowercase `api_key`.
For Python, a same-line `params=` / `params =` call argument followed by a
dictionary with the exact quoted lowercase key `api_key`, or by `dict(api_key=...)`,
is also reported as `python_params_api_key`. This is a line-based lexical heuristic:
dictionary variables such as `params=p` and multiline dictionaries can be missed;
comments and string examples can match, and a match does not prove a leak. It does
not match `headers`, `json=`, `data=`, or a standalone `params = {...}` assignment.
Only the relative path, 1-based line number and fixed finding type are returned;
the source line and values are never printed.
For Python, it also reports `python_request_headers_output` when one line contains
`print(` or a logging call (`.debug(`, `.info(`, `.warning(`, `.error(`,
`.exception(`, `.critical(`, or `.log(`) together with `.request.headers`. This
line-based heuristic reports only the relative path, line number and fixed type; it
never prints the line or header values. Assigning the headers to a variable first
or using a multiline call can be missed, and a match does not prove a leak. In the six JS/TS extensions it also
flags same-line calls passing only the bare name `err`, `error`, or `e` to
`console.log/error/warn/info/debug` or `JSON.stringify` (`js_error_object_output`).
This is a name heuristic, not catch-scope analysis: unrelated same-name variables,
comments and string examples can match; differently named catch arguments are missed.
Properties, interpolation, other names (such as `data`), multiple arguments, multiline
calls, aliases and bracket notation are outside this rule. It does not establish a leak
or an axios error. Source findings contain only a relative
path, a 1-based line number and a fixed type, never values, URLs, snippets or raw errors.
The six JS/TS extensions also report `subprocess_auth_arg` when a same-line call to
`execSync`, `execFileSync`, `exec`, `execFile`, `spawn`, or `spawnSync` contains a string
with `Authorization:` or `Bearer `. Python reports the same type for same-line
`subprocess.run`, `call`, `check_call`, `check_output`, and `Popen` calls. Lines using
`-H "@-"` or `input=` / `input:` are excluded. This is a line-based lexical heuristic: multiline
calls and arguments supplied through variables can be missed, and a match does not
prove that a credential was leaked.
It also checks `addopts` in the root pytest sections of `pytest.ini`, `tox.ini`,
`setup.cfg`, and `pyproject.toml` for enabled `-l` / `--showlocals` options
(`pytest_showlocals`); a later `--no-showlocals` disables the finding. Config values
are never included in output.
Shell `.sh` / `.bash` files and direct `.github/workflows/*.yml` / `*.yaml` files are
also checked for a same-line `curl` invocation combining verbose output (`-v`,
`--verbose`, `--trace`, `--trace-ascii`, or a short option bundle containing `v`) with
an `Authorization:` `-H` / `--header` value or `-u` / `--user` (`curl_verbose_auth`).
This is line-based lexical matching; shell expansion, continuations, aliases and
`.curlrc` files are not parsed.
The selected directory's regular `.git/config` is checked for `url` and `pushurl` in
`[remote "<name>"]` sections. It flags userinfo containing a colon or a standalone
token starting with `ghp_`, `github_pat_`, `gho_`, or `glpat-` followed by at least ten
ASCII letters, digits, underscores or hyphens. Ordinary usernames alone do not match.
It reports the remote name, key and hostname (JSON type `git_remote_credentials`). It skips Git
worktree pointer files, nested repositories, includes and user configuration.
Use `git remote set-url [--push] <remote> <clean-url>` to replace a URL and
`git config --global transfer.credentialsInUrl warn` to enable future warnings.
Source scanning reads regular UTF-8 `.py/.js/.mjs/.cjs/.ts/.tsx/.jsx` files and skips
secret/env/key and credential-like names (including backups), VCS/dependencies/build output and known
credential/config directories, and never follows links or reads ancestor contents.
Files over 1 MiB are skipped before opening; an 8 KiB binary probe and a total cap of
1 MiB + one growth-detection byte bound reads. Invalid UTF-8/control-byte files are excluded.
Root/parent links are rejected; identities and metadata are rechecked around opens/reads,
but portable Node APIs cannot eliminate every concurrent replacement race.
JSON includes `findings`, `complete`, an intentional-exclusion count, a fixed policy
and a fixed message if incomplete. Exit codes: candidates=1, none within scope=0,
invalid arguments/target or incomplete reads=2 (even with findings). Excluded or unread
input is never declared safe. Comments/examples can match; dynamic, encoded, aliased,
obfuscated or multiline expressions may be missed. No execution/import, subprocesses,
writes, network, automatic fixes or sends occur. No findings does not mean safe.

If you find this useful, please give it a Star to encourage continued improvements, and report missed detections or false positives in an Issue.

Completed text-mode `scan` output ends with the repository URL and a Star invitation; use the existing `--json` output for machine processing without this notice.

### Check npm package contents

Run `ai-secret-check scan-package [directory]` (or `node bin/ai-secret-check.js scan-package`). This requires npm and a local package.json. It uses an offline `npm pack --dry-run --json` with lifecycle scripts disabled, without creating a tarball, publishing, or installing dependencies. It reports only packaged paths matching `.env`/`.env.*`, `*.pem`, `*.key`, or `id_rsa*`, excluding `.env.example`, `.env.sample`, and `.env.template`. It does not display file contents or npm's raw output. Exit codes: findings=1, none=0, unable to check=2; JSON output is not supported. Hints explain `.npmignore` replacing `.gitignore` and broad `files` entries; narrow `files` or add exclusions and scan again. Build-generated files must already exist because prepare/prepack/postpack do not run. Initial retrieval through npx requires network access; the scan itself runs offline.

### Check Python startup files

Run `ai-secret-check scan-python-startup` without arguments. Using Node.js only, it inspects `lib/python3*/site-packages` under a nonempty `VIRTUAL_ENV`, `./.venv`, `./venv`, and `$HOME/.local` (HOME falls back to the OS home). It counts `.pth` lines beginning with `import ` or `import\t`, and direct `.start`, `sitecustomize.py`, and `usercustomize.py` files. Resolved directories are counted once; links, including linked parents, are skipped. Output contains only fixed display labels, filenames, kinds and counts, never contents, full paths or raw errors. Exit codes: findings=1, none (including no locations)=0, invalid arguments or unreadable targets=2. It never launches Python or pip, writes files or accesses the network. Windows `Lib\site-packages`, macOS frameworks, conda and system installations are excluded. Package ownership lookup, risk judgments, automatic deletion and JSON output are unsupported. Legitimate packages can match; no findings does not guarantee safety.

### Check shell history

Run `ai-secret-check scan-shell-history` without arguments. It reads `$HOME/.bash_history`, `$HOME/.zsh_history` and a nonempty `HISTFILE`, deduplicating resolved paths and refusing links and unreadable or non-regular files. It reports only fixed display labels, secret categories and matching-line counts, never values, commands, line numbers, custom paths or raw errors. Nonempty secret-variable assignments, Bearer values and the same known key prefixes as `scan-logs` are checked, including zsh extended-history lines. Exit codes are findings=1, none (including no files)=0, unable to check or invalid arguments=2; JSON is unsupported. It suggests rotation, manual history editing after closing all terminals, safer input and agent deny rules without modifying files, executing commands or accessing the network. An absence of matches does not guarantee safety; fish, PowerShell and other histories are outside its scope.

### Check built output for .env values

Run `ai-secret-check scan-dist [directory] [--out dist]`, or `node bin/ai-secret-check.js scan-dist --out build`. The directory defaults to the current directory. It reads root-level `.env` and `.env.*`, excluding `.env.example`, `.env.sample`, and `.env.template`, and recursively checks built files for literal UTF-8 values of at least eight characters. Empty and shorter values are ignored. It reports only key names and relative output paths: `VITE_` matches are INFO, while other matches are findings with a hint to check whether `define` exposes the entire `loadEnv` result. Values, surrounding content and raw errors are never printed; matching values inside names are redacted too. Exit codes: findings=1, none or INFO only=0, unable to check=2. Missing output or no usable env values exits 2; JSON output is unsupported.

`--out` must select a directory within the target. Links and unreadable files prevent a complete scan and exit 2. The parser supports assignments, optional `export`, comments, quoted/multiline values and double-quoted `\n`, `\r`, `\"`, `\\` escapes, without expansion or shell evaluation. Values from each env file are checked independently. It does not inspect nested env files, process-only environment values, or transformed/encoded values. The scan is offline and read-only, and never runs builds or external commands. Initial npx retrieval requires network access. No match does not guarantee safety.

Requires Node.js 20 or later. Run `npx github:supportapp3-lab/ai-secret-check scan`,
or clone [the repository](https://github.com/supportapp3-lab/ai-secret-check) and
run `node bin/ai-secret-check.js --help`. `scan`, `scan-code`, `scan-history`, and `scan-instructions` support `--json`.
Licensed under MIT. This package remains private and is not published to npm.

