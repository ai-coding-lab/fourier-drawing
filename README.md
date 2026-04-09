# Fourier Drawing

回転する円の連鎖でフーリエ変換を可視化し、図形が少しずつ再構成される様子を楽しめる Web アプリです。

## 概要

- 離散フーリエ変換（DFT）で図形の点列を周波数成分へ分解
- エピサイクルの半径・位相・回転速度として各係数を描画
- 円、四角形、星、ハート、無限大、文字 A/B/C をプリセット搭載
- 再生、一時停止、速度変更、成分数変更、描画モードに対応

## 起動方法

```bash
docker compose up --build
```

Codex 環境では `http://localhost:8887` で確認できます。

## 操作方法

- `PRESET` で図形を切り替え
- `COMPONENTS` で使う周波数成分数を変更
- `SPEED` で再生速度を変更
- `DRAW MODE` を有効にすると、ステージ上を指やマウスで描いて独自の図形をフーリエ分解

## 技術構成

- HTML / CSS / JavaScript
- Canvas 2D
- Docker + Nginx

詳細は `doc/architecture.md` を参照してください。
