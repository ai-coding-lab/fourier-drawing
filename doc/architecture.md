# fourier-drawing アーキテクチャ

## ディレクトリ構成

```text
fourier-drawing/
├── PROMPT.md
├── README.md
├── CONVERSATION.md
├── Dockerfile
├── docker-compose.yml
├── nginx.conf
├── .gitignore
├── .dev_start_time
├── doc/
│   └── architecture.md
└── src/
    ├── index.html
    ├── app.js
    ├── summary.html
    └── narration-script.json
```

## 使用ライブラリ一覧

| 種別 | 名称 | 用途 |
|------|------|------|
| Web サーバ | Nginx | 静的ファイル配信 |
| フロントエンド | Vanilla JavaScript | DFT 計算、Canvas 描画、UI 制御 |
| 描画 | Canvas 2D API | エピサイクル、軌跡、背景、スペクトル表示 |
| コンテナ | Docker / Docker Compose | 実行環境の固定化 |

## コンテナレベルのデータフロー

```mermaid
flowchart LR
    User[ユーザー] -->|HTTP 8887| Docker[Docker Compose]
    Docker --> Nginx[Nginx Container]
    Nginx --> Index[index.html]
    Nginx --> App[app.js]
    Nginx --> Summary[summary.html]
    Nginx --> Narration[narration-script.json]
```

## モジュールレベルのデータフロー

```mermaid
flowchart TD
    Preset[プリセット/描画入力] --> Sample[点列の生成・再サンプリング]
    Sample --> DFT[離散フーリエ変換]
    DFT --> Terms[周波数成分のソート]
    Terms --> Animation[時間進行に応じたエピサイクル計算]
    Animation --> Trail[軌跡バッファ更新]
    Animation --> Spectrum[周波数スペクトル描画]
    Trail --> Canvas[Canvas レンダリング]
    Spectrum --> Canvas
    UI[再生/速度/成分数/UI状態] --> Animation
    UI --> Canvas
```

## 実装メモ

- 図形は複素平面上の点列として扱い、`re + i * im` の形で DFT を計算する。
- 周波数成分は振幅順に並べ、視覚的にわかりやすいエピサイクル連鎖として描画する。
- ユーザー描画はステージ上のポインタイベントから取得し、再サンプリング後に既存の DFT パイプラインへ流す。
