# 線上對局

## Purpose

規定兩位玩家透過 Firestore 對戰的流程。程式基準為分支 `yanchen184/fix-chess-online-match`（PR #1）。本檔描述目前行為。

## Requirements

### Requirement: 開局與走棋

系統 SHALL 讓兩位玩家輪流走棋並同步棋盤。

#### Scenario: 建局與加入（MATCH-01）

- **WHEN** 建局後受邀者加入
- **THEN** 對局開始並由白方先走；第三人加入被拒

#### Scenario: 輪流走棋（MATCH-02）

- **WHEN** 一方走棋
- **THEN** 對手看到新棋盤；沒輪到的一方在畫面上不能走

#### Scenario: 選擇升變（MATCH-04）

- **WHEN** 兵走到底線並選馬
- **THEN** 棋盤上變成馬

### Requirement: 結束對局

系統 SHALL 在將死、同意和棋、投降、50 步或三次重複成立時結束對局。

#### Scenario: 將死（MATCH-03）

- **WHEN** 一方將死對手
- **THEN** 雙方看到勝方與原因

#### Scenario: 和棋（MATCH-05）

- **WHEN** 一方提和
- **THEN** 對手可接受或拒絕

#### Scenario: 投降（MATCH-06）

- **WHEN** 一方投降
- **THEN** 對手獲勝

#### Scenario: 投降訊息（MATCH-17）

- **WHEN** 一方投降
- **THEN** 聊天室系統訊息為「<投降方> 投降了」

#### Scenario: 50 步和棋（MATCH-16）

- **WHEN** 第 100 個沒有吃子或動兵的半步走完
- **THEN** 該步即判和

#### Scenario: 三次重複和棋（MATCH-19）

- **WHEN** 雙方馬走出再走回，同一局面第三次出現
- **THEN** 該步即判和，原因為 `Threefold repetition`；第二次出現時對局仍進行中

#### Scenario: 提和後繼續走棋（MATCH-12）

- **WHEN** 提和後有人走棋
- **THEN** 提議清除，提議者仍可投降

### Requirement: 聊天與觀戰

系統 SHALL 同步聊天，把非玩家、非受邀者列為觀眾，並在觀眾離開時移除紀錄。

#### Scenario: 聊天（MATCH-07）

- **WHEN** 玩家送出訊息
- **THEN** 對手看到訊息與發話方

#### Scenario: 觀戰（MATCH-08）

- **WHEN** 非玩家開啟對局後離開
- **THEN** 開啟期間列為觀眾且不能走棋，離開後觀眾紀錄移除

#### Scenario: 觀戰中有人走棋（MATCH-09）

- **WHEN** 觀戰期間有人走棋
- **THEN** 觀戰者看到新局面

#### Scenario: 受邀者加入前（MATCH-20）

- **WHEN** 受邀者在加入前打開對局
- **THEN** 不列為觀眾，黑方名稱旁顯示「(你，受邀尚未加入)」；第三人打開時仍列為觀眾，且看不到此標示

#### Scenario: 手機版聊天（MATCH-21）

- **WHEN** 在 iPhone 13 尺寸開啟對局
- **THEN** 「聊天」按鈕在標題列、不與棋盤重疊；打開後聊天區排在棋盤下方

### Requirement: 棋譜與錯誤顯示

系統 SHALL 記錄代數記譜，並在寫入失敗時保留棋盤、不送出走棋訊息。

#### Scenario: 着法記錄（MATCH-10）

- **WHEN** 走 f3、e5、g4、Qh4
- **THEN** 對局文件的 notation 為 `f3, e5, g4, Qh4#`，「着法記錄」顯示同樣內容

#### Scenario: 寫入失敗（MATCH-11）

- **WHEN** 棋步寫入失敗
- **THEN** 顯示「無法更新遊戲」，棋盤仍在，聊天室沒有走棋訊息

### Requirement: 服務層把關

系統 SHALL 在服務層以 transaction 驗證棋步與加入者。

#### Scenario: 不合法棋步（MATCH-13）

- **WHEN** 直接呼叫服務送出非輪次、不合法或非玩家的棋步
- **THEN** 拒絕，沒有寫入棋步

#### Scenario: 加入限制（MATCH-14）

- **WHEN** 未受邀者或建局者加入
- **THEN** 拒絕；受邀者 email 大小寫不同仍可加入；email 邀請只認密碼帳號或 `email_verified` 為 `true` 的帳號（見 lobby-account「可信 email」）

#### Scenario: 建局檢查（MATCH-15）

- **WHEN** 邀請自己或 email 格式錯誤
- **THEN** 拒絕建局

### Requirement: 局面紀錄

系統 SHALL 以精簡字串記錄每個局面，供三次重複比對。

#### Scenario: 局面鍵大小（MATCH-18）

- **WHEN** 每走一步
- **THEN** `boardPositions` 追加一筆局面鍵（64 格、輪到方、易位權、過路兵格，約 75 bytes）；整份文件每步增加不到 500 bytes（實測 444）

#### Scenario: 舊存檔相容（MATCH-22）

- **WHEN** 對局的 `boardPositions` 是修正前的 `{ board, enPassantTarget }` 物件陣列
- **THEN** 仍可繼續走棋；寫入時整份紀錄轉成局面鍵，三次重複判定延續舊紀錄計數

### Requirement: 升變

系統 SHALL 讓兵走到底線時升為后、車、象或馬。

#### Scenario: 服務層升變（MATCH-23）

- **WHEN** 兵走到底線沒指定棋子、指定馬、或吃子同時升變
- **THEN** 沒指定時升為后；吃子並升馬時 `lastMove` 記錄升變棋子與被吃的子；着法記為 `a8=Q`、`bxc8=N`

#### Scenario: 不合法升變（MATCH-24）

- **WHEN** 直接呼叫服務要求升為王、兵或不存在的棋子
- **THEN** 以 `Invalid promotion piece` 拒絕，棋局不變

#### Scenario: 從畫面升變（MATCH-25）

- **WHEN** 黑方把兵走到第一排
- **THEN** 顯示「選擇升變棋子」，四個選項第一個是后；選后後着法記為 `b1=Q+`，白方看到新棋子且輪到自己

## Evidence and limits

測試檔：`src/__tests__/onlineMatch.test.js`。MATCH-01、02、03、20、21 與重新整理後重連另由 `e2e/two_player_match.py` 在 emulator 以兩個瀏覽器實測；MATCH-21 只有 E2E。

| 編號 | 條件 | 狀態 |
|---|---|---|
| MATCH-01 | 建局與加入 | 通過 |
| MATCH-02 | 輪流走棋 | 通過 |
| MATCH-03 | 將死 | 通過 |
| MATCH-04 | 選擇升變 | 通過 |
| MATCH-05 | 和棋 | 通過 |
| MATCH-06 | 投降 | 通過 |
| MATCH-07 | 聊天 | 通過 |
| MATCH-08 | 觀戰 | 通過 |
| MATCH-09 | 觀戰中有人走棋 | 通過 |
| MATCH-10 | 着法記錄 | 通過 |
| MATCH-11 | 寫入失敗 | 通過 |
| MATCH-12 | 提和後繼續走棋 | 通過 |
| MATCH-13 | 不合法棋步 | 通過 |
| MATCH-14 | 加入限制 | 通過 |
| MATCH-15 | 建局檢查 | 通過 |
| MATCH-16 | 50 步和棋 | 通過 |
| MATCH-17 | 投降訊息 | 通過 |
| MATCH-18 | 局面鍵大小 | 通過 |
| MATCH-19 | 三次重複和棋 | 通過 |
| MATCH-20 | 受邀者加入前 | 通過 |
| MATCH-21 | 手機版聊天 | 通過（E2E） |
| MATCH-22 | 舊存檔相容 | 通過 |
| MATCH-23 | 服務層升變 | 通過 |
| MATCH-24 | 不合法升變 | 通過 |
| MATCH-25 | 從畫面升變 | 通過 |

讀碼或 E2E 觀察得出、未寫成測試：

- 升變視窗沒有取消。
- `moves`、`notation` 等欄位仍隨每步增長，文件沒有上限保護；依每步 444 bytes 推算約兩千多步才接近 1 MiB，未實測。
