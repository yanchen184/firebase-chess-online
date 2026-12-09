# 線上對局

## Purpose

規定兩位玩家透過對局伺服器（Cloudflare Worker `chess`）對戰的流程。程式基準為分支 `cf-server`。本檔描述目前行為。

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
- **THEN** 聊天室依序出現系統訊息「<投降方> 投降了」與「遊戲結束: <對手> 獲勝 - Resignation」

#### Scenario: 50 步和棋（MATCH-16）

- **WHEN** 第 100 個沒有吃子或動兵的半步走完
- **THEN** 該步即判和

#### Scenario: 三次重複和棋（MATCH-19）

- **WHEN** 雙方馬走出再走回，同一局面第三次出現
- **THEN** 該步即判和，原因為 `Threefold repetition`；第二次出現時對局仍進行中

#### Scenario: 提和後繼續走棋（MATCH-12）

- **WHEN** 提和後有人走棋
- **THEN** 提議清除，提議者仍可投降

### Requirement: 終局面板與再來一局

系統 SHALL 在對局結束時顯示勝負面板，並讓雙方發起交換執子的新局。

#### Scenario: 再來一局（MATCH-26）

- **WHEN** 終局後任一方按「再來一局（交換執子）」
- **THEN** 伺服器建立交換執子、白方先走、狀態為 active 的新局，寫進雙方對局列表，舊局記下 `rematchId`（`server/src/rules.js:284`、`server/src/hub.js:160`）
- **AND** 對手頁面出現「前往再戰對局」；雙方都按也只有一局；對局未結束回 409，非玩家回 403
- **AND** 同一局的寫入請求依序執行（`server/src/hub.js:120`）

#### Scenario: 勝負面板（MATCH-27）

- **WHEN** 對局結束
- **THEN** 玩家看到「你贏了」「你輸了」或「和棋」與中文原因（將死、逼和、子力不足、50 步規則、三次重複局面、投降、協議和棋，`src/utils/outcomeText.js:1`）
- **AND** 觀眾看到「<勝方> 獲勝」，沒有「再來一局」按鈕

### Requirement: 聊天與觀戰

系統 SHALL 同步聊天，把非玩家、非受邀者列為觀眾，並在觀眾離開時移除紀錄。

#### Scenario: 聊天（MATCH-07）

- **WHEN** 玩家送出訊息
- **THEN** 對手看到訊息與發話方

#### Scenario: 觀戰（MATCH-08）

- **WHEN** 非玩家開啟對局後離開
- **THEN** 開啟期間經 WebSocket 列為觀眾且不能走棋，離開後連線關閉、觀眾名單移除

#### Scenario: 觀戰中有人走棋（MATCH-09）

- **WHEN** 觀戰期間有人走棋
- **THEN** 觀戰者看到新局面

#### Scenario: 受邀者加入前（MATCH-20）

- **WHEN** 受邀者在加入前打開對局
- **THEN** 不列為觀眾，黑方名稱旁顯示「(你，受邀尚未加入)」；第三人打開時仍列為觀眾，且看不到此標示

#### Scenario: 手機版聊天（MATCH-21）

- **WHEN** 在 iPhone 13 尺寸開啟對局
- **THEN** 標題、「回對局列表」與「聊天」在同一列，標題過長以省略號截斷（`src/styles/Game.css:462`）；「聊天」不與棋盤重疊，打開後聊天區排在棋盤下方

### Requirement: 棋譜與錯誤顯示

系統 SHALL 記錄代數記譜，並在寫入失敗時保留棋盤、不送出走棋訊息。

#### Scenario: 着法記錄（MATCH-10）

- **WHEN** 走 f3、e5、g4、Qh4
- **THEN** 伺服器存的 notation 為 `f3, e5, g4, Qh4#`，「着法記錄」顯示同樣內容

#### Scenario: 連不上伺服器（MATCH-11）

- **WHEN** 送出棋步時連不上對局伺服器
- **THEN** 顯示錯誤，棋盤仍在，對局沒變

### Requirement: 伺服器把關

系統 SHALL 由對局伺服器依存檔局面驗證棋步、加入者與輪次，並自行算出棋盤、記譜與勝負，不採用用戶端的結果（`server/src/rules.js:134`）。

#### Scenario: 不合法棋步（MATCH-13）

- **WHEN** 直接呼叫 `/api/games/:id/move` 送出非輪次、不合法、讓自己被將軍或非玩家的棋步
- **THEN** 回錯誤（「還沒輪到你」「不合法的棋步」「你不是這局的玩家」），對局不變

#### Scenario: 加入限制（MATCH-14）

- **WHEN** 未受邀者或建局者呼叫 `/api/games/:id/join`
- **THEN** 回 403「你不是這局的受邀玩家」或 409「不能加入自己建立的對局」

#### Scenario: 建局檢查（MATCH-15）

- **WHEN** 邀請自己或玩家代碼格式錯誤
- **THEN** 回 400，不建局

#### Scenario: 服務層升變（MATCH-23）

- **WHEN** 兵走到底線沒指定升變棋子、指定馬，或吃子同時升變
- **THEN** 沒指定升為后；着法記成 `=Q`／`=N`

#### Scenario: 不合法升變（MATCH-24）

- **WHEN** 指定升為王、兵或不存在的棋子
- **THEN** 回 400「升變棋子不合法」，對局不變

### Requirement: 局面紀錄

系統 SHALL 以精簡字串記錄每個局面，供三次重複比對。

#### Scenario: 局面鍵（MATCH-18）

- **WHEN** 每走一步
- **THEN** `boardPositions` 追加一筆局面鍵（64 格、輪到方、易位權、過路兵格）

#### Scenario: 舊存檔相容（MATCH-22）

- **WHEN** 對局的 `boardPositions` 是舊版的 `{ board, enPassantTarget }` 物件陣列
- **THEN** 仍可繼續走棋，紀錄轉成局面鍵並延續三次重複判定

#### Scenario: 從畫面升變（MATCH-25）

- **WHEN** 黑方把兵走到第一排
- **THEN** 顯示「選擇升變棋子」，四個選項第一個是后；選后後着法記為 `b1=Q+`，白方看到新棋子且輪到自己

## Evidence and limits

測試檔：`src/__tests__/onlineMatch.test.js`（前端接 `src/testSupport/fakeServer.js`，在 jsdom 裡執行同一份 `server/src` 的 `ChessHub` 與 `handleApi`）、`server/test/rules.test.js`、`server/test/api.test.js`。MATCH-01、02、03、10 另由 `e2e/lobby_match.py` 在真的大廳與 Worker 上以兩個瀏覽器實測。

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
| MATCH-11 | 連不上伺服器 | 通過 |
| MATCH-12 | 提和後繼續走棋 | 通過 |
| MATCH-13 | 不合法棋步 | 通過（`server/test/rules.test.js`） |
| MATCH-14 | 加入限制 | 通過（`server/test/rules.test.js`） |
| MATCH-15 | 建局檢查 | 通過（`server/test/rules.test.js`） |
| MATCH-16 | 50 步和棋 | 通過（`server/test/rules.test.js`） |
| MATCH-17 | 投降訊息 | 通過 |
| MATCH-18 | 局面鍵 | 通過（`server/test/rules.test.js`） |
| MATCH-19 | 三次重複和棋 | 通過（`server/test/rules.test.js`） |
| MATCH-20 | 受邀者加入前 | 通過 |
| MATCH-21 | 手機版聊天 | 通過（`e2e/pixel_capture.py` 正式站截圖 `docs/pixel-match/prod/phone-2-playing.png`） |
| MATCH-22 | 舊存檔相容 | 通過（`server/test/rules.test.js`） |
| MATCH-23 | 服務層升變 | 通過（`server/test/rules.test.js`） |
| MATCH-24 | 不合法升變 | 通過（`server/test/rules.test.js`） |
| MATCH-25 | 從畫面升變 | 通過 |
| MATCH-26 | 再來一局 | 通過（另見 `server/test/api.test.js`；`e2e/lobby_match.py` 正式站實測） |
| MATCH-27 | 勝負面板 | 通過 |

讀碼得出、未寫成測試：

- 升變視窗沒有取消。
- `moves`、`notation` 隨每步增長，對局存檔沒有上限保護。
