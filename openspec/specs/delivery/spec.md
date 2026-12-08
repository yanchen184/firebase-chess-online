# 啟動與入口

## Purpose

規定網站啟動、頁面入口、對局伺服器、本機開發與發佈。程式基準為分支 `cf-server`。本檔描述目前行為。

## Requirements

### Requirement: 啟動與登入保護

系統 SHALL 依 `src/index.js` 的組法正常啟動，並把未登入的使用者轉到登入頁。

#### Scenario: 未登入（APP-01）

- **WHEN** 依 `src/index.js` 的組法啟動，大廳未登入
- **THEN** 轉到 `#/login`

#### Scenario: 網址帶子路徑（APP-02）

- **WHEN** 大廳已登入，網址帶子路徑
- **THEN** 顯示儀表板「我的對局」，沒有找不到頁面

#### Scenario: 登入後回到原頁（APP-06）

- **WHEN** 未登入打開對局連結，在大廳登入
- **THEN** 回到同一局

#### Scenario: 舊註冊網址（APP-08）

- **WHEN** 打開 `#/register`
- **THEN** 轉到 `#/login`

### Requirement: 從畫面開始對戰

系統 SHALL 讓建局者從畫面建局，並讓受邀者從畫面加入。

#### Scenario: 儀表板建局（APP-03）

- **WHEN** 從儀表板輸入對手玩家代碼建局
- **THEN** 進入該局並顯示等待對手加入；儀表板列出這一局

#### Scenario: 受邀者加入（APP-04）

- **WHEN** 受邀者從邀請卡片進入，按「加入對局」
- **THEN** 對局開始，受邀者為黑方

#### Scenario: 未受邀者（APP-05）

- **WHEN** 未受邀的人打開等待中的對局
- **THEN** 顯示「等待受邀玩家加入」，沒有加入按鈕

### Requirement: 對局伺服器

系統 SHALL 由 Cloudflare Worker `chess`（`server/src/worker.js`）同時提供前端靜態檔、`/media/*` 影片與 `/api/*`；所有對局、聊天、session 與已用票證存在單一 SQLite Durable Object `ChessHub`（`server/src/worker.js:99`、`server/src/hub.js:76`）。

#### Scenario: 路由（SERVER-01）

- **WHEN** 請求路徑以 `/api/` 開頭
- **THEN** 由 Worker 處理；其他路徑交給 `build/` 的靜態檔（`server/wrangler.toml` 的 `run_worker_first`）

#### Scenario: 影片 Range（SERVER-04）

- **WHEN** 請求路徑以 `/media/` 開頭並帶單一區段 `Range`（`bytes=a-b`、`a-`、`-n`）
- **THEN** 回 206、`Content-Range` 與對應位元組；不帶 Range 回 200 整檔並帶 `Accept-Ranges: bytes`；超出檔案大小回 416；HEAD 只回標頭與正確的 `Content-Length`（`server/src/worker.js:81`、`server/src/media.js:20`）

#### Scenario: 來源檢查（SERVER-02）

- **WHEN** 請求帶 `Origin` 標頭且不在 `ALLOWED_ORIGINS`
- **THEN** 回 403「來源網站不在允許清單」；不帶 `Origin` 的請求照常處理（`server/src/worker.js:53`）

#### Scenario: 即時更新（SERVER-03）

- **WHEN** 已登入的連線透過 WebSocket `/api/ws` 觀看一局
- **THEN** 對局或聊天變動後收到新狀態；相關玩家收到對局列表變動；觀眾名單排除該局玩家（`server/src/worker.js:216`）

### Requirement: 發佈

系統 SHALL 在 GitHub Actions（`.github/workflows/deploy.yml`）跑前端測試、伺服器測試與建置；推送到 `main` 時以 `wrangler@4.171.1` 部署 Worker 到 `chess.yanchen.app`。

#### Scenario: Pull request（CI-01）

- **WHEN** 開或更新 pull request
- **THEN** 執行 `npm ci`、`npm test -- --watchAll=false`、`npm run test:server`、`npm run build`，不部署

#### Scenario: 推送到 main（CI-02）

- **WHEN** 推送到 `main`
- **THEN** 上述步驟通過後在 `server/` 執行 `wrangler deploy`；repo 沒有 `CLOUDFLARE_API_TOKEN` secret 時跳過部署

### Requirement: 兩人對局 E2E

`e2e/lobby_match.py` SHALL 以兩個大廳帳號在真的大廳與 Worker 上從登入下到將死。

#### Scenario: 本機（E2E-01）

- **WHEN** 本機以 `wrangler dev` 跑大廳（8799）與西洋棋 Worker（8788），執行 `python e2e/lobby_match.py <輸出目錄>`
- **THEN** 桌機 1440px 與手機 390px 兩個帳號經大廳註冊登入、重放票證／別款遊戲票證／竄改 sub 被拒、以玩家代碼建局、受邀者加入、沒輪到的一方走不動、f3 e5 g4 Qh4# 雙方同步將死、重新整理仍是終局、登出清掉大廳 session 與本機 token，十一項全部通過

#### Scenario: 正式站（E2E-02）

- **WHEN** 設 `CHESS_BASE_URL=https://chess.yanchen.app/`、`LOBBY_ORIGIN=https://game.yanchen.app`，以 `E2E_MING_EMAIL`、`E2E_HUA_EMAIL`（加上各自的 `E2E_*_PASSWORD`、`E2E_*_NAME`）指定兩個既有測試帳號或直接註冊兩個新測試帳號，執行 `python e2e/lobby_match.py <輸出目錄>`
- **THEN** 兩個帳號在 game.yanchen.app 登入後自動回到 chess.yanchen.app，導覽列顯示大廳暱稱，其餘檢查與 E2E-01 相同，十一項全部通過

### Requirement: 個人資料

系統 SHALL 在個人資料頁唯讀顯示大廳暱稱與玩家代碼，並連到遊戲王大廳。

#### Scenario: 個人資料（APP-07）

- **WHEN** 打開 `#/profile`
- **THEN** 顯示大廳暱稱與玩家代碼，沒有可編輯欄位

## Evidence and limits

測試檔：`src/__tests__/appStartup.test.js`、`server/test/api.test.js`、`e2e/lobby_match.py`。

| 編號 | 條件 | 狀態 |
|---|---|---|
| APP-01 | 未登入 | 通過 |
| APP-02 | 網址帶子路徑 | 通過 |
| APP-03 | 儀表板建局 | 通過 |
| APP-04 | 受邀者加入 | 通過 |
| APP-05 | 未受邀者 | 通過 |
| APP-06 | 登入後回到原頁 | 通過 |
| APP-07 | 個人資料 | 通過 |
| APP-08 | 舊註冊網址 | 通過 |
| SERVER-01 | 路由 | 通過 |
| SERVER-02 | 來源檢查 | 通過 |
| SERVER-03 | 即時更新 | 通過 |
| E2E-01 | 本機兩人對局 | 通過（2026-12-08） |
| E2E-02 | 正式站兩人對局 | 通過（2026-12-08，11/11） |

限制：

- 大廳登入後只導回 https 的遊戲網址；本機 http 測試時 `e2e/lobby_match.py` 自行開回西洋棋。
- 沒有畫面連到 `/profile`。
- 大廳註冊每個 IP 每小時 10 次；若遇註冊上限，正式站驗收可用 `E2E_MING_EMAIL`、`E2E_HUA_EMAIL` 重用既有測試帳號；兩帳號密碼不同時用 `E2E_MING_PASSWORD`、`E2E_HUA_PASSWORD`，暱稱用 `E2E_MING_NAME`、`E2E_HUA_NAME`。既有帳號登入的截圖在填入帳密之前拍。
- `e2e/lobby_match.py` 直接呼叫 API 時帶 `User-Agent: chess-e2e/1.0`；chess.yanchen.app 對 `Python-urllib` 預設 UA 回 Cloudflare 1010。
- 目前 repo 沒有 `CLOUDFLARE_API_TOKEN`，正式部署在合併後於 `server/` 手動執行 `npx -y wrangler@4.171.1 deploy`。
