# 大廳帳號

## Purpose

規定西洋棋如何以遊戲王大廳帳號登入。程式基準為分支 `yanchen184/chess-lobby-sso`（以 `yanchen184/fix-chess-online-match` 為基礎）。本檔描述目前行為。LOBBY-01～06 對應 `src/__tests__/lobbyLogin.test.js`，LOBBY-09～13 對應 `src/__tests__/lobbyInvite.test.js`，票證檢查對應 `functions/lobbyLogin.test.js`，實際瀏覽器驗證紀錄見 `docs/lobby-sso.md`。

## Requirements

### Requirement: 大廳登入入口

系統 SHALL 在登入頁提供大廳帳號入口，並保留原本的 email／密碼登入（`src/components/Login.js:24`）。

#### Scenario: 已登入大廳（LOBBY-01）

- **WHEN** 瀏覽器已有大廳 session，使用者按「以大廳帳號「<名稱>」進入」
- **THEN** 以 uid `lobby-<大廳帳號 id>` 登入並進到「我的對局」

#### Scenario: 未登入大廳（LOBBY-02）

- **WHEN** 瀏覽器沒有大廳 session
- **THEN** 登入頁顯示「用遊戲王大廳帳號登入」，按下後前往大廳登入頁

#### Scenario: 連不上大廳（LOBBY-03）

- **WHEN** 大廳 SDK 載入失敗
- **THEN** 大廳按鈕停用，email／密碼登入照常可用

### Requirement: 伺服器驗證票證

系統 SHALL 只在 Cloud Function `lobbyLogin` 驗過大廳票證後，才發 Firebase custom token（`functions/lobbyLogin.js`、`functions/lobbyAuth.js`）。

#### Scenario: 合法票證（LOBBY-07）

- **WHEN** 票證以大廳 JWKS 的 ES256 金鑰簽章，`iss` 等於 `LOBBY_ORIGIN`、`aud` 含 `chess`，且 `exp` 未早於現在超過 30 秒
- **THEN** 系統建立或取用 uid `lobby-<大廳帳號 id>` 的帳號，顯示名稱取自票證，並回傳 custom token

#### Scenario: 票證 email 未驗證

- **WHEN** 票證的 `email_verified` 不是布林值 `true`（缺欄位、`false`、字串 `'true'`、數字 `1`）
- **THEN** 新建的 `lobby-<id>` 帳號不帶 email（`functions/lobbyLogin.js`）；目前遊戲王大廳不驗證 email、票證不帶 `email_verified`，所以大廳帳號一律沒有 email

#### Scenario: 票證 email 已驗證

- **WHEN** 票證 `email_verified` 為 `true` 且 email 未被其他帳號使用
- **THEN** 新建的帳號帶該 email 並標記 `emailVerified: true`

#### Scenario: 錯票（LOBBY-04）

- **WHEN** 票證的 `aud` 不含 `chess`、簽章不符或已過期
- **THEN** 拒絕登入，畫面顯示「大廳帳號登入失敗：<原因>」（例如「票證不是給這款遊戲的」「票證簽章無效」「票證已過期」），不建立帳號

#### Scenario: 票證只能使用一次

- **WHEN** 同一個 `jti` 的票證第二次送到 `lobbyLogin`
- **THEN** 拒絕登入，原因「票證已使用過」（`functions/lobbyLogin.js`、`functions/ticketLedger.js` 的 `lobbyTickets/{jti}`）；驗章失敗的票證不記錄 `jti`

#### Scenario: 票證缺少或帶錯 jti

- **WHEN** 票證沒有 `jti`，或 `jti` 不符 `[A-Za-z0-9_-]{1,128}`
- **THEN** 拒絕登入，原因「票證缺少編號」或「票證編號格式不符」（`functions/lobbyAuth.js`）

#### Scenario: email 已被其他帳號使用（LOBBY-05）

- **WHEN** 票證已驗證的 email 已屬於西洋棋另一個帳號
- **THEN** 系統建立不含 email 的 `lobby-<id>` 帳號並登入，兩個帳號不合併

### Requirement: 大廳帳號參與對局

系統 SHALL 讓大廳帳號以 Firebase 身分適用與一般帳號相同的 Firestore 規則，且邀請比對只信任可信的 email。

#### Scenario: 可信 email（LOBBY-12）

- **WHEN** 判斷登入者的 email 能否用來比對 `invitedEmail`
- **THEN** 只有 `sign_in_provider` 為 `password` 或 `email_verified` 為 `true` 的 token 算可信（`firestore.rules` 的 `trustedEmail()`，前端 `trustedEmailOf`）；大廳 custom token 即使帶 email 也不算

#### Scenario: 冒用 email 的大廳帳號（LOBBY-09）

- **WHEN** 有人用別人的 email 註冊大廳並以大廳帳號進入西洋棋，而對局邀請的是那個 email
- **THEN** 「我的對局」看不到這個邀請，對局頁沒有「加入對局」，直接寫入 Firestore 被規則拒絕（`PERMISSION_DENIED`）；email 本人以密碼帳號仍可加入

#### Scenario: 以玩家代碼受邀（LOBBY-08、LOBBY-10）

- **WHEN** 建局者在「對手 email 或玩家代碼」填入大廳玩家在「我的對局」看到的玩家代碼 `lobby-<id>`
- **THEN** 對局存成 `invitedUid`，只有該 uid 能在「我的對局」看到邀請並加入、走棋，走棋紀錄的 `playerId` 為 `lobby-<id>`；其他人沒有加入按鈕

#### Scenario: 玩家代碼檢查（LOBBY-11）

- **WHEN** 建局者填自己的玩家代碼或不合法的代碼
- **THEN** 拒絕建局；規則也拒絕 `invitedUid` 等於建局者 uid 的對局；建局者等待時看到「等待 玩家代碼 <代碼> 加入」

#### Scenario: 邀請欄位判讀（LOBBY-13）

- **WHEN** 建局者送出邀請欄位
- **THEN** 內容含 `@` 視為 email（轉小寫），否則視為玩家代碼

### Requirement: 登出

系統 SHALL 在大廳帳號登出西洋棋時一併登出大廳（`src/contexts/AuthContext.js:106`）。

#### Scenario: 登出（LOBBY-06）

- **WHEN** uid 以 `lobby-` 開頭的使用者登出
- **THEN** 回到登入頁，大廳 session 一併清除；大廳登出失敗只記錄錯誤，不阻擋西洋棋登出；密碼帳號登出不呼叫大廳
