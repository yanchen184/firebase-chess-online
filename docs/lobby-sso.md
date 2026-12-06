# 西洋棋接入遊戲王大廳帳號

用遊戲王大廳（game-lobby）的帳號登入西洋棋，不必另外註冊。原本的 email／密碼帳號照常可用。

```
大廳 session → SDK ticket('chess')（ES256 JWT，aud=chess）
  → Cloud Function lobbyLogin 以大廳 JWKS 驗章、驗 iss/aud/exp
  → Admin SDK 建立或取用 uid「lobby-<大廳 users.id>」→ custom token
  → 前端 signInWithCustomToken → 以 Firebase Auth 身分走原本的 Firestore 規則
```

## 程式位置

| 檔案 | 內容 |
|---|---|
| `functions/lobbyAuth.js` | 票證驗證：ES256 簽章、`iss` = `LOBBY_ORIGIN`、`aud` 含 `chess`、`exp`／`iat`（60 秒容許誤差）、`sub`；JWKS 快取 |
| `functions/lobbyLogin.js` | 驗票後建立或取用 `lobby-<id>` 帳號並簽 custom token（claim `lobby: true`）；email 已被其他帳號使用時，建立不含 email 的帳號 |
| `functions/index.js` | `exports.lobbyLogin`（Functions v2 `onCall`），把驗證失敗轉成 `unauthenticated` 並帶原因 |
| `src/lobby.js` | 動態載入 `${LOBBY_ORIGIN}/sdk/yc-game-auth.js`；`lobbySession`、`lobbyTicket`、`goToLobbyLogin`、`lobbyLogout` |
| `src/contexts/AuthContext.js` | `loginWithLobby`；大廳帳號登出時同時登出大廳 |
| `src/components/Login.js` | 登入頁的大廳區塊：未登入大廳時顯示「用遊戲王大廳帳號登入」；已登入時顯示「以大廳帳號「<名稱>」進入」；失敗顯示「大廳帳號登入失敗：<原因>」 |

| 設定 | 位置 | 預設 |
|---|---|---|
| 前端大廳網址 | `REACT_APP_LOBBY_ORIGIN` | `https://game.yanchen.app` |
| Functions 大廳網址（驗 `iss`、取 JWKS） | `functions/.env.<project>` 的 `LOBBY_ORIGIN` | `https://game.yanchen.app` |
| 票證 `aud` | `src/lobby.js` `LOBBY_GAME_ID`、`functions/index.js` | `chess` |

## 測試

| 範圍 | 指令 | 結果 |
|---|---|---|
| Functions 單元測試（驗章、aud、過期、竄改、帳號建立、email 衝突） | `cd functions; npm test` | 22/22 通過 |
| 前端 Jest（含 `src/__tests__/lobbyLogin.test.js` LOBBY-01～06） | `$env:CI='true'; npx react-scripts test --watchAll=false` | 85/85 通過 |
| 實際瀏覽器 round-trip | 見下節 | 通過，`pageErrors: []` |

## 隔離環境實測（2026-12-06）

全部在本機跑，沒有連到正式大廳、正式 Firebase 或正式資料。

| 服務 | 啟動方式 |
|---|---|
| 大廳 | 在 game-lobby repo：`npx wrangler dev --port 8797 --local-upstream localhost:8797 --persist-to <暫存目錄>` |
| Firebase emulators（auth 9099、firestore 8080、functions 5001） | `npx firebase emulators:start --project demo-chess-online --only auth,firestore,functions`；`functions/.env.local` 設 `LOBBY_ORIGIN=http://localhost:8797`（gitignore，不進版控） |
| 西洋棋前端 | `REACT_APP_FIREBASE_EMULATOR=true`、`REACT_APP_LOBBY_ORIGIN=http://localhost:8797`、`PORT=3456`，`npx react-scripts start` |

測試帳號：大廳玩家「大廳棋士阿明」（`chess-mxc1quy7@example.test`），以及用 email／密碼註冊的「密碼玩家小白」（`alice-mxc1quy7@example.test`）。對局 id `FlNxuuPCuDKev9sulsul`。

### 1. 登入

| 步驟 | 畫面 |
|---|---|
| 01 未登入大廳：西洋棋登入頁顯示「用遊戲王大廳帳號登入」，原本的 email／密碼表單保留 | ![](screenshots/lobby-sso/01-chess-login-not-signed-in.png) |
| 02 轉到大廳登入頁註冊 | ![](screenshots/lobby-sso/02-lobby-register.png) |
| 03 註冊完成（本機的西洋棋網址不在大廳回跳白名單，回到大廳首頁） | ![](screenshots/lobby-sso/03-lobby-after-register.png) |
| 04 回西洋棋：讀到大廳 session，顯示「以大廳帳號「大廳棋士阿明」進入」 | ![](screenshots/lobby-sso/04-chess-login-signed-in.png) |
| 05 按下後，`lobbyLogin` 在伺服器驗票、簽 custom token，進入「我的對局」 | ![](screenshots/lobby-sso/05-chess-dashboard-as-lobby-user.png) |

### 2. 多人對局（權限）

密碼玩家小白建局並邀請大廳帳號的 email。大廳玩家用 `lobby-<id>` 身分加入，`firestore.rules` 以 `request.auth.token.email` 比對 `invitedEmail`。

| 步驟 | 畫面 |
|---|---|
| 06 大廳玩家打開對局連結，看到「加入對局」 | ![](screenshots/lobby-sso/06-lobby-user-invited.png) |
| 07 f3 e5 g4 Qh4#，大廳玩家（黑）將死 | ![](screenshots/lobby-sso/07-checkmate-lobby-player.png) |
| 08 對手畫面同步顯示 Checkmate | ![](screenshots/lobby-sso/08-checkmate-password-player.png) |

### 3. 登出

| 步驟 | 畫面 |
|---|---|
| 09 大廳玩家登出：回到登入頁、顯示「用遊戲王大廳帳號登入」；`GET /api/session` 回 `{"user":null}`，大廳也一起登出 | ![](screenshots/lobby-sso/09-chess-after-logout.png) |

### 4. 錯票

| 步驟 | 畫面 |
|---|---|
| 10 把 `/api/ticket?aud=chess` 換成大廳真正簽給 `memory` 的票證 → 伺服器拒絕「票證不是給這款遊戲的」 | ![](screenshots/lobby-sso/10-wrong-audience-ticket.png) |
| 11 把票證的 `sub` 改成別的帳號、保留原簽章 → 伺服器拒絕「票證簽章無效」 | ![](screenshots/lobby-sso/11-tampered-ticket.png) |

### 5. 資料庫

| 步驟 | 畫面 |
|---|---|
| 12 大廳 AccountStore（SQLite，唯讀）：users 一列；sessions 剩一列（09 登出刪掉該瀏覽器的 session，剩下的是 10、11 另開的瀏覽器）；plays 0 列（本流程直接開西洋棋網址，沒經過大廳首頁） | ![](screenshots/lobby-sso/12-db-lobby-accountstore.png) |
| 13 Auth emulator：大廳玩家 uid `lobby-06c0dd95-…` = 大廳 users.id，沒有密碼登入方式；密碼玩家是 `password`；錯票與竄改票證沒有多建帳號 | ![](screenshots/lobby-sso/13-db-auth-emulator-users.png) |
| 14 Firestore 對局：white 密碼玩家小白、black 大廳棋士阿明、status completed、winner black、Checkmate；黑方兩步的 `playerId` 是 `lobby-<id>` | ![](screenshots/lobby-sso/14-db-firestore-game.png) |

## 正式部署缺口

本 PR 不部署。上正式前要處理：

| # | 缺口 | 影響 | 建議 |
|---|---|---|---|
| 1 | `lobbyLogin` 是 Cloud Function（與 PR #1 的 `guess1A2B` 同樣）。`deploy.yml` 只在 push main 時 build 前端並發到 GitHub Pages，不部署 Functions；正式專案是否為 Blaze 方案、是否已部署 Functions，本次未確認 | 正式站按大廳登入會失敗 | 確認方案後手動部署 `lobbyLogin`，或在 CI 加 Functions 部署 |
| 2 | Functions 的 `LOBBY_ORIGIN` 沒設時預設 `https://game.yanchen.app` | 大廳網址不同時，`iss` 驗證失敗 | 正式用預設值即可；換網址時在 `functions/.env.<project>` 設定 |
| 3 | 前端目前在 GitHub Pages（`*.github.io`）。大廳 `/api/session`、`/api/ticket` 只允許受信任 origin，`login.html` 也只回跳受信任網址 | 從 github.io 讀不到大廳 session，大廳區塊無法使用 | 前端搬到 `*.yanchen.app` 子網域，或由大廳把西洋棋網址加入白名單（需改 game-lobby，本 PR 未動） |
| 4 | 大廳 `games.json` 的 `chess` 網址 | 從大廳首頁點西洋棋會開到舊網址 | 前端網址定案後，在 game-lobby 更新 |
| 5 | 大廳 email 未經驗證，對局邀請卻以 token 的 email 比對 | 有人用別人的 email 註冊大廳，就能接下寄給那個 email 的邀請 | 大廳加 email 驗證並在票證帶 `email_verified`，`lobbyLogin` 只在已驗證時寫入 email |
| 6 | 大廳 email 已被西洋棋的密碼帳號使用時，大廳帳號建立成沒有 email 的帳號 | 這種大廳帳號收不到邀請 | 需要決定是否合併帳號；目前兩個帳號各自獨立 |
| 7 | 大廳 `plays` 只在大廳首頁點遊戲時寫入 | 直接開西洋棋網址的對局不會出現在大廳紀錄 | 若要紀錄，由大廳 SDK 或 `ticket` 端點寫入（需改 game-lobby） |
| 8 | 本機 wrangler dev 不加 `--local-upstream localhost:<port>` 時，請求 host 會被改成正式網域，CORS 擋下 localhost | 只影響本機測試 | 本機測試照上表的啟動指令 |
