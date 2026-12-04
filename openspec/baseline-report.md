# 西洋棋現況基線

程式基準 `9b38bd3`，驗證日期 2026-12-05。產品程式碼沒有修改。

**查過的位置都沒有可用的線上版；目前程式啟動後是空白頁。排除入口問題後，兩人對局可以玩到將死。**

## 來源與部署

| 項目 | 結果 |
|---|---|
| 歸屬 | `yanchen184/firebase-chess-online`，尊上帳號下的 repo，非 fork；commit 作者為 yanchen184、yanchen |
| 線上前端 | `https://yanchen184.github.io/firebase-chess-online/` 回 404，GitHub Pages API 也是 404 |
| 最後部署紀錄 | 2025-11-16，狀態 success，`gh-pages` 的 `39a6b35` 發佈自 `9b38bd3` |
| 部署內容 | JS、CSS、`index.html` 與本機建置相同（忽略行尾），其餘檔案未比對；兩者在瀏覽器都是空白頁 |
| 後端 | Firebase 專案 `choicelight-99618`；`web.app` 與 `firebaseapp.com` 網址都是 404 |

`html.yanchen.app/chess/`、`html.yanchen.app/firebase-chess-online/` 是 404，`chess.yanchen.app` 連不上。是否另有未列出的部署位置，無法確認。

## 規則與版本差異

| Repo | 內容 | 線上狀態 |
|---|---|---|
| `firebase-chess-online`（本專案） | 線上雙人、聊天、觀戰，另含 1A2B | 404 |
| `react-chess-game` | React + TypeScript，雙人與 AI | 404 |
| `chess-game` | HTML/JS，雙人與 AI | 404，沒有部署紀錄 |

另外兩個 repo 只核對來源與部署，沒有測規則。哪一個是尊上要保留的正式版，無法確認。

本專案內也有兩套西洋棋程式；對局頁使用 `GameService`，舊的 `GameContext` 與 `chessUtils` 特殊走法未完成。

文件與現況不符：

- README 的「立即體驗」網址是 404。
- README 把「歷史記錄與回放」同時列為完成與待實現；實際棋步紀錄是空的。
- README 寫使用 Firebase Hosting，但 repo 沒有 `firebase.json`。
- `package.json` 是 1.0.8，鎖檔內是 1.0.7。

## 驗證結果

| 檢查 | 結果 |
|---|---|
| OpenSpec 嚴格驗證 | ✅ 4 份通過 |
| 自動測試 | ✅ 56 條通過，其中 21 條重現缺口 |
| `CI=true npm run build` | ✅ 建置成功；❌ 產物在瀏覽器是空白頁 |
| `npm ci` | ❌ 鎖檔的 TypeScript 版本衝突；加 `--legacy-peer-deps` 可安裝 |
| `npm audit --omit=dev` | ❌ 81 個弱點（5 嚴重、42 高、23 中、11 低），含建置工具 `react-scripts` 的依賴 |

名稱含「缺口」的測試斷言目前的錯誤行為；通過代表錯誤仍在，修正後要改寫。

已重現的主要缺口，完整清單在各份 spec：

1. 網站無法啟動（APP-G1）；排除後，子路徑首頁也是 404（APP-G4）。
2. 兩個建局入口都無法讓對手加入（APP-G2、APP-G3）。
3. 服務層接受不合法棋步與未受邀者（MATCH-G6、MATCH-G7）。
4. 有人走棋後，觀戰者頁面崩潰（MATCH-G1）。
5. 過路兵可能被誤判成將死（RULE-G2）。
6. 1A2B 對局頁崩潰，答案以明文儲存（GUESS-G1、GUESS-G2）。

## 重跑

在 Git Bash 執行：

```bash
npm ci --legacy-peer-deps --no-audit --no-fund
CI=true npm test
CI=true npm run build
npx -y @fission-ai/openspec@2.3.0 validate --specs --strict --no-interactive
```

## 安全操作

- 測試使用記憶體內的假 Firestore 與假登入，不連 Firebase。
- `npm start` 會連正式 Firebase；登入、建局與走棋都會寫入正式資料。
- `npm run deploy` 與推送到 `main` 都會發佈網站。

本次未附資料庫截圖，原因：沒有連線或寫入正式資料庫。

## 跨遊戲教訓

| 原則 | 本專案證據 | 其他遊戲 |
|---|---|---|
| 部署成功不等於網站可用，要打開看 | 部署紀錄 success，網址 404，產物空白 | 永恆山谷、情書、記憶翻牌、詐賭巫師 |
| 從玩家的入口測到終局 | 對局頁能玩到將死，但沒有入口能開始 | 記憶翻牌（測到終局） |
| 同一規則只留一份，並測玩家實際用到的那份 | 兩套西洋棋程式並存 | 情書、永恆山谷 |
| 輪次、合法性與身分不能只靠畫面擋 | 直接呼叫服務可走不合法棋步 | 未比對 |
| 隱藏資訊要靠資料庫權限 | 1A2B 答案在雙方都讀取的文件 | 情書、記憶翻牌 |
| 測試前先確認連到哪個資料庫 | 本機啟動直接連正式專案 | 永恆山谷、海鹽與紙、情書 |
| 用已知正確的總數驗規則 | 走法總數 193 對 191，找出過路兵錯誤 | 未比對 |

## 未驗

- 正式 Firebase 的登入、權限規則、索引與既有資料。
- 兩台裝置連真實 Firestore 的同步、斷線與同時寫入。
- 手機版面與不同瀏覽器。
- 各份 spec 列為「讀碼得出、未實測」的項目。

## 待決

1. 三個西洋棋 repo 以哪一個為正式版。
2. 是否修復並重新上線；修好前合併到 `main` 仍會觸發發佈。
