# 1A2B 猜數字

## Purpose

規定同一網站內兩名大廳玩家輪流猜數字的 1A2B 對戰：答案由 Cloudflare Worker `chess` 產生並保管，猜測結果由伺服器計算。程式基準為分支 `cf-server`。本檔描述目前行為。

## Requirements

### Requirement: 猜數字規則

系統 SHALL 以四位不重複數字計算 A 與 B。

#### Scenario: 計算（GUESS-01）

- **WHEN** 送出猜測
- **THEN** 位置與數字都對算 A，只有數字對算 B

#### Scenario: 格式（GUESS-02）

- **WHEN** 檢查數字
- **THEN** 只接受四位不重複數字，系統題目也符合（首位不為 0）

### Requirement: 輪流與終局

對局伺服器 SHALL 由受邀者（player2）先猜，雙方輪流（`server/src/rules.js:217`）。

#### Scenario: 猜中（GUESS-03）

- **WHEN** 一方猜中
- **THEN** 該方獲勝

#### Scenario: 和局（GUESS-04）

- **WHEN** 雙方合計 10 次都沒猜中
- **THEN** 和局

### Requirement: 答案由伺服器持有

系統 SHALL 由對局伺服器產生並保存答案、計算 A／B 與寫入猜測；對局進行中所有 API 與 WebSocket 回應的 `secretNumber` 都是 `null`（`server/src/rules.js:78`）。

#### Scenario: 答案隔離（GUESS-06）

- **WHEN** 建立並進行 1A2B 對局
- **THEN** 回應的 `secretNumber` 為 `null`；答案在第一次猜測時以 `crypto.getRandomValues` 產生並存在 Durable Object；終局後回應才帶答案

### Requirement: 對局頁

系統 SHALL 顯示 1A2B 對局頁，讓輪到的玩家從畫面提交猜測。

#### Scenario: 從畫面猜測（GUESS-05）

- **WHEN** player2 打開對局頁並提交 1243（答案 1234）
- **THEN** 頁面不崩潰；伺服器記錄 2A2B 並換 player1；猜測歷史顯示 2A2B，聊天室顯示「<玩家> 猜了 1243：2A2B」

#### Scenario: 輸入條件（GUESS-08）

- **WHEN** 雙方玩家與旁觀者打開進行中的對局
- **THEN** 輪到的玩家輸入框可用並顯示「(你的回合)」；另一位玩家看到停用的輸入框與「等待 <對手> 猜測」；旁觀者沒有輸入框

#### Scenario: 等待加入（GUESS-09）

- **WHEN** 對局尚待受邀者加入
- **THEN** 建局者看到「等待 <受邀玩家代碼> 加入，可把本頁網址傳給對方」；第三人看到「等待受邀玩家加入」且沒有加入按鈕；受邀者可按「加入對局」，加入後輪到自己

#### Scenario: 終局畫面（GUESS-10、GUESS-11）

- **WHEN** 對局結束
- **THEN** 雙方都看到答案；勝方看到「恭喜！你猜出了正確的數字！」，敗方看到「<勝方> 先猜出答案，你輸了」，和局顯示「雙方都沒在 10 次內猜出答案，和局」

#### Scenario: 玩家不列為觀眾（GUESS-12）

- **WHEN** 雙方玩家與第三人打開對局
- **THEN** 雙方玩家不列入觀眾名單，觀眾數為 0；第三人列為觀眾

## Evidence and limits

測試檔：`src/__tests__/numberGuess.test.js`（前端接 `src/testSupport/fakeServer.js`，在 jsdom 裡執行同一份 `server/src`）、`server/test/rules.test.js`、`server/test/api.test.js`。

| 編號 | 條件 | 狀態 |
|---|---|---|
| GUESS-01 | 計算 | 通過 |
| GUESS-02 | 格式 | 通過 |
| GUESS-03 | 猜中 | 通過 |
| GUESS-04 | 和局 | 通過 |
| GUESS-05 | 從畫面猜測 | 通過 |
| GUESS-06 | 答案隔離 | 通過 |
| GUESS-08 | 輸入條件 | 通過 |
| GUESS-09 | 等待加入 | 通過 |
| GUESS-10 | 終局畫面（勝負） | 通過 |
| GUESS-11 | 終局畫面（和局） | 通過 |
| GUESS-12 | 玩家不列為觀眾 | 通過 |

限制：

- 1A2B 沒有在真的大廳與 Worker 上做瀏覽器實測；`e2e/lobby_match.py` 只下西洋棋。
