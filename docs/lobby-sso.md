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
| `functions/lobbyLogin.js` | 驗票後建立或取用 `lobby-<id>` 帳號並簽 custom token（claim `lobby: true`）；只有票證帶 `email_verified: true` 時才寫入 email，否則建立不含 email 的帳號；email 已被其他帳號使用時，也建立不含 email 的帳號 |
| `firestore.rules` | `trustedEmail()`：只有 `sign_in_provider == 'password'` 或 `email_verified == true` 的 email 才拿來比對 `invitedEmail`；`invitedUid` 比對 uid |
| `src/services/GameService.js` | `trustedEmailOf`、`isInvitedPlayer`（與規則同邏輯）、`parseInvite`（含 `@` 視為 email，否則視為玩家代碼） |
| `src/components/Dashboard.js` | 「我的對局」顯示「我的玩家代碼」，讓沒有 email 的大廳帳號也能被邀請 |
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
| Functions 單元測試（驗章、aud、過期、竄改、帳號建立、email 衝突、未驗證 email 不寫入、冒用 email） | `cd functions; npm test` | 28/28 通過 |
| 前端 Jest（含 `lobbyLogin.test.js` LOBBY-01～06、`lobbyInvite.test.js` LOBBY-09～13） | `$env:CI='true'; npx react-scripts test --watchAll=false` | 90/90 通過 |
| 實際瀏覽器 round-trip | 見下兩節 | 通過，`pageErrors: []` |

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

> 本節截圖在「不信任未驗證 email」修正之前拍攝：當時大廳帳號帶著大廳 email，靠 email 邀請加入。修正後大廳帳號改用玩家代碼受邀，見「大廳 email 不再用於邀請比對」一節。

密碼玩家小白建局並邀請大廳帳號的 email。大廳玩家用 `lobby-<id>` 身分加入，當時 `firestore.rules` 以 `request.auth.token.email` 比對 `invitedEmail`。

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

## 大廳 email 不再用於邀請比對（2026-12-07）

大廳註冊不驗證 email，票證也不帶 `email_verified`。修正前 `lobbyLogin` 把大廳 email 直接寫進 Firebase 帳號，規則再拿 token 的 email 比對 `invitedEmail`，於是：

- 任何人用別人的 email 註冊大廳，就能接下寄給那個 email 的邀請。
- 被冒用的人之後想用同一個 email 註冊西洋棋密碼帳號，會被拒絕（「This email is already registered」）。

修正（只改西洋棋，不改 game-lobby）：

| 層 | 做法 |
|---|---|
| `lobbyLogin` | 票證 `email_verified === true` 才寫入 email；`false`、`'true'`、`1`、缺欄位都不寫 |
| `firestore.rules` | email 邀請只認 `sign_in_provider == 'password'` 或 `email_verified == true` 的 token；大廳 custom token 即使帶 email 也不算，修正前留下的帳號同樣被擋 |
| 新的邀請方式 | 建局欄位填玩家代碼（`lobby-<id>`）時存成 `invitedUid`，規則比對 uid；「我的對局」顯示自己的玩家代碼 |
| 前端 | `isInvitedPlayer` 與規則同邏輯，沒被邀請的人看不到「加入對局」，也查不到別人的邀請 |

原本的密碼帳號流程不變：用 email 邀請、在「我的對局」看到邀請、加入、下棋。

### 修正前重現

| 步驟 | 畫面 |
|---|---|
| b01 密碼玩家小白邀請小青的 email | ![](screenshots/lobby-email-trust/b01-alice-invites-victim-email.png) |
| b02 冒名者用小青的 email 註冊大廳 | ![](screenshots/lobby-email-trust/b02-mallory-registers-lobby-with-victim-email.png) |
| b03 冒名者以大廳帳號進西洋棋，看到「加入對局」 | ![](screenshots/lobby-email-trust/b03-mallory-sees-join.png) |
| b04 冒名者加入，小白的對局被接走 | ![](screenshots/lobby-email-trust/b04-alice-game-taken-by-mallory.png) |
| b05 小青本人註冊西洋棋被拒「This email is already registered」 | ![](screenshots/lobby-email-trust/b05-victim-cannot-register.png) |

### 修正後實測

同一套本機環境（大廳 8797、emulators、前端 3456）。

| 步驟 | 畫面 |
|---|---|
| a01 小白邀請小青的 email | ![](screenshots/lobby-email-trust/a01-alice-invites-victim-email.png) |
| a02 冒名者二號用小青的 email 註冊大廳 | ![](screenshots/lobby-email-trust/a02-mallory-registers-lobby-with-victim-email.png) |
| a03 冒名者的「我的對局」沒有收到邀請 | ![](screenshots/lobby-email-trust/a03-mallory-dashboard-no-invite.png) |
| a04 冒名者打開對局連結：只顯示「等待受邀玩家加入」，沒有加入按鈕。用他自己的 ID token 直接 PATCH Firestore 加入 → `403 PERMISSION_DENIED` | ![](screenshots/lobby-email-trust/a04-mallory-no-join-button.png) |
| a05 修正前建立、Auth 仍帶小青舊 email 的冒名帳號：小白再邀請那個 email，畫面同樣沒有加入按鈕，直接 PATCH 也是 `403` | ![](screenshots/lobby-email-trust/a05-old-mallory-still-blocked.png) |
| a06 小青本人註冊密碼帳號成功，「我的對局」看到邀請 | ![](screenshots/lobby-email-trust/a06-victim-registered-sees-invite.png) |
| a07 小青加入，f3 e5 g4 Qh4# 將死 | ![](screenshots/lobby-email-trust/a07-victim-wins-checkmate.png) |
| a08 小白畫面同步 Checkmate | ![](screenshots/lobby-email-trust/a08-alice-sees-checkmate.png) |
| a09 大廳玩家小明的「我的對局」顯示玩家代碼 | ![](screenshots/lobby-email-trust/a09-ming-player-code.png) |
| a10 小白在「對手 email 或玩家代碼」填小明的代碼 | ![](screenshots/lobby-email-trust/a10-alice-invites-by-player-code.png) |
| a11 小白看到「等待 玩家代碼 lobby-… 加入」；冒名者二號打開同一局沒有加入按鈕 | ![](screenshots/lobby-email-trust/a11-alice-waiting-for-player-code.png) |
| a12 小明的「我的對局」收到邀請 | ![](screenshots/lobby-email-trust/a12-ming-dashboard-sees-invite.png) |
| a13 小明加入並將死 | ![](screenshots/lobby-email-trust/a13-ming-wins-checkmate.png) |
| a14 小白畫面同步 Checkmate | ![](screenshots/lobby-email-trust/a14-alice-sees-checkmate-uid-game.png) |

### 資料庫

| 步驟 | 畫面 |
|---|---|
| d01 大廳 users：兩個冒名者都用小青的 email 註冊成功（大廳不驗證 email） | ![](screenshots/lobby-email-trust/d01-db-lobby-users.png) |
| d02 Auth emulator：修正前的冒名帳號帶小青舊 email；修正後新建的大廳帳號 `email` 為 NULL，小青的密碼帳號建立成功 | ![](screenshots/lobby-email-trust/d02-db-auth-users.png) |
| d03 Firestore：修正前那局 `player2.uid` 是冒名者；修正後被冒用的兩局一局由小青下完、一局維持 `waiting` 且 `player2.uid` NULL；玩家代碼那局 `invitedUid` = 小明、`completed` | ![](screenshots/lobby-email-trust/d03-db-firestore-games.png) |

### 無法確認、未處理的事

| 項目 | 現況 | 需要誰決定或處理 |
|---|---|---|
| 修正前已建立、帶 email 的 `lobby-*` 帳號 | 規則已不信任它們的 email，邀請不會被接走；但 Firebase Auth 仍佔著那個 email，本人仍無法用同一個 email 註冊密碼帳號（d02 的舊冒名帳號就是這種） | 正式專案有多少這種帳號、要不要用 Admin SDK 清掉它們的 email，本次未查也未動正式資料 |
| 已用 email 邀請大廳帳號、還在 `waiting` 的舊對局 | 大廳帳號不再能靠 email 加入，這些局只能由建局者重開、改用玩家代碼邀請 | 正式資料裡有沒有這種對局未查 |
| 大廳帳號與密碼帳號合併 | 同一個人的兩種帳號仍是兩個 uid，對局紀錄不共用 | 是否合併、用什麼證明是同一人，需要尊上決定 |
| 大廳端 email 驗證 | game-lobby 沒有驗證 email，票證沒有 `email_verified`；本 PR 不改 game-lobby。大廳日後若驗證 email 並在票證帶 `email_verified: true`，`lobbyLogin` 會照常寫入 email，大廳帳號就能再用 email 受邀 | 是否在 game-lobby 加 email 驗證 |
| 密碼帳號的 email 也沒驗證 | 西洋棋註冊不寄驗證信；規則信任 `password` 帳號，是因為 Firebase 同一 email 只能有一個密碼帳號，先註冊者取得。這是修正前就有的行為 | 是否要求寄驗證信後才收邀請 |

## 正式部署缺口

本 PR 不部署。上正式前要處理：

| # | 缺口 | 影響 | 建議 |
|---|---|---|---|
| 1 | `lobbyLogin` 是 Cloud Function（與 PR #1 的 `guess1A2B` 同樣）。`deploy.yml` 只在 push main 時 build 前端並發到 GitHub Pages，不部署 Functions；正式專案是否為 Blaze 方案、是否已部署 Functions，本次未確認 | 正式站按大廳登入會失敗 | 確認方案後手動部署 `lobbyLogin`，或在 CI 加 Functions 部署 |
| 2 | Functions 的 `LOBBY_ORIGIN` 沒設時預設 `https://game.yanchen.app` | 大廳網址不同時，`iss` 驗證失敗 | 正式用預設值即可；換網址時在 `functions/.env.<project>` 設定 |
| 3 | 前端目前在 GitHub Pages（`*.github.io`）。大廳 `/api/session`、`/api/ticket` 只允許受信任 origin，`login.html` 也只回跳受信任網址 | 從 github.io 讀不到大廳 session，大廳區塊無法使用 | 前端搬到 `*.yanchen.app` 子網域，或由大廳把西洋棋網址加入白名單（需改 game-lobby，本 PR 未動） |
| 4 | 大廳 `games.json` 的 `chess` 網址 | 從大廳首頁點西洋棋會開到舊網址 | 前端網址定案後，在 game-lobby 更新 |
| 5 | 已在本 PR 修正：大廳 email 不再用於邀請比對 | 部署時 `firestore.rules` 與 `lobbyLogin` 要一起上；只上規則時大廳帳號仍會帶 email 但不被信任，只上 `lobbyLogin` 時舊帳號仍可靠 email 接邀請 | 同一次部署 rules 與 functions；舊帳號處理見上節「無法確認、未處理的事」 |
| 6 | 大廳帳號（未驗證 email 或 email 被佔用）一律沒有 email | 只能用玩家代碼受邀 | 是否合併帳號、大廳是否驗證 email，見上節 |
| 7 | 大廳 `plays` 只在大廳首頁點遊戲時寫入 | 直接開西洋棋網址的對局不會出現在大廳紀錄 | 若要紀錄，由大廳 SDK 或 `ticket` 端點寫入（需改 game-lobby） |
| 8 | 本機 wrangler dev 不加 `--local-upstream localhost:<port>` 時，請求 host 會被改成正式網域，CORS 擋下 localhost | 只影響本機測試 | 本機測試照上表的啟動指令 |
