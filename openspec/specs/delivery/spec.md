# 啟動與入口

## Purpose

規定網站啟動、頁面入口與發佈。程式基準為 `9b38bd3`。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

## Requirements

### Requirement: 登入保護

系統 SHALL 把未登入的使用者轉到登入頁。

#### Scenario: 未登入（APP-01）

- **WHEN** 排除外層 HashRouter 後，未登入開啟首頁
- **THEN** 轉到 `/login`

### Requirement: 缺口：網站無法啟動

目前系統 SHALL 在啟動時因巢狀 Router 而無法顯示。

#### Scenario: 巢狀 Router（APP-G1）

- **WHEN** 依 `src/index.js` 的組法啟動
- **THEN** 拋出巢狀 Router 錯誤，沒有畫面

#### Scenario: 子路徑（APP-G4）

- **WHEN** 只排除外層 Router，網址為 `/firebase-chess-online/`
- **THEN** 首頁顯示找不到頁面

### Requirement: 缺口：無法從畫面開始對戰

目前系統 SHALL 在兩個建局入口都無法讓對手加入。

#### Scenario: 儀表板建局（APP-G2）

- **WHEN** 從儀表板建局後點進該局
- **THEN** 顯示找不到頁面

#### Scenario: 選擇遊戲頁建局（APP-G3）

- **WHEN** 受邀者打開從 `/games/new` 建立的局
- **THEN** 沒有加入按鈕，對局停在 waiting

### Requirement: 缺口：個人資料沒有回應

目前系統 SHALL 在更新個人資料後不顯示結果。

#### Scenario: 更新個人資料（APP-G5）

- **WHEN** 按下更新
- **THEN** 成功與失敗訊息都沒有

## Evidence and limits

測試檔：`src/__tests__/appStartup.test.js`。

| 編號 | 條件 | 狀態 |
|---|---|---|
| APP-01 | 未登入 | 通過 |
| APP-G1 | 巢狀 Router | 缺口已重現 |
| APP-G4 | 子路徑 | 缺口已重現 |
| APP-G2 | 儀表板建局 | 缺口已重現 |
| APP-G3 | 選擇遊戲頁建局 | 缺口已重現 |
| APP-G5 | 更新個人資料 | 缺口已重現 |

讀碼得出、未實測：

- `src/services/firebase.js` 固定連正式專案 `choicelight-99618`，沒有 emulator 切換；本機啟動後的操作會寫入正式資料。
- 推送到 `main` 會自動建置並發佈到 `gh-pages`，過程不跑測試。
- repo 沒有 Firestore 權限規則，正式規則無法確認。
- 沒有畫面連到 `/games/new` 與 `/profile`。
