# 総監択一アプリ

## 起動（PC）
`start.bat` をダブルクリック → http://localhost:8000 が開きます。

## iPhoneで使う
`app` フォルダを GitHub Pages / Netlify などに置き、Safari で開いて「ホーム画面に追加」。
※ 履歴は端末ごとのブラウザに保存されます。端末間の移行は「書き出し / 読み込み」を使用してください。

## アプリを更新したとき
- `questions.json` だけの更新 → そのままアップロードでOK（ネット接続時に自動で最新化）
- `index.html` / `style.css` / `app.js` を更新 → `sw.js` の `CACHE_VERSION` を `v2`, `v3`… と上げてからアップロード
  （アプリを2回起動し直すと反映されます）

## 問題の追加（app/questions.json）
```json
{
  "id": "R6-I-1-1",
  "source": "令和6年度 Ⅰ-1-1",
  "category": "経済性管理",
  "subcategory": "2.2 品質の管理",
  "question": "問題文",
  "choices": ["選択肢1", "選択肢2", "選択肢3", "選択肢4", "選択肢5"],
  "answer": 3,
  "explanation": "解説文"
}
```
- `answer` は **0始まり**（0=①, 4=⑤）
- `subcategory` は先頭の番号（例: `2.2`）で中項目と照合します
- `id` は一意にしてください（履歴のキーになります）

## 将来のFirebase対応
`app.js` の `Store.load / save` を Firestore に差し替えれば移行できます。
