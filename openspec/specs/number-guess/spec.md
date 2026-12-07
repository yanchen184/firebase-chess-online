# 1A2B 猜數字

## Purpose

規定同一網站內的 1A2B 對戰。程式基準為分支 `yanchen184/fix-chess-online-match`（PR #1）。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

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

服務層 SHALL 由 player2 先猜，雙方輪流。

#### Scenario: 猜中（GUESS-03）

- **WHEN** 一方猜中
- **THEN** 該方獲勝

#### Scenario: 和局（GUESS-04）

- **WHEN** 雙方合計 10 次都沒猜中
- **THEN** 和局

### Requirement: 答案由後端持有

系統 SHALL 由 Cloud Function `guess1A2B` 產生並保存答案、計算 A／B 與寫入猜測；對局進行中答案不出現在玩家可讀的文件。

#### Scenario: 答案隔離（GUESS-06）

- **WHEN** 建立並進行 1A2B 對局
- **THEN** 對局文件沒有 `secretNumber`；答案在第一次猜測時產生並存於 `gameSecrets/{gameId}`；終局才把答案寫回對局文件

#### Scenario: 舊對局搬移（GUESS-07）

- **WHEN** 對局文件裡已有修正前寫入的明文 `secretNumber`
- **THEN** 第一次猜測沿用該答案計算，把答案搬到 `gameSecrets` 並從對局文件移除

### Requirement: 對局頁

系統 SHALL 顯示 1A2B 對局頁，讓輪到的玩家從畫面提交猜測。

#### Scenario: 從畫面猜測（GUESS-05）

- **WHEN** player2 打開對局頁並提交 1243（答案 1234）
- **THEN** 頁面不崩潰；對局文件記錄 2A2B 並換 player1；猜測歷史顯示 2A2B，聊天室顯示「<玩家> 猜了 1243：2A2B」

#### Scenario: 輸入條件（GUESS-08）

- **WHEN** 雙方玩家與旁觀者打開進行中的對局
- **THEN** 輪到的玩家輸入框可用並顯示「(你的回合)」；另一位玩家看到停用的輸入框與「等待 <對手> 猜測」；旁觀者沒有輸入框

#### Scenario: 等待加入（GUESS-09）

- **WHEN** 對局尚待受邀者加入
- **THEN** 建局者看到「等待 <受邀 email> 加入，可把本頁網址傳給對方」；第三人看到「等待受邀玩家加入」且沒有加入按鈕；受邀者可按「加入對局」，加入後輪到自己

#### Scenario: 終局畫面（GUESS-10、GUESS-11）

- **WHEN** 對局結束
- **THEN** 雙方都看到答案；勝方看到「恭喜！你猜出了正確的數字！」，敗方看到「<勝方> 先猜出答案，你輸了」，和局顯示「雙方都沒在 10 次內猜出答案，和局」

#### Scenario: 玩家不列為觀眾（GUESS-12）

- **WHEN** 雙方玩家與第三人打開對局
- **THEN** 雙方玩家不寫入觀眾紀錄，觀眾數為 0；第三人列為觀眾

## Evidence and limits

測試檔：`src/__tests__/numberGuess.test.js`（Cloud Function 以 `src/testSupport/fakeFunctions.js` 在假 Firestore 上執行同一份 `functions/numberGuess.js`）、`functions/numberGuess.test.js`。GUESS-08、09、10、12、從畫面猜測與 375px 手機版面另由 `e2e/two_player_match.py` 在 emulator 實測。

| 編號 | 條件 | 狀態 |
|---|---|---|
| GUESS-01 | 計算 | 通過 |
| GUESS-02 | 格式 | 通過 |
| GUESS-03 | 猜中 | 通過 |
| GUESS-04 | 和局 | 通過 |
| GUESS-05 | 從畫面猜測 | 通過 |
| GUESS-06 | 答案隔離 | 通過 |
| GUESS-07 | 舊對局搬移 | 通過 |
| GUESS-08 | 輸入條件 | 通過 |
| GUESS-09 | 等待加入 | 通過 |
| GUESS-10 | 終局畫面（勝負） | 通過 |
| GUESS-11 | 終局畫面（和局） | 通過 |
| GUESS-12 | 玩家不列為觀眾 | 通過 |

限制：

- `firestore.rules` 禁止客戶端讀寫 `gameSecrets`，也禁止客戶端更新 1A2B 對局（受邀者加入除外）；只在 emulator 驗證。
- Cloud Functions 部署需要 Firebase Blaze（付費）方案，本分支未部署 functions 與 rules；正式環境部署前，1A2B 猜測會因呼叫不到 `guess1A2B` 而失敗。
- 修正前建立、尚未有人猜過的對局，對局文件仍留有明文答案，直到第一次猜測才搬移。
