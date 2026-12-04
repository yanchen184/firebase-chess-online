# 1A2B 猜數字

## Purpose

規定同一網站內的 1A2B 對戰。程式基準為 `9b38bd3`。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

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

### Requirement: 缺口：無法遊玩且答案外露

目前系統 SHALL 無法顯示對局頁，並以明文儲存答案。

#### Scenario: 頁面崩潰（GUESS-G1）

- **WHEN** 打開對局頁
- **THEN** 頁面崩潰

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
| GUESS-G1 | 頁面崩潰 | 缺口已重現 |
| GUESS-G2 | 答案明文 | 缺口已重現 |

讀碼得出、未實測：

- 雙方猜同一個系統產生的數字，與畫面「你已設定好秘密數字」不同。
- 聊天室的 `guess` 系統訊息沒有對應文字。
