# 西洋棋規則

## Purpose

規定線上對局使用的合法走法（含易位、過路兵、升變）與終局判定（將死、逼和、子力不足、50 步、三次重複）。本檔描述 PR #1 修正後的行為。

## Requirements

### Requirement: 合法走法

系統 SHALL 只提供符合西洋棋規則的走法。

#### Scenario: 走法總數（RULE-01）

- **WHEN** 從起始局面展開 1、2、3 個半步
- **THEN** 走法總數為 20、400、8902

#### Scenario: 易位（RULE-02）

- **WHEN** 王與車沒動過、路徑無子且王經過的格子未受攻擊
- **THEN** 王可以易位，車一起移動；王動過或經過的格子受攻擊時不能易位

#### Scenario: 過路兵（RULE-03）

- **WHEN** 對方的兵剛走兩格到己方兵旁邊
- **THEN** 己方兵可斜吃並移除該兵；隔一步後不能再吃

#### Scenario: 升變（RULE-04）

- **WHEN** 兵走到底線
- **THEN** 可升變為后、車、象或馬

#### Scenario: 吃過路兵不可露出己王（RULE-09）

- **WHEN** 吃過路兵會讓同一橫列的己王被車將軍
- **THEN** 該吃法不列為合法；perft position 3 深度 1、2、3 為 14、191、2812

### Requirement: 終局判定

系統 SHALL 判定將死、逼和、子力不足、50 步與三次重複。

#### Scenario: 將死與逼和（RULE-05）

- **WHEN** 輪到的一方沒有合法走法
- **THEN** 被將軍時為將死，未被將軍時為逼和

#### Scenario: 子力不足（RULE-06）

- **WHEN** 只剩雙王、單象或單馬
- **THEN** 判和；異色格單象或單兵不判和

#### Scenario: 50 步函式（RULE-07）

- **WHEN** 傳入連續 100 個沒有動兵與吃子的半步
- **THEN** 函式判和

#### Scenario: 三次重複函式（RULE-08）

- **WHEN** 傳入同一局面出現三次的紀錄
- **THEN** 函式判定三次重複

#### Scenario: 過路兵可解將軍（RULE-10）

- **WHEN** 唯一解法是用過路兵吃掉將軍的兵
- **THEN** 不判將死

#### Scenario: 同色格單象（RULE-11）

- **WHEN** 雙方各剩一隻同色格的象
- **THEN** 判和；異色格的象不判和

#### Scenario: 局面重複以 FIDE 定義比對（RULE-12）

- **WHEN** 棋盤、輪到方、易位權與可實際執行的過路兵格都相同的局面出現三次
- **THEN** 判三次重複；馬走出再走回、起始局面第三次出現時成立
- **AND** 輪到方或易位權不同時視為不同局面；過路兵格只在有兵能合法吃到時計入

#### Scenario: 舊版局面紀錄相容（RULE-13）

- **WHEN** 局面紀錄含修正前格式 `{ board, enPassantTarget }`，或與局面鍵混用
- **THEN** 舊紀錄換算成同一套局面鍵，紀錄沒有 `turn` 時，索引為偶數算白方走、奇數算黑方走；與新局面鍵一起計數，起始局面第三次出現時判三次重複

### Requirement: FIDE 規則矩陣與記譜

系統 SHALL 依 FIDE Laws of Chess 2023 處理終局優先順序、死局面與記譜消歧義。

#### Scenario: 將死優先（RULE-14）

- **WHEN** 同一步同時造成將死，且滿足 50 步或三次重複
- **THEN** 判將死，不判和（FIDE 5.1.1、9.6）

#### Scenario: 死局面（RULE-15）

- **WHEN** 除王外只剩一隻馬，或只剩象且所有象都在同色格（任意數量）
- **THEN** 判子力不足和棋（`src/utils/chess/rules/draw.js:16`）；王馬對王馬、王象對王馬不判和

#### Scenario: 記譜消歧義（RULE-16）

- **WHEN** 同種同色的另一隻棋子也能合法走到同一格
- **THEN** 記譜在棋子字母後加起點：先用檔，檔相同用列，都相同用整格；吃子時起點放在 `x` 前，例如 `Ncxe4`（FIDE 附錄 C.10，`src/utils/chess/notation.js:18`）

#### Scenario: 自對打不變量（RULE-17）

- **WHEN** 隨機與貪吃 bot 以固定種子自對打 450 局
- **THEN** 每步雙方各一王、走完己王不被將、底線沒有兵、記譜數等於步數；每局都依規則定義的原因結束；同種子重跑棋譜相同

#### Scenario: 與 chess.js 差分（RULE-18）

- **WHEN** 隨機局面逐步比對合法走法集合
- **THEN** 與 chess.js 1.4.0 完全相同

## Evidence and limits

測試檔：`src/__tests__/chessRules.test.js`、`src/__tests__/chessRulesMatrix.test.js`（RULE-14～16，另含 perft 5 組與易位、過路兵、升變判例）、`server/test/selfplay.test.js`（RULE-17、18）。

| 編號 | 條件 | 狀態 |
|---|---|---|
| RULE-01 | 走法總數 | 通過 |
| RULE-02 | 易位 | 通過 |
| RULE-03 | 過路兵 | 通過 |
| RULE-04 | 升變 | 通過 |
| RULE-05 | 將死與逼和 | 通過 |
| RULE-06 | 子力不足 | 通過 |
| RULE-07 | 50 步函式 | 通過 |
| RULE-08 | 三次重複函式 | 通過 |
| RULE-09 | 吃過路兵不可露出己王 | 通過 |
| RULE-10 | 過路兵可解將軍 | 通過 |
| RULE-11 | 同色格單象 | 通過 |
| RULE-12 | 局面重複以 FIDE 定義比對 | 通過 |
| RULE-13 | 舊版局面紀錄相容 | 通過 |
| RULE-14 | 將死優先 | 通過 |
| RULE-15 | 死局面 | 通過 |
| RULE-16 | 記譜消歧義 | 通過 |
| RULE-17 | 自對打不變量 | 通過 |
| RULE-18 | 與 chess.js 差分 | 通過（40 局，0 差異） |

讀碼得出、未實測：

- `GameContext`、`chessUtils` 是另一套舊規則，特殊走法仍是 TODO；線上對局不使用它們。
- 50 步與三次重複是自動判和，不是 FIDE 的「由玩家申請」；與修正前行為一致。
