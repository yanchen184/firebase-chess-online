# 線上對局

## Purpose

規定兩位玩家透過 Firestore 對戰的流程。測試直接開啟對局頁，略過無法使用的入口（見 delivery）。程式基準為 `9b38bd3`。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

## Requirements

### Requirement: 開局與走棋

系統 SHALL 讓兩位玩家輪流走棋並同步棋盤。

#### Scenario: 建局與加入（MATCH-01）

- **WHEN** 建局後第二人加入
- **THEN** 對局開始並由白方先走；第三人加入被拒

#### Scenario: 輪流走棋（MATCH-02）

- **WHEN** 一方走棋
- **THEN** 對手看到新棋盤；沒輪到的一方在畫面上不能走

#### Scenario: 選擇升變（MATCH-04）

- **WHEN** 兵走到底線並選馬
- **THEN** 棋盤上變成馬

### Requirement: 結束對局

系統 SHALL 在將死、同意和棋或投降時結束對局。

#### Scenario: 將死（MATCH-03）

- **WHEN** 一方將死對手
- **THEN** 雙方看到勝方與原因

#### Scenario: 和棋（MATCH-05）

- **WHEN** 一方提和
- **THEN** 對手可接受或拒絕

#### Scenario: 投降（MATCH-06）

- **WHEN** 一方投降
- **THEN** 對手獲勝

### Requirement: 聊天與觀戰

系統 SHALL 同步聊天，並把非玩家列為觀眾。

#### Scenario: 聊天（MATCH-07）

- **WHEN** 玩家送出訊息
- **THEN** 對手看到訊息與發話方

#### Scenario: 觀戰（MATCH-08）

- **WHEN** 非玩家開啟對局
- **THEN** 列為觀眾且不能走棋

### Requirement: 缺口：畫面與紀錄

目前系統 SHALL 在下列情況顯示錯誤或遺漏資訊。

#### Scenario: 觀戰者頁面崩潰（MATCH-G1）

- **WHEN** 觀戰期間有人走棋
- **THEN** 觀戰者頁面崩潰，觀眾紀錄仍為 active

#### Scenario: 棋步紀錄空白（MATCH-G2）

- **WHEN** 走棋後查看「着法記錄」
- **THEN** 清單是空的；將死的棋步以 `+` 結尾

#### Scenario: 投降訊息空白（MATCH-G3）

- **WHEN** 一方投降
- **THEN** 聊天室的系統訊息沒有文字

#### Scenario: 棋步寫入失敗（MATCH-G4）

- **WHEN** 棋步寫入失敗
- **THEN** 聊天室仍顯示已走棋，整頁換成錯誤訊息

#### Scenario: 提和未清除（MATCH-G5）

- **WHEN** 提和後雙方繼續走棋
- **THEN** 提議仍在，提議者不能投降

### Requirement: 缺口：服務層沒有把關

目前系統 SHALL 在服務層接受不應允許的操作。

#### Scenario: 任意走棋（MATCH-G6）

- **WHEN** 直接呼叫服務送出非輪次或不合法的棋步
- **THEN** 寫入成功

#### Scenario: 任意加入（MATCH-G7）

- **WHEN** 未受邀者或建局者自己加入
- **THEN** 加入成功

### Requirement: 缺口：長對局

目前系統 SHALL 晚一步判定 50 步和棋，並把每步的棋盤存進同一份文件。

#### Scenario: 50 步晚判（MATCH-G8）

- **WHEN** 第 100 個沒有吃子或動兵的半步走完
- **THEN** 不判和，第 101 步才判

#### Scenario: 文件持續變大（MATCH-G9）

- **WHEN** 每走一步
- **THEN** 文件增加一份棋盤，起始棋盤約 2 KB；未實測超過 Firestore 的 1 MiB 上限

## Evidence and limits

測試檔：`src/__tests__/onlineMatch.test.js`。

| 編號 | 條件 | 狀態 |
|---|---|---|
| MATCH-01 | 建局與加入 | 通過 |
| MATCH-02 | 輪流走棋 | 通過 |
| MATCH-04 | 選擇升變 | 通過 |
| MATCH-03 | 將死 | 通過 |
| MATCH-05 | 和棋 | 通過 |
| MATCH-06 | 投降 | 通過 |
| MATCH-07 | 聊天 | 通過 |
| MATCH-08 | 觀戰 | 通過 |
| MATCH-G1 | 觀戰者頁面崩潰 | 缺口已重現 |
| MATCH-G2 | 棋步紀錄空白 | 缺口已重現 |
| MATCH-G3 | 投降訊息空白 | 缺口已重現 |
| MATCH-G4 | 棋步寫入失敗 | 缺口已重現 |
| MATCH-G5 | 提和未清除 | 缺口已重現 |
| MATCH-G6 | 任意走棋 | 缺口已重現 |
| MATCH-G7 | 任意加入 | 缺口已重現 |
| MATCH-G8 | 50 步晚判 | 缺口已重現 |
| MATCH-G9 | 文件持續變大 | 缺口已重現 |

讀碼得出、未實測：

- 走棋不是 transaction，同時寫入可能互相覆蓋。
- 接受與拒絕和棋的系統訊息沒有對應文字。
- 觀戰者每次收到對局更新都會再開一個心跳計時器。
- 升變視窗沒有取消。
