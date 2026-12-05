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
- **THEN** 只接受四位不重複數字，系統題目也符合

### Requirement: 輪流與終局

服務層 SHALL 由 player2 先猜，雙方輪流。

#### Scenario: 猜中（GUESS-03）

- **WHEN** 一方猜中
- **THEN** 該方獲勝

#### Scenario: 和局（GUESS-04）

- **WHEN** 雙方合計 10 次都沒猜中
- **THEN** 和局

### Requirement: 對局頁

系統 SHALL 顯示 1A2B 對局頁，讓輪到的玩家從畫面提交猜測。

#### Scenario: 從畫面猜測（GUESS-05）

- **WHEN** player2 打開對局頁並提交 1243（答案 1234）
- **THEN** 頁面不崩潰；對局文件記錄 2A2B 並換 player1；猜測歷史顯示 2A2B，聊天室顯示「<玩家> 猜了 1243：2A2B」

### Requirement: 缺口：答案外露

目前系統 SHALL 以明文儲存答案。

#### Scenario: 答案明文（GUESS-G2）

- **WHEN** 雙方頁面讀取對局文件
- **THEN** 文件含明文答案

## Evidence and limits

測試檔：`src/__tests__/numberGuess.test.js`。

| 編號 | 條件 | 狀態 |
|---|---|---|
| GUESS-01 | 計算 | 通過 |
| GUESS-02 | 格式 | 通過 |
| GUESS-03 | 猜中 | 通過 |
| GUESS-04 | 和局 | 通過 |
| GUESS-05 | 從畫面猜測 | 通過 |
| GUESS-G2 | 答案明文 | 缺口已重現 |

讀碼得出、未實測：

- GUESS-G2 要讓答案不進入玩家可讀的文件，需由後端（例如 Cloud Functions）持有答案並計算 A／B；本專案沒有後端，未修正。
- 雙方猜同一個系統產生的數字，與畫面「你已設定好秘密數字，請等待對手猜測」不同；player1 也要猜，這段文字未修改。
- player1 只有在自己的回合才看到輸入框，player2 則一直看得到（非回合時停用）。
