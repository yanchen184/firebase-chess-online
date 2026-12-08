# 西洋棋對戰

兩人線上西洋棋與 1A2B 猜數字，用遊戲王大廳（game.yanchen.app）帳號登入，正式站 https://chess.yanchen.app。

```
瀏覽器 ──大廳票證──▶ Worker chess（/api/*）──▶ Durable Object ChessHub（SQLite）
       ◀──靜態頁── Worker assets（build/）        └─ WebSocket /api/ws 推送對局更新
```

## 功能

- 西洋棋完整規則：將軍、將死、逼和、子力不足、三次重複、50 步、升變、王車易位、吃過路兵
- 投降、提和、著法記錄、對局聊天、觀戰名單
- 1A2B：答案由伺服器產生並保管，終局前不送到瀏覽器
- 以玩家代碼（大廳帳號 id）邀請對手

## 影片

播放頁：https://html.yanchen.app/chess-videos/

| 影片 | 長度 | 內容 |
|---|---|---|
| [驗收片](https://chess.yanchen.app/media/acceptance.mp4) | 1:05 | 正式站實錄：大廳登入 → 進西洋棋 → 建局／加入 → 學者將死 → 雙方結算，左白右黑雙視角 |
| [宣傳片](https://chess.yanchen.app/media/promo.mp4) | 0:56 | 同一段實錄剪輯，加片頭、片尾與字幕 |

檔案在 `public/media/`，隨 `npm run deploy` 發佈。

## 東西放哪

| 路徑 | 內容 |
|------|------|
| `src/` | React 前端（`src/api.js` 呼叫 `/api/*`，`src/lobby.js` 處理大廳登入） |
| `server/src/worker.js` | Worker 進入點、路由、來源檢查 |
| `server/src/hub.js` | Durable Object `ChessHub`：session、對局、WebSocket |
| `server/src/lobbyTicket.js` | 驗大廳票證（ES256、JWKS、aud、jti 只能用一次） |
| `server/src/rules.js` | 伺服器端走棋與 1A2B 規則 |
| `server/wrangler.toml` | Worker 設定（網域、assets、Durable Object） |
| `e2e/lobby_match.py` | 兩個大廳帳號同局下到將死的瀏覽器測試 |
| `openspec/specs/` | 現況規格 |

## 設定對照

| 變數 | 位置 | 正式值 |
|------|------|--------|
| `LOBBY_ORIGIN` | `server/wrangler.toml` `[vars]` | `https://game.yanchen.app` |
| `ALLOWED_ORIGINS` | `server/wrangler.toml` `[vars]` | `https://chess.yanchen.app` |
| `REACT_APP_LOBBY_ORIGIN` | build 時的環境變數 | 未設定時為 `https://game.yanchen.app` |

## 安裝與測試

1. 安裝
```bash
npm ci
```

2. 前端測試（在 jsdom 裡跑同一份 `server/src`）
```bash
CI=true npm test -- --watchAll=false
```

3. 伺服器測試
```bash
npm run test:server
```

4. 建置
```bash
CI=true npm run build
```

## 本機端到端

需要本機跑一份大廳（game-lobby repo）在 `http://localhost:8799`。

1. 以本機大廳網址建置前端
```bash
REACT_APP_LOBBY_ORIGIN=http://localhost:8799 CI=true npm run build
```

2. 啟動 Worker
```bash
cd server
npx -y wrangler@4.171.1 dev --port 8788 --local-upstream localhost:8788 --var LOBBY_ORIGIN:http://localhost:8799 --var ALLOWED_ORIGINS:http://localhost:8788
```

3. 另開終端跑瀏覽器測試（Python + Playwright，截圖與 `results.json` 寫到輸出目錄）
```bash
python e2e/lobby_match.py e2e-output
```

對正式站跑：
```bash
CHESS_BASE_URL=https://chess.yanchen.app/ LOBBY_ORIGIN=https://game.yanchen.app python e2e/lobby_match.py e2e-output
```

## 部署

推上 `main` 由 `.github/workflows/deploy.yml` 測試、建置，並在 `server/` 執行 `wrangler deploy`。PR 只跑測試與建置。

## 授權

MIT
