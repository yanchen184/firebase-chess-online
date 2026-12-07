# 啟動與入口

## Purpose

規定網站啟動、頁面入口、本機 emulator 與發佈。程式基準為分支 `yanchen184/fix-chess-online-match`（PR #1）。本檔描述目前行為。

## Requirements

### Requirement: 啟動與登入保護

系統 SHALL 依 `src/index.js` 的組法正常啟動，並把未登入的使用者轉到登入頁。

#### Scenario: 未登入（APP-01）

- **WHEN** 依 `src/index.js` 的組法啟動，未登入
- **THEN** 轉到 `#/login`

#### Scenario: GitHub Pages 子路徑（APP-02）

- **WHEN** 已登入，網址為 `/firebase-chess-online/`
- **THEN** 顯示儀表板「我的對局」，沒有找不到頁面

#### Scenario: 登入後回到原頁（APP-06）

- **WHEN** 未登入打開對局連結，登入
- **THEN** 回到同一局

### Requirement: 從畫面開始對戰

系統 SHALL 讓建局者從畫面建局，並讓受邀者從畫面加入。

#### Scenario: 儀表板建局（APP-03）

- **WHEN** 從儀表板輸入對手 email 建局
- **THEN** 進入該局並顯示等待對手加入；儀表板卡片顯示「等待加入」

#### Scenario: 受邀者加入（APP-04）

- **WHEN** 受邀者在儀表板點「查看並加入」，再按「加入對局」
- **THEN** 對局狀態變為 active，受邀者為黑方

#### Scenario: 未受邀者（APP-05）

- **WHEN** 未受邀的人打開等待中的對局
- **THEN** 顯示「等待受邀玩家加入」，沒有加入按鈕

### Requirement: 本機 emulator

系統 SHALL 在 `REACT_APP_FIREBASE_EMULATOR=true` 時改用 projectId `demo-chess-online`，連本機 Auth（9099）、Firestore（8080）與 Functions（5001）emulator。

#### Scenario: 兩人對局 E2E（E2E-01）

- **WHEN** 在 emulator 上執行 `e2e/two_player_match.py`
- **THEN** 桌機與 iPhone 13 尺寸兩個瀏覽器從註冊、建局、受邀者加入前身分、加入、重新整理重連、手機聊天版面下到將死，再以 375px 手機玩一局 1A2B 到分出勝負，十五個檢查全部通過

### Requirement: 資料庫規則

`firestore.rules` SHALL 只讓建局者以等待狀態建局，只讓該局玩家在對局進行中更新棋局欄位，並禁止冒用他人身分發訊息。

#### Scenario: 西洋棋對局寫入（RULES-01）

- **WHEN** 在 emulator 上執行 `node e2e/rules_check.mjs`，以三個帳號直接呼叫 Firestore REST
- **THEN** 建立已指定對手且為 active 的對局、玩家改玩家身分欄位、第三人更新、終局後改勝方都回 403；建立等待中的對局、受邀者加入、玩家寫入棋步與投降回 200

#### Scenario: 聊天訊息寫入（RULES-02）

- **WHEN** 同一支腳本寫入對局訊息
- **THEN** 用他人 uid 的一般訊息與非玩家寫的系統訊息回 403；用自己 uid 的訊息與玩家寫的系統訊息回 200

### Requirement: 個人資料

系統 SHALL 在個人資料頁更新顯示名稱，並顯示結果。

#### Scenario: 更新個人資料（APP-07）

- **WHEN** 輸入新顯示名稱並按「Update Profile」
- **THEN** 寫入 Firebase Auth 的 displayName，顯示「Profile updated successfully!」；寫入失敗時顯示「Failed to update profile. Please try again.」且沒有寫入

## Evidence and limits

測試檔：`src/__tests__/appStartup.test.js`、`e2e/two_player_match.py`、`e2e/rules_check.mjs`（28 項，含 1A2B 的 `gameSecrets` 與 `guess1A2B` 檢查）。

| 編號 | 條件 | 狀態 |
|---|---|---|
| APP-01 | 未登入 | 通過 |
| APP-02 | GitHub Pages 子路徑 | 通過 |
| APP-03 | 儀表板建局 | 通過 |
| APP-04 | 受邀者加入 | 通過 |
| APP-05 | 未受邀者 | 通過 |
| APP-06 | 登入後回到原頁 | 通過 |
| APP-07 | 更新個人資料 | 通過 |
| E2E-01 | 兩人對局 E2E | 通過（2026-12-06，本機 emulator） |
| RULES-01 | 西洋棋對局寫入 | 通過（2026-12-06，本機 emulator；修改前的規則有 3 項回 200） |
| RULES-02 | 聊天訊息寫入 | 通過（2026-12-06，本機 emulator；修改前的規則有 2 項回 200） |


讀碼得出、未實測：

- 推送到 `main` 會自動建置並發佈到 `gh-pages`，過程不跑測試；workflow 使用 Node 16 與 `npm install`。
- `firestore.rules` 與 `functions/` 只在 emulator 載入，未部署；部署 Cloud Functions 需要 Blaze（付費）方案。正式專案的規則仍無法確認。規則不驗證棋步合法性與勝負：對局中的玩家仍可直接寫入任意盤面或宣告自己獲勝。
- 沒有畫面連到 `/profile`。
