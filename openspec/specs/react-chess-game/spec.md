# 單機西洋棋（react-chess-game）

## Purpose

規定另一個 repo `yanchen184/react-chess-game` v1.1.0 的單機西洋棋。程式基準為該 repo 的 `9a4d618`。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

原版無法建置。RC-B、RC-R、RC-G 直接測原版程式碼；RC-P 是只修好建置後，在瀏覽器操作的結果。

## Requirements

### Requirement: 基本走法

系統 SHALL 產生正確的一般走法、升變走法與牽制限制。

#### Scenario: 起始局面（RC-R1）

- **WHEN** 從起始局面計算走法總數，深度 1 到 3
- **THEN** 結果為 20、400、8902

#### Scenario: 升變與牽制（RC-R2）

- **WHEN** 計算升變與牽制局面的走法總數，深度 1 到 2
- **THEN** 結果為 44、1486

#### Scenario: 過路兵露王（RC-R3）

- **WHEN** 吃過路兵會讓自己的王被攻擊
- **THEN** 該走法不在可走格

#### Scenario: 排除不合法易位（RC-R4）

- **WHEN** 計算易位與過路兵局面的走法總數，並扣掉不合法的易位
- **THEN** 深度 1 到 2 為 48、2039

### Requirement: 單機對局

系統 SHALL 提供同一台電腦的雙人對局與三種難度的電腦對手。

#### Scenario: 輪流走棋（RC-P1）

- **WHEN** 雙人模式的白方走 e4
- **THEN** 顯示黑方的回合

#### Scenario: 將死（RC-P3）

- **WHEN** 雙人模式走到愚人將死
- **THEN** 顯示「將死! 黑方獲勝!」

#### Scenario: 電腦回應（RC-P7）

- **WHEN** 在簡單、中等或困難模式走 e4
- **THEN** 電腦走一步棋

#### Scenario: 重新整理（RC-P9）

- **WHEN** 對局中重新整理頁面
- **THEN** 從新局開始

### Requirement: 缺口：無法建置

目前系統 SHALL 因設定與程式錯誤而無法建置。

#### Scenario: 設定檔（RC-B1）

- **WHEN** 解析 `tsconfig.json`
- **THEN** 不是合法 JSON

#### Scenario: 電腦對手程式（RC-B2）

- **WHEN** 解析 `aiUtils.ts`
- **THEN** 有語法錯誤

#### Scenario: 缺少函式（RC-B3）

- **WHEN** 從 `gameUtils.ts` 取用 `moveToAlgebraic`
- **THEN** 沒有這個匯出

#### Scenario: 網頁掛載點（RC-B4）

- **WHEN** 載入 `public/index.html`
- **THEN** 沒有 id 為 `root` 的節點

### Requirement: 缺口：將軍後無法繼續

目前系統 SHALL 在出現將軍後擋下合法的解將走法。

#### Scenario: 玩家解將（RC-P4）

- **WHEN** 依序走 e4、f6、Qh5，黑方再走合法的 g6
- **THEN** g7 的兵沒有可走格，棋局停在黑方被將軍

#### Scenario: 電腦解將（RC-P8）

- **WHEN** 電腦被將軍
- **THEN** 5 秒內沒有走棋

### Requirement: 缺口：易位與終局判定錯誤

目前系統 SHALL 允許不合法的易位，並在判定終局時忽略過路兵。

#### Scenario: 將軍中易位（RC-G1）

- **WHEN** 王正被將軍
- **THEN** 仍可易位

#### Scenario: 穿過受攻擊格（RC-G2）

- **WHEN** 王易位會經過受攻擊的格子
- **THEN** 仍可易位

#### Scenario: 走法總數（RC-G3）

- **WHEN** 計算易位與過路兵局面的走法總數，深度 1 到 2
- **THEN** 結果為 48、2043；正確值為 48、2039

#### Scenario: 過路兵解將（RC-G4）

- **WHEN** 唯一的解將走法是吃過路兵
- **THEN** 判成將死

#### Scenario: 只剩過路兵可走（RC-G5）

- **WHEN** 唯一的合法走法是吃過路兵
- **THEN** 判成無子可動

### Requirement: 缺口：畫面功能錯誤

目前系統 SHALL 在音效、升變、撤銷與走棋記錄出現錯誤。

#### Scenario: 音效（RC-P2）

- **WHEN** 走一步棋
- **THEN** 音效播放失敗

#### Scenario: 升變（RC-P5）

- **WHEN** 兵走到底線
- **THEN** 自動變后，不能選其他棋子

#### Scenario: 撤銷（RC-P6）

- **WHEN** 可吃過路兵時先走別步，再撤銷
- **THEN** 過路兵走法消失

#### Scenario: 走棋記錄（RC-P10）

- **WHEN** 第一步走 e4，後來出現將軍
- **THEN** 第一步的記錄變成 `e2e4+`

## Evidence and limits

腳本在 `openspec/verify/react-chess-game/`，重跑方式見 `openspec/baseline-report.md`。

| 編號 | 腳本 | 測試對象 |
|---|---|---|
| RC-B1–B4、RC-R1–R4、RC-G1–G5 | `rules.js` | 原版 `9a4d618` |
| RC-P1–P10 | `play.py` | `repair.js` 修好建置的副本 |

`repair.js` 改 5 個檔，包含自行補上的 `moveToAlgebraic`，所以 RC-P10 的 `e2e4` 格式不是原版行為。RC-P8 的電腦走法可能每次不同。

![黑方被將軍後無法走 g6](../../verify/react-chess-game/check-stuck.png)

讀碼得出、未實測：

- 對電腦時固定撤銷兩步；電腦還沒回應就撤銷，會撤錯。
- 沒有三次重複、五十步與子力不足和局。
- 電腦搜尋時不更新過路兵與易位權。
- 「特殊能力」只有型別，沒有功能。
