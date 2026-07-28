# Design: Research Workflow Desktop App

> **Status**: Draft
> **Document**: design.md
> **Version**: 0.2.0
> **Last Updated**: 2026-07-26
> **Target**: OSS desktop application
> **Related Documents**: `requirements.md`, `tasks.md`（今後作成）

本文書は`requirements.md`（v0.2.1）を実装可能な形へ落とし込む設計書である。requirements.mdにない機能はここでも追加しない。requirements.md 32章の未決定事項のうち、本書で確定させたものは各節に反映し、確定させなかったものは12章に引き継ぐ。

技術方針（前提）:

- Electron
- React
- TypeScript
- Vite
- ローカルファースト
- Markdownを研究記録の正本とする
- Main Process / Preload / Rendererの分離
- AIエージェントはアダプター方式（MVPはClaude Code CLIを最初の対応対象）

---

## 1. システム構成

### 1.1 全体構成

Electronアプリを**electron-vite**ベースで構築する。Main/Preload/Rendererの3つのビルドをVite統一設定で管理でき、開発時のHMRも効くため、追加のビルドツール構成を自作する必要がない。

```text
┌─────────────────────────────────────────────────────────┐
│                      Electron App                        │
│                                                            │
│  ┌──────────────┐   IPC   ┌──────────┐   IPC   ┌────────┐ │
│  │ Main Process │◄───────►│ Preload  │◄───────►│Renderer│ │
│  │ (Node.js)    │         │ (bridge) │         │ (React)│ │
│  └──────┬───────┘         └──────────┘         └────────┘ │
│         │                                                  │
│  ┌──────┴────────────────────────────────────────────┐    │
│  │ fs / chokidar / better-sqlite3 / child_process /   │    │
│  │ node-pty / OS keychain                              │    │
│  └──────┬────────────────────────────────────────────┘    │
└─────────┼───────────────────────────────────────────────┘
          │
   ┌──────┴───────────────┐        ┌──────────────────────┐
   │ 研究プロジェクト       │        │ Claude Code CLI       │
   │ (ユーザーのローカル    │        │ (子プロセス)           │
   │  フォルダ, .researchflow/) │    │                        │
   └───────────────────────┘        └──────────────────────┘
```

### 1.2 リポジトリ構成方針

単一リポジトリとする（モノレポ分割はMVP規模には過剰なため行わない）。

主要レイヤー:

- **Main Process**: ファイルシステムアクセス、履歴ストア、AIエージェントアダプタのプロセス起動、OS統合（キーチェーン、ネイティブダイアログ、ターミナルpty）
- **Preload**: `contextBridge`経由でRendererに安全なAPIのみ公開
- **Renderer (React)**: UI描画のみ。Node APIへの直接アクセスなし
- **Shared**: 型定義・IPCチャンネル定義・Zodスキーマなど、3プロセスで共有するモジュール

`.researchflow/`（プロジェクト設定・履歴）はMain Process配下でのみ読み書きする。Rendererから直接アクセスすることはない。

### 1.3 主要技術選定

| 領域 | 選定 | 備考 |
|---|---|---|
| デスクトップ基盤 | Electron | requirements 32章の未決定事項のうち確定 |
| ビルドツール | electron-vite | Vite統一設定でMain/Preload/Renderer管理 |
| フロントエンド | React + TypeScript | requirements前提どおり |
| 状態管理 | 未決定（12章参照） | Zustand等軽量ライブラリを想定するが本書では確定しない |
| DB | better-sqlite3 (SQLite) | 4章参照 |
| ファイル監視 | chokidar | 6章参照 |
| ターミナル | node-pty + xterm.js | 12章に詳細は未決定として記載 |

---

## 2. プロセス間の責務

| プロセス | 責務 | 禁止事項 |
|---|---|---|
| Main | ファイルI/O、履歴DB/オブジェクトストア操作、パス検証・保護パス判定、AIエージェント子プロセス起動、ターミナルpty管理、OSキーチェーン、設定ファイル読み書き、ファイル監視(chokidar) | UIロジックを持たない |
| Preload | IPC呼び出しのラップのみ。型付きAPIを`window.resqra`として公開 | ビジネスロジックを書かない。Node/Electron内部APIをそのまま横流ししない |
| Renderer | 画面描画、UI状態管理、ユーザー操作受付、Preload経由のAPI呼び出し | `fs`/`child_process`等Node APIへの直接アクセス禁止 |

### 2.1 境界の強制

- `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`をBrowserWindow既定値とする（9章参照）。
- Rendererからの要求は必ず「Preloadの型付きAPI → IPCチャンネル → Mainのハンドラ」という一方向の経路のみを通す。Rendererが直接Node APIやファイルパスを扱うことはない。
- 長時間処理（AI実行、差分計算、履歴整理、全文検索インデックス構築）はMainで非同期実行し、進捗をイベントでRendererへpushする（requirements 21章: UIブロック禁止に対応）。

### 2.2 プロジェクトコンテキストの一元管理

- 「現在アクティブなプロジェクト」はMain側が単一の真実の情報源として保持する。Rendererが保持するプロジェクトIDは表示用の複製であり、実際の権限判定はMain側が要求ごとに再検証する（5章・6章参照）。
- プロジェクト切替時、Mainは以下を同時に張り替える: ファイル監視対象、履歴DB接続、AIエージェント作業ディレクトリ、ターミナルの既定cwd。Rendererはこれらの切替完了をイベントで受け取ってから画面を更新する（requirements 6.3対応）。

---

## 3. ディレクトリ構成

### 3.1 アプリ本体（リポジトリ）

```text
resqra/
├── src/
│   ├── main/
│   │   ├── index.ts
│   │   ├── ipc/                  # チャンネルごとのハンドラ登録
│   │   ├── project/               # プロジェクト登録・切替・設定読み書き
│   │   ├── fs/                    # ファイルツリー・監視・原子的書込
│   │   ├── history/                # チェックポイント・オブジェクトストア・差分・復元
│   │   ├── agent/                  # AgentAdapterインターフェース + ClaudeCodeCliAdapter
│   │   ├── terminal/                # pty管理
│   │   ├── security/                # 保護パス判定・パス正規化・資格情報
│   │   └── db/                       # SQLiteスキーマ・マイグレーション
│   ├── preload/
│   │   └── index.ts
│   ├── renderer/
│   │   ├── app/                      # ルーティング・3ペインレイアウト
│   │   ├── features/                  # dashboard, tasks, calendar, editor,
│   │   │                              # agent-panel, history, terminal, search, settings
│   │   └── shared/                     # UIコンポーネント・hooks
│   └── shared/
│       ├── ipc-contract/               # チャンネル名・入出力型（Zod）
│       └── types/                       # Project, Task, Checkpoint等の共有型
├── resources/
│   └── sample-project/                  # requirements 24.3のサンプル研究プロジェクト
├── docs/
│   ├── requirements.md
│   └── design.md
├── tests/
│   ├── unit/
│   ├── integration/
│   └── e2e/
└── electron.vite.config.ts
```

### 3.2 ユーザー研究プロジェクト側

requirements 6.5をそのまま採用し、変更しない。

```text
.researchflow/
├── config.json     # プロジェクトとともに移動・共有できる非機密設定
├── local.json      # 端末固有パス・credentialRef等の非秘密設定。履歴・エクスポート対象外
├── templates/
├── prompts/
└── history/
    ├── history.db
    ├── manifests/  # チェックポイントごとの完全manifest（履歴メタデータの正本）
    ├── objects/
    ├── operations/ # 復元等の永続ジャーナル・ステージング領域
    └── locks/
```

`.researchflow/`が存在しなくても、既存の研究フォルダをそのまま開ける（requirements 6.5要件）。

APIキー、アクセストークン、パスワード等の秘密値は`.researchflow/`内へ保存しない。`local.json`にはOS資格情報ストアの項目を指す不透明な`credentialRef`のみ保存できる。

---

## 4. データモデル

requirements 26章のエンティティを実装対象とする。CheckpointManifestはSQLiteテーブルではなく、ファイルとして保存する履歴メタデータの正本とする。

### 4.1 永続化方針

- プロジェクトごとに`.researchflow/history/history.db`（SQLite、`better-sqlite3`）に保存する。同期APIで足りる規模（〜1,000 Markdownファイル程度、requirements 21章）であり、Node native moduleとしてElectronアプリでの採用実績が豊富なため。
- アプリ全体設定（登録済みプロジェクト一覧、グローバル設定）はOSのユーザーデータディレクトリ配下の別DB（またはJSON）に保持し、プロジェクト個別データとは分離する。プロジェクトデータの破損がアプリ全体設定に波及しないようにするため。

### 4.2 テーブル対応

| テーブル | 対応エンティティ (requirements 26章) | 備考 |
|---|---|---|
| `projects` | Project | rootPath等の非機密情報は`.researchflow/config.json`にも同期。DBは検索・表示用キャッシュとして扱う |
| `task_index` | TaskIndex | 正本はMarkdown（`tasks/TASK-XXX-slug.md`のYAML Front Matter）。DBはインデックスのみで、起動時・ファイル変更検知時に再構築可能 |
| `research_sessions` | ResearchSession | |
| `agent_sessions` | AgentSession | |
| `checkpoints` | Checkpoint | manifestから再構築できる索引 |
| `checkpoint_files` | CheckpointFile | manifestから再構築できる索引 |
| `file_objects` | FileObject | 実体バイトは`history/objects/<hash先頭2桁>/<hash>`に保存し、DBはメタデータのみ保持 |
| `restore_operations` | RestoreOperation | |

各テーブルのフィールドはrequirements 26章を基礎とし、スキーマバージョン、外部キー、整合性制約、復元ジャーナルのファイル別状態等の実装フィールドを詳細スキーマで追加する。

### 4.3 再構築可能性

- `task_index`はMarkdownファイルの再スキャンから全量再構築できる。
- `checkpoints`/`checkpoint_files`/`file_objects`は、`history/manifests/`と`history/objects/`から再構築できる。DB破損時は読み取り専用のdegraded modeへ移行し、manifestと全参照オブジェクトの整合性検査が完了するまで、新規チェックポイント・復元・履歴整理をブロックする。
- `research_sessions`/`agent_sessions`/`restore_operations`は現在ファイルとmanifestだけから完全には再構築できない。これらはSQLiteバックアップおよび、実行中操作については`history/operations/`の永続ジャーナルで保護する。
- 「再構築可能」はチェックポイント履歴の索引に限定し、全補助データの復元を保証する表現には使用しない。
- DB整合性検査コマンドを提供する（requirements 15.8: 履歴ストアの整合性検査）。

---

## 5. IPCインターフェース

### 5.1 チャンネル名前空間

ドメインごとに名前空間化する: `project:*`, `fs:*`, `task:*`, `checkpoint:*`, `restore:*`, `agent:*`, `terminal:*`, `search:*`, `settings:*`

### 5.2 契約定義

`src/shared/ipc-contract/`にZodスキーマとしてチャンネルごとの入出力型を定義し、Main側ハンドラ・Preload型・Renderer呼び出しの3者が同一の型を参照する。Main側では受信ペイロードを実行時バリデーションする。

### 5.3 通信パターン

- **単発要求応答**: `ipcRenderer.invoke` / `ipcMain.handle`（例: `project:list`, `checkpoint:create`, `fs:readFile`）
- **Main→Renderer通知**（進捗・監視イベント）: `webContents.send`を型付きイベント名でラップ（例: `fs:changed`, `agent:stream`, `terminal:data`, `checkpoint:progress`）

### 5.4 プロジェクト分離の強制

全ハンドラで**呼び出し元のプロジェクトコンテキスト（projectId）を必須引数**とし、Main側で「現在アクティブなプロジェクトのrootPath以下か」を毎回検証する。これによりrequirements 6.4のプロジェクト分離を、Renderer側のUI状態管理に依存せずMain側で担保する。

### 5.5 エラーモデル

型付きエラーコードで返却し、Renderer側でrequirements 13.8のエラー分類にマッピングする。

| エラーコード | 対応するrequirements 13.8の状況 |
|---|---|
| `AGENT_NOT_INSTALLED` | CLIがインストールされていない |
| `AGENT_UNAUTHENTICATED` | 認証情報がない |
| `AGENT_EXEC_FAILED` | 実行コマンドが失敗した |
| `OUTSIDE_PROJECT` | プロジェクト外アクセスが要求された |
| `NETWORK_UNAVAILABLE` | ネットワークに接続できない |
| `CONTEXT_TOO_LARGE` | コンテキスト上限を超えた |
| `FILE_CONFLICT` | ファイル競合が発生した |
| `TIMEOUT` | プロセスがタイムアウトした |
| `PROTECTED_PATH` | 保護パスへのアクセスが試みられた |

---

## 6. ファイルアクセス設計

### 6.1 パス正規化・検証

すべての相対パスはプロジェクトrootPathを基準に解決し、`..`を含む正規化後パスがroot外に出る場合は拒否する（パストラバーサル対策、requirements 15.10 / 18 / 30.4）。

### 6.2 シンボリックリンク

リンク先を`fs.realpath`で解決し、root外を指す場合は監視・保存・AI参照のいずれの対象からも除外する（requirements 15.2）。

### 6.3 保護パス・除外パス

プロジェクト設定（`config.json`）にglobパターンで保持し、Main起動時およびプロジェクト切替時にコンパイルする。用途ごとに許可範囲が異なるため、以下を個別の判定関数として用意する（requirements 18.2）。

- AI読み込み可否
- AI書き込み可否
- 履歴保存・エクスポート対象への追加警告
- 外部送信警告
- 削除時の再確認

既定の保護パス候補（requirements 18.2）: `data/raw/**`, `secrets/**`, `.env`, `*.key`, `*.pem`

### 6.4 書き込み方式

一時ファイル書き込み＋`rename`によるatomic置換を標準とする（requirements 15.10 / 22章: 書き込みの安全性）。

### 6.5 ファイル監視

`chokidar`を採用する。クロスプラットフォームでの実績があり、`node_modules`等の除外設定も容易なため。プロジェクト切替時に監視対象を張り替える。既定除外: `node_modules/`, `.researchflow/history/`, 仮想環境ディレクトリ等（requirements 21章）。

外部エディタ・AIエージェント・ターミナルによる変更もこの監視で検知し、開いているファイルが外部変更された場合は再読み込みまたは差分比較をユーザーに選ばせる（requirements 8.5）。

### 6.6 大規模ツリーへの対応

ファイルツリーは遅延読み込み（フォルダ展開時に子要素を取得）とする（requirements 21章の性能目標に対応）。

---

## 7. 履歴ストア設計（非Git方針）

### 7.1 基本方針

履歴・チェックポイント・差分・復元の実装に、Git・GitHub CLI・外部VCS・Git互換オブジェクト形式を一切使用しない（requirements 15.1 / 15.11 / 23.2に準拠）。isomorphic-git等のライブラリをエンジンとして内部採用することもしない。

理由:

1. ユーザーの研究フォルダを独自にGitリポジトリ化・監視対象化しない
2. 既存の研究フォルダに`.git`がすでに存在していても非干渉であることを保証する
3. Git用語（commit / branch等）をユーザーに一切見せないという方針（requirements 19章）に合わせる
4. 将来的な内部保存形式の変更自由度を確保する

### 7.2 既存`.git`との関係

プロジェクトルートに`.git`が存在しても、Resqraはそれを読み書きしない。ファイル監視・保護パス判定は`.git/`自体を既定の除外パスとして扱う。ユーザーが外部で通常どおりGitを使っていてもResqraはそれに干渉しない、という「共存するが関与しない」姿勢を設計原則とする。

### 7.3 独自オブジェクトストア

- `history/objects/`にコンテンツハッシュ（SHA-256）ベースでファイル実体を保存し、同一内容の重複保存を避ける（requirements 15.8 / 26.7）。
- 圧縮はNode標準の`zlib`（gzip）を既定とする。
- 履歴メタデータ（`checkpoints` / `checkpoint_files` / `file_objects`テーブル）とファイル内容オブジェクトを分離して保存する（requirements 15.8）。

### 7.4 チェックポイントmanifest

- `history/manifests/<checkpointId>.json`を、チェックポイント履歴メタデータの正本とする。
- manifestは`formatVersion`、Checkpoint全フィールド、親チェックポイントID、およびその時点の全履歴対象ファイルの`relativePath`、`contentHash`、`fileSize`、`mimeType`、`storageMode`を含む完全スナップショットとする。
- 削除・移動・名前変更は直前manifestとの差分としてSQLiteへ索引化する。復元の正本は変更一覧ではなく完全manifestとする。
- manifest作成時は、全参照オブジェクトを先に一時ファイルへ保存・fsync・原子的renameし、最後にmanifestを一時ファイルから原子的renameする。manifest公開をチェックポイント確定点とする。
- manifestの正規化済み内容からSHA-256を計算し、隣接する`.sha256`ファイルへ保存する。manifestまたは参照オブジェクトの検証に失敗したチェックポイントは閲覧だけを許可し、復元・エクスポートを禁止する。
- SQLite更新はmanifest確定後に行う。SQLite更新に失敗してもmanifestから再索引できるため、確定済みチェックポイントは失われない。

### 7.5 差分計算

- テキストファイルは行単位diff（`diff`ライブラリ等）で追加・削除行を表示する。
- バイナリファイルは内容差分ではなく、サイズ・更新日時・ハッシュ等のメタデータ差分を表示する（requirements 15.3）。
- 差分計算はMainで非同期実行し、UIをブロックしない（requirements 15.3 / 21章）。

### 7.6 チェックポイント

チェックポイント種別（requirements 15.4のとおり採用）:

```text
manual
session_end
task_complete
before_ai_edit
after_ai_edit
before_restore
milestone
auto_recovery
```

- チェックポイント作成前に対象ファイルと差分を確認できる。変更がない場合は空のチェックポイント作成を原則抑止する（requirements 15.4）。
- 復元前退避を含む各チェックポイントは完全manifestを持つ。
- 復元は履歴自体を書き換えず、復元結果を新しい変更として扱う（requirements 15.6）。

### 7.7 復元トランザクション

単一ファイル・複数ファイル・プロジェクト全体の復元は同じ状態機械で処理する。

1. 対象プロジェクトの復元排他ロックを取得する。
2. 復元元manifestと全参照オブジェクトのハッシュ、対象相対パス、保護パスを検証する。
3. 現在状態の`before_restore`チェックポイントを作成し、manifest確定を確認する。
4. `history/operations/<operationId>/journal.json`を`preparing`状態で原子的に作成する。
5. 復元内容を同一ファイルシステム上の`staging/`へ展開し、展開後ハッシュを検証する。削除対象もjournalへ明記する。
6. journalを`ready`へ更新してユーザーの最終承認を得る。
7. journalを`applying`へ更新し、各ファイルを原子的renameで置換する。各ファイルの適用完了をjournalへ都度記録する。
8. 全対象を検証してjournalを`completed`へ更新し、ロックを解放する。

途中で失敗した場合は`rolling_back`へ遷移し、`before_restore` manifestから同じ方式で操作前状態を再構成する。ロールバック完了後は`rolled_back`、失敗した場合は`failed`としてロックとjournalを保持し、当該プロジェクトを読み取り専用にする。

起動時に`preparing`、`ready`、`applying`、`rolling_back`のjournalを検出した場合、自動的に書き込みを再開しない。整合性検査結果と適用済みファイルを表示し、既定の選択肢を「操作前状態へロールバック」とする。再試行は復元元・退避manifest・全オブジェクトが検証済みの場合に限る。

---

## 8. Claude Code連携方式

### 8.1 アダプタ抽象

`AgentAdapter`インターフェースをMain側に定義し、エージェント固有実装をその背後に隠蔽する（requirements 13.1: プロバイダー差し替え可能な構成）。

想定インターフェース概形:

- `start(session)` — セッションを開始し`AgentHandle`を返す
- `sendMessage(handle, message)`
- `cancel(handle)`
- `onOutput(handle, callback)` — 逐次出力の購読
- `capabilities()` — 対応する権限モード・機能の宣言

### 8.2 MVP実装

MVPでは`ClaudeCodeCliAdapter`のみを実装する（requirements 13.1: 少なくとも1種類のAIエージェントを動作対象とする）。

- Claude Code CLIを子プロセスとして起動し、非対話（スクリプト向け）実行モードでプロンプトとコンテキストファイル一覧を渡す。
- 構造化された出力（JSON/ストリーム形式）を解析し、Rendererへ逐次表示する。
- 子プロセスの`cwd`を選択中プロジェクトのrootPath（またはそのサブパス）に設定する。ただし`cwd`は開始位置にすぎず、プロジェクト外アクセスを防止するセキュリティ境界として扱わない。

### 8.3 権限モードのマッピング

requirements 13.4の4段階を、Claude Code CLI自体の権限・許可ツール設定に対応付ける。

| requirements 13.4の権限モード | 扱い |
|---|---|
| Read Only | Mainが検証・読み出したコンテキストだけを標準入力等で渡す。ファイルツールとコマンドツールを無効化できないアダプタではこのモードを提供しない |
| Ask Before Edit（既定） | CLIに実ファイルを直接編集させず、構造化パッチを返させる。Mainがパス・競合・保護設定を再検証し、承認後に原子的に反映する |
| Workspace Edit | 上級者向け・既定無効。OSサンドボックスがない場合は完全隔離を保証せず、実行前警告と事後差分を必須とする |
| Command Execution | 上級者向け・既定無効。コマンドごとの明示承認と監査ログを必須とし、OSサンドボックスがない場合は完全隔離を保証しない |

MVPのセキュリティ保証対象は`Read Only`と`Ask Before Edit`とする。アダプタがファイルアクセス・コマンド実行を確実に無効化できず、構造化パッチのみを返す構成を確認できない場合、そのアダプタでは保証対象モードを有効化しない。`Workspace Edit`と`Command Execution`のOS別隔離方式は12章の未決定事項とする。

### 8.4 コンテキスト受け渡し

requirements 13.3の既定候補ファイル一覧（`AGENTS.md`, `PROGRESS.md`, `ROADMAP.md`, `DECISIONS.md`, 選択中TASK, 開いているファイル, ユーザーが明示追加したファイル）をMainが構築し、実行前にRendererで確認・編集させてからCLI起動引数または標準入力として渡す（requirements 13.3: AI実行前にコンテキスト一覧を確認できる）。

### 8.5 エラー処理

CLI未インストール・未認証・実行失敗・プロジェクト外アクセス要求・タイムアウトは、5.5節のエラーコードにマッピングし、requirements 13.8のエラー表示につなげる。

### 8.6 将来拡張

他エージェント（requirements 13.1のOpenAI APIエージェント、その他CLI型エージェント、ローカルLLM、ユーザー定義コマンド）は同じ`AgentAdapter`を実装するだけで追加できる設計とする。MVPでは`ClaudeCodeCliAdapter`以外は実装しない。

---

## 9. セキュリティ設計

### 9.1 プロセス分離の強制

- `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`をBrowserWindow既定値とする。
- Node/Electron APIはPreloadの限定APIのみを通じて公開する。
- CSP設定によりRendererでの外部リソース読み込みを制限する（悪意あるMarkdown・HTML表示対策、requirements 30.4）。

### 9.2 保護パス

保護パス（`data/raw/**`, `secrets/**`, `.env`, `*.key`, `*.pem`等）はMain側で一元判定し、AI読み込み・AI書き込み・履歴保存・エクスポートのそれぞれに適用する（requirements 18.2、6.3節と対応）。

### 9.3 認証情報

- APIキーを研究リポジトリへ保存しない。
- OSのキーチェーン相当（安全な資格情報ストア）に保存する。具体的な実装ライブラリは12章の未決定事項とする。
- `.researchflow/local.json`には秘密値を保存せず、資格情報ストアの項目を指すランダムで不透明な`credentialRef`のみ保存する。
- 資格情報は`service = Resqra`、`account = <credentialRef>`のようにアプリ名前空間で分離する。Rendererへ秘密値を返さず、Mainが子プロセスの実行時にだけ注入する。
- 安全な資格情報ストアが利用できない場合、秘密値はメモリ上の当該セッションだけで保持する。平文ファイルへのフォールバックは行わない。
- プロジェクト削除時は資格情報を自動削除せず、参照状況を確認したうえで別操作として削除する。
- ログへAPIキーを出力しない。
- `.env`を読み込む場合は値をUIでマスクする。
- 設定エクスポート時に秘密情報を除外する（requirements 18.3）。

### 9.4 コマンド実行

- AIまたはターミナルからの実行コマンドをログに記録する。
- 危険コマンドパターンを検知し警告する。
- `cwd`、パス文字列検査、危険コマンド検知だけでは、子プロセスのプロジェクト外アクセスを防止できないものとして扱う。
- `Read Only`と`Ask Before Edit`ではAIのコマンドツールを無効化する。
- `Workspace Edit`と`Command Execution`は上級者向けとして既定無効にし、OSレベルの隔離がない場合はプロジェクト外アクセスを完全には防止できない旨の明示承認をセッションごとに求める。
- 組み込みターミナルはユーザー操作の通常シェルであり、プロジェクト境界による隔離を保証しない。
- 管理者権限が必要なコマンドは自動実行しない。
- 実行停止機能を提供する（requirements 18.4）。

### 9.5 ログ

- アプリログに研究本文を必要以上に保存しない。
- AI送信内容の保存有無を設定できる。
- デバッグログに秘密情報を含めない。
- ログ削除機能を提供する（requirements 18.5）。

### 9.6 パストラバーサル・シンボリックリンク

6章の検証ロジック（パス正規化・realpath解決）により、不正な相対パスやシンボリックリンク経由の外部アクセスを一元的に拒否する（requirements 15.10）。

---

## 10. テスト方針

requirements 30章のテスト区分に、具体的なツールを対応させる。

### 10.1 単体テスト

Vitestを使用する。対象はMain側の純粋ロジック（requirements 30.1準拠）:

- Markdownメタデータ（Front Matter）解析
- TASK ID / 状態解析
- プロジェクト設定読み込み
- 保護パス・除外パス判定
- ファイル変更状態判定
- ファイル内容ハッシュ計算
- 差分生成
- チェックポイントメタデータ生成
- 復元対象パス検証
- AI権限判定
- プロジェクト切り替え
- パス正規化

### 10.2 統合テスト

Vitest（node環境）でMainモジュールを直接呼び出し、テンポラリディレクトリ上の実ファイルシステムに対して実行する。requirements 30.2に挙げられたフロー（プロジェクト登録〜ファイル編集、プロジェクト切替とAIルート切替、AI提案差分の承認・却下、TASK開始・終了、チェックポイント作成、ファイル単位・プロジェクト全体の復元、履歴容量整理、履歴バックアップ・復旧、外部ファイル変更検知、設定インポート・エクスポート）をカバーする。

### 10.3 E2Eテスト

Playwright for Electronを使用する。requirements 30.3の一連の操作（初回起動、サンプルプロジェクト開始、TASK作成、Markdown更新、AIモックによる編集提案、差分承認、セッション終了、チェックポイント作成、過去ファイル閲覧、ファイル単位・プロジェクト全体の復元、復元後の再チェックポイント作成）を対象とする。

AI関連のE2Eは、requirements 24.3で要求される「開発用モックAIアダプタ」（`AgentAdapter`のモック実装）を用いて、外部CLI無しで実行可能にする。

### 10.4 セキュリティテスト

requirements 30.4の項目（プロジェクト外パスアクセス、シンボリックリンク経由の外部アクセス、コマンドインジェクション、APIキーのログ混入、保護パスへの書き込み、悪意あるMarkdown・HTML表示、不正な履歴オブジェクト参照・パストラバーサル、改ざんされた履歴オブジェクト、履歴ストアへのAIアクセス、復元中の異常終了、大容量ファイルによる負荷）を、単体・統合テストのケースとして組み込む。

### 10.5 CI

GitHub Actions等で、lint / typecheck / unit / integration / build を必須ゲートとし、E2Eは対応環境要件（requirements 23.1）に沿って最低2OSで実行する（requirements 24.5）。

---

## 11. MVPでは実装しない内容

requirements.md 4.2章 / 15.11章 / 32章の対象外・未決定事項を、そのまま踏襲する。本書で新たな除外を追加することはしない。

- リアルタイム共同編集
- 独自クラウドストレージ
- 論文検索データベースの完全統合
- 学習モデルのGPUジョブ管理
- GitHub IssuesやPull Requestの完全な管理
- 研究倫理審査の申請ワークフロー
- モバイルアプリ
- AIによる無承認のチェックポイント作成・自動復元
- 機密データを外部AIへ安全に送信できることの保証
- ブランチ
- マージ
- リベースに相当する履歴改変
- 複数ユーザーによる共同履歴編集
- 複数端末間の自動同期
- リアルタイム競合解決
- Git互換オブジェクト・プロトコル
- GitHub等への直接push・pull
- プラグイン機構（requirements 32章で未決定。本書ではMVPに含めない判断とし、設計も行わない）

---

## 12. 技術的な未決定事項

requirements.md 32章の未決定事項のうち、本書で確定させなかった項目をそのまま持ち越す。

- Claude Code CLIの非対話モードの正確な入出力仕様（JSON構造、ストリーミング形式、権限フラグ名）— CLIの実バージョンでの検証が必要
- Claude Code CLIでファイルツール・コマンドツールを確実に無効化し、構造化パッチのみを取得できる正確な起動オプション
- `Workspace Edit`と`Command Execution`に対するmacOS・Windows・Linux別のOSサンドボックス方式
- 組み込みターミナルの実装方式（`node-pty`採用の可否、Windows ConPTY対応を含む具体構成）
- 履歴メタデータDBの詳細スキーマとマイグレーション方式（manifestを正本、SQLiteを再構築可能な索引とする方針は確定）
- コンテンツハッシュ・圧縮・重複排除の詳細方式（SHA-256 + zlibの方針のみ確定）
- 自動復旧履歴の既定間隔・保持期間・最大件数・最大容量の具体値
- 大容量・バイナリファイルの履歴保存方針（サイズ閾値、`metadata_only`切替の既定ルール）
- 復元時の原子的rename、fsync、ファイルロックのOS別実装詳細（journal状態機械とロールバック方針は確定）
- PDFプレビュー方式
- OSキーチェーン実装の具体ライブラリ
- 自動アップデート方式
- リリース署名
- プラグイン機構をMVPへ含めるか（本書では含めない判断としたが、将来の検討時期は未定）
- Windows・macOS・Linuxの初期対応優先順位のうち、CI実行対象とする具体的な2OSの組み合わせ

---

## 次のアクション

- 本書の内容に基づき、`tasks.md`（TASK分割）を作成する
- 8章の未決定事項（Claude Code CLIの入出力仕様）は、実装着手前にCLIの実際の非対話モード仕様を検証してから確定させる
