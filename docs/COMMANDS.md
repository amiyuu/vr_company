# VR COMPANY 起動・操作コマンド一覧

ターミナルで、まずプロジェクトのフォルダに移動してから使う。

```bash
cd ~/Desktop/vr_company
```

---

## ゲームを起動する

| やりたいこと | コマンド | AI |
|---|---|---|
| **qwen2.5 で起動**（ローカル・無料・回数制限なし） | `npm run dev` | `.env` の設定 |
| **Gemini で起動**（無料枠・速くて高品質・1日の回数制限あり） | `npm run dev:gemini` | `.env.gemini` の設定 |

- 起動したら、ターミナルに出る `Local:` のURL（通常 http://localhost:5173 ）をブラウザで開く
- 止めるときは、起動したターミナルで `Ctrl + C`
- どちらのAIで動いているかは、起動時の `[server] API server: ... (LLM: モデル名 ...)` の行で分かる
- qwen2.5 と Gemini を切り替えるときは、いったん `Ctrl + C` で止めてから起動し直す

### qwen2.5 で起動するときの事前確認

Ollama アプリが起動していること。次のコマンドで `qwen2.5` が表示されればOK。

```bash
ollama list
```

- 起動後の最初の返答は、モデルの読み込みで約1分かかる。その後は1回あたり約10〜15秒

### Gemini で起動するときの注意

- `.env.gemini` にAPIキーが入っていること（作り方は `.env.gemini.example` を参照）
- **NPCに1回質問するごとに、無料枠を約2回使う**（返答＋💡ヒント用の判定。作り直しが起きるとさらに増える）
- 1日の上限に達すると、NPCが返答できなくなる（会話ウィンドウにエラーが出る）。ターミナルには `[llm] 回数制限のため ... 秒待ってやり直します` や `LLM API error 429` が出る
- 上限は日本時間の午後5時（太平洋時間の0時）にリセットされる
- 上限の回数は Google AI Studio（https://aistudio.google.com ）の使用量・レート制限の画面で確認できる
- 上限ですぐ止まってしまう場合は、`Ctrl + C` で止めて `npm run dev` で qwen2.5 に戻す

---

## 実験：振り返りあり／なしでグループを分ける

URL の最後に `?group=A` か `?group=B` を付けて学生に配る（ゲーム起動中のURL、例：`http://localhost:5173/`）。

| URL | 結末のあとの振り返り（もし〜していたら） |
|---|---|
| `http://localhost:5173/?group=A` | 見せる |
| `http://localhost:5173/?group=B` | 見せない |
| 何も付けない | 見せる（ふだんの利用・試しプレイ） |

- 一度開けば、そのブラウザでは次から `?group=` なしで開いても同じグループのまま。「やり直す」でも変わらない
- どちらのグループでも、反実仮想のデータは行動ログに記録される。ログの `settings.group`・`settings.feedback` でグループが分かる
- 確認用に `?debug&group=B` のように組み合わせてもよい

## その他のコマンド

| やりたいこと | コマンド |
|---|---|
| 初回だけ：必要なパッケージを入れる | `npm install` |
| 初回だけ：qwen2.5 用の設定ファイルを作る | `cp .env.example .env` |
| 初回だけ：Gemini 用の設定ファイルを作る（その後APIキーを貼る） | `cp .env.gemini.example .env.gemini` |
| 画面だけ起動 | `npm run dev:web` |
| APIサーバーだけ起動 | `npm run server` |
| 型チェック＋本番用ビルド | `npm run build` |
| NPCの引っかけ質問テスト（qwen2.5。ゲームを起動した状態で別のターミナルから） | `npm run eval` |
| 同じテストを1問1回・7秒間隔で（Gemini の回数を節約） | `npm run eval -- --runs 1 --delay 7` |

- テスト結果は `docs/eval/` にJSONで保存される
- `npm run eval` は、起動中のゲームのAPIサーバー（ポート8787）に質問を送る。Gemini で起動中なら Gemini のテストになる（結果のモデル名を正しく残すには `ENV_FILE=.env.gemini npm run eval -- --runs 1 --delay 7`）

---

## 困ったとき

| 症状 | 原因と対処 |
|---|---|
| `Port 5173 is in use, trying another one...` | 前に起動したゲームが残っている。表示された別のURL（5174など）を開けば使える。古い方を止めたいときは、そのターミナルで `Ctrl + C` |
| NPCが返答しない（qwen2.5） | Ollama が起動していない → Ollama アプリを起動して `ollama list` で確認 |
| NPCが返答しない（Gemini） | 1日の上限に達した可能性 → ターミナルに `429` が出ていないか確認。出ていれば `npm run dev` で qwen2.5 に戻す |
| ターミナルに `LLM API error 503 ... high demand` | Google側の一時的な混雑。設定の問題ではない。サーバーが自動で2回まで（2秒・5秒待って）やり直す。それでも続くときは少し時間をおくか、`npm run dev` で qwen2.5 に戻す |
| `npm run build`・`tsc`・開発サーバーが止まったように遅い | デスクトップが iCloud と同期していて、`node_modules` のファイルがクラウド側に移されている。Finder で `vr_company` フォルダを右クリック →「ダウンロード済みを保持」 |
| `This model ... is no longer available` | `.env.gemini` のモデル名が古い → `LLM_MODEL=gemini-3.5-flash-lite` にする |
