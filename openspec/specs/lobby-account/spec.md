# 大廳帳號

## Purpose

規定西洋棋如何以遊戲王大廳帳號登入。程式基準為分支 `cf-server`。本檔描述目前行為。LOBBY-01～06 對應 `src/__tests__/lobbyLogin.test.js`，LOBBY-09～13 對應 `src/__tests__/lobbyInvite.test.js`，票證檢查對應 `server/test/api.test.js`，瀏覽器實測為 `e2e/lobby_match.py`。

## Requirements

### Requirement: 只用大廳登入

系統 SHALL 只提供遊戲王大廳帳號登入，沒有其他登入或註冊方式（`src/components/Login.js`、`src/contexts/AuthContext.js`）。

#### Scenario: 已登入大廳（LOBBY-01）

- **WHEN** 瀏覽器已有大廳 session，打開西洋棋
- **THEN** 自動向大廳要票證換對局伺服器 session，以大廳帳號 id 與暱稱登入（`src/api.js:86`）

#### Scenario: 未登入大廳（LOBBY-02）

- **WHEN** 瀏覽器沒有大廳 session
- **THEN** 登入頁只有「用遊戲王大廳帳號登入」，按下後前往大廳登入頁，登入後回到原網址

#### Scenario: 連不上大廳（LOBBY-03）

- **WHEN** 大廳 SDK 載入失敗
- **THEN** 顯示「無法連到遊戲王大廳：<原因>」，不轉頁也不登入

### Requirement: 伺服器驗證票證

系統 SHALL 只在 `POST /api/session` 驗過 `Authorization: Bearer <大廳票證>` 後才發 session（`server/src/worker.js:38`、`server/src/lobbyTicket.js:51`）。

#### Scenario: 合法票證（LOBBY-07）

- **WHEN** 票證以大廳 `/.well-known/jwks.json` 的 ES256 金鑰簽章，`iss` 等於 `LOBBY_ORIGIN`、`aud` 含 `chess`，且 `exp` 未早於現在超過 30 秒
- **THEN** 回傳 12 小時的 session token；玩家代碼（uid）為大廳帳號 id，暱稱取自票證並截到 20 字

#### Scenario: 錯票（LOBBY-04）

- **WHEN** 票證的 `aud` 不含 `chess`、簽章不符或已過期
- **THEN** 回 401，原因「票證不是給這款遊戲的」「票證簽章無效」或「票證已過期」；畫面顯示「大廳帳號登入失敗：<原因>」

#### Scenario: 票證只能使用一次（LOBBY-05）

- **WHEN** 同一個 `jti` 的票證第二次送到 `/api/session`
- **THEN** 回 401「票證已使用過」；已用的 `jti` 保存到票證過期為止（`server/src/hub.js:79`）；驗章失敗的票證不記錄

#### Scenario: 票證缺少或帶錯 jti

- **WHEN** 票證沒有 `jti`，或 `jti` 不符 `[A-Za-z0-9_-]{1,128}`
- **THEN** 回 401「票證缺少編號」或「票證編號格式不符」

### Requirement: 以玩家代碼邀請

系統 SHALL 只以玩家代碼（大廳帳號 id）邀請對手，身分與座位由伺服器依 session 決定（`server/src/rules.js:42`、`server/src/rules.js:100`）。

#### Scenario: 非受邀者（LOBBY-09）

- **WHEN** 不是受邀者的人打開等待中的對局或呼叫 `/api/games/:id/join`
- **THEN** 畫面沒有「加入對局」；伺服器回 403「你不是這局的受邀玩家」

#### Scenario: 玩家代碼檢查（LOBBY-11）

- **WHEN** 建局者填自己的玩家代碼或不合法的代碼
- **THEN** 回 400「不能邀請自己」或「請輸入有效的對手玩家代碼」
- **AND** 建局者等待時看到受邀者的大廳名稱；受邀者從未登入過時顯示「對手」，畫面不出現玩家代碼（`server/src/hub.js:98`、`server/src/hub.js:218`、`server/src/rules.js:92`）

#### Scenario: 受邀判定（LOBBY-12）

- **WHEN** 判斷登入者是不是受邀者
- **THEN** 只比對玩家代碼

#### Scenario: 邀請欄位判讀（LOBBY-13）

- **WHEN** 建局者送出邀請欄位
- **THEN** 只接受玩家代碼

### Requirement: 登出

系統 SHALL 登出時一併結束對局伺服器 session 與大廳 session（`src/contexts/AuthContext.js`）。

#### Scenario: 登出（LOBBY-06）

- **WHEN** 使用者按「登出」
- **THEN** 呼叫 `/api/logout`、清掉本機 token、登出大廳，回到登入頁
