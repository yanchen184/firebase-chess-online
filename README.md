# Firebase 線上遊戲平台

基於 React 和 Firebase 開發的在線遊戲平台，允許玩家在線上進行即時對戰。目前支持國際象棋和 1A2B 猜數字遊戲。

## 版本

當前版本：v1.0.8

## 線上演示

🎮 [立即體驗](https://yanchen184.github.io/firebase-chess-online)

## 功能概述

### 遊戲平台功能

- **多遊戲支持**:
  - [x] 國際象棋
  - [x] 1A2B 猜數字遊戲
  - [ ] 更多遊戲（未來擴展）

- **用戶系統**:
  - [x] 使用 Firebase 身份驗證
  - [x] 用戶註冊與登錄
  - [x] 個人資料管理

- **社交功能**:
  - [x] 觀戰功能
  - [x] 遊戲聊天
  - [ ] 好友列表
  - [ ] 私人訊息

### 國際象棋功能

- **完整的國際象棋規則**:
  - [x] 基本棋子移動規則
  - [x] 將軍檢查
  - [x] 將死判斷
  - [x] 和棋情況（僵局、不足子力、三次重複、50步規則等）
  - [x] 兵的升變
  - [x] 王車易位
  - [x] 吃過路兵

- **遊戲機制**:
  - [x] 創建新遊戲
  - [x] 加入現有遊戲
  - [x] 即時更新遊戲狀態
  - [x] 投降功能
  - [x] 和棋提議功能
  - [x] 棋盤翻轉（根據玩家顏色）
  - [x] 遊戲歷史記錄與回放
  - [x] 國際象棋代數符號顯示

- **界面**:
  - [x] 棋盤與棋子美觀顯示
  - [x] 有效移動提示
  - [x] 最後一步移動標記
  - [x] 升變選擇介面

### 1A2B 猜數字遊戲功能

- **遊戲規則**:
  - [x] 自動生成不重複的4位數字
  - [x] A 表示數字和位置正確
  - [x] B 表示數字正確但位置錯誤
  - [x] 有限猜測次數（10次）
  - [x] 勝利條件（猜中4A）

- **遊戲機制**:
  - [x] 創建新遊戲
  - [x] 加入現有遊戲
  - [x] 輪流猜測
  - [x] 即時結果反饋
  - [x] 歷史猜測記錄
  - [x] 提示系統

- **界面**:
  - [x] 猜測輸入表單
  - [x] 歷史猜測表格
  - [x] 遊戲狀態顯示
  - [x] 猜測次數計數器
  - [x] 遊戲規則說明

## 待實現功能

- **遊戲增強**:
  - [ ] 時鐘/計時器
  - [ ] ELO 評分系統
  - [ ] 悔棋請求
  - [ ] 更多遊戲類型（五子棋、圍棋等）

- **用戶體驗**:
  - [ ] 主題選擇（棋盤和棋子風格）
  - [ ] 聲音效果
  - [ ] 國際化支持
  - [ ] 遊戲回放功能
  - [ ] 移動動畫

- **進階功能**:
  - [ ] 對戰機器人
  - [ ] 遊戲分析
  - [ ] 殘局教學
  - [ ] 線上錦標賽
  - [ ] 遊戲挑戰

- **行動平台**:
  - [ ] PWA 支持
  - [ ] iOS 和 Android 應用

## 最近更新

### v1.0.8 (2024-11-17)
- 🐛 修復 React Router 導航錯誤
  - 修復 GameTypeRouter 組件使用 useParams 正確獲取 URL 參數
  - 所有 Navigate 和 navigate 調用添加 replace 選項，避免導航歷史問題
  - 修復 Navigate 接收 null 值導致的錯誤
- 🎨 改進用戶體驗
  - 在 console 顯示版本號
  - 更新 Navbar 顯示當前版本
- ♻️ 代碼優化
  - 清理未使用的變數和 import
  - 修復程式碼格式問題
  - 添加 default case 處理未知棋子類型

### v1.0.7
- 新增 1A2B 猜數字遊戲功能
- 重構應用為多遊戲平台
- 更新遊戲選擇界面
- 自動遊戲類型路由功能

### v1.0.0
- 🎉 初始版本發布
- ♟️ 實現完整的國際象棋功能和規則
- 👥 Firebase 身份驗證和用戶系統
- 💬 觀戰和聊天功能

## 技術堆棧

- **前端**:
  - React
  - Firebase SDK
  - CSS Modules

- **後端**:
  - Firebase Firestore (資料庫)
  - Firebase Authentication (身份驗證)
  - Firebase Hosting (部署)
  - Firebase Cloud Functions (伺服器功能)

## 架構

該項目使用模塊化架構：

```
src/
├── components/        # 共享UI組件
├── contexts/          # React Contexts 
├── firebase/          # Firebase 配置
├── pages/             # 頁面組件
├── services/          # 服務層（API調用）
├── styles/            # CSS 樣式
└── utils/             # 工具函數
    ├── chess/         # 國際象棋邏輯
    └── 1a2b/          # 1A2B 遊戲邏輯
```

## Firebase 資料結構

```
/users/{userId}
  - displayName: string
  - email: string
  - photoURL: string
  - createdAt: timestamp
  - elo: number (未來功能)

/games/{gameId}
  - gameType: string ('chess' | '1a2b')
  - player1: { uid, displayName }
  - player2: { uid, displayName }
  - status: string ('waiting' | 'active' | 'completed')
  - winner: string
  - winReason: string
  - createdAt: timestamp
  - updatedAt: timestamp

  # 國際象棋特定欄位
  - white: string (白方玩家名稱)
  - black: string (黑方玩家名稱)
  - whitePlayer: { uid, displayName }
  - blackPlayer: { uid, displayName }
  - board: Array (棋盤狀態)
  - currentTurn: string ('white' | 'black')
  - drawOfferBy: string ('white' | 'black' | null)
  - moves: Array (移動歷史)
  - notation: Array (代數符號)
  - boardPositions: Array (每步後的局面鍵字串，用於三次重複判定)
  - lastMove: Object

  # 1A2B 特定欄位
  - secretNumber: string (終局才由 Cloud Function 寫入)
  - currentTurn: string ('player1' | 'player2')
  - guesses: Array (猜測歷史)
  - maxGuesses: number
  - remainingGuesses: number

/gameSecrets/{gameId}          # 只有 Cloud Function 讀寫，客戶端一律拒絕
  - secretNumber: string

/games/{gameId}/messages/{messageId}
  - text: string
  - uid: string
  - displayName: string
  - photoURL: string
  - playerStatus: string
  - timestamp: timestamp
  - isSystem: boolean
  - type: string

/games/{gameId}/spectators/{userId}
  - uid: string
  - displayName: string
  - photoURL: string
  - active: boolean
  - joinedAt: timestamp
  - lastActive: timestamp
```

## 安裝與設置

### 前提條件

| 工具 | 本機驗證過的版本 | 用途 |
|------|----------------|------|
| Node.js | 24.11.1 | 安裝、測試、建置 |
| Firebase CLI | 15.34.0 | 本機 emulator |
| Java | 21 | Firestore emulator |
| Python + Playwright | 1.41.2，系統 Chrome | 兩人對局 E2E |

### 安裝

1. 克隆並安裝
```bash
git clone https://github.com/yanchen184/firebase-chess-online.git
cd firebase-chess-online
npm ci
(cd functions && npm ci)
```

2. 單元測試與建置
```bash
CI=true npm test -- --watchAll=false
(cd functions && npm test)
CI=true npm run build
```

`npm start` 會連 `src/services/firebase.js` 裡的正式 Firebase 專案。

### 本機 emulator（不碰正式資料）

以下指令在 Git Bash 執行。

1. 啟動 Auth、Firestore 與 Functions emulator（規則讀 `firestore.rules`，1A2B 的 `guess1A2B` 跑在 5001，UI 在 http://127.0.0.1:4000）
```bash
firebase emulators:start --project demo-chess-online --only auth,firestore,functions
```

2. 另開終端，啟動連 emulator 的開發伺服器
```bash
REACT_APP_FIREBASE_EMULATOR=true BROWSER=none PORT=3456 npx react-scripts start
```

3. 開 http://localhost:3456/firebase-chess-online/

4. 兩人對局 E2E（桌機 + iPhone 13 尺寸，西洋棋從註冊下到將死，再以 375px 手機玩一局 1A2B；截圖與對局文件寫到輸出目錄）
```bash
python e2e/two_player_match.py e2e-output
```

5. 資料庫規則檢查（直接呼叫 emulator 的 Firestore REST 與 `guess1A2B`，28 項）
```bash
node e2e/rules_check.mjs
```

## 部署

推上 `main` 由 `.github/workflows/deploy.yml` 建置並發佈到 `gh-pages` 分支。
`firestore.rules` 與 `functions/` 尚未部署到正式專案。部署 Cloud Functions 需要 Firebase Blaze（付費）方案；未部署前，正式站的 1A2B 無法猜測。

## 未來發展方向

1. **遊戲種類擴展**
   - 添加更多經典遊戲，如五子棋、圍棋、黑白棋等
   - 添加卡牌遊戲，如UNO、撲克等
   - 開發不需要多人的單人遊戲

2. **遊戲體驗增強**
   - 實現時間控制功能
   - 添加悔棋請求功能
   - 改進觀戰功能

3. **社交功能**
   - 添加好友系統
   - 實現私人訊息功能
   - "觀戰中"狀態顯示

4. **競爭性功能**
   - 實現 ELO 評分系統
   - 創建積分榜
   - 支持錦標賽功能

## 貢獻

歡迎貢獻！請隨時提交 Pull Requests 或創建 Issues。

## 許可證

MIT 許可證