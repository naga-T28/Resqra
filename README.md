# Resqra

Resqraは、研究プロジェクトのファイル、タスク、進捗、AIエージェント、変更履歴を一つの画面で扱う、ローカルファーストのデスクトップアプリケーションです。

> 現在はMVP開発中です。配布版はまだなく、以下の手順で開発版を起動できます。

## まず起動する

### 必要なもの

- macOS、Windows、またはLinux
- Node.js 24
- npm
- Git

### セットアップ

```bash
git clone https://github.com/naga-T28/Resqra.git
cd Resqra
npm ci
npm run dev
```

Electronウィンドウが開いたら、左側のプロジェクト一覧からローカルフォルダを登録できます。動作確認には[`resources/sample-project`](resources/sample-project)を登録してください。

AI CLIやAPIキーは、現在の基本機能を試すためには必要ありません。

## 現在利用できる機能

- Electronによる3ペインのデスクトップUI
- ローカル研究プロジェクトの登録、一覧表示、切り替え、登録解除
- Main／Preload／Rendererを分離したIPC基盤
- IPCリクエスト・レスポンスのZodバリデーション
- プロジェクトルート基準のパス検証
- 保護パス・除外パスのルール判定
- Electron `safeStorage`による暗号化とセッション内保持を抽象化した認証情報基盤
- 開発・テスト用サンプル研究プロジェクト

Markdown編集、AIエージェント連携、チェックポイント、履歴、復元などは今後実装します。詳しい範囲は[`docs/requirements.md`](docs/requirements.md)、技術設計は[`docs/design.md`](docs/design.md)を参照してください。

## 開発コマンド

| コマンド | 内容 |
|---|---|
| `npm run dev` | 開発版を起動 |
| `npm run build` | Electronアプリをビルド |
| `npm run lint` | ESLintを実行 |
| `npm run format` | Prettierでファイルを整形 |
| `npm run format:check` | フォーマット差分を検査 |
| `npm run typecheck` | Main／Preload／Rendererの型検査 |
| `npm run test:unit` | 単体テストと統合テストを実行 |
| `npm run test:e2e` | ビルド後にPlaywright E2Eテストを実行 |

変更を提出する前の基本確認:

```bash
npm run lint
npm run format:check
npm run typecheck
npm run test:unit
npm run build
```

## プロジェクト構成

```text
Resqra/
├── docs/                  # 要件・設計
├── resources/
│   └── sample-project/    # 動作確認用研究プロジェクト
├── src/
│   ├── main/              # ファイル、DB、IPC、セキュリティ
│   ├── preload/           # Rendererへ公開する限定API
│   ├── renderer/          # React UI
│   └── shared/            # IPC契約と共有型
└── tests/
    ├── unit/
    ├── integration/
    └── e2e/
```

## セキュリティ方針

- 研究ファイルは原則としてローカルに保存します。
- RendererではNode.js APIを直接利用できません。
- IPC入力はMain Processで実行時検証します。
- APIキーなどの秘密値を研究プロジェクトへ平文保存しない方針です。
- AIや履歴機能が未設定でも、基本機能を利用できる構成を目指しています。

セキュリティ上の問題を見つけた場合は、公開Issueへ秘密値や研究データを投稿しないでください。正式な報告窓口を記載する`SECURITY.md`はMVP公開までに追加予定です。

## ドキュメント

- [要件定義](docs/requirements.md)
- [設計](docs/design.md)

## ライセンス

現在の`package.json`ではISCライセンスを指定しています。正式な`LICENSE`ファイルはMVP公開までに追加予定です。
