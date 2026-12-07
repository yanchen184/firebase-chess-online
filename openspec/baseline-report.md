# 西洋棋現況基線

> 2026-12-08 起，對局與登入改由 Cloudflare Worker `chess`（分支 `cf-server`）處理，Firebase Auth、Firestore、Cloud Functions 與 emulator 流程已移除。本報告保留當時的紀錄，現況以 `openspec/specs/` 與 README 為準。

基線調查的程式基準為 `9b38bd3`，驗證日期 2026-12-05。2026-12-06 在分支 `yanchen184/fix-chess-online-match` 修復入口、建局、加入與鎖檔，同日再修規則、受邀者身分、手機聊天、個人資料與 1A2B 對局頁，第三次修舊存檔相容、升變把關、1A2B 答案後端化與對局頁，結果見「修復結果」；其餘段落仍是基線當時的紀錄。

**查過的位置都沒有可用的線上版；目前程式啟動後是空白頁。排除入口問題後，兩人對局可以玩到將死。**

**三個 repo 中，建議以本專案 `firebase-chess-online` 為主版本，理由見「版本比較」。**

## 修復結果

分支 `yanchen184/fix-chess-online-match`（PR #1），未合併、未部署。

| 項目 | 結果 |
|---|---|
| 入口 | ✅ 依 `src/index.js` 啟動會轉到 `#/login`，子路徑首頁正常（APP-01、APP-02） |
| 建局與加入 | ✅ 儀表板建局、受邀者加入、未受邀者看不到加入按鈕、登入後回原頁（APP-03 至 APP-06） |
| 服務層 | ✅ 走棋與加入改用 transaction，在服務層驗證輪次、合法性與受邀者（MATCH-13 至 MATCH-15） |
| 對局畫面 | ✅ 觀戰崩潰、着法記錄、寫入失敗、提和未清除、投降訊息、50 步晚判已修（MATCH-09 至 MATCH-12、MATCH-16、MATCH-17） |
| `npm ci` | ✅ 加入 `typescript@^4.9.5` 後，空資料夾只放 `package.json` 與鎖檔可直接安裝 |
| 本機 emulator | ✅ `REACT_APP_FIREBASE_EMULATOR=true` 改連 `demo-chess-online` emulator（Auth、Firestore、Functions）；`firestore.rules` 與 `functions/` 只在 emulator 載入 |
| 規則 | ✅ 吃過路兵不可露王、過路兵解將、同色格單象、FIDE 局面重複（RULE-09 至 RULE-12，原 RULE-G1 至 G4） |
| 受邀者與聊天 | ✅ 受邀者加入前標示「(你，受邀尚未加入)」、不列入觀眾；900px 以下聊天鈕留在標題列，聊天區排在棋盤下方（MATCH-20、MATCH-21） |
| 文件大小 | ✅ `boardPositions` 改存局面鍵，每步約 75 bytes（MATCH-18，原 MATCH-G9）；三次重複可在線上對局觸發（MATCH-19） |
| 個人資料 | ✅ 更新後顯示成功或失敗訊息（APP-07，原 APP-G5） |
| 1A2B 對局頁 | ✅ 不再崩潰，可提交猜測，聊天室顯示猜測結果（GUESS-05，原 GUESS-G1）；輸入框只在自己回合可用，等待、終局文字依觀看者顯示，375px 手機無水平捲動，玩家不列為觀眾（GUESS-08 到 GUESS-12） |
| 1A2B 答案 | ✅ Cloud Function `guess1A2B` 產生並保存答案於 `gameSecrets`，客戶端讀寫一律被 rules 拒絕，終局才寫回對局文件；舊對局的明文答案在第一次猜測時搬移（GUESS-06、GUESS-07，原 GUESS-G2）；emulator REST 檢查（`e2e/rules_check.mjs`）28 項通過 |
| 西洋棋與聊天寫入 | ✅ rules 只准建局者以等待狀態建局、該局玩家在進行中更新棋局欄位，禁止改玩家身分、終局後改勝負、冒用他人 uid 發訊息與非玩家寫系統訊息（RULES-01、RULES-02）；修改前的規則對其中 5 項回 200 |
| 舊存檔與升變 | ✅ 舊版 `{ board, enPassantTarget }` 的 `boardPositions` 可繼續走棋並延續三次重複計數（RULE-13、MATCH-22）；服務層拒絕升為王、兵或其他字串（MATCH-23 到 MATCH-25） |
| 兩人 E2E | ✅ 桌機 1280×900 與 iPhone 13 兩個瀏覽器在 emulator 從註冊下到將死，再以 375px 手機玩一局 1A2B，15 項檢查通過，含受邀者身分、重新整理後重連、不合法棋步不寫入、手機聊天不遮棋盤、手機無水平捲動 |
| 資料庫 | ✅ emulator REST 查詢對局文件：`status` completed、`winReason` Checkmate、`boardPositions` 為局面鍵字串 |

未部署：`firestore.rules` 與 `functions/` 只在 emulator 驗證；部署 Cloud Functions 需要 Firebase Blaze（付費）方案，部署前正式站的 1A2B 無法猜測。其他已知限制列在各份 spec 的 Evidence and limits。

## 來源與部署

| 項目 | 結果 |
|---|---|
| 歸屬 | `yanchen184/firebase-chess-online`，尊上帳號下的 repo，非 fork；commit 作者為 yanchen184、yanchen |
| 線上前端 | `https://yanchen184.github.io/firebase-chess-online/` 回 404，GitHub Pages API 也是 404 |
| 最後部署紀錄 | 2025-11-16，狀態 success，`gh-pages` 的 `39a6b35` 發佈自 `9b38bd3` |
| 部署內容 | JS、CSS、`index.html` 與本機建置相同（忽略行尾），其餘檔案未比對；兩者在瀏覽器都是空白頁 |
| 後端 | Firebase 專案 `choicelight-99618`；`web.app` 與 `firebaseapp.com` 網址都是 404 |

`html.yanchen.app/chess/`、`html.yanchen.app/firebase-chess-online/` 是 404，`chess.yanchen.app` 連不上。是否另有未列出的部署位置，無法確認。

## 版本比較

| 項目 | `firebase-chess-online`（本專案） | `react-chess-game` | `chess-game` |
|---|---|---|---|
| 版本 | 1.0.8，`9b38bd3`，2025-11-16 部署 | 1.1.0，`9a4d618`，2025-04-15 | 沒有 commit，已封存 |
| 功能 | 線上雙人、聊天、觀戰，另含 1A2B | 單機雙人、三種難度的電腦對手 | 沒有程式碼 |
| 原版建置 | ✅ 成功，但畫面空白 | ❌ 失敗 | 不適用 |
| 排除啟動或建置問題後 | 兩人可玩到將死 | 可玩到愚人將死，但被將軍後無法解將 | 不適用 |
| 目前線上來源 | 無，網址 404 | 無，網址 404 | 無，網址 404，沒有部署紀錄 |
| 最後成功的部署紀錄 | 2025-11-16，`gh-pages` `39a6b35` | 2025-04-11，`gh-pages` `53a0cc1`；內容是原始碼，首頁是空檔 | 無 |

`chess-game` 的 GitHub 描述寫雙人與 AI，但 repo 是空的。`react-chess-game` 的 `main` 共 56 個 commit，每一個的 `tsconfig.json` 都不是合法 JSON。

**推薦 `firebase-chess-online`**：

- 只有它的原版能建置，而且排除入口問題後能玩到將死。
- 它有線上對戰，也有 56 條自動測試；另一個版本沒有測試檔。
- 它最近一次更新較新。

它仍要先修啟動與建局入口。`react-chess-game` 保留，日後可參考電腦對手；`chess-game` 維持封存。

已比對 230 個 repo（擁有、協作、組織）預設分支的檔名，沒有找到其他西洋棋程式。本機另外兩份 `firebase-chess-online` 都停在 `9b38bd3`，不是獨立版本。

本專案內也有兩套西洋棋程式；對局頁使用 `GameService`，舊的 `GameContext` 與 `chessUtils` 特殊走法未完成。

文件與現況不符：

- README 的「立即體驗」網址是 404。
- README 把「歷史記錄與回放」同時列為完成與待實現；實際棋步紀錄是空的。
- README 寫使用 Firebase Hosting，但 repo 沒有 `firebase.json`。
- `package.json` 是 1.0.8，鎖檔內是 1.0.7。

## 驗證結果

| 檢查 | 結果 |
|---|---|
| OpenSpec 嚴格驗證 | ✅ 5 份通過（2026-12-06 修復後重跑） |
| 自動測試 | ✅ 基線 56 條通過，其中 21 條重現缺口；第一次修復後 58 條通過，其中 9 條重現缺口；第二次修復後 66 條通過，其中 1 條重現缺口（GUESS-G2）；第三次修復後 79 條通過，沒有重現缺口的測試；`functions` 另有 8 條通過 |
| `react-chess-game` 原版規則 | ✅ 4 項正確；❌ 5 項規則缺口、4 項建置缺口 |
| `react-chess-game` 修好建置後的畫面 | ✅ 4 項正確；❌ 6 項缺口 |
| `CI=true npm run build` | ✅ 建置成功；基線產物在瀏覽器是空白頁，修復後在 emulator 可正常操作 |
| `npm ci` | 基線 ❌ 鎖檔的 TypeScript 版本衝突；修復後 ✅ |
| `npm audit --omit=dev` | ❌ 基線 81 個弱點（5 嚴重、42 高、23 中、11 低），含建置工具 `react-scripts` 的依賴；2026-12-06 修復後重跑為 109 個（5 嚴重、41 高、57 中、6 低），與基線的差異未逐項比對 |

名稱含「缺口」的測試斷言目前的錯誤行為；通過代表錯誤仍在，修正後要改寫。

基線已重現的主要缺口（都已修），目前清單在各份 spec：

1. 網站無法啟動（APP-G1）；排除後，子路徑首頁也是 404（APP-G4）。
2. 兩個建局入口都無法讓對手加入（APP-G2、APP-G3）。
3. 服務層接受不合法棋步與未受邀者（MATCH-G6、MATCH-G7）。
4. 有人走棋後，觀戰者頁面崩潰（MATCH-G1）。
5. 過路兵可能被誤判成將死（RULE-G2）。
6. 1A2B 對局頁崩潰，答案以明文儲存（GUESS-G1、GUESS-G2）。

## 重跑

在 Git Bash 執行：

```bash
npm ci --no-audit --no-fund
CI=true npm test -- --watchAll=false
CI=true npm run build
npx -y @fission-ai/openspec@2.3.0 validate --specs --strict --no-interactive
```

兩人 E2E 現行步驟見 README「本機端到端」。

重測 `react-chess-game`，需要 Python Playwright 與 Chrome。先把 `WORK` 設成 repo 外的空資料夾：

```bash
V="$PWD/openspec/verify/react-chess-game"
gh repo clone yanchen184/react-chess-game "$WORK/source"
node "$V/rules.js" "$WORK/source"
node "$V/repair.js" "$WORK/source" "$WORK/repaired"
(cd "$WORK/repaired" && npm install --no-audit --no-fund && PUBLIC_URL=. CI=false npm run build)
PYTHONUTF8=1 python "$V/play.py" "$WORK/repaired/build" "$WORK/shots"
```

## 安全操作

- 測試使用記憶體內的假 Firestore 與假登入，不連 Firebase。
- `npm start` 會連正式 Firebase；登入、建局與走棋都會寫入正式資料。E2E 改用 `REACT_APP_FIREBASE_EMULATOR=true` 連 emulator。
- `npm run deploy` 與推送到 `main` 都會發佈網站。
- `react-chess-game` 推送到 `main` 也會觸發發佈；重測只讀取 repo，修復只在副本進行。

基線未附資料庫截圖，原因：沒有連線或寫入正式資料庫。修復後的 E2E 資料庫截圖取自本機 emulator，不是正式資料庫。

## 跨遊戲教訓

| 原則 | 本專案證據 | 其他遊戲 |
|---|---|---|
| 部署成功不等於網站可用，要打開看 | 部署紀錄 success，網址 404，產物空白 | 永恆山谷、情書、記憶翻牌、詐賭巫師 |
| 從玩家的入口測到終局 | 對局頁能玩到將死，但沒有入口能開始 | 記憶翻牌（測到終局） |
| 同一規則只留一份，並測玩家實際用到的那份 | 兩套西洋棋程式並存 | 情書、永恆山谷 |
| 輪次、合法性與身分不能只靠畫面擋 | 直接呼叫服務可走不合法棋步 | 未比對 |
| 隱藏資訊要靠資料庫權限 | 1A2B 答案原本在雙方都讀取的文件，已改由 Cloud Function 持有 | 情書、記憶翻牌 |
| 測試前先確認連到哪個資料庫 | 本機啟動直接連正式專案 | 永恆山谷、海鹽與紙、情書 |
| 用已知正確的總數驗規則 | 走法總數 193 對 191，找出過路兵錯誤 | 未比對 |

## 未驗

- 正式 Firebase 的登入、權限規則、索引與既有資料。
- 兩台裝置連真實 Firestore 的同步、斷線與同時寫入；emulator 只驗過單機兩個瀏覽器與重新整理重連，沒有驗網路中斷。
- 其他 repo 的非預設分支與檔案內容；`yanchen184/skills-repo` 回 Not Found，沒有比對。
- Safari、Firefox 與實體手機；手機版面只用 Chrome 模擬 iPhone 13 尺寸。
- 各份 spec 列為「讀碼得出、未實測」的項目。

## 待決

是否合併修復分支並重新上線；合併到 `main` 會觸發發佈，`firestore.rules` 也需另外決定是否部署到正式專案。
