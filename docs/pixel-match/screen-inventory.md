# 西洋棋畫面清單

規則依據：FIDE Laws of Chess（2023-01-01 生效版）<https://handbook.fide.com/chapter/E012023>，下表「條」欄為條號。
程式依據：commit `a4f9533`。截圖見 `current/`：只截對局中與結算（桌機、手機），其餘狀態依本次範圍不截，以程式位置說明。

✅ 有　⚠️ 有但不足（見 gap-list）　❌ 沒有

| # | 畫面／狀態 | 條 | 必須看得到 | 必須能做 | 現況 | 程式位置 |
|---|-----------|----|-----------|---------|------|---------|
| 1 | 從大廳進入（我的對局） | — | 玩家代碼、收到的邀請、進行中／已結束對局 | 建立新對局、查看並加入、進入對局 | ✅ | `src/components/Dashboard.js:60`、`:116`、`:151` |
| 2 | 建房 | — | 對手代碼欄、錯誤訊息 | 輸入代碼、建立 | ✅ | `src/pages/GameSelection.js:95`、`:107`、`:120` |
| 3 | 等待對手 | — | 等待誰加入、分享方式 | 受邀者「加入對局」；建立者複製網址 | ⚠️ 只有文字，沒有複製鈕 | `src/pages/Game.js:172-180` |
| 4 | 輪到我 | 1.2 | 「X 的回合（你的回合）」 | 走棋 | ⚠️ 只有文字，棋盤本身沒有提示 | `src/pages/Game.js:167-170` |
| 5 | 輪到對手 | 1.2 | 等待對手 | 不能走棋 | ⚠️ 同上 | `src/pages/Game.js:167-170` |
| 6 | 選子與合法步 | 3、4.3 | 選取格、可走點、可吃框 | 點選、改選、取消 | ✅ | `src/components/ChessBoard.js:219-241` |
| 7 | 吃子 | 3.1 | 可吃標示、被吃子 | 吃子 | ⚠️ 沒有被吃子列表與子力差 | `src/components/ChessBoard.js:221` |
| 8 | 王車易位 | 3.8.2 | 王的合法步含易位格 | 點王再點目標格 | ✅ 無專屬提示 | `src/utils/chess/rules/castling.js` |
| 9 | 吃過路兵 | 3.7.4 | 過路兵目標格 | 吃過路兵 | ✅ 無專屬提示 | `src/utils/chess/rules/enPassant.js` |
| 10 | 升變選擇 | 3.7.5 | 四種棋子 | 選一種／取消 | ⚠️ 不能取消 | `src/components/ChessBoard.js:177-200` |
| 11 | 將軍 | 3.9 | 被將軍的王、文字提示 | 應將 | ⚠️ 只有紅格，無文字 | `src/components/ChessBoard.js:226`、`:242` |
| 12 | 將死 | 5.1.1 | 勝負、原因 | 再來一局、回列表 | ✅ | `src/components/GameResultPanel.js`、`src/utils/outcomeText.js` |
| 13 | 逼和 | 5.2.1 | 和棋、原因 | 同上 | ✅ | `src/utils/chess/rules/draw.js:35` |
| 14 | 三次重複／五十步 | 9.2、9.3、9.6 | 和棋原因 | 依 FIDE 為「提出主張」 | ⚠️ 自動判和，無主張鈕 | `src/utils/chess/rules/draw.js:66`、`:157` |
| 15 | 子力不足 | 5.2.2 | 和棋原因 | — | ✅ | `src/utils/chess/rules/draw.js:16` |
| 16 | 提和 | 9.1 | 已提出狀態 | 提出和棋 | ✅ | `src/pages/Game.js:204-211` |
| 17 | 回應提和 | 9.1 | 對手提和 | 接受／拒絕 | ✅ | `src/pages/Game.js:198-203` |
| 18 | 提和被拒 | 9.1 | 對方拒絕 | — | ⚠️ 只寫在聊天，手機預設收起 | `src/components/GameChat.js:75` |
| 19 | 認輸 | 5.1.2 | — | 投降（含確認） | ⚠️ 一按就輸，無確認 | `src/pages/Game.js:47`、`:213` |
| 20 | 時間 | 6 | 雙方剩餘時間 | — | ❌ 無棋鐘 | `server/src/rules.js` 無時間欄位 |
| 21 | 斷線與重連 | — | 連線狀態、對手在線 | 自動重連 | ⚠️ 會重連，但畫面不顯示狀態 | `src/api.js:147-151`、`:180` |
| 22 | 結算（贏家） | 5 | 你贏了、原因 | 再來一局、回列表、回大廳 | ✅ | `src/components/GameResultPanel.js:32-50` |
| 23 | 結算（輸家） | 5 | 你輸了、原因 | 同上 | ✅ 見 `current/phone-3-result.png` | 同上 |
| 24 | 再來一局 | — | 對方已開新局 | 前往再戰對局 | ✅ | `src/pages/Game.js:55-64`、`GameResultPanel.js:39-41` |
| 25 | 錯誤訊息 | — | 走棋／加入失敗原因 | — | ✅ | `src/pages/Game.js:37`、`:192-194` |
| 26 | 手機直向 | — | 棋盤滿寬、狀態卡在下 | 聊天開關 | ⚠️ 首屏看得到提和／投降；著法與聊天要捲動，白子在淺格對比低 | `src/pages/Game.js:145-148`，`current/phone-2-playing.png` |
